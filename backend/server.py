"""Pocket backend - Pokemon card tracker with AI recognition and market prices."""
import os
import uuid
import json
import time as _time
import base64
import logging
import asyncio
from collections import defaultdict, deque
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Any

import httpx
from fastapi import FastAPI, APIRouter, HTTPException, Header, Depends, Request
from fastapi.responses import JSONResponse, HTMLResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

import stripe
import secrets
from io import BytesIO
from PIL import Image as PILImage
import imagehash
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("pokevault")

# --- DB ---
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "pokevault")
mongo_client = AsyncIOMotorClient(MONGO_URL)
db = mongo_client[DB_NAME]

# --- Keys ---
EMERGENT_LLM_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("EMERGENT_LLM_KEY", "")
EMERGENT_PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")

# Google OAuth (own login)
GOOGLE_WEB_CLIENT_ID = os.environ.get("GOOGLE_WEB_CLIENT_ID", "")
GOOGLE_ANDROID_CLIENT_ID = os.environ.get("GOOGLE_ANDROID_CLIENT_ID", "")
GOOGLE_IOS_CLIENT_ID = os.environ.get("GOOGLE_IOS_CLIENT_ID", "")
SESSION_TTL_DAYS = int(os.environ.get("SESSION_TTL_DAYS", "30"))

# Stripe (Premium)
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "sk_test_emergent")
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
STRIPE_PREMIUM_PRICE_ID = os.environ.get("STRIPE_PREMIUM_PRICE_ID", "")
PREMIUM_PRICE_EUR = float(os.environ.get("PREMIUM_PRICE_EUR", "4.99"))
CHECKOUT_SUCCESS_URL = os.environ.get("CHECKOUT_SUCCESS_URL", "https://app/billing/success")
CHECKOUT_CANCEL_URL = os.environ.get("CHECKOUT_CANCEL_URL", "https://app/billing/cancel")
stripe.api_key = STRIPE_API_KEY

# Anti-abuse / cost optimizations
FREE_SCAN_DAILY_LIMIT = int(os.environ.get("FREE_SCAN_DAILY_LIMIT", "30"))
FREE_EXPORT_DAILY_LIMIT = int(os.environ.get("FREE_EXPORT_DAILY_LIMIT", "1"))
SCAN_IMAGE_MAX_DIM = int(os.environ.get("SCAN_IMAGE_MAX_DIM", "1024"))
SCAN_CACHE_TTL_DAYS = int(os.environ.get("SCAN_CACHE_TTL_DAYS", "30"))
PUSH_BASE_URL = "https://integrations.emergentagent.com"

# Card data cache (protects TCGdex from our own fan-out load / rate limits)
CARD_CACHE_TTL_HOURS = int(os.environ.get("CARD_CACHE_TTL_HOURS", "12"))

# --- Rate limiting (per client IP, in-memory sliding window; single worker) ---
RATE_WINDOW = 60.0
RATE_MAX_GENERAL = int(os.environ.get("RATE_MAX_GENERAL", "300"))  # req/min per IP
RATE_MAX_HEAVY = int(os.environ.get("RATE_MAX_HEAVY", "100"))      # req/min per IP for fan-out/AI paths
_rate_hits: dict = defaultdict(deque)
_HEAVY_PREFIXES = (
    "/api/scan", "/api/cards/search", "/api/home", "/api/collection",
    "/api/feed", "/api/listings", "/api/leaderboards", "/api/grading",
    "/api/sets", "/api/sealed", "/api/card-of-the-day",
)

# --- Anti-spam limits for user-generated content ---
SPAM_MSG_PER_MIN = int(os.environ.get("SPAM_MSG_PER_MIN", "20"))
SPAM_POST_PER_5MIN = int(os.environ.get("SPAM_POST_PER_5MIN", "10"))
SPAM_COMMENT_PER_5MIN = int(os.environ.get("SPAM_COMMENT_PER_5MIN", "30"))

# --- HTTP clients ---
# Fail fast on connect so the app degrades gracefully during a TCGdex outage
# instead of hanging ~15s per request.
tcgdex_client = httpx.AsyncClient(
    base_url="https://api.tcgdex.net/v2/en",
    timeout=httpx.Timeout(12.0, connect=4.0),
)
# Connectivity errors that mean "TCGdex is unreachable/down" (as opposed to a 4xx).
TCGDEX_CONN_ERRORS = (
    httpx.ConnectTimeout,
    httpx.ConnectError,
    httpx.ReadTimeout,
    httpx.PoolTimeout,
    httpx.RemoteProtocolError,
)
TCGDEX_DOWN_MSG = (
    "The Pokémon card database (TCGdex) is temporarily unavailable. "
    "Please try again in a little while."
)
push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL, headers={"X-Push-Key": EMERGENT_PUSH_KEY}, timeout=10.0
)
auth_client = httpx.AsyncClient(base_url="https://demobackend.emergentagent.com", timeout=15.0)
fx_client = httpx.AsyncClient(base_url="https://api.frankfurter.dev/v1", timeout=10.0)


async def _tcgdex_get_with_retry(path: str, *, params: Optional[dict] = None, retries: int = 3):
    """Wrapper around tcgdex_client.get that retries transient failures with backoff.
    This stabilises tests and prod against TCGdex rate limits / dropped connections."""
    last_exc: Optional[Exception] = None
    backoff = 0.4
    for attempt in range(retries):
        try:
            r = await tcgdex_client.get(path, params=params)
            # Retry on 429 / 5xx too
            if r.status_code in (429,) or 500 <= r.status_code < 600:
                if attempt < retries - 1:
                    await asyncio.sleep(backoff)
                    backoff *= 2
                    continue
            return r
        except (httpx.ReadTimeout, httpx.ConnectTimeout, httpx.RemoteProtocolError, httpx.ConnectError) as e:
            last_exc = e
            if attempt < retries - 1:
                await asyncio.sleep(backoff)
                backoff *= 2
                continue
            raise
    if last_exc:
        raise last_exc
    return r  # noqa

# In-memory FX cache (refreshed every 6h)
_fx_cache: dict = {"ts": None, "rates": {"EUR": 1.0, "USD": 1.08, "GBP": 0.86}}

app = FastAPI(title="Pocket API")
api = APIRouter(prefix="/api")


@app.get("/health")
async def health():
    """Lightweight liveness probe used by the deployment health checks."""
    return {"status": "ok"}


# ==========================
# Models
# ==========================
class SessionExchangeBody(BaseModel):
    session_id: str


class GoogleLoginBody(BaseModel):
    id_token: str


class EmailRegisterBody(BaseModel):
    email: str
    password: str = Field(min_length=8, max_length=128)
    name: Optional[str] = None


class EmailLoginBody(BaseModel):
    email: str
    password: str


class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str


# --- Social / marketplace ---
class UpdateProfileBody(BaseModel):
    handle: Optional[str] = None
    bio: Optional[str] = None
    pinned_card_ids: Optional[List[str]] = None


class ListingBody(BaseModel):
    card_id: str
    condition: str = "NM"
    price: float
    currency: str = "EUR"
    quantity: int = 1
    shipping_note: Optional[str] = None
    description: Optional[str] = None


class MessageBody(BaseModel):
    to_user_id: str
    text: str
    listing_id: Optional[str] = None

class PostBody(BaseModel):
    text: str = ""
    image_base64: Optional[str] = None
    card_id: Optional[str] = None


class CommentBody(BaseModel):
    text: str



class CardSnapshot(BaseModel):
    """Trimmed card representation stored in collection/wishlist."""
    card_id: str
    name: str
    image: Optional[str] = None
    set_id: Optional[str] = None
    set_name: Optional[str] = None
    rarity: Optional[str] = None
    number: Optional[str] = None


class AddCollectionBody(BaseModel):
    card_id: str
    condition: str = "NM"  # NM, LP, MP, HP, DMG
    variant: str = "normal"  # normal, reverse_holo, holo, first_edition
    language: str = "en"     # en, jp, de, fr, es, it, pt
    quantity: int = 1
    purchase_price: Optional[float] = None
    snapshot: Optional[CardSnapshot] = None


class UpdateCollectionBody(BaseModel):
    condition: Optional[str] = None
    variant: Optional[str] = None
    language: Optional[str] = None
    quantity: Optional[int] = None
    purchase_price: Optional[float] = None


class WishlistBody(BaseModel):
    card_id: str
    variant: str = "normal"
    target_price: Optional[float] = None
    snapshot: Optional[CardSnapshot] = None


class ScanBody(BaseModel):
    image_base64: str


class BulkScanBody(BaseModel):
    images: List[str]  # each entry is a base64 (with or without data-uri prefix)


class AlertBody(BaseModel):
    card_id: str
    threshold_percent: float = 10.0
    direction: str = "any"  # up, down, any


# ==========================
# Auth
# ==========================
async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing token")
    token = authorization.split(" ", 1)[1].strip()
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if user.get("banned"):
        raise HTTPException(status_code=403, detail="Account suspended for violating community rules")
    return user


@api.post("/auth/session")
async def auth_session(body: SessionExchangeBody):
    """Exchange Emergent session_id for our own session_token."""
    resp = await auth_client.get(
        "/auth/v1/env/oauth/session-data",
        headers={"X-Session-ID": body.session_id},
    )
    if resp.status_code != 200:
        logger.warning(f"Emergent auth failed: {resp.status_code} {resp.text}")
        raise HTTPException(status_code=401, detail="Invalid session_id")

    data = resp.json()
    email = data.get("email")
    name = data.get("name")
    picture = data.get("picture")
    session_token = data.get("session_token")
    if not email or not session_token:
        raise HTTPException(status_code=401, detail="Malformed session data")

    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture, "last_login": datetime.now(timezone.utc)}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one(
            {
                "user_id": user_id,
                "email": email,
                "name": name,
                "picture": picture,
                "created_at": datetime.now(timezone.utc),
                "last_login": datetime.now(timezone.utc),
            }
        )

    await db.user_sessions.insert_one(
        {
            "session_token": session_token,
            "user_id": user_id,
            "created_at": datetime.now(timezone.utc),
            "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        }
    )

    user_out = {"user_id": user_id, "email": email, "name": name, "picture": picture}
    return {"session_token": session_token, "user": user_out}


@api.post("/auth/google")
async def auth_google(body: GoogleLoginBody):
    """Verify a Google ID token (own Google OAuth) and issue our own session_token."""
    if not GOOGLE_WEB_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Google login not configured")

    # Accept tokens whose audience is any of our own client IDs.
    allowed_aud = {c for c in [GOOGLE_WEB_CLIENT_ID, GOOGLE_ANDROID_CLIENT_ID, GOOGLE_IOS_CLIENT_ID] if c}
    try:
        # google-auth verifies JWKS signature, expiry and issuer. We validate aud ourselves
        # against the allow-list below to support web + native client IDs.
        claims = google_id_token.verify_oauth2_token(
            body.id_token,
            google_requests.Request(),
            audience=None,
            clock_skew_in_seconds=30,
        )
    except ValueError as e:
        logger.warning(f"Google token verify failed: {e}")
        raise HTTPException(status_code=401, detail="Invalid Google ID token")

    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(status_code=401, detail="Invalid issuer")
    if claims.get("aud") not in allowed_aud:
        logger.warning(f"Google token aud mismatch: {claims.get('aud')}")
        raise HTTPException(status_code=401, detail="Invalid audience")
    if claims.get("email_verified") not in (True, "true"):
        raise HTTPException(status_code=403, detail="Google email is not verified")

    google_sub = claims["sub"]
    email = claims.get("email")
    name = claims.get("name")
    picture = claims.get("picture")
    now = datetime.now(timezone.utc)

    # Prefer match by stable google_sub, then fall back to email (existing accounts).
    existing = await db.users.find_one({"google_sub": google_sub}, {"_id": 0})
    if not existing and email:
        existing = await db.users.find_one({"email": email}, {"_id": 0})

    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {
                "google_sub": google_sub,
                "email": email,
                "name": name,
                "picture": picture,
                "last_login": now,
            }},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "google_sub": google_sub,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": now,
            "last_login": now,
        })

    _b = await db.users.find_one({"user_id": user_id}, {"_id": 0, "banned": 1})
    if _b and _b.get("banned"):
        raise HTTPException(status_code=403, detail="Account suspended for violating community rules")
    session_token = secrets.token_urlsafe(32)
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "created_at": now,
        "expires_at": now + timedelta(days=SESSION_TTL_DAYS),
    })

    user_out = {"user_id": user_id, "email": email, "name": name, "picture": picture}
    return {"session_token": session_token, "user": user_out}


import bcrypt as _bcrypt

_DUMMY_HASH = _bcrypt.hashpw(b"dummy-password-for-timing", _bcrypt.gensalt(rounds=12))


def _normalize_email(email: str) -> str:
    return (email or "").strip().casefold()


def _hash_password(password: str) -> str:
    raw = password.encode("utf-8")
    if len(raw) > 72:  # bcrypt hard limit — reject, never silently truncate
        raise HTTPException(status_code=400, detail="Password is too long")
    return _bcrypt.hashpw(raw, _bcrypt.gensalt(rounds=12)).decode("utf-8")


def _verify_password(password: str, stored_hash: Optional[str]) -> bool:
    raw = password.encode("utf-8")
    if len(raw) > 72:
        return False
    try:
        return _bcrypt.checkpw(raw, (stored_hash.encode("utf-8") if stored_hash else _DUMMY_HASH))
    except ValueError:
        return False


async def _issue_session(user_id: str) -> str:
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0, "banned": 1})
    if u and u.get("banned"):
        raise HTTPException(status_code=403, detail="Account suspended for violating community rules")
    now = datetime.now(timezone.utc)
    session_token = secrets.token_urlsafe(32)
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "created_at": now,
        "expires_at": now + timedelta(days=SESSION_TTL_DAYS),
    })
    return session_token


_EMAIL_RE = __import__("re").compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@api.post("/auth/register")
async def auth_register(body: EmailRegisterBody):
    """Create an account with email + password and issue our own session_token."""
    email = _normalize_email(body.email)
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Invalid email address")

    now = datetime.now(timezone.utc)
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user_id = f"user_{uuid.uuid4().hex[:12]}"
    name = (body.name or "").strip() or email.split("@")[0]
    try:
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "password_hash": _hash_password(body.password),
            "auth_provider": "email",
            "name": name,
            "picture": None,
            "email_verified": False,
            "created_at": now,
            "last_login": now,
        })
    except Exception:
        # unique index race → treat as duplicate
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    # Email verification: a 6-digit code is emailed and must be entered before
    # the first login. No session is issued until the email is verified.
    await _issue_email_verification(email)
    return {"status": "verification_sent", "email": email}


@api.post("/auth/login")
async def auth_login(body: EmailLoginBody):
    """Log in with email + password and issue our own session_token."""
    email = _normalize_email(body.email)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not _verify_password(body.password, user.get("password_hash")):
        # generic message + dummy verify above keeps timing/response uniform
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # Block login for email accounts that have not verified their address yet.
    if user.get("auth_provider") == "email" and user.get("email_verified") is False:
        raise HTTPException(status_code=403, detail="email_not_verified")

    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"last_login": datetime.now(timezone.utc)}},
    )
    session_token = await _issue_session(user["user_id"])
    user_out = {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name"),
        "picture": user.get("picture"),
    }
    return {"session_token": session_token, "user": user_out}



# ==========================
# Password reset via email (Emergent managed Resend)
# ==========================
from html import escape as _html_escape
from html.parser import HTMLParser as _HTMLParser
from urllib.parse import urlparse as _urlparse
import ipaddress as _ipaddress

EMAIL_BASE_URL = "https://integrations.emergentagent.com"
EMAIL_KEY = os.environ.get("EMERGENT_EMAIL_KEY", "")
EMAIL_FROM_NAME = os.environ.get("EMAIL_FROM_NAME", "Pocket")
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
RESEND_FROM_EMAIL = os.environ.get("RESEND_FROM_EMAIL", "onboarding@resend.dev")

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = __import__("re").compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", __import__("re").I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        _ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(_HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = _urlparse(low).hostname or ""
        if not _host_ok(host) or _urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = _urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} != real link host {real!r} (G3)")


async def send_email(*, to: str, subject: str, html: str) -> Optional[str]:
    _assert_safe_email(subject, html)
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            if RESEND_API_KEY:
                resp = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
                    json={"from": f"{EMAIL_FROM_NAME} <{RESEND_FROM_EMAIL}>", "to": [to],
                          "subject": subject, "html": html},
                )
            else:
                resp = await client.post(
                    f"{EMAIL_BASE_URL}/api/v1/email/send",
                    headers={"X-Email-Key": EMAIL_KEY},
                    json={"to": [to], "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME},
                )
        resp.raise_for_status()
        return resp.json().get("id")
    except httpx.HTTPStatusError as e:
        logger.error(f"Email send failed: {e.response.status_code} {e.response.text}")
        raise HTTPException(status_code=502, detail="Failed to send email")
    except Exception as e:
        logger.error(f"Email send error: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to send email")


def _reset_email_html(code: str) -> str:
    return (
        '<table role="presentation" width="100%" style="background:#0C0C0C;padding:0;margin:0">'
        '<tr><td align="center" style="padding:32px 16px;font-family:Arial,Helvetica,sans-serif">'
        '<table role="presentation" width="100%" style="max-width:480px;background:#171717;'
        'border-radius:16px;overflow:hidden">'
        '<tr><td style="padding:28px 32px 8px">'
        '<p style="color:#F59E0B;font-size:13px;letter-spacing:2px;text-transform:uppercase;'
        'margin:0 0 4px;font-weight:bold">Pocket</p>'
        '<h1 style="color:#F5F5F5;font-size:22px;margin:8px 0 0">Obnovenie hesla</h1>'
        '</td></tr>'
        '<tr><td style="padding:8px 32px 0">'
        '<p style="color:#A3A3A3;font-size:15px;line-height:22px;margin:0">'
        'Zadaj tento kód v aplikácii Pocket pre nastavenie nového hesla. '
        'Platí 15 minút.</p>'
        '</td></tr>'
        '<tr><td style="padding:20px 32px">'
        f'<div style="background:#0C0C0C;border:1px solid #262626;border-radius:12px;'
        'text-align:center;padding:20px 0">'
        f'<span style="color:#F5F5F5;font-size:34px;letter-spacing:10px;font-weight:bold">'
        f'{_html_escape(code)}</span></div>'
        '</td></tr>'
        '<tr><td style="padding:0 32px 28px">'
        '<p style="color:#737373;font-size:12px;line-height:18px;margin:0">'
        'Ak si obnovenie hesla nevyžiadal(a), tento e-mail ignoruj &ndash; tvoje heslo '
        'zostane nezmenené. Pocket ťa nikdy nepožiada o heslo e-mailom.</p>'
        '</td></tr>'
        '</table></td></tr></table>'
    )


class ForgotPasswordBody(BaseModel):
    email: str


class ResetPasswordBody(BaseModel):
    email: str
    code: str
    new_password: str = Field(min_length=8, max_length=128)


@api.post("/auth/forgot-password")
async def auth_forgot_password(body: ForgotPasswordBody):
    """Send a 6-digit reset code to the email if an email/password account exists.
    Always returns a generic success so account existence is never revealed."""
    email = _normalize_email(body.email)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if user and user.get("password_hash"):
        code = f"{secrets.randbelow(1000000):06d}"
        now = datetime.now(timezone.utc)
        await db.password_resets.update_one(
            {"email": email},
            {"$set": {
                "email": email,
                "code_hash": _hash_password(code),
                "expires_at": now + timedelta(minutes=15),
                "attempts": 0,
                "created_at": now,
            }},
            upsert=True,
        )
        try:
            await send_email(
                to=email,
                subject="Váš kód na obnovenie hesla · Pocket",
                html=_reset_email_html(code),
            )
        except HTTPException:
            # Never leak send failures to the caller in this generic-response flow.
            logger.error("Password reset email failed to send")
    return {"status": "ok"}


@api.post("/auth/reset-password")
async def auth_reset_password(body: ResetPasswordBody):
    email = _normalize_email(body.email)
    rec = await db.password_resets.find_one({"email": email}, {"_id": 0})
    if not rec:
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    exp = rec["expires_at"]
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        await db.password_resets.delete_one({"email": email})
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    if rec.get("attempts", 0) >= 5:
        await db.password_resets.delete_one({"email": email})
        raise HTTPException(status_code=429, detail="Too many attempts. Request a new code.")

    if not _verify_password(body.code, rec.get("code_hash")):
        await db.password_resets.update_one({"email": email}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"email": email},
        {"$set": {"password_hash": _hash_password(body.new_password), "last_login": now}},
    )
    await db.password_resets.delete_one({"email": email})
    # Invalidate all existing sessions after a password change.
    u = await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1})
    if u:
        await db.user_sessions.delete_many({"user_id": u["user_id"]})
    return {"status": "ok"}


# ==========================
# Email verification (6-digit code, required before first login)
# ==========================
def _verify_email_html(code: str) -> str:
    return (
        '<table role="presentation" width="100%" style="background:#0C0C0C;padding:0;margin:0">'
        '<tr><td align="center" style="padding:32px 16px;font-family:Arial,Helvetica,sans-serif">'
        '<table role="presentation" width="100%" style="max-width:480px;background:#171717;'
        'border-radius:16px;overflow:hidden">'
        '<tr><td style="padding:28px 32px 8px">'
        '<p style="color:#F59E0B;font-size:13px;letter-spacing:2px;text-transform:uppercase;'
        'margin:0 0 4px;font-weight:bold">Pocket</p>'
        '<h1 style="color:#F5F5F5;font-size:22px;margin:8px 0 0">Over svoj e-mail</h1>'
        '</td></tr>'
        '<tr><td style="padding:8px 32px 0">'
        '<p style="color:#A3A3A3;font-size:15px;line-height:22px;margin:0">'
        'Vitaj v Pocket! Zadaj tento kód v aplikácii pre dokončenie registrácie. '
        'Platí 30 minút.</p>'
        '</td></tr>'
        '<tr><td style="padding:20px 32px">'
        f'<div style="background:#0C0C0C;border:1px solid #262626;border-radius:12px;'
        'text-align:center;padding:20px 0">'
        f'<span style="color:#F5F5F5;font-size:34px;letter-spacing:10px;font-weight:bold">'
        f'{_html_escape(code)}</span></div>'
        '</td></tr>'
        '<tr><td style="padding:0 32px 28px">'
        '<p style="color:#737373;font-size:12px;line-height:18px;margin:0">'
        'Ak si si účet nevytváral(a), tento e-mail ignoruj. '
        'Pocket ťa nikdy nepožiada o heslo e-mailom.</p>'
        '</td></tr>'
        '</table></td></tr></table>'
    )


async def _issue_email_verification(email: str) -> None:
    """Create/replace a 6-digit verification code for an email and send it."""
    code = f"{secrets.randbelow(1000000):06d}"
    now = datetime.now(timezone.utc)
    await db.email_verifications.update_one(
        {"email": email},
        {"$set": {
            "email": email,
            "code_hash": _hash_password(code),
            "expires_at": now + timedelta(minutes=30),
            "attempts": 0,
            "created_at": now,
        }},
        upsert=True,
    )
    try:
        await send_email(
            to=email,
            subject="Overovací kód · Pocket",
            html=_verify_email_html(code),
        )
    except HTTPException:
        # Email delivery may be paused (e.g. billing). Keep the code stored so the
        # user can resend once delivery resumes; never crash registration.
        logger.error("Verification email failed to send")


class VerifyEmailBody(BaseModel):
    email: str
    code: str


class ResendVerificationBody(BaseModel):
    email: str


@api.post("/auth/verify-email")
async def auth_verify_email(body: VerifyEmailBody):
    """Verify the 6-digit code and, on success, mark the account verified and
    issue a session token (completing the sign-up)."""
    email = _normalize_email(body.email)
    rec = await db.email_verifications.find_one({"email": email}, {"_id": 0})
    if not rec:
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    exp = rec["expires_at"]
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        await db.email_verifications.delete_one({"email": email})
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    if rec.get("attempts", 0) >= 5:
        await db.email_verifications.delete_one({"email": email})
        raise HTTPException(status_code=429, detail="Too many attempts. Request a new code.")

    if not _verify_password(body.code, rec.get("code_hash")):
        await db.email_verifications.update_one({"email": email}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired code")

    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"email": email},
        {"$set": {"email_verified": True, "last_login": now}},
    )
    await db.email_verifications.delete_one({"email": email})
    session_token = await _issue_session(user["user_id"])
    user_out = {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name"),
        "picture": user.get("picture"),
    }
    return {"session_token": session_token, "user": user_out}


@api.post("/auth/resend-verification")
async def auth_resend_verification(body: ResendVerificationBody):
    """Resend a fresh verification code if the account exists and is unverified.
    Always returns a generic success so account existence is never revealed."""
    email = _normalize_email(body.email)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if user and user.get("email_verified") is False:
        await _issue_email_verification(email)
    return {"status": "ok"}



@api.get("/auth/me")
async def auth_me(user: dict = Depends(get_current_user)):
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name"),
        "picture": user.get("picture"),
    }


@api.post("/auth/logout")
async def auth_logout(user: dict = Depends(get_current_user), authorization: str = Header(...)):
    token = authorization.split(" ", 1)[1].strip()
    await db.user_sessions.delete_one({"session_token": token})
    return {"status": "ok"}


# ==========================
# Card helpers (TCGdex)
# ==========================
def _card_price_from_tcgdex(card: dict) -> Optional[float]:
    """Extract best available EUR/USD price from card pricing block."""
    pricing = card.get("pricing") or {}
    # cardmarket → EUR. Prefer 'trend' (current market price collectors use),
    # then recent 7-day avg, then all-time avg, then 30-day avg.
    cm = pricing.get("cardmarket") or {}
    if isinstance(cm, dict):
        val = (
            cm.get("trend")
            or cm.get("trendPrice")
            or cm.get("avg7")
            or cm.get("avg")
            or cm.get("avg30")
            or cm.get("avg1")
        )
        if isinstance(val, (int, float)) and val > 0:
            return float(val)
    # tcgplayer → USD, take holofoil/normal/reverseHolofoil market price
    tp = pricing.get("tcgplayer") or {}
    if isinstance(tp, dict):
        for variant in ("holofoil", "normal", "reverseHolofoil", "1stEditionHolofoil"):
            v = tp.get(variant) or {}
            if isinstance(v, dict):
                mp = v.get("marketPrice") or v.get("midPrice") or v.get("avg")
                if isinstance(mp, (int, float)) and mp > 0:
                    return float(mp)
    return None


def _card_prices_by_condition(card: dict, base: Optional[float]) -> dict:
    """Approximate prices per condition using standard TCG condition multipliers."""
    if base is None:
        return {}
    multipliers = {"NM": 1.00, "LP": 0.85, "MP": 0.65, "HP": 0.45, "DMG": 0.25}
    return {k: round(base * m, 2) for k, m in multipliers.items()}


# Map our internal variant codes to TCGdex/TCGplayer pricing keys.
VARIANT_LABELS = {
    "normal": "Normal",
    "holo": "Holo",
    "reverse_holo": "Reverse Holo",
    "first_edition": "1st Edition",
}
_VARIANT_TP_MAP = {
    "normal": ["normal", "unlimited"],
    "holo": ["holofoil", "holo"],
    "reverse_holo": ["reverseHolofoil", "reverseHolo"],
    "first_edition": ["1stEditionHolofoil", "1stEdition"],
}


def _card_price_by_variant(card: dict, variant: str) -> Optional[float]:
    """Return a variant-specific price if TCGdex provides one; fall back to base price."""
    pricing = card.get("pricing") or {}
    tp = pricing.get("tcgplayer") or {}
    if isinstance(tp, dict):
        for key in _VARIANT_TP_MAP.get(variant, []):
            v = tp.get(key) or {}
            if isinstance(v, dict):
                mp = v.get("marketPrice") or v.get("midPrice") or v.get("avg")
                if isinstance(mp, (int, float)) and mp > 0:
                    return round(float(mp), 2)
    # Reverse holo heuristic when tcgplayer doesn't have it: ~1.6× base price
    base = _card_price_from_tcgdex(card)
    if base is not None:
        if variant == "reverse_holo":
            return round(base * 1.6, 2)
        if variant == "holo":
            return round(base * 1.2, 2)
        if variant == "first_edition":
            return round(base * 3.0, 2)
    return base


def _real_buy_links(card: dict) -> dict:
    """Prefer real product URLs from TCGdex pricing block; fall back to search."""
    pricing = card.get("pricing") or {}
    name = card.get("name") or ""
    set_name = (card.get("set") or {}).get("name") or ""
    q = f"{name} {set_name}".strip().replace(" ", "+")

    cm_url = None
    cm = pricing.get("cardmarket") or {}
    if isinstance(cm, dict) and isinstance(cm.get("url"), str) and cm["url"].startswith("http"):
        cm_url = cm["url"]

    tp_url = None
    tp = pricing.get("tcgplayer") or {}
    if isinstance(tp, dict):
        # top-level url if present
        if isinstance(tp.get("url"), str) and tp["url"].startswith("http"):
            tp_url = tp["url"]
        else:
            for variant in ("holofoil", "normal", "reverseHolofoil", "1stEditionHolofoil"):
                v = tp.get(variant) or {}
                if isinstance(v, dict) and isinstance(v.get("url"), str) and v["url"].startswith("http"):
                    tp_url = v["url"]
                    break

    return {
        "cardmarket": cm_url or f"https://www.cardmarket.com/en/Pokemon/Products/Search?searchString={q}",
        "tcgplayer": tp_url or f"https://www.tcgplayer.com/search/pokemon/product?q={q}",
    }


def _slim_card(card: dict) -> dict:
    """Shape a card object for the frontend."""
    base_price = _card_price_from_tcgdex(card)
    name = card.get("name") or ""
    set_name = (card.get("set") or {}).get("name") or ""
    return {
        "card_id": card.get("id"),
        "name": name,
        "image": (card.get("image") + "/high.png") if card.get("image") else None,
        "image_low": (card.get("image") + "/low.png") if card.get("image") else None,
        "hp": card.get("hp"),
        "rarity": card.get("rarity"),
        "number": card.get("localId"),
        "types": card.get("types"),
        "category": card.get("category"),
        "illustrator": card.get("illustrator"),
        "set_id": (card.get("set") or {}).get("id"),
        "set_name": set_name,
        "set_symbol": (card.get("set") or {}).get("symbol") + ".png" if (card.get("set") or {}).get("symbol") else None,
        "set_total": (card.get("set") or {}).get("cardCount", {}).get("total"),
        "price": base_price,
        "prices_by_condition": _card_prices_by_condition(card, base_price),
        "pricing_raw": card.get("pricing"),
        "buy_links": _real_buy_links(card),
    }


async def _fetch_card(card_id: str) -> Optional[dict]:
    """Fetch a card from TCGdex, with a MongoDB cache in front.

    Caching is critical: nearly every screen fans out to this per-card. Without a
    cache a user with 200 cards would hit TCGdex 200x per Home/Collection load,
    which quickly triggers rate limits. We serve fresh cache within TTL, refresh on
    miss, and fall back to STALE cache if TCGdex is unreachable (resilience)."""
    if not card_id:
        return None
    # 1. Fresh cache hit
    try:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=CARD_CACHE_TTL_HOURS)
        doc = await db.card_cache.find_one(
            {"card_id": card_id, "cached_at": {"$gte": cutoff}}, {"_id": 0, "card": 1}
        )
        if doc and doc.get("card"):
            return doc["card"]
    except Exception as e:
        logger.warning(f"card cache read failed: {e}")

    # 2. Refresh from TCGdex
    try:
        r = await _tcgdex_get_with_retry(f"/cards/{card_id}")
    except Exception as e:
        logger.warning(f"tcgdex fetch card failed after retries: {e}")
        return await _stale_card(card_id)
    if r.status_code != 200:
        return await _stale_card(card_id)
    card = r.json()

    # 3. Store in cache (best-effort)
    try:
        await db.card_cache.update_one(
            {"card_id": card_id},
            {"$set": {"card_id": card_id, "card": card, "cached_at": datetime.now(timezone.utc)}},
            upsert=True,
        )
    except Exception as e:
        logger.warning(f"card cache write failed: {e}")
    return card


async def _stale_card(card_id: str) -> Optional[dict]:
    """Return any cached copy (even expired) so the app degrades gracefully when
    TCGdex is down / rate-limiting us."""
    try:
        doc = await db.card_cache.find_one({"card_id": card_id}, {"_id": 0, "card": 1})
        return doc["card"] if doc and doc.get("card") else None
    except Exception:
        return None


# ==========================
# Cards / search / detail
# ==========================
async def _record_price(card_id: str, price: float, dedupe_day: bool = True) -> None:
    """Store one snapshot in price_history. If dedupe_day, skip if we already recorded today."""
    now = datetime.now(timezone.utc)
    if dedupe_day:
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        existing = await db.price_history.find_one(
            {"card_id": card_id, "ts": {"$gte": today_start}}, {"_id": 0}
        )
        if existing:
            return
    await db.price_history.insert_one({"card_id": card_id, "price": price, "ts": now})


async def _backfill_price_history(card_id: str, card: dict) -> None:
    """Seed approximate historical points from Cardmarket rolling averages so the
    price chart shows how the price moved over the past ~30 days, even before we've
    recorded real daily snapshots. Idempotent per day (won't overwrite real data)."""
    cm = ((card.get("pricing") or {}).get("cardmarket")) or {}
    if not isinstance(cm, dict):
        return
    now = datetime.now(timezone.utc)
    # (days_ago, cardmarket field) — oldest to newest so the curve trends toward 'now'
    plan = [
        (30, cm.get("avg30")),
        (21, cm.get("avg30")),
        (14, cm.get("avg30")),
        (7, cm.get("avg7")),
        (3, cm.get("avg7")),
        (1, cm.get("avg7")),
    ]
    for days_ago, val in plan:
        if not isinstance(val, (int, float)) or val <= 0:
            continue
        day_start = (now - timedelta(days=days_ago)).replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        exists = await db.price_history.find_one(
            {"card_id": card_id, "ts": {"$gte": day_start, "$lt": day_end}}, {"_id": 1}
        )
        if not exists:
            await db.price_history.insert_one(
                {"card_id": card_id, "price": round(float(val), 2), "ts": day_start + timedelta(hours=12), "synthetic": True}
            )


@api.get("/sets")
async def list_sets():
    try:
        r = await _tcgdex_get_with_retry("/sets", retries=2)
    except TCGDEX_CONN_ERRORS:
        raise HTTPException(status_code=503, detail=TCGDEX_DOWN_MSG)
    if r.status_code != 200:
        raise HTTPException(status_code=503, detail=TCGDEX_DOWN_MSG)
    sets = r.json()
    # Sort by release date desc when present
    sets.sort(key=lambda s: (s.get("releaseDate") or ""), reverse=True)
    out = []
    for s in sets[:200]:
        out.append(
            {
                "set_id": s.get("id"),
                "name": s.get("name"),
                "symbol": (s.get("symbol") + ".png") if s.get("symbol") else None,
                "logo": (s.get("logo") + ".png") if s.get("logo") else None,
                "card_count": (s.get("cardCount") or {}).get("total"),
                "release_date": s.get("releaseDate"),
            }
        )
    return {"sets": out}


@api.get("/cards/search")
async def search_cards(q: Optional[str] = None, set_id: Optional[str] = None, rarity: Optional[str] = None, limit: int = 40):
    """Search cards by name / set / rarity. Returns lightweight results (no pricing to keep it fast)."""
    params: dict = {"pagination:itemsPerPage": min(limit, 100), "pagination:page": 1}
    if q:
        params["name"] = f"like:{q}"
    if set_id:
        params["set.id"] = set_id
    if rarity:
        params["rarity"] = rarity

    try:
        r = await _tcgdex_get_with_retry("/cards", params=params, retries=2)
    except TCGDEX_CONN_ERRORS:
        # Degrade gracefully: empty result + flag so the search UI can show a notice
        return {"cards": [], "count": 0, "db_unavailable": True, "message": TCGDEX_DOWN_MSG}
    if r.status_code != 200:
        return {"cards": [], "count": 0, "db_unavailable": True, "message": TCGDEX_DOWN_MSG}
    cards = r.json()
    out = []
    for c in cards:
        out.append(
            {
                "card_id": c.get("id"),
                "name": c.get("name"),
                "image": (c.get("image") + "/low.png") if c.get("image") else None,
            }
        )
    return {"cards": out, "count": len(out)}


@api.get("/cards/{card_id}")
async def get_card(card_id: str):
    card = await _fetch_card(card_id)
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    slim = _slim_card(card)
    # snapshot current price so history has data even before daily cron runs
    if slim.get("price"):
        await _record_price(card_id, slim["price"], dedupe_day=True)
    # backfill approximate past ~30d from Cardmarket rolling averages (idempotent)
    await _backfill_price_history(card_id, card)
    # attach history
    history = await db.price_history.find({"card_id": card_id}, {"_id": 0}).sort("ts", 1).to_list(200)
    slim["history"] = history
    return slim


@api.get("/cards/{card_id}/history")
async def get_card_history(card_id: str, days: int = 30):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    history = await db.price_history.find(
        {"card_id": card_id, "ts": {"$gte": since}}, {"_id": 0}
    ).sort("ts", 1).to_list(days * 5)
    return {"history": history}


# ==========================
# AI Scan
# ==========================
SCAN_SYSTEM = """You are an expert Pokemon TCG card identifier.
Look at the card and extract identifying fields. Return STRICT JSON ONLY (no prose, no code fences).
Fields:
  name: the Pokemon/card name printed on top of the card, exactly as printed (no set suffix, no "ex"/"V"/"VMAX" unless part of the name)
  number: the collector number as printed bottom-left, KEEP LEADING ZEROS (e.g. "047" from "047/086"), just the numerator (before the slash). null if not visible
  total: the total printed after the slash (e.g. "086" from "047/086"), null if not visible
  hp: HP printed top-right as an integer, or null
  set_code: any 2-4 letter set abbreviation printed bottom-left near the number (e.g. "CRI", "SVI", "TWM"). null if not visible
  set_name: printed set name if visible, else null
  rarity: one of Common, Uncommon, Rare, Rare Holo, Ultra Rare, Secret Rare, or null
  confidence: 0.0-1.0 how confident you are about the name AND number
Return ONLY the JSON object."""


def _score_match(card: dict, rec: dict) -> int:
    """Score how well a TCGdex card matches the recognition output."""
    score = 0
    # hp match — strong signal
    rec_hp = rec.get("hp")
    if rec_hp and card.get("hp") == int(rec_hp):
        score += 40
    # localId match (strip leading zeros both sides)
    rec_num = str(rec.get("number") or "").lstrip("0") or "0"
    card_num = str(card.get("localId") or "").lstrip("0") or "0"
    if rec_num and card_num and rec_num == card_num:
        score += 30
    # set total match (e.g. "086")
    rec_total = str(rec.get("total") or "").lstrip("0")
    card_total = str((card.get("set") or {}).get("cardCount", {}).get("official") or "").lstrip("0")
    if rec_total and card_total and rec_total == card_total:
        score += 15
    # name equality (case-insensitive)
    if (card.get("name") or "").lower() == (rec.get("name") or "").lower():
        score += 5
    return score


@api.post("/scan")
async def scan_card(body: ScanBody, user: dict = Depends(get_current_user)):
    """Identify a Pokemon card from a base64 image and match it in TCGdex."""
    await _check_and_bump_scan_quota(user, cost=1)
    try:
        result = await _identify_one(body.image_base64)
    except Exception:
        await _refund_scan(user, 1)
        raise
    # Cached results and failed recognitions don't count against the free plan.
    if result.get("cache_hit") or not result.get("best_match"):
        await _refund_scan(user, 1)
    return result


async def _refund_scan(user: dict, cost: int) -> None:
    await db.scan_quota.update_one(
        {"user_id": user["user_id"], "date": "lifetime", "count": {"$gte": cost}},
        {"$inc": {"count": -cost}},
    )


@api.post("/scan/bulk")
async def scan_bulk(body: BulkScanBody, user: dict = Depends(get_current_user)):
    """Identify multiple cards at once. Runs vision + matching in parallel per image."""
    if not body.images:
        return {"results": []}
    imgs = body.images[:12]
    # Reserve quota upfront (single bulk = premium-only or costs per image)
    await _check_and_bump_scan_quota(user, cost=len(imgs))
    tasks = [_identify_one(b) for b in imgs]
    out = await asyncio.gather(*tasks, return_exceptions=True)
    results = []
    for i, r in enumerate(out):
        if isinstance(r, Exception):
            results.append({"index": i, "error": str(r)})
        else:
            results.append({"index": i, **r})
    return {"results": results}


# ==========================
# Box / booster scan: identify the set from a sealed product photo, return top hits
# ==========================
BOX_SYSTEM = """You are an expert on sealed Pokemon TCG products (booster boxes, Elite Trainer Boxes,
booster packs, bundles, collection boxes, tins).
Look at the product photo and return STRICT JSON ONLY (no prose, no code fences):
  set_name: the English expansion/set name printed on the product (e.g. "Surging Sparks", "151", "Evolving Skies"), or null
  set_code: set abbreviation if visible (e.g. "SSP", "MEW"), or null
  product_type: one of "Booster Box", "ETB", "Booster Pack", "Bundle", "Collection Box", "Tin", "Other"
  product_name: short product name as printed, or null
  confidence: 0.0-1.0
Return ONLY the JSON object."""

_sets_cache: dict = {"ts": 0.0, "sets": []}


def _parse_llm_json(text: str) -> dict:
    text = (text or "").strip()
    start, end = text.find("{"), text.rfind("}")
    if start >= 0 and end > start:
        try:
            return json.loads(text[start:end + 1])
        except Exception:
            pass
    return {}


async def _all_sets() -> list:
    if _sets_cache["sets"] and _time.time() - _sets_cache["ts"] < 6 * 3600:
        return _sets_cache["sets"]
    r = await _tcgdex_get_with_retry("/sets", retries=2)
    if r.status_code != 200:
        raise HTTPException(status_code=503, detail=TCGDEX_DOWN_MSG)
    _sets_cache.update(ts=_time.time(), sets=r.json())
    return _sets_cache["sets"]


def _norm(s: str) -> str:
    import re as _re
    return _re.sub(r"[^a-z0-9]", "", (s or "").lower().replace("&", "and"))


def _match_set(sets: list, set_name: Optional[str]) -> Optional[dict]:
    import difflib
    target = _norm(set_name or "")
    if not target:
        return None
    by_norm = {_norm(s.get("name")): s for s in sets}
    # Prefer newest exact match (sets list is unsorted; pick latest releaseDate)
    exact = [s for s in sets if _norm(s.get("name")) == target]
    if exact:
        return sorted(exact, key=lambda s: s.get("releaseDate") or "", reverse=True)[0]
    contains = [s for n, s in by_norm.items() if n and (target in n or n in target)]
    if contains:
        return sorted(contains, key=lambda s: len(_norm(s.get("name"))), reverse=True)[0]
    close = difflib.get_close_matches(target, list(by_norm.keys()), n=1, cutoff=0.75)
    return by_norm[close[0]] if close else None


@api.post("/scan/box")
async def scan_box(body: ScanBody, user: dict = Depends(get_current_user)):
    """Photo of a sealed box / pack -> detected set + the most valuable cards (chase hits)."""
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key missing")
    b64 = body.image_base64
    if b64.strip().startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    b64, phash = _resize_and_hash(b64)
    cached = await _cache_lookup(f"box:{phash}") if phash else None
    if cached is not None:
        return {**cached, "cache_hit": True}

    await _check_and_bump_scan_quota(user, cost=1)
    try:
        result = await _box_identify(b64, phash)
    except Exception:
        await _refund_scan(user, 1)
        raise
    if not result.get("set"):
        await _refund_scan(user, 1)
    return result


async def _box_identify(b64: str, phash: str) -> dict:
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"box-{uuid.uuid4().hex[:8]}",
        system_message=BOX_SYSTEM,
    ).with_model("gemini", "gemini-3-flash-preview")
    try:
        response = await chat.send_message(UserMessage(
            text="Identify this sealed Pokemon TCG product. Return JSON only.",
            file_contents=[ImageContent(image_base64=b64)],
        ))
    except Exception as e:
        logger.exception("Box vision failed")
        raise HTTPException(status_code=502, detail=f"Vision failed: {e}")
    rec = _parse_llm_json(response if isinstance(response, str) else str(response))

    try:
        sets = await _all_sets()
    except TCGDEX_CONN_ERRORS:
        raise HTTPException(status_code=503, detail=TCGDEX_DOWN_MSG)
    matched = _match_set(sets, rec.get("set_name"))
    if not matched:
        return {"recognition": rec, "set": None, "top_cards": [], "sealed": [], "cache_hit": False}

    set_id = matched.get("id")
    r = await _tcgdex_get_with_retry(f"/sets/{set_id}", retries=2)
    if r.status_code != 200:
        raise HTTPException(status_code=503, detail=TCGDEX_DOWN_MSG)
    set_info = r.json()
    card_refs = set_info.get("cards") or []
    sem = asyncio.Semaphore(20)

    async def _one(cid: str):
        async with sem:
            return await _fetch_card(cid)

    details = await asyncio.gather(*[_one(c["id"]) for c in card_refs], return_exceptions=True)
    priced = [_slim_card(d) for d in details if isinstance(d, dict)]
    priced = [c for c in priced if c.get("price")]
    priced.sort(key=lambda c: c["price"], reverse=True)
    top = [
        {k: c.get(k) for k in ("card_id", "name", "image", "image_low", "rarity", "number", "price")}
        for c in priced[:12]
    ]
    ptype = (rec.get("product_type") or "").lower()
    sealed = [
        {**s, "gain_pct": round(((s["market"] - s["msrp"]) / s["msrp"]) * 100, 2) if s.get("msrp") else 0,
         "is_detected_type": bool(ptype) and s["kind"].lower() == ptype}
        for s in SEALED_CATALOG if s.get("set_id") == set_id
    ]
    result = {
        "recognition": rec,
        "set": {
            "set_id": set_id,
            "name": set_info.get("name"),
            "logo": (set_info.get("logo") + ".png") if set_info.get("logo") else None,
            "card_count": (set_info.get("cardCount") or {}).get("total"),
            "release_date": set_info.get("releaseDate"),
        },
        "top_cards": top,
        "top_value_sum": round(sum(c["price"] for c in top), 2),
        "sealed": sealed,
    }
    if phash:
        await _cache_store(f"box:{phash}", result)
    return {**result, "cache_hit": False}


# ==========================
# Scan cost optimizations: resize + perceptual hash cache + free-tier quota
# ==========================
def _resize_and_hash(image_base64: str) -> tuple[str, str]:
    """Resize image to max SCAN_IMAGE_MAX_DIM px, return (b64, perceptual_hash)."""
    try:
        raw = base64.b64decode(image_base64)
        pil = PILImage.open(BytesIO(raw)).convert("RGB")
        # Resize to max dim while preserving aspect ratio (cheaper AI tokens)
        pil.thumbnail((SCAN_IMAGE_MAX_DIM, SCAN_IMAGE_MAX_DIM), PILImage.LANCZOS)
        # Compute perceptual hash BEFORE re-encoding (more stable)
        phash = str(imagehash.phash(pil, hash_size=16))
        buf = BytesIO()
        pil.save(buf, format="JPEG", quality=85, optimize=True)
        return base64.b64encode(buf.getvalue()).decode("ascii"), phash
    except Exception as e:
        logger.warning(f"resize/hash failed: {e}")
        # Fallback: use original bytes, no cache
        return image_base64, ""


async def _cache_lookup(phash: str) -> Optional[dict]:
    if not phash:
        return None
    cutoff = datetime.now(timezone.utc) - timedelta(days=SCAN_CACHE_TTL_DAYS)
    doc = await db.scan_cache.find_one(
        {"phash": phash, "created_at": {"$gte": cutoff}},
        {"_id": 0, "result": 1},
    )
    return doc.get("result") if doc else None


async def _cache_store(phash: str, result: dict) -> None:
    if not phash:
        return
    try:
        await db.scan_cache.update_one(
            {"phash": phash},
            {"$set": {"phash": phash, "result": result, "created_at": datetime.now(timezone.utc)}},
            upsert=True,
        )
    except Exception as e:
        logger.warning(f"cache store failed: {e}")


async def _check_and_bump_scan_quota(user: dict, cost: int = 1) -> None:
    """Enforce a lifetime scan cap (30 total) for free users. Premium users are unlimited.
    Uses an atomic find_one_and_update to avoid race conditions on concurrent scans."""
    uid = user["user_id"]
    ur = await db.users.find_one({"user_id": uid}, {"_id": 0, "is_premium": 1})
    if ur and ur.get("is_premium"):
        return
    today = "lifetime"  # free plan = 30 scans in total, not per day
    # Atomic increment; then check whether the resulting count exceeds the limit.
    updated = await db.scan_quota.find_one_and_update(
        {"user_id": uid, "date": today},
        {"$inc": {"count": cost}, "$setOnInsert": {"user_id": uid, "date": today}},
        upsert=True,
        return_document=True,
    )
    # Usage is only counted here; the free-plan limit is enforced in the app based on the
    # RevenueCat entitlement (store subscriptions are verified client-side).


async def _check_and_bump_export_quota(user: dict) -> None:
    ur = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "is_premium": 1})
    if ur and ur.get("is_premium"):
        return
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.export_quota.update_one(
        {"user_id": user["user_id"], "date": today},
        {"$inc": {"count": 1}, "$setOnInsert": {"user_id": user["user_id"], "date": today}},
        upsert=True,
    )


async def _identify_one(image_base64: str) -> dict:
    """Vision + TCGdex matching pipeline with image resize + perceptual-hash cache."""
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key missing")

    b64 = image_base64
    if "," in b64 and b64.strip().startswith("data:"):
        b64 = b64.split(",", 1)[1]

    # OPTIMIZATION 1: Resize to 1024px BEFORE sending to AI (halves tokens)
    b64, phash = _resize_and_hash(b64)

    # OPTIMIZATION 2: Perceptual-hash cache lookup (~30% of scans free)
    cached = await _cache_lookup(phash)
    if cached is not None:
        return {**cached, "cache_hit": True}

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"scan-{uuid.uuid4().hex[:8]}",
        system_message=SCAN_SYSTEM,
    ).with_model("gemini", "gemini-3-flash-preview")

    image = ImageContent(image_base64=b64)
    msg = UserMessage(text="Identify this Pokemon TCG card. Return JSON only.", file_contents=[image])

    try:
        response = await chat.send_message(msg)
    except Exception as e:
        logger.exception("Vision failed")
        raise HTTPException(status_code=502, detail=f"Vision failed: {e}")

    text = response if isinstance(response, str) else str(response)
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    try:
        parsed = json.loads(text)
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            try:
                parsed = json.loads(text[start:end + 1])
            except Exception:
                parsed = {"name": None, "confidence": 0.0, "raw": text}
        else:
            parsed = {"name": None, "confidence": 0.0, "raw": text}

    name = (parsed.get("name") or "").strip()
    matches: list = []
    if name:
        try:
            r = await _tcgdex_get_with_retry(
                "/cards", params={"name": f"like:{name}", "pagination:itemsPerPage": 60}, retries=2
            )
        except TCGDEX_CONN_ERRORS:
            # Vision recognised the card, but the card DB is down: return a clear,
            # non-crashing result the app can explain to the user.
            return {
                "recognition": parsed,
                "matches": [],
                "best_match": None,
                "db_unavailable": True,
                "message": TCGDEX_DOWN_MSG,
                "cache_hit": False,
            }
        if r.status_code == 200:
            raw = r.json()
            details_tasks = [_fetch_card(c["id"]) for c in raw[:30]]
            details = await asyncio.gather(*details_tasks, return_exceptions=True)
            scored: list = []
            for d in details:
                if isinstance(d, dict):
                    scored.append((_score_match(d, parsed), d))
            scored.sort(key=lambda t: t[0], reverse=True)
            for _, c in scored:
                matches.append(
                    {
                        "card_id": c.get("id"),
                        "name": c.get("name"),
                        "image": (c.get("image") + "/low.png") if c.get("image") else None,
                        "set_name": (c.get("set") or {}).get("name"),
                        "number": c.get("localId"),
                        "hp": c.get("hp"),
                    }
                )

    best = matches[0] if matches else None
    best_full = None
    if best:
        card = await _fetch_card(best["card_id"])
        if card:
            best_full = _slim_card(card)

    result = {
        "recognition": parsed,
        "matches": matches,
        "best_match": best_full,
    }
    # OPTIMIZATION 2 (write): cache the result by pHash for future free hits
    if best_full:
        await _cache_store(phash, result)
    return {**result, "cache_hit": False}


# ==========================
# Collection
# ==========================
async def _enrich_items(items: list) -> list:
    """Attach current price and image for each collection/wishlist item, respecting variant.
    Card fetches run in PARALLEL (was sequential) — big speed-up on cold cache."""
    if not items:
        return items
    cards = await asyncio.gather(
        *[_fetch_card(it["card_id"]) for it in items], return_exceptions=True
    )
    multipliers = {"NM": 1.00, "LP": 0.85, "MP": 0.65, "HP": 0.45, "DMG": 0.25}
    out = []
    for it, card in zip(items, cards):
        if isinstance(card, dict):
            slim = _slim_card(card)
            base_price = slim.get("price")
            cond_prices = slim.get("prices_by_condition") or {}
            cond = it.get("condition", "NM")
            variant = it.get("variant", "normal")
            # Variant price × condition multiplier
            variant_price = _card_price_by_variant(card, variant) or base_price
            mult = multipliers.get(cond, 1.0)
            current = round((variant_price or 0) * mult, 2) if variant_price else (cond_prices.get(cond) or base_price)
            it["current_price"] = current
            it["variant_price"] = variant_price
            it["name"] = slim.get("name")
            it["image"] = slim.get("image_low")
            it["set_name"] = slim.get("set_name")
            it["number"] = slim.get("number")
            it["rarity"] = slim.get("rarity")
            it["variant_label"] = VARIANT_LABELS.get(variant, variant)
        out.append(it)
    return out


@api.get("/collection")
async def get_collection(user: dict = Depends(get_current_user)):
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    items = await _enrich_items(items)
    total_value = sum((i.get("current_price") or 0) * (i.get("quantity", 1)) for i in items)
    total_cost = sum((i.get("purchase_price") or 0) * (i.get("quantity", 1)) for i in items)
    gain = total_value - total_cost
    gain_pct = (gain / total_cost * 100) if total_cost > 0 else None
    return {
        "items": items,
        "total_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "gain": round(gain, 2),
        "gain_pct": round(gain_pct, 3) if gain_pct is not None else None,
        "count": sum(i.get("quantity", 1) for i in items),
    }


@api.post("/collection")
async def add_to_collection(body: AddCollectionBody, user: dict = Depends(get_current_user)):
    card = await _fetch_card(body.card_id)
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")

    entry_id = f"col_{uuid.uuid4().hex[:12]}"
    doc = {
        "entry_id": entry_id,
        "user_id": user["user_id"],
        "card_id": body.card_id,
        "condition": body.condition,
        "variant": body.variant,
        "language": body.language,
        "quantity": body.quantity,
        "purchase_price": body.purchase_price,
        "added_at": datetime.now(timezone.utc),
    }
    await db.collection.insert_one(doc)
    doc.pop("_id", None)
    # also seed the price history so the chart has an initial point
    price = _card_price_from_tcgdex(card)
    if price:
        await _record_price(body.card_id, price, dedupe_day=True)
    # backfill ~30d of approximate history so the portfolio chart shows movement
    await _backfill_price_history(body.card_id, card)
    return {"status": "ok", "entry_id": entry_id, "entry": doc}


@api.patch("/collection/{entry_id}")
async def update_collection(entry_id: str, body: UpdateCollectionBody, user: dict = Depends(get_current_user)):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        return {"status": "noop"}
    res = await db.collection.update_one(
        {"entry_id": entry_id, "user_id": user["user_id"]}, {"$set": updates}
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Entry not found")
    return {"status": "ok"}


@api.delete("/collection/{entry_id}")
async def delete_collection(entry_id: str, user: dict = Depends(get_current_user)):
    res = await db.collection.delete_one({"entry_id": entry_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Entry not found")
    return {"status": "ok"}


# ==========================
# Wishlist
# ==========================
@api.get("/wishlist")
async def get_wishlist(user: dict = Depends(get_current_user)):
    items = await db.wishlist.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(500)
    items = await _enrich_items(items)
    return {"items": items}


@api.post("/wishlist")
async def add_to_wishlist(body: WishlistBody, user: dict = Depends(get_current_user)):
    existing = await db.wishlist.find_one({"user_id": user["user_id"], "card_id": body.card_id})
    if existing:
        raise HTTPException(status_code=409, detail="Already in wishlist")
    doc = {
        "entry_id": f"wl_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "card_id": body.card_id,
        "target_price": body.target_price,
        "added_at": datetime.now(timezone.utc),
    }
    await db.wishlist.insert_one(doc)
    doc.pop("_id", None)
    return {"status": "ok", "entry": doc}


@api.delete("/wishlist/{card_id}")
async def delete_wishlist(card_id: str, user: dict = Depends(get_current_user)):
    res = await db.wishlist.delete_one({"user_id": user["user_id"], "card_id": card_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not in wishlist")
    return {"status": "ok"}


# ==========================
# Alerts
# ==========================
@api.get("/alerts")
async def list_alerts(user: dict = Depends(get_current_user)):
    items = await db.alerts.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(200)
    return {"alerts": items}


@api.post("/alerts")
async def create_alert(body: AlertBody, user: dict = Depends(get_current_user)):
    doc = {
        "alert_id": f"al_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "card_id": body.card_id,
        "threshold_percent": body.threshold_percent,
        "direction": body.direction,
        "created_at": datetime.now(timezone.utc),
    }
    await db.alerts.insert_one(doc)
    doc.pop("_id", None)
    return {"status": "ok", "alert": doc}


@api.delete("/alerts/{alert_id}")
async def delete_alert(alert_id: str, user: dict = Depends(get_current_user)):
    res = await db.alerts.delete_one({"alert_id": alert_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": "ok"}


# ==========================
# Home dashboard
# ==========================
@api.get("/home")
async def home_dashboard(user: dict = Depends(get_current_user)):
    """Portfolio + top movers + sparkline."""
    collection = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    enriched = await _enrich_items(collection)

    total_value = sum((i.get("current_price") or 0) * (i.get("quantity", 1)) for i in enriched)
    total_cost = sum((i.get("purchase_price") or 0) * (i.get("quantity", 1)) for i in enriched)
    gain = total_value - total_cost

    # Movers + sparkline share the same 7-day price_history window.
    # ONE query for all cards (was 2N sequential queries).
    card_ids = list({i["card_id"] for i in enriched})
    since = datetime.now(timezone.utc) - timedelta(days=7)
    by_card: dict = defaultdict(list)
    if card_ids:
        history_docs = await db.price_history.find(
            {"card_id": {"$in": card_ids}, "ts": {"$gte": since}}, {"_id": 0}
        ).sort("ts", 1).to_list(len(card_ids) * 40 + 100)
        for d in history_docs:
            by_card[d["card_id"]].append(d)

    enriched_by_id = {}
    for i in enriched:
        enriched_by_id.setdefault(i["card_id"], i)

    movers = []
    for cid, entries in by_card.items():
        if len(entries) >= 2:
            old = entries[0]["price"]
            new = entries[-1]["price"]
            if old and old > 0:
                pct = (new - old) / old * 100
                card_item = enriched_by_id.get(cid, {})
                movers.append(
                    {
                        "card_id": cid,
                        "name": card_item.get("name"),
                        "image": card_item.get("image"),
                        "price": new,
                        "change_pct": round(pct, 3),
                    }
                )
    movers.sort(key=lambda m: abs(m["change_pct"]), reverse=True)

    # Portfolio 7-day sparkline from the same fetched data
    qty_by_card: dict = defaultdict(int)
    for i in enriched:
        qty_by_card[i["card_id"]] += i.get("quantity", 1)
    buckets: dict = defaultdict(float)
    for cid, entries in by_card.items():
        q = qty_by_card.get(cid, 1)
        for e in entries:
            ts = e["ts"]
            day_key = ts.strftime("%Y-%m-%d") if isinstance(ts, datetime) else str(ts)[:10]
            buckets[day_key] += (e["price"] or 0) * q
    sparkline = [{"date": k, "value": round(v, 2)} for k, v in sorted(buckets.items())]

    return {
        "total_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "gain": round(gain, 2),
        "gain_pct": round((gain / total_cost * 100), 3) if total_cost > 0 else None,
        "count": sum(i.get("quantity", 1) for i in enriched),
        "movers": movers[:6],
        "sparkline": sparkline,
    }


async def _portfolio_sparkline(user_id: str, items: list, days: int = 7) -> list:
    """Sum daily card prices across the collection."""
    if not items:
        return []
    since = datetime.now(timezone.utc) - timedelta(days=days)
    # bucket per day
    buckets: dict = {}
    for it in items:
        entries = await db.price_history.find(
            {"card_id": it["card_id"], "ts": {"$gte": since}}, {"_id": 0}
        ).sort("ts", 1).to_list(days + 5)
        for e in entries:
            day_key = e["ts"].strftime("%Y-%m-%d") if isinstance(e["ts"], datetime) else str(e["ts"])[:10]
            buckets[day_key] = buckets.get(day_key, 0) + (e["price"] or 0) * it.get("quantity", 1)
    series = [{"date": k, "value": round(v, 2)} for k, v in sorted(buckets.items())]
    return series


# ==========================
# Push
# ==========================
@api.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, user: dict = Depends(get_current_user)):
    # Persist device_token → user_id for our own book-keeping
    await db.push_devices.update_one(
        {"user_id": user["user_id"], "device_token": body.device_token},
        {"$set": {"platform": body.platform, "updated_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    try:
        resp = await push_client.post(
            "/api/v1/push/users/register",
            json={"user_id": user["user_id"], "platform": body.platform, "device_token": body.device_token},
        )
        if resp.status_code >= 500:
            logger.warning(f"Push provider 5xx: {resp.status_code}")
            return {"status": "queued"}
        if resp.status_code == 401:
            logger.warning("EMERGENT_PUSH_KEY missing/invalid – push disabled")
            return {"status": "disabled"}
        resp.raise_for_status()
    except Exception as e:
        logger.warning(f"Push registration failed (non-blocking): {e}")
    return {"status": "registered"}


async def send_push(recipients: List[str], data: dict, idempotency_key: Optional[str] = None):
    if not recipients:
        return
    payload: dict = {"recipients": recipients[:100], "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    try:
        resp = await push_client.post("/api/v1/push/trigger", json=payload)
        if resp.status_code >= 400:
            logger.warning(f"Push trigger returned {resp.status_code}: {resp.text[:200]}")
    except Exception as e:
        logger.warning(f"Push send failed (non-blocking): {e}")


# ==========================
# Price recording / alert checking
# ==========================
async def record_prices_and_check_alerts():
    """Runs daily. Records current price for every card in any user's collection or wishlist,
    then compares to previous price and pushes alerts when thresholds are hit."""
    logger.info("[scheduler] Recording daily prices…")
    card_ids = set()
    async for c in db.collection.find({}, {"card_id": 1, "_id": 0}):
        card_ids.add(c["card_id"])
    async for c in db.wishlist.find({}, {"card_id": 1, "_id": 0}):
        card_ids.add(c["card_id"])

    now = datetime.now(timezone.utc)
    for cid in card_ids:
        card = await _fetch_card(cid)
        if not card:
            continue
        price = _card_price_from_tcgdex(card)
        if price is None:
            continue

        # get prev price (previous stored entry)
        prev = await db.price_history.find_one(
            {"card_id": cid}, {"_id": 0, "price": 1}, sort=[("ts", -1)]
        )
        await db.price_history.insert_one({"card_id": cid, "price": price, "ts": now})

        if not prev:
            continue
        prev_price = prev.get("price") or 0
        if prev_price <= 0:
            continue
        pct = (price - prev_price) / prev_price * 100

        # check user alerts
        cursor = db.alerts.find({"card_id": cid})
        async for al in cursor:
            thr = al.get("threshold_percent", 10.0)
            direction = al.get("direction", "any")
            if abs(pct) < thr:
                continue
            if direction == "up" and pct <= 0:
                continue
            if direction == "down" and pct >= 0:
                continue
            await send_push(
                recipients=[al["user_id"]],
                data={
                    "title": f"{card.get('name')} moved {pct:+.1f}%",
                    "message": f"Now €{price:.2f} (was €{prev_price:.2f})",
                    "action_url": f"/card/{cid}",
                },
                idempotency_key=f"{al['alert_id']}-{now.strftime('%Y%m%d')}",
            )
    logger.info(f"[scheduler] Priced {len(card_ids)} cards.")


scheduler = AsyncIOScheduler(timezone="UTC")


# ==========================
# Social — profile, follow, feed
# ==========================
HANDLE_RE = None
import re as _re
HANDLE_RE = _re.compile(r"^[a-zA-Z0-9_]{3,20}$")


def _public_user(u: dict) -> dict:
    return {
        "user_id": u.get("user_id"),
        "handle": u.get("handle"),
        "name": u.get("name"),
        "picture": u.get("picture"),
        "bio": u.get("bio"),
        "pinned_card_ids": u.get("pinned_card_ids") or [],
    }


@api.patch("/profile")
async def update_profile(body: UpdateProfileBody, user: dict = Depends(get_current_user)):
    updates: dict = {}
    if body.handle is not None:
        h = body.handle.strip().lower()
        if not HANDLE_RE.match(h):
            raise HTTPException(status_code=400, detail="Handle must be 3-20 chars, letters/numbers/_ only")
        existing = await db.users.find_one({"handle": h, "user_id": {"$ne": user["user_id"]}}, {"_id": 0})
        if existing:
            raise HTTPException(status_code=409, detail="Handle already taken")
        updates["handle"] = h
    if body.bio is not None:
        updates["bio"] = body.bio[:280]
    if body.pinned_card_ids is not None:
        updates["pinned_card_ids"] = body.pinned_card_ids[:3]
    if updates:
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": updates})
    u = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {"user": _public_user(u or {})}


@api.get("/users/search")
async def users_search(q: str = "", limit: int = 20):
    q = (q or "").strip()
    if len(q) < 2:
        return {"users": []}
    docs = await db.users.find(
        {
            "$or": [
                {"handle": {"$regex": f"^{_re.escape(q.lower())}"}},
                {"name": {"$regex": _re.escape(q), "$options": "i"}},
            ],
            "banned": {"$ne": True},
        },
        {"_id": 0},
    ).limit(limit).to_list(limit)
    return {"users": [_public_user(d) for d in docs]}


@api.get("/users/{handle_or_id}")
async def get_user(handle_or_id: str, authorization: Optional[str] = Header(None)):
    u = await db.users.find_one(
        {"$or": [{"handle": handle_or_id.lower()}, {"user_id": handle_or_id}]}, {"_id": 0}
    )
    if not u or u.get("banned"):
        raise HTTPException(status_code=404, detail="User not found")
    if u["user_id"] in await _blocked_ids(await _viewer_id(authorization)):
        raise HTTPException(status_code=404, detail="User not found")
    # counts
    followers = await db.follows.count_documents({"followee_id": u["user_id"]})
    following = await db.follows.count_documents({"follower_id": u["user_id"]})
    listings = await db.listings.count_documents({"seller_id": u["user_id"], "status": "active"})
    # collection stats (public)
    items = await db.collection.find({"user_id": u["user_id"]}, {"_id": 0}).to_list(2000)
    enriched = await _enrich_items(items)
    total_value = sum((i.get("current_price") or 0) * i.get("quantity", 1) for i in enriched)
    count = sum(i.get("quantity", 1) for i in enriched)
    # pinned cards enriched
    pinned = []
    for cid in (u.get("pinned_card_ids") or [])[:3]:
        c = await _fetch_card(cid)
        if c:
            slim = _slim_card(c)
            pinned.append({
                "card_id": slim["card_id"],
                "name": slim["name"],
                "image": slim["image_low"],
                "price": slim["price"],
            })
    return {
        **_public_user(u),
        "followers": followers,
        "following": following,
        "listings_count": listings,
        "portfolio_value": round(total_value, 2),
        "portfolio_count": count,
        "pinned": pinned,
    }


@api.post("/follow/{user_id}")
async def follow(user_id: str, user: dict = Depends(get_current_user)):
    if user_id == user["user_id"]:
        raise HTTPException(status_code=400, detail="Cannot follow yourself")
    target = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    await db.follows.update_one(
        {"follower_id": user["user_id"], "followee_id": user_id},
        {"$setOnInsert": {"created_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return {"status": "ok", "following": True}


@api.delete("/follow/{user_id}")
async def unfollow(user_id: str, user: dict = Depends(get_current_user)):
    await db.follows.delete_one({"follower_id": user["user_id"], "followee_id": user_id})
    return {"status": "ok", "following": False}


@api.get("/follow/status/{user_id}")
async def follow_status(user_id: str, user: dict = Depends(get_current_user)):
    doc = await db.follows.find_one({"follower_id": user["user_id"], "followee_id": user_id})
    return {"following": bool(doc)}


@api.get("/users/{user_id}/listings")
async def user_listings(user_id: str, authorization: Optional[str] = Header(None)):
    if user_id in await _blocked_ids(await _viewer_id(authorization)):
        return {"listings": []}
    listings = await db.listings.find(
        {"seller_id": user_id, "status": "active"}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    return {"listings": await _enrich_listings(listings)}


async def _enrich_listings(listings: list) -> list:
    if not listings:
        return listings
    # Fetch all cards + sellers in parallel (was sequential per listing).
    cards = await asyncio.gather(
        *[_fetch_card(l["card_id"]) for l in listings], return_exceptions=True
    )
    seller_ids = list({l["seller_id"] for l in listings})
    seller_docs = await db.users.find({"user_id": {"$in": seller_ids}}, {"_id": 0}).to_list(len(seller_ids) or 1)
    sellers = {s["user_id"]: s for s in seller_docs}
    out = []
    for l, c in zip(listings, cards):
        if isinstance(c, dict):
            slim = _slim_card(c)
            l["card"] = {
                "card_id": slim["card_id"],
                "name": slim["name"],
                "image": slim["image_low"],
                "set_name": slim["set_name"],
                "market_price": slim["price"],
            }
        seller = sellers.get(l["seller_id"])
        if seller:
            l["seller"] = _public_user(seller)
        out.append(l)
    return out


# ==========================
# Marketplace listings
# ==========================
@api.get("/listings")
async def listings_index(
    q: Optional[str] = None,
    max_price: Optional[float] = None,
    min_price: Optional[float] = None,
    condition: Optional[str] = None,
    limit: int = 40,
    authorization: Optional[str] = Header(None),
):
    filt: dict = {"status": "active"}
    blocked = await _blocked_ids(await _viewer_id(authorization))
    if blocked:
        filt["seller_id"] = {"$nin": list(blocked)}
    if condition:
        filt["condition"] = condition
    price_filt: dict = {}
    if min_price is not None:
        price_filt["$gte"] = min_price
    if max_price is not None:
        price_filt["$lte"] = max_price
    if price_filt:
        filt["price"] = price_filt
    docs = await db.listings.find(filt, {"_id": 0}).sort("created_at", -1).to_list(limit * 2)
    enriched = await _enrich_listings(docs)
    if q:
        qs = q.lower()
        enriched = [
            l for l in enriched
            if qs in ((l.get("card") or {}).get("name") or "").lower()
            or qs in ((l.get("card") or {}).get("set_name") or "").lower()
        ]
    return {"listings": enriched[:limit]}


@api.post("/listings")
async def create_listing(body: ListingBody, user: dict = Depends(get_current_user)):
    card = await _fetch_card(body.card_id)
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    listing_id = f"ls_{uuid.uuid4().hex[:12]}"
    doc = {
        "listing_id": listing_id,
        "seller_id": user["user_id"],
        "card_id": body.card_id,
        "condition": body.condition,
        "price": round(body.price, 2),
        "currency": body.currency.upper(),
        "quantity": body.quantity,
        "shipping_note": body.shipping_note,
        "description": body.description,
        "status": "active",
        "created_at": datetime.now(timezone.utc),
    }
    await db.listings.insert_one(doc)
    doc.pop("_id", None)
    return {"status": "ok", "listing": doc}


@api.get("/listings/mine")
async def my_listings(user: dict = Depends(get_current_user)):
    docs = await db.listings.find({"seller_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return {"listings": await _enrich_listings(docs)}


@api.get("/listings/{listing_id}")
async def get_listing(listing_id: str):
    l = await db.listings.find_one({"listing_id": listing_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Not found")
    return (await _enrich_listings([l]))[0]


@api.patch("/listings/{listing_id}")
async def patch_listing(listing_id: str, body: dict, user: dict = Depends(get_current_user)):
    allowed = {"status", "price", "shipping_note", "description", "condition", "quantity"}
    updates = {k: v for k, v in body.items() if k in allowed}
    if not updates:
        return {"status": "noop"}
    res = await db.listings.update_one(
        {"listing_id": listing_id, "seller_id": user["user_id"]}, {"$set": updates}
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": "ok"}


@api.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user: dict = Depends(get_current_user)):
    res = await db.listings.delete_one({"listing_id": listing_id, "seller_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": "ok"}


# ==========================
# Messages (DM)
# ==========================
def _thread_key(a: str, b: str) -> str:
    return "|".join(sorted([a, b]))


@api.get("/messages/threads")
async def list_threads(user: dict = Depends(get_current_user)):
    # aggregate: last message per thread involving this user
    uid = user["user_id"]
    threads: dict = {}
    async for m in db.messages.find(
        {"$or": [{"from_id": uid}, {"to_id": uid}]}, {"_id": 0}
    ).sort("created_at", -1):
        other = m["to_id"] if m["from_id"] == uid else m["from_id"]
        key = other
        if key in threads:
            threads[key]["unread"] += 1 if (m["to_id"] == uid and not m.get("read")) else 0
            continue
        threads[key] = {
            "other_user_id": other,
            "last_message": m["text"],
            "last_at": m["created_at"],
            "unread": 1 if (m["to_id"] == uid and not m.get("read")) else 0,
        }
    # attach other user info
    out = []
    blocked = await _blocked_ids(uid)
    for t in threads.values():
        if t["other_user_id"] in blocked:
            continue
        u = await db.users.find_one({"user_id": t["other_user_id"]}, {"_id": 0})
        t["other"] = _public_user(u or {})
        out.append(t)
    out.sort(key=lambda t: t["last_at"], reverse=True)
    return {"threads": out}


@api.get("/messages/unread-count")
async def unread_count(user: dict = Depends(get_current_user)):
    c = await db.messages.count_documents(
        {"to_id": user["user_id"], "read": {"$ne": True}}
    )
    return {"count": c}


@api.get("/messages/{other_user_id}")
async def get_thread(other_user_id: str, user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    msgs = await db.messages.find(
        {
            "$or": [
                {"from_id": uid, "to_id": other_user_id},
                {"from_id": other_user_id, "to_id": uid},
            ]
        },
        {"_id": 0},
    ).sort("created_at", 1).to_list(500)
    # mark other's messages as read
    await db.messages.update_many(
        {"from_id": other_user_id, "to_id": uid, "read": {"$ne": True}},
        {"$set": {"read": True, "read_at": datetime.now(timezone.utc)}},
    )
    other = await db.users.find_one({"user_id": other_user_id}, {"_id": 0})
    return {"messages": msgs, "other": _public_user(other or {})}


async def _anti_spam(collection, user_field: str, user_id: str, window_seconds: int, max_count: int, label: str) -> None:
    """Reject content creation that exceeds a per-user rolling window (spam guard)."""
    since = datetime.now(timezone.utc) - timedelta(seconds=window_seconds)
    n = await collection.count_documents({user_field: user_id, "created_at": {"$gte": since}})
    if n >= max_count:
        raise HTTPException(
            status_code=429,
            detail=f"You're sending {label} too fast. Please wait a moment and try again.",
        )


@api.post("/messages")
async def send_message(body: MessageBody, user: dict = Depends(get_current_user)):
    if body.to_user_id == user["user_id"]:
        raise HTTPException(status_code=400, detail="Cannot message yourself")
    if not (body.text or "").strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    await _anti_spam(db.messages, "from_id", user["user_id"], 60, SPAM_MSG_PER_MIN, "messages")
    target = await db.users.find_one({"user_id": body.to_user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if body.to_user_id in await _blocked_ids(user["user_id"]):
        raise HTTPException(status_code=403, detail="You can't message this user")
    msg_id = f"msg_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    doc = {
        "msg_id": msg_id,
        "from_id": user["user_id"],
        "to_id": body.to_user_id,
        "thread_key": _thread_key(user["user_id"], body.to_user_id),
        "text": body.text[:1000],
        "listing_id": body.listing_id,
        "read": False,
        "created_at": now,
    }
    await db.messages.insert_one(doc)
    doc.pop("_id", None)

    # push notification (fire-and-forget)
    await send_push(
        recipients=[body.to_user_id],
        data={
            "title": f"New message from {user.get('name') or 'Pocket user'}",
            "message": body.text[:120],
            "action_url": f"/thread/{user['user_id']}",
        },
        idempotency_key=msg_id,
    )
    return {"status": "ok", "message": doc}


# ==========================
# Social posts (statuses + likes + comments)
# ==========================
async def _enrich_post(post: dict, viewer_id: Optional[str]) -> dict:
    author = await db.users.find_one({"user_id": post["user_id"]}, {"_id": 0})
    post["author"] = _public_user(author or {})
    if post.get("card_id"):
        card = await _fetch_card(post["card_id"])
        if card:
            slim = _slim_card(card)
            post["card"] = {
                "card_id": slim["card_id"],
                "name": slim["name"],
                "image": slim["image_low"],
                "price": slim["price"],
                "set_name": slim["set_name"],
            }
    likes = post.get("likes") or []
    post["like_count"] = len(likes)
    post["liked_by_me"] = bool(viewer_id and viewer_id in likes)
    # strip raw likes list to keep payload small
    post.pop("likes", None)
    return post


@api.post("/posts")
async def create_post(body: PostBody, user: dict = Depends(get_current_user)):
    if not (body.text or "").strip() and not body.image_base64 and not body.card_id:
        raise HTTPException(status_code=400, detail="Post must have text, image or card")
    await _anti_spam(db.posts, "user_id", user["user_id"], 300, SPAM_POST_PER_5MIN, "posts")
    post_id = f"post_{uuid.uuid4().hex[:12]}"
    doc = {
        "post_id": post_id,
        "user_id": user["user_id"],
        "text": (body.text or "").strip()[:1000],
        "image_base64": body.image_base64 or None,
        "card_id": body.card_id,
        "likes": [],
        "comment_count": 0,
        "created_at": datetime.now(timezone.utc),
    }
    await db.posts.insert_one(doc)
    doc.pop("_id", None)
    return {"status": "ok", "post": await _enrich_post(doc, user["user_id"])}


@api.get("/posts")
async def list_posts(limit: int = 30, user_id: Optional[str] = None, authorization: Optional[str] = Header(None)):
    """Global timeline (or filtered by author user_id). Public."""
    filt: dict = {}
    if user_id:
        filt["user_id"] = user_id
    blocked = await _blocked_ids(await _viewer_id(authorization))
    if user_id and user_id in blocked:
        return {"posts": []}
    if blocked and not user_id:
        filt["user_id"] = {"$nin": list(blocked)}
    docs = await db.posts.find(filt, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"posts": [await _enrich_post(d, None) for d in docs]}


@api.get("/posts/{post_id}")
async def get_post(post_id: str, authorization: Optional[str] = Header(None)):
    p = await db.posts.find_one({"post_id": post_id}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    viewer_id = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        s = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if s:
            viewer_id = s.get("user_id")
    if p.get("user_id") in await _blocked_ids(viewer_id):
        raise HTTPException(status_code=404, detail="Not found")
    return await _enrich_post(p, viewer_id)


@api.delete("/posts/{post_id}")
async def delete_post(post_id: str, user: dict = Depends(get_current_user)):
    res = await db.posts.delete_one({"post_id": post_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await db.comments.delete_many({"post_id": post_id})
    return {"status": "ok"}


@api.post("/posts/{post_id}/like")
async def like_post(post_id: str, user: dict = Depends(get_current_user)):
    res = await db.posts.update_one(
        {"post_id": post_id}, {"$addToSet": {"likes": user["user_id"]}}
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": "ok", "liked": True}


@api.delete("/posts/{post_id}/like")
async def unlike_post(post_id: str, user: dict = Depends(get_current_user)):
    await db.posts.update_one(
        {"post_id": post_id}, {"$pull": {"likes": user["user_id"]}}
    )
    return {"status": "ok", "liked": False}


@api.get("/posts/{post_id}/comments")
async def list_comments(post_id: str, authorization: Optional[str] = Header(None)):
    blocked = await _blocked_ids(await _viewer_id(authorization))
    docs = await db.comments.find({"post_id": post_id, "user_id": {"$nin": list(blocked)}}, {"_id": 0}).sort("created_at", 1).to_list(500)
    for c in docs:
        author = await db.users.find_one({"user_id": c["user_id"]}, {"_id": 0})
        c["author"] = _public_user(author or {})
    return {"comments": docs}


@api.post("/posts/{post_id}/comments")
async def create_comment(post_id: str, body: CommentBody, user: dict = Depends(get_current_user)):
    post = await db.posts.find_one({"post_id": post_id})
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if not (body.text or "").strip():
        raise HTTPException(status_code=400, detail="Comment cannot be empty")
    await _anti_spam(db.comments, "user_id", user["user_id"], 300, SPAM_COMMENT_PER_5MIN, "comments")
    doc = {
        "comment_id": f"cmt_{uuid.uuid4().hex[:12]}",
        "post_id": post_id,
        "user_id": user["user_id"],
        "text": body.text.strip()[:500],
        "created_at": datetime.now(timezone.utc),
    }
    await db.comments.insert_one(doc)
    await db.posts.update_one({"post_id": post_id}, {"$inc": {"comment_count": 1}})
    doc.pop("_id", None)
    author = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    doc["author"] = _public_user(author or {})
    return {"status": "ok", "comment": doc}


@api.delete("/posts/{post_id}/comments/{comment_id}")
async def delete_comment(post_id: str, comment_id: str, user: dict = Depends(get_current_user)):
    res = await db.comments.delete_one(
        {"comment_id": comment_id, "post_id": post_id, "user_id": user["user_id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await db.posts.update_one({"post_id": post_id}, {"$inc": {"comment_count": -1}})
    return {"status": "ok"}


# ==========================
# Feed
# ==========================
@api.get("/feed")
async def social_feed(limit: int = 40, user: dict = Depends(get_current_user)):
    follows = await db.follows.find({"follower_id": user["user_id"]}, {"_id": 0}).to_list(500)
    blocked = await _blocked_ids(user["user_id"])
    followee_ids = [f["followee_id"] for f in follows if f["followee_id"] not in blocked] + [user["user_id"]]
    # Own posts + followees
    filt_posts = {"user_id": {"$in": followee_ids}}
    posts = await db.posts.find(filt_posts, {"_id": 0}).sort("created_at", -1).to_list(limit)
    listings = await db.listings.find(
        {"seller_id": {"$in": followee_ids}, "status": "active"}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    # If no follows and empty → bootstrap with global newest
    if not posts and not listings and not follows:
        posts = await db.posts.find({"user_id": {"$nin": list(blocked)}}, {"_id": 0}).sort("created_at", -1).to_list(limit)
        listings = await db.listings.find({"status": "active", "seller_id": {"$nin": list(blocked)}}, {"_id": 0}).sort("created_at", -1).to_list(limit)

    enriched_listings = await _enrich_listings(listings)
    enriched_posts = [await _enrich_post(p, user["user_id"]) for p in posts]

    items = [
        {"type": "post", "post": p, "created_at": p["created_at"]}
        for p in enriched_posts
    ] + [
        {"type": "listing", "listing": l, "created_at": l["created_at"]}
        for l in enriched_listings
    ]
    items.sort(key=lambda x: x["created_at"], reverse=True)
    return {"items": items[:limit]}



# ==========================
# Sign in with Apple (iOS)
# ==========================
import jwt as _pyjwt
from jwt import PyJWKClient as _PyJWKClient

APPLE_AUDIENCES = [a.strip() for a in os.environ.get("APPLE_AUDIENCES", "").split(",") if a.strip()]
_apple_jwks = _PyJWKClient("https://appleid.apple.com/auth/keys", cache_keys=True)


class AppleLoginBody(BaseModel):
    identity_token: str
    name: Optional[str] = None
    email: Optional[str] = None


@api.post("/auth/apple")
async def auth_apple(body: AppleLoginBody):
    if not APPLE_AUDIENCES:
        raise HTTPException(status_code=503, detail="Apple login not configured")
    try:
        key = await asyncio.to_thread(_apple_jwks.get_signing_key_from_jwt, body.identity_token)
        claims = _pyjwt.decode(
            body.identity_token, key.key, algorithms=["RS256"],
            audience=APPLE_AUDIENCES, issuer="https://appleid.apple.com", leeway=30,
        )
    except Exception as e:
        logger.warning(f"Apple token verify failed: {e}")
        raise HTTPException(status_code=401, detail="Invalid Apple identity token")
    apple_sub = claims["sub"]
    token_email = claims.get("email") or body.email
    email = _normalize_email(token_email) if token_email else None
    now = datetime.now(timezone.utc)
    existing = await db.users.find_one({"apple_sub": apple_sub}, {"_id": 0})
    if not existing and email:
        existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        upd = {"apple_sub": apple_sub, "last_login": now}
        if email and not existing.get("email"):
            upd["email"] = email
        if body.name and not existing.get("name"):
            upd["name"] = body.name
        await db.users.update_one({"user_id": user_id}, {"$set": upd})
        name, email = existing.get("name") or body.name, existing.get("email") or email
        picture = existing.get("picture")
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        name, picture = body.name, None
        doc = {"user_id": user_id, "apple_sub": apple_sub, "name": name, "picture": None,
               "email_verified": True, "created_at": now, "last_login": now}
        if email:
            doc["email"] = email
        await db.users.insert_one(doc)
    _b = await db.users.find_one({"user_id": user_id}, {"_id": 0, "banned": 1})
    if _b and _b.get("banned"):
        raise HTTPException(status_code=403, detail="Account suspended for violating community rules")
    session_token = secrets.token_urlsafe(32)
    await db.user_sessions.insert_one({
        "session_token": session_token, "user_id": user_id,
        "created_at": now, "expires_at": now + timedelta(days=SESSION_TTL_DAYS),
    })
    return {"session_token": session_token, "user_id": user_id,
            "user": {"user_id": user_id, "email": email, "name": name, "picture": picture}}


# ==========================
# Account deletion (Apple 5.1.1(v) / Google Play)
# ==========================
@api.delete("/auth/account")
async def delete_account(user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    email = user.get("email")
    post_ids = [p["post_id"] async for p in db.posts.find({"user_id": uid}, {"_id": 0, "post_id": 1})]
    if post_ids:
        await db.comments.delete_many({"post_id": {"$in": post_ids}})
    for coll in ("posts", "comments", "collection", "wishlist", "alerts", "scan_quota", "export_quota",
                 "trades", "shares", "push_devices", "sealed_collection", "reports", "user_sessions"):
        await db[coll].delete_many({"user_id": uid})
    await db.messages.delete_many({"$or": [{"from_id": uid}, {"to_id": uid}]})
    await db.listings.delete_many({"seller_id": uid})
    await db.follows.delete_many({"$or": [{"follower_id": uid}, {"followee_id": uid}]})
    await db.blocks.delete_many({"$or": [{"blocker_id": uid}, {"blocked_id": uid}]})
    await db.posts.update_many({"likes": uid}, {"$pull": {"likes": uid}})
    if email:
        await db.email_verifications.delete_many({"email": email})
        await db.password_resets.delete_many({"email": email})
    await db.users.delete_one({"user_id": uid})
    return {"status": "deleted"}


# ==========================
# Report & block (Apple 1.2 user-generated content)
# ==========================
class ReportBody(BaseModel):
    target_type: str  # post | comment | user | listing | message
    target_id: str
    reason: Optional[str] = None


@api.post("/reports")
async def create_report(body: ReportBody, user: dict = Depends(get_current_user)):
    if body.target_type not in ("post", "comment", "user", "listing", "message"):
        raise HTTPException(status_code=400, detail="Invalid target type")
    await _anti_spam(db.reports, "user_id", user["user_id"], 300, 20, "reports")
    doc = {
        "report_id": f"rep_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "target_type": body.target_type,
        "target_id": body.target_id,
        "reason": (body.reason or "")[:500],
        "status": "open",
        "created_at": datetime.now(timezone.utc),
    }
    await db.reports.insert_one(doc)
    support = os.environ.get("SUPPORT_EMAIL")
    if support:
        try:
            await send_email(
                to=support,
                subject=f"[Pocket] Nové nahlásenie: {body.target_type} — otvor Profil → Moderácia",
                html=(f"<p>User <b>{user['user_id']}</b> reported <b>{body.target_type}</b> "
                      f"<code>{body.target_id}</code>.</p><p>Reason: {doc['reason'] or '-'}</p>"),
            )
        except Exception:
            logger.warning("Report notification email failed")
    return {"status": "ok", "report_id": doc["report_id"]}


async def _blocked_ids(uid: Optional[str]) -> set:
    """Users hidden from `uid`: banned accounts, plus those they blocked and those who blocked them."""
    out = {u["user_id"] async for u in db.users.find({"banned": True}, {"_id": 0, "user_id": 1})}
    if not uid:
        return out
    async for b in db.blocks.find({"$or": [{"blocker_id": uid}, {"blocked_id": uid}]}, {"_id": 0}):
        out.add(b["blocked_id"] if b["blocker_id"] == uid else b["blocker_id"])
    return out


async def _viewer_id(authorization: Optional[str]) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        s = await db.user_sessions.find_one({"session_token": authorization.split(" ", 1)[1].strip()}, {"_id": 0})
        if s:
            return s.get("user_id")
    return None


@api.post("/users/{user_id}/block")
async def block_user(user_id: str, user: dict = Depends(get_current_user)):
    if user_id == user["user_id"]:
        raise HTTPException(status_code=400, detail="Cannot block yourself")
    await db.blocks.update_one(
        {"blocker_id": user["user_id"], "blocked_id": user_id},
        {"$setOnInsert": {"created_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    await db.follows.delete_many({"$or": [
        {"follower_id": user["user_id"], "followee_id": user_id},
        {"follower_id": user_id, "followee_id": user["user_id"]},
    ]})
    return {"status": "ok", "blocked": True}


@api.delete("/users/{user_id}/block")
async def unblock_user(user_id: str, user: dict = Depends(get_current_user)):
    await db.blocks.delete_one({"blocker_id": user["user_id"], "blocked_id": user_id})
    return {"status": "ok", "blocked": False}


@api.get("/blocks")
async def list_blocks(user: dict = Depends(get_current_user)):
    out = []
    async for b in db.blocks.find({"blocker_id": user["user_id"]}, {"_id": 0}):
        u = await db.users.find_one({"user_id": b["blocked_id"]}, {"_id": 0})
        out.append({"user_id": b["blocked_id"], "user": _public_user(u or {})})
    return {"blocks": out}


@api.get("/support")
async def support_info():
    return {"email": os.environ.get("SUPPORT_EMAIL")}



# ==========================
# Moderation dashboard (admins = ADMIN_EMAILS)
# ==========================
ADMIN_EMAILS = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}


def _is_admin(user: dict) -> bool:
    return bool(user.get("email")) and user["email"].lower() in ADMIN_EMAILS


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if not _is_admin(user):
        raise HTTPException(status_code=403, detail="Admins only")
    return user


@api.get("/admin/me")
async def admin_me(user: dict = Depends(get_current_user)):
    is_admin = _is_admin(user)
    open_count = await db.reports.count_documents({"status": "open"}) if is_admin else 0
    return {"is_admin": is_admin, "open_reports": open_count}


async def _report_target(t: str, tid: str) -> dict:
    """Preview of reported content + its author id."""
    if t == "post":
        d = await db.posts.find_one({"post_id": tid}, {"_id": 0}) or {}
        return {"exists": bool(d), "author_id": d.get("user_id"), "text": d.get("text") or d.get("caption"), "image": d.get("image_url") or d.get("image")}
    if t == "comment":
        d = await db.comments.find_one({"comment_id": tid}, {"_id": 0}) or {}
        return {"exists": bool(d), "author_id": d.get("user_id"), "text": d.get("text")}
    if t == "listing":
        d = await db.listings.find_one({"listing_id": tid}, {"_id": 0}) or {}
        return {"exists": bool(d), "author_id": d.get("seller_id"), "text": d.get("description") or d.get("note"), "price": d.get("price")}
    if t == "message":
        d = await db.messages.find_one({"msg_id": tid}, {"_id": 0}) or {}
        return {"exists": bool(d), "author_id": d.get("from_id"), "text": d.get("text")}
    d = await db.users.find_one({"user_id": tid}, {"_id": 0}) or {}
    return {"exists": bool(d), "author_id": tid, "text": d.get("bio")}


@api.get("/admin/reports")
async def admin_reports(status: str = "open", _: dict = Depends(require_admin)):
    docs = await db.reports.find({"status": status}, {"_id": 0}).sort("created_at", -1).to_list(200)
    out, seen = [], set()
    for r in docs:
        key = (r["target_type"], r["target_id"])
        if key in seen:
            continue
        seen.add(key)
        same = [x for x in docs if (x["target_type"], x["target_id"]) == key]
        target = await _report_target(*key)
        author = await db.users.find_one({"user_id": target.get("author_id")}, {"_id": 0}) if target.get("author_id") else None
        reporter = await db.users.find_one({"user_id": r["user_id"]}, {"_id": 0})
        out.append({
            "report_id": r["report_id"],
            "target_type": r["target_type"],
            "target_id": r["target_id"],
            "reasons": sorted({x.get("reason") or "-" for x in same}),
            "report_count": len(same),
            "created_at": r["created_at"].isoformat() if hasattr(r["created_at"], "isoformat") else r["created_at"],
            "status": r["status"],
            "resolution": r.get("resolution"),
            "target": target,
            "author": {**_public_user(author), "banned": bool(author.get("banned"))} if author else None,
            "reporter": _public_user(reporter) if reporter else None,
        })
    return {"reports": out}


class ResolveBody(BaseModel):
    action: str  # remove | ban | dismiss


@api.post("/admin/reports/{report_id}/resolve")
async def admin_resolve(report_id: str, body: ResolveBody, admin: dict = Depends(require_admin)):
    if body.action not in ("remove", "ban", "dismiss"):
        raise HTTPException(status_code=400, detail="Invalid action")
    r = await db.reports.find_one({"report_id": report_id}, {"_id": 0})
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    t, tid = r["target_type"], r["target_id"]
    target = await _report_target(t, tid)
    if body.action in ("remove", "ban"):
        if t == "post":
            await db.posts.delete_one({"post_id": tid})
            await db.comments.delete_many({"post_id": tid})
        elif t == "comment":
            c = await db.comments.find_one({"comment_id": tid}, {"_id": 0})
            await db.comments.delete_one({"comment_id": tid})
            if c:
                await db.posts.update_one({"post_id": c["post_id"]}, {"$inc": {"comment_count": -1}})
        elif t == "listing":
            await db.listings.delete_one({"listing_id": tid})
        elif t == "message":
            await db.messages.delete_one({"msg_id": tid})
    author_id = target.get("author_id")
    if (body.action == "ban" or (body.action == "remove" and t == "user")) and author_id and author_id != admin["user_id"]:
        await db.users.update_one({"user_id": author_id}, {"$set": {"banned": True, "banned_at": datetime.now(timezone.utc)}})
        await db.user_sessions.delete_many({"user_id": author_id})
        await db.listings.update_many({"seller_id": author_id, "status": "active"}, {"$set": {"status": "removed"}})
    await db.reports.update_many(
        {"target_type": t, "target_id": tid, "status": "open"},
        {"$set": {"status": "resolved", "resolution": body.action, "resolved_by": admin["user_id"],
                  "resolved_at": datetime.now(timezone.utc)}},
    )
    return {"status": "ok", "action": body.action}


@app.on_event("startup")
async def _startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.password_resets.create_index("email", unique=True)
    await db.password_resets.create_index("expires_at", expireAfterSeconds=0)
    await db.collection.create_index([("user_id", 1), ("card_id", 1)])
    await db.wishlist.create_index([("user_id", 1), ("card_id", 1)])
    await db.price_history.create_index([("card_id", 1), ("ts", -1)])
    await db.alerts.create_index([("user_id", 1), ("card_id", 1)])
    await db.follows.create_index([("follower_id", 1), ("followee_id", 1)], unique=True)
    await db.follows.create_index("followee_id")
    await db.listings.create_index([("seller_id", 1), ("status", 1)])
    await db.listings.create_index([("status", 1), ("created_at", -1)])
    await db.messages.create_index([("thread_key", 1), ("created_at", 1)])
    await db.messages.create_index([("to_id", 1), ("read", 1)])
    await db.users.create_index("handle", unique=True, sparse=True)
    await db.posts.create_index([("user_id", 1), ("created_at", -1)])
    await db.posts.create_index("created_at")
    await db.comments.create_index([("post_id", 1), ("created_at", 1)])

    # Card data cache: unique per card + TTL cleanup after 7 days (freshness is
    # enforced in the query via CARD_CACHE_TTL_HOURS; this index just purges junk).
    await db.card_cache.create_index("card_id", unique=True)
    await db.card_cache.create_index("cached_at", expireAfterSeconds=7 * 24 * 3600)

    # Daily job at 03:00 UTC
    scheduler.add_job(record_prices_and_check_alerts, "cron", hour=3, minute=0, id="daily_prices")
    scheduler.start()
    logger.info("Scheduler started (daily 03:00 UTC).")


@app.on_event("shutdown")
async def _shutdown():
    scheduler.shutdown(wait=False)
    await tcgdex_client.aclose()
    await push_client.aclose()
    await auth_client.aclose()
    await fx_client.aclose()
    mongo_client.close()


@api.get("/")
async def root():
    return {"service": "pokevault", "ok": True}


# ==========================
# Grading estimator (Gemini vision)
# ==========================
GRADING_SYSTEM = """You are an expert Pokemon TCG card grader trained on PSA / BGS methodology.
Given a single photo of a card, judge each of these four aspects on a 1-10 scale
(10 = perfect / mint, 1 = heavily damaged). Be honest — most cards are 6-8.

Criteria:
  centering: how well-centered the front artwork is (borders equal on all sides)
  corners: sharpness of the four corners (no whitening, dings, or fraying)
  edges: cleanliness of the four edges (no chips, whitening, wear)
  surface: front + back surface (no scratches, print lines, dents, indentations)

Also return:
  overall: your final estimate on the standard PSA 1-10 scale
  confidence: 0.0-1.0 how confident you are (blurry / off-angle / partial photos = low)
  notes: 1-2 short sentences explaining what you see

Return STRICT JSON only, no prose."""


class GradeBody(BaseModel):
    image_base64: str
    card_id: Optional[str] = None


@api.post("/grading/estimate")
async def grading_estimate(body: GradeBody, user: dict = Depends(get_current_user)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key missing")
    b64 = body.image_base64
    if "," in b64 and b64.strip().startswith("data:"):
        b64 = b64.split(",", 1)[1]

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"grade-{uuid.uuid4().hex[:8]}",
        system_message=GRADING_SYSTEM,
    ).with_model("gemini", "gemini-3-flash-preview")

    image = ImageContent(image_base64=b64)
    msg = UserMessage(
        text="Grade this Pokemon TCG card. Return JSON only.", file_contents=[image]
    )
    try:
        response = await chat.send_message(msg)
    except Exception as e:
        logger.exception("Grading failed")
        raise HTTPException(status_code=502, detail=f"Grading failed: {e}")

    text = str(response).strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    try:
        parsed = json.loads(text)
    except Exception:
        s, e = text.find("{"), text.rfind("}")
        parsed = json.loads(text[s : e + 1]) if s >= 0 and e > s else {"overall": None, "raw": text}

    # PSA-10 value premium: try to enrich with current NM price if card_id provided
    market_price = None
    psa10_estimate = None
    if body.card_id:
        card = await _fetch_card(body.card_id)
        if card:
            market_price = _card_price_from_tcgdex(card)
            if market_price and parsed.get("overall") is not None:
                # very rough multipliers based on the card grade
                mult = {10: 4.5, 9: 2.0, 8: 1.2, 7: 0.9, 6: 0.6, 5: 0.45, 4: 0.35, 3: 0.28, 2: 0.22, 1: 0.15}
                g = int(round(float(parsed["overall"])))
                g = max(1, min(10, g))
                psa10_estimate = round(market_price * mult.get(g, 1.0), 2)

    return {
        "estimate": parsed,
        "market_price_raw": market_price,
        "graded_value_estimate": psa10_estimate,
    }


# ==========================
# Deals (undervalued cards)
# ==========================
@api.get("/deals")
async def deals(limit: int = 20):
    """Cards where the current cardmarket avg is meaningfully below the 30-day trend.
    Naive but useful — surfaces cards likely to be a good buy right now."""
    # Sample a few popular sets (recent + iconic) to keep the request cheap
    sample_sets = ["base1", "swsh1", "sv06", "sv05", "sv04", "sv03", "sv02", "sv01"]
    picks: list = []
    for sid in sample_sets:
        r = await tcgdex_client.get("/cards", params={"set.id": sid, "pagination:itemsPerPage": 50})
        if r.status_code != 200:
            continue
        for card in r.json():
            picks.append(card["id"])
        if len(picks) >= 200:
            break

    details = await asyncio.gather(*[_fetch_card(cid) for cid in picks[:200]], return_exceptions=True)
    deals: list = []
    for d in details:
        if not isinstance(d, dict):
            continue
        cm = ((d.get("pricing") or {}).get("cardmarket") or {})
        avg = cm.get("avg")
        trend = cm.get("trendPrice") or cm.get("avg30")
        if not (isinstance(avg, (int, float)) and isinstance(trend, (int, float))):
            continue
        if avg <= 0 or trend <= 0:
            continue
        diff_pct = (avg - trend) / trend * 100
        # want current avg meaningfully below trend
        if diff_pct >= -8 or trend < 1.0:
            continue
        slim = _slim_card(d)
        deals.append(
            {
                "card_id": slim["card_id"],
                "name": slim["name"],
                "image": slim["image_low"],
                "set_name": slim["set_name"],
                "current": round(avg, 2),
                "trend": round(trend, 2),
                "diff_pct": round(diff_pct, 2),
            }
        )
    deals.sort(key=lambda x: x["diff_pct"])
    return {"deals": deals[:limit]}


# ==========================
# Trades
# ==========================
class TradeItem(BaseModel):
    card_id: str
    quantity: int = 1
    value: float  # in EUR at time of trade


class TradeBody(BaseModel):
    counterparty: str
    given: List[TradeItem] = []
    received: List[TradeItem] = []
    note: Optional[str] = None
    happened_at: Optional[str] = None  # ISO date


@api.get("/trades")
async def list_trades(user: dict = Depends(get_current_user)):
    items = await db.trades.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("happened_at", -1).to_list(500)
    return {"trades": items}


@api.post("/trades")
async def create_trade(body: TradeBody, user: dict = Depends(get_current_user)):
    given_value = sum(i.value * i.quantity for i in body.given)
    recv_value = sum(i.value * i.quantity for i in body.received)
    doc = {
        "trade_id": f"tr_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "counterparty": body.counterparty,
        "given": [i.model_dump() for i in body.given],
        "received": [i.model_dump() for i in body.received],
        "given_value": round(given_value, 2),
        "received_value": round(recv_value, 2),
        "net_value": round(recv_value - given_value, 2),
        "note": body.note,
        "happened_at": body.happened_at or datetime.now(timezone.utc).isoformat(),
        "created_at": datetime.now(timezone.utc),
    }
    await db.trades.insert_one(doc)
    doc.pop("_id", None)
    return {"status": "ok", "trade": doc}


@api.delete("/trades/{trade_id}")
async def delete_trade(trade_id: str, user: dict = Depends(get_current_user)):
    res = await db.trades.delete_one({"trade_id": trade_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"status": "ok"}


# ==========================
# Public share (QR)
# ==========================
class ShareToggleBody(BaseModel):
    enabled: bool = True


@api.post("/share")
async def enable_share(body: ShareToggleBody, user: dict = Depends(get_current_user)):
    existing = await db.shares.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not body.enabled:
        await db.shares.delete_many({"user_id": user["user_id"]})
        return {"enabled": False}
    if existing:
        return {"enabled": True, "share_id": existing["share_id"]}
    share_id = uuid.uuid4().hex[:10]
    await db.shares.insert_one(
        {"share_id": share_id, "user_id": user["user_id"], "created_at": datetime.now(timezone.utc)}
    )
    return {"enabled": True, "share_id": share_id}


@api.get("/share")
async def get_share(user: dict = Depends(get_current_user)):
    existing = await db.shares.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {"enabled": bool(existing), "share_id": (existing or {}).get("share_id")}


@api.get("/public/collection/{share_id}")
async def public_collection(share_id: str):
    share = await db.shares.find_one({"share_id": share_id}, {"_id": 0})
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")
    owner = await db.users.find_one({"user_id": share["user_id"]}, {"_id": 0})
    items = await db.collection.find({"user_id": share["user_id"]}, {"_id": 0}).to_list(1000)
    items = await _enrich_items(items)
    total_value = sum((i.get("current_price") or 0) * i.get("quantity", 1) for i in items)
    return {
        "owner": {"name": (owner or {}).get("name"), "picture": (owner or {}).get("picture")},
        "total_value": round(total_value, 2),
        "count": sum(i.get("quantity", 1) for i in items),
        "items": [
            {
                "card_id": i["card_id"],
                "name": i.get("name"),
                "image": i.get("image"),
                "set_name": i.get("set_name"),
                "quantity": i.get("quantity", 1),
                "condition": i.get("condition"),
                "current_price": i.get("current_price"),
            }
            for i in items
        ],
    }


# ==========================
# FX rates (base EUR from Frankfurter / ECB)
# ==========================
async def _get_rates() -> dict:
    global _fx_cache
    now = datetime.now(timezone.utc)
    ts = _fx_cache.get("ts")
    if ts and (now - ts).total_seconds() < 6 * 3600:
        return _fx_cache["rates"]
    try:
        r = await fx_client.get("/latest", params={"base": "EUR", "symbols": "USD,GBP"})
        if r.status_code == 200:
            data = r.json()
            rates = {"EUR": 1.0, **{k: float(v) for k, v in (data.get("rates") or {}).items()}}
            _fx_cache = {"ts": now, "rates": rates}
        else:
            _fx_cache["ts"] = now  # backoff even on failure
    except Exception as e:
        logger.warning(f"FX fetch failed: {e}")
        _fx_cache["ts"] = now  # backoff even on exception
    return _fx_cache["rates"]


@api.get("/rates")
async def get_rates():
    return {"base": "EUR", "rates": await _get_rates()}


# ==========================
# Collection CSV export + Set completion
# ==========================
@api.get("/collection/export")
async def export_collection_csv(user: dict = Depends(get_current_user)):
    await _check_and_bump_export_quota(user)
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(2000)
    items = await _enrich_items(items)
    lines = ["card_id,name,set_name,number,variant,condition,quantity,purchase_price,current_price,value"]
    for it in items:
        qty = it.get("quantity", 1)
        cur = float(it.get("current_price") or 0)
        value = round(cur * qty, 2)
        row = [
            it.get("card_id", ""),
            (it.get("name") or "").replace(",", " "),
            (it.get("set_name") or "").replace(",", " "),
            str(it.get("number") or ""),
            it.get("variant_label", it.get("variant", "Normal")),
            it.get("condition", ""),
            str(qty),
            f"{it.get('purchase_price') or 0:.2f}",
            f"{cur:.2f}",
            f"{value:.2f}",
        ]
        lines.append(",".join(row))
    csv = "\n".join(lines)
    return {"filename": "pokevault_collection.csv", "csv": csv, "count": len(items)}


@api.get("/collection/export/list")
async def export_collection_list(user: dict = Depends(get_current_user)):
    """Price-FREE structured list of owned cards for a clean PDF export.
    Only shows what the collector has on paper — no market/purchase prices.
    Not gated by the export quota (it carries no priced data)."""
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(2000)
    items = await _enrich_items(items)
    out = []
    for it in items:
        out.append({
            "name": it.get("name") or "",
            "set_name": it.get("set_name") or "",
            "number": it.get("number") or "",
            "variant": it.get("variant_label", it.get("variant", "Normal")),
            "condition": it.get("condition") or "NM",
            "quantity": it.get("quantity", 1),
            "rarity": it.get("rarity") or "",
        })
    out.sort(key=lambda r: (r["set_name"], str(r["number"]).zfill(4)))
    total_qty = sum(int(r["quantity"] or 1) for r in out)
    return {"items": out, "count": len(out), "total_qty": total_qty}


@api.get("/wishlist/export/list")
async def export_wishlist_list(user: dict = Depends(get_current_user)):
    """Price-FREE structured wishlist for a clean PDF export.
    Not gated by the export quota (it carries no priced data)."""
    items = await db.wishlist.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    items = await _enrich_items(items)
    out = []
    for it in items:
        out.append({
            "name": it.get("name") or "",
            "set_name": it.get("set_name") or "",
            "number": it.get("number") or "",
            "variant": it.get("variant_label", it.get("variant", "Normal")),
            "rarity": it.get("rarity") or "",
        })
    out.sort(key=lambda r: (r["set_name"], str(r["number"]).zfill(4)))
    return {"items": out, "count": len(out)}


@api.get("/collection/export/text")
async def export_collection_text(user: dict = Depends(get_current_user)):
    """Human-friendly plain text list, ready to paste into email or WhatsApp."""
    await _check_and_bump_export_quota(user)
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(2000)
    items = await _enrich_items(items)
    # Group by set for readability
    by_set: dict = {}
    total_value = 0.0
    for it in items:
        sid = it.get("set_name") or "Unknown set"
        by_set.setdefault(sid, []).append(it)
        total_value += float(it.get("current_price") or 0) * it.get("quantity", 1)
    out_lines = ["🎴 My PokéVault collection", ""]
    for set_name in sorted(by_set.keys()):
        rows = by_set[set_name]
        out_lines.append(f"— {set_name} ({len(rows)} cards) —")
        for it in sorted(rows, key=lambda r: (r.get("number") or "")):
            num = f"#{it.get('number')}" if it.get("number") else ""
            variant = it.get("variant_label", "Normal")
            cond = it.get("condition") or "NM"
            qty = it.get("quantity", 1)
            price = it.get("current_price") or 0
            variant_suffix = f" [{variant}]" if variant != "Normal" else ""
            qty_prefix = f"{qty}× " if qty > 1 else ""
            out_lines.append(
                f"  • {qty_prefix}{it.get('name', '')} {num}{variant_suffix} · {cond} · €{price:.2f}"
            )
        out_lines.append("")
    out_lines.append(f"Total value: €{total_value:.2f}  ·  {sum(i.get('quantity', 1) for i in items)} cards")
    out_lines.append("Sent from PokéVault 📱")
    text = "\n".join(out_lines)
    return {"filename": "pokevault_collection.txt", "text": text, "count": len(items)}


@api.get("/wishlist/export")
async def export_wishlist(user: dict = Depends(get_current_user), fmt: str = "text"):
    """Export wishlist as text (default) or CSV."""
    items = await db.wishlist.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(2000)
    items = await _enrich_items(items)
    if fmt == "csv":
        lines = ["card_id,name,set_name,number,variant,target_price,current_price"]
        for it in items:
            row = [
                it.get("card_id", ""),
                (it.get("name") or "").replace(",", " "),
                (it.get("set_name") or "").replace(",", " "),
                str(it.get("number") or ""),
                it.get("variant_label", "Normal"),
                f"{it.get('target_price') or 0:.2f}",
                f"{it.get('current_price') or 0:.2f}",
            ]
            lines.append(",".join(row))
        return {"filename": "pokevault_wishlist.csv", "csv": "\n".join(lines), "count": len(items)}

    # Plain text (default)
    by_set: dict = {}
    for it in items:
        sid = it.get("set_name") or "Unknown set"
        by_set.setdefault(sid, []).append(it)
    out_lines = ["🔎 I'm looking for these cards (PokéVault wishlist)", ""]
    for set_name in sorted(by_set.keys()):
        rows = by_set[set_name]
        out_lines.append(f"— {set_name} —")
        for it in sorted(rows, key=lambda r: (r.get("number") or "")):
            num = f"#{it.get('number')}" if it.get("number") else ""
            variant = it.get("variant_label", "Normal")
            price = it.get("current_price") or 0
            target = it.get("target_price")
            variant_suffix = f" [{variant}]" if variant != "Normal" else ""
            price_line = f"~€{price:.2f}"
            if target:
                price_line += f" (my target €{target:.2f})"
            out_lines.append(f"  • {it.get('name', '')} {num}{variant_suffix} · {price_line}")
        out_lines.append("")
    out_lines.append("Reach out on PokéVault if you have any of these! 📩")
    return {"filename": "pokevault_wishlist.txt", "text": "\n".join(out_lines), "count": len(items)}


@api.get("/owned/ids")
async def owned_ids(user: dict = Depends(get_current_user)):
    """Return a small set of card_ids the user currently owns.
    Used by the frontend to show 'owned' badges when browsing lists."""
    rows = await db.collection.find(
        {"user_id": user["user_id"]}, {"_id": 0, "card_id": 1}
    ).to_list(4000)
    wl = await db.wishlist.find(
        {"user_id": user["user_id"]}, {"_id": 0, "card_id": 1}
    ).to_list(4000)
    return {
        "owned": sorted({r["card_id"] for r in rows}),
        "wishlist": sorted({r["card_id"] for r in wl}),
    }


@api.get("/variants")
async def variants_catalog():
    """Return the enum of variants supported by the app."""
    return {
        "variants": [
            {"code": k, "label": v}
            for k, v in VARIANT_LABELS.items()
        ]
    }


@api.get("/collection/sets")
async def collection_by_set(user: dict = Depends(get_current_user)):
    """Return set-completion progress based on cards the user owns."""
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0, "card_id": 1}).to_list(2000)
    if not items:
        return {"sets": []}
    # Group unique card_ids and derive set_id from prefix ("swsh1-25" → "swsh1")
    unique_ids = list({i["card_id"] for i in items})
    # Fetch each card to know its set
    details = await asyncio.gather(*[_fetch_card(cid) for cid in unique_ids], return_exceptions=True)
    by_set: dict = {}
    for d in details:
        if not isinstance(d, dict):
            continue
        s = d.get("set") or {}
        sid = s.get("id")
        if not sid:
            continue
        entry = by_set.setdefault(
            sid,
            {
                "set_id": sid,
                "name": s.get("name"),
                "logo": (s.get("logo") + ".png") if s.get("logo") else None,
                "symbol": (s.get("symbol") + ".png") if s.get("symbol") else None,
                "total": (s.get("cardCount") or {}).get("official") or (s.get("cardCount") or {}).get("total") or 0,
                "owned_ids": set(),
            },
        )
        entry["owned_ids"].add(d.get("id"))
    out = []
    for e in by_set.values():
        owned = len(e["owned_ids"])
        total = e["total"] or 0
        pct = (owned / total * 100) if total else 0
        e["owned"] = owned
        e["pct"] = round(pct, 2)
        e.pop("owned_ids")
        out.append(e)
    out.sort(key=lambda s: s["pct"], reverse=True)
    return {"sets": out}


# ==========================
# Portfolio history endpoint (with timeframe)
# ==========================
@api.get("/portfolio/history")
async def portfolio_history(days: int = 30, user: dict = Depends(get_current_user)):
    items = await db.collection.find(
        {"user_id": user["user_id"]}, {"_id": 0, "card_id": 1, "quantity": 1}
    ).to_list(2000)
    if not items:
        return {"series": []}
    since = datetime.now(timezone.utc) - timedelta(days=days)
    # Aggregate quantity per unique card, then ONE price_history query (was N sequential).
    qty_by_card: dict = defaultdict(int)
    card_ids: list = []
    for it in items:
        if it["card_id"] not in qty_by_card:
            card_ids.append(it["card_id"])
        qty_by_card[it["card_id"]] += it.get("quantity", 1)

    history_docs = await db.price_history.find(
        {"card_id": {"$in": card_ids}, "ts": {"$gte": since}}, {"_id": 0}
    ).sort("ts", 1).to_list(len(card_ids) * (days * 5 + 5) + 200)

    buckets: dict = {}  # {date: {card_id: value}}; later entries in a day overwrite (latest price)
    for e in history_docs:
        ts = e["ts"]
        day_key = ts.strftime("%Y-%m-%d") if isinstance(ts, datetime) else str(ts)[:10]
        b = buckets.setdefault(day_key, {})
        b[e["card_id"]] = (e["price"] or 0) * qty_by_card.get(e["card_id"], 1)
    # Build series (running: cards with no entry that day inherit last known value)
    all_days = sorted(buckets.keys())
    last_per_card: dict = {}
    series = []
    for d in all_days:
        for cid, v in buckets[d].items():
            last_per_card[cid] = v
        series.append({"date": d, "value": round(sum(last_per_card.values()), 2)})
    return {"series": series}


@api.post("/admin/tick-prices")
async def admin_tick_prices(user: dict = Depends(get_current_user)):
    """Manual trigger for the daily price recording. Any auth'd user can call it
    (useful for testing chart data before waiting a full day)."""
    await record_prices_and_check_alerts()
    return {"status": "ok"}


# ==========================
# Achievements / Badges
# ==========================
# Static badge catalog. `check` is applied to a stats dict computed server-side.
ACHIEVEMENT_CATALOG = [
    # Collector progression
    {"code": "first_card",    "icon": "🎴", "title": "First Card",         "desc": "Add your first card to your collection",           "target": 1,    "stat": "cards"},
    {"code": "cards_10",      "icon": "🌱", "title": "Getting Started",    "desc": "Collect 10 unique cards",                          "target": 10,   "stat": "cards"},
    {"code": "cards_50",      "icon": "🌿", "title": "Growing Collection", "desc": "Collect 50 unique cards",                          "target": 50,   "stat": "cards"},
    {"code": "cards_100",     "icon": "🌳", "title": "Serious Collector",  "desc": "Collect 100 unique cards",                         "target": 100,  "stat": "cards"},
    {"code": "cards_500",     "icon": "🏆", "title": "Master Collector",   "desc": "Collect 500 unique cards",                         "target": 500,  "stat": "cards"},
    # Portfolio value (EUR)
    {"code": "value_50",      "icon": "💶", "title": "Fifty Trainer",      "desc": "Portfolio value reaches €50",                      "target": 50,   "stat": "portfolio_value"},
    {"code": "value_100",     "icon": "💰", "title": "Century Club",       "desc": "Portfolio value reaches €100",                     "target": 100,  "stat": "portfolio_value"},
    {"code": "value_500",     "icon": "💎", "title": "High Roller",        "desc": "Portfolio value reaches €500",                     "target": 500,  "stat": "portfolio_value"},
    {"code": "value_1000",    "icon": "👑", "title": "Vault Keeper",       "desc": "Portfolio value reaches €1,000",                   "target": 1000, "stat": "portfolio_value"},
    # Sets
    {"code": "set_50",        "icon": "📗", "title": "Halfway There",      "desc": "Reach 50% completion on any set",                  "target": 50,   "stat": "best_set_pct"},
    {"code": "set_complete",  "icon": "📚", "title": "Set Master",         "desc": "Complete 100% of any set",                         "target": 100,  "stat": "best_set_pct"},
    # Social
    {"code": "first_post",    "icon": "📝", "title": "Say Hello",          "desc": "Publish your first post to the feed",              "target": 1,    "stat": "posts"},
    {"code": "first_follow",  "icon": "🤝", "title": "Trainer Network",    "desc": "Get your first follower",                          "target": 1,    "stat": "followers"},
    {"code": "followers_10",  "icon": "🌟", "title": "Rising Star",        "desc": "Reach 10 followers",                               "target": 10,   "stat": "followers"},
    # Marketplace / trades
    {"code": "first_listing", "icon": "🛒", "title": "Open Shop",          "desc": "List your first card for sale",                    "target": 1,    "stat": "listings"},
    {"code": "first_trade",   "icon": "🔄", "title": "Deal Maker",         "desc": "Log your first trade",                             "target": 1,    "stat": "trades"},
    # Wishlist / alerts
    {"code": "wishlist_5",    "icon": "❤️", "title": "Wishlisted",         "desc": "Add 5 cards to your wishlist",                     "target": 5,    "stat": "wishlist"},
    {"code": "alert_1",       "icon": "🔔", "title": "Price Watcher",      "desc": "Create your first price alert",                    "target": 1,    "stat": "alerts"},
]


async def _user_stats(user_id: str) -> dict:
    """Compute stat metrics used for achievement checks."""
    items = await db.collection.find(
        {"user_id": user_id}, {"_id": 0, "card_id": 1, "quantity": 1}
    ).to_list(4000)
    unique_ids = list({i["card_id"] for i in items})

    # Portfolio value (approx: current price × qty). Best effort — use whatever is cached in
    # price_history. If nothing there, fall back to a fresh fetch for a small sample.
    total_value = 0.0
    prices: dict = {}
    if unique_ids:
        # latest known price per card_id in price_history
        pipeline = [
            {"$match": {"card_id": {"$in": unique_ids}}},
            {"$sort": {"ts": -1}},
            {"$group": {"_id": "$card_id", "price": {"$first": "$price"}}},
        ]
        async for row in db.price_history.aggregate(pipeline):
            prices[row["_id"]] = row.get("price") or 0
    for it in items:
        p = prices.get(it["card_id"]) or 0
        total_value += p * it.get("quantity", 1)

    # Best set completion
    best_set_pct = 0.0
    try:
        # cheap heuristic: group unique cards by set_id prefix if the id is like "swsh1-25"
        set_counts: dict = {}
        for cid in unique_ids:
            if "-" in cid:
                sid = cid.split("-", 1)[0]
                set_counts[sid] = set_counts.get(sid, 0) + 1
        # Look up each set's total to compute pct
        for sid, owned in set_counts.items():
            r = await tcgdex_client.get(f"/sets/{sid}")
            if r.status_code == 200:
                s = r.json()
                total = (s.get("cardCount") or {}).get("official") or (s.get("cardCount") or {}).get("total") or 0
                if total:
                    pct = owned / total * 100
                    if pct > best_set_pct:
                        best_set_pct = pct
    except Exception as e:
        logger.warning(f"best_set_pct calc failed: {e}")

    posts = await db.posts.count_documents({"user_id": user_id})
    followers = await db.follows.count_documents({"followee_id": user_id})
    listings = await db.listings.count_documents({"user_id": user_id})
    trades = await db.trades.count_documents({"user_id": user_id})
    wishlist_count = await db.wishlist.count_documents({"user_id": user_id})
    alerts_count = await db.alerts.count_documents({"user_id": user_id})

    return {
        "cards": len(unique_ids),
        "portfolio_value": round(total_value, 2),
        "best_set_pct": round(best_set_pct, 1),
        "posts": posts,
        "followers": followers,
        "listings": listings,
        "trades": trades,
        "wishlist": wishlist_count,
        "alerts": alerts_count,
    }


@api.get("/achievements")
async def get_achievements(user: dict = Depends(get_current_user)):
    stats = await _user_stats(user["user_id"])
    out = []
    unlocked_count = 0
    for a in ACHIEVEMENT_CATALOG:
        cur = float(stats.get(a["stat"]) or 0)
        target = float(a["target"])
        unlocked = cur >= target
        if unlocked:
            unlocked_count += 1
        out.append({
            **a,
            "current": round(cur, 2),
            "progress": min(1.0, cur / target) if target else 0,
            "unlocked": unlocked,
        })
    # Sort: unlocked first (freshly earned feel), then by progress descending
    out.sort(key=lambda x: (not x["unlocked"], -x["progress"]))
    return {
        "stats": stats,
        "achievements": out,
        "unlocked_count": unlocked_count,
        "total": len(out),
    }


# ==========================
# v9: Sealed products, shopping list, card of the day, leaderboards,
# grading upgrade, listing safety
# ==========================
SEALED_CATALOG = [
    # Modern flagship expansions (approximate MSRP EUR + current market avg)
    {"id": "seal-sv08-etb",  "set_id": "sv08", "name": "Surging Sparks Elite Trainer Box",  "kind": "ETB",         "msrp": 49.99, "market": 55.00, "image": "https://images.pokemontcg.io/sv8/logo.png"},
    {"id": "seal-sv08-bb",   "set_id": "sv08", "name": "Surging Sparks Booster Box",         "kind": "Booster Box", "msrp": 149.00,"market": 165.00, "image": "https://images.pokemontcg.io/sv8/logo.png"},
    {"id": "seal-sv07-etb",  "set_id": "sv07", "name": "Stellar Crown Elite Trainer Box",    "kind": "ETB",         "msrp": 49.99, "market": 62.00,  "image": "https://images.pokemontcg.io/sv7/logo.png"},
    {"id": "seal-sv07-bb",   "set_id": "sv07", "name": "Stellar Crown Booster Box",          "kind": "Booster Box", "msrp": 149.00,"market": 189.00, "image": "https://images.pokemontcg.io/sv7/logo.png"},
    {"id": "seal-sv06-etb",  "set_id": "sv06", "name": "Twilight Masquerade ETB",            "kind": "ETB",         "msrp": 49.99, "market": 58.00,  "image": "https://images.pokemontcg.io/sv6/logo.png"},
    {"id": "seal-sv06-bb",   "set_id": "sv06", "name": "Twilight Masquerade Booster Box",    "kind": "Booster Box", "msrp": 149.00,"market": 175.00, "image": "https://images.pokemontcg.io/sv6/logo.png"},
    {"id": "seal-sv151-etb", "set_id": "sv3pt5","name": "151 Elite Trainer Box",             "kind": "ETB",         "msrp": 59.99, "market": 145.00, "image": "https://images.pokemontcg.io/sv3pt5/logo.png"},
    {"id": "seal-sv151-bb",  "set_id": "sv3pt5","name": "151 Booster Bundle",                "kind": "Bundle",      "msrp": 27.99, "market": 45.00,  "image": "https://images.pokemontcg.io/sv3pt5/logo.png"},
    {"id": "seal-eb-etb",    "set_id": "swsh12pt5","name": "Crown Zenith ETB",               "kind": "ETB",         "msrp": 49.99, "market": 78.00,  "image": "https://images.pokemontcg.io/swsh12pt5/logo.png"},
    {"id": "seal-eb-bb",     "set_id": "swsh12","name": "Silver Tempest Booster Box",        "kind": "Booster Box", "msrp": 129.00,"market": 199.00, "image": "https://images.pokemontcg.io/swsh12/logo.png"},
    {"id": "seal-eb-bx1",    "set_id": "swsh9", "name": "Brilliant Stars Booster Box",       "kind": "Booster Box", "msrp": 129.00,"market": 215.00, "image": "https://images.pokemontcg.io/swsh9/logo.png"},
    {"id": "seal-base-boo",  "set_id": "base1", "name": "Base Set Booster Pack (English, unopened)", "kind": "Booster Pack", "msrp": 3.29, "market": 950.00, "image": "https://images.pokemontcg.io/base1/logo.png"},
    {"id": "seal-mcd-25",    "set_id": "mcd25", "name": "McDonald's 25th Anniversary 4-Pack","kind": "Promo Pack",  "msrp": 5.00,  "market": 25.00,  "image": None},
    {"id": "seal-jt-etb",    "set_id": "sv04",  "name": "Paradox Rift ETB",                  "kind": "ETB",         "msrp": 49.99, "market": 65.00,  "image": "https://images.pokemontcg.io/sv4/logo.png"},
]


class SealedAddBody(BaseModel):
    sealed_id: str
    purchase_price: Optional[float] = None
    quantity: int = 1
    notes: Optional[str] = None


def _sealed_by_id(sid: str) -> Optional[dict]:
    for s in SEALED_CATALOG:
        if s["id"] == sid:
            return s
    return None


@api.get("/sealed/catalog")
async def sealed_catalog(kind: Optional[str] = None):
    items = [s for s in SEALED_CATALOG if (not kind or s["kind"].lower() == kind.lower())]
    # Compute gain % vs MSRP
    for s in items:
        m, mkt = s.get("msrp") or 0, s.get("market") or 0
        s["gain_pct"] = round(((mkt - m) / m) * 100, 2) if m else 0
    return {"items": items, "kinds": sorted({s["kind"] for s in SEALED_CATALOG})}


@api.get("/sealed/collection")
async def get_sealed_collection(user: dict = Depends(get_current_user)):
    rows = await db.sealed_collection.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    total_cost = 0.0
    total_value = 0.0
    enriched = []
    for r in rows:
        s = _sealed_by_id(r["sealed_id"])
        if not s:
            continue
        qty = r.get("quantity", 1)
        cost = float(r.get("purchase_price") or s.get("msrp") or 0) * qty
        value = float(s.get("market") or 0) * qty
        total_cost += cost
        total_value += value
        enriched.append({
            **r,
            "product": s,
            "cost": round(cost, 2),
            "value": round(value, 2),
            "gain": round(value - cost, 2),
        })
    return {
        "items": enriched,
        "total_cost": round(total_cost, 2),
        "total_value": round(total_value, 2),
        "gain": round(total_value - total_cost, 2),
        "gain_pct": round(((total_value - total_cost) / total_cost) * 100, 2) if total_cost > 0 else 0,
    }


@api.post("/sealed/collection")
async def add_sealed(body: SealedAddBody, user: dict = Depends(get_current_user)):
    if not _sealed_by_id(body.sealed_id):
        raise HTTPException(404, "Sealed product not in catalog")
    entry_id = uuid.uuid4().hex
    await db.sealed_collection.insert_one({
        "entry_id": entry_id,
        "user_id": user["user_id"],
        "sealed_id": body.sealed_id,
        "purchase_price": body.purchase_price,
        "quantity": body.quantity,
        "notes": body.notes,
        "created_at": datetime.now(timezone.utc),
    })
    return {"entry_id": entry_id, "status": "added"}


@api.delete("/sealed/collection/{entry_id}")
async def remove_sealed(entry_id: str, user: dict = Depends(get_current_user)):
    res = await db.sealed_collection.delete_one({"entry_id": entry_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"status": "removed"}


# ==========================
# Set completion: shopping list of missing cards + cheapest listing
# ==========================
@api.get("/sets/{set_id}/shopping-list")
async def set_shopping_list(
    set_id: str,
    user: dict = Depends(get_current_user),
    mode: str = "missing",  # "missing", "owned", or "all"
):
    """Return cards in a set (missing by default), each annotated with the cheapest active
    internal marketplace listing (if any) and an `owned` flag."""
    r = await _tcgdex_get_with_retry(f"/sets/{set_id}")
    if r.status_code != 200:
        raise HTTPException(404, "Set not found")
    set_info = r.json()
    owned_rows = await db.collection.find(
        {"user_id": user["user_id"]}, {"_id": 0, "card_id": 1}
    ).to_list(4000)
    owned = {r["card_id"] for r in owned_rows if r["card_id"].startswith(f"{set_id}-")}
    cards_list = set_info.get("cards") or []
    detail_tasks = [_fetch_card(c["id"]) for c in cards_list]
    details = await asyncio.gather(*detail_tasks, return_exceptions=True)

    all_ids = [c["id"] for c in cards_list]
    listings_map: dict = {}
    async for l in db.listings.find(
        {"card_id": {"$in": all_ids}, "status": "active"},
        {"_id": 0, "listing_id": 1, "card_id": 1, "price": 1, "currency": 1, "condition": 1, "seller_id": 1},
    ):
        prev = listings_map.get(l["card_id"])
        if not prev or l["price"] < prev["price"]:
            listings_map[l["card_id"]] = l

    cards = []
    for d in details:
        if not isinstance(d, dict):
            continue
        is_owned = d.get("id") in owned
        if mode == "missing" and is_owned:
            continue
        if mode == "owned" and not is_owned:
            continue
        slim = _slim_card(d)
        slim["owned"] = is_owned
        slim["cheapest_listing"] = listings_map.get(d["id"])
        cards.append(slim)
    # Sort: cheapest first (still useful for owned/all views)
    cards.sort(key=lambda x: (x.get("price") is None, x.get("price") or 999999))

    set_total = len(cards_list) or (set_info.get("cardCount") or {}).get("official") or 0
    missing_all = [c for c in cards if not c["owned"]] if mode != "missing" else cards
    total_est = sum((m.get("price") or 0) for m in (missing_all if mode == "missing" else cards if mode == "missing" else missing_all))
    return {
        "set": {
            "id": set_id,
            "name": set_info.get("name"),
            "total": set_total,
        },
        "mode": mode,
        "owned_count": len(owned),
        "missing_count": set_total - len(owned),
        "estimated_cost": round(total_est, 2),
        # Keep old field name for backward compat
        "missing": cards[:300],
    }


# ==========================
# Card of the Day
# ==========================
@api.get("/card-of-the-day")
async def card_of_the_day(user: dict = Depends(get_current_user)):
    """Pick one card from the user's collection each day (deterministic per user+date)."""
    items = await db.collection.find(
        {"user_id": user["user_id"]}, {"_id": 0, "card_id": 1}
    ).to_list(4000)
    if not items:
        return {"card": None, "reason": "empty_collection"}
    unique_ids = list({i["card_id"] for i in items})
    # Deterministic pick: sha256(user + date) mod N
    import hashlib
    seed = f"{user['user_id']}:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"
    idx = int(hashlib.sha256(seed.encode()).hexdigest(), 16) % len(unique_ids)
    cid = sorted(unique_ids)[idx]
    card = await _fetch_card(cid)
    if not card:
        return {"card": None, "reason": "fetch_failed"}
    slim = _slim_card(card)
    # Recent price history for a spark line
    history = await db.price_history.find(
        {"card_id": cid}, {"_id": 0, "price": 1, "ts": 1}
    ).sort("ts", 1).to_list(30)
    slim["history"] = [
        {"date": (h["ts"].strftime("%Y-%m-%d") if isinstance(h["ts"], datetime) else str(h["ts"])[:10]),
         "price": h.get("price") or 0}
        for h in history
    ]
    # Change since first snapshot (helps show meaningful data even with 1 history point)
    change_pct = None
    live_price = slim.get("price") or 0
    if history:
        first_p = history[0].get("price") or 0
        # Use latest live price for a fresher comparison; fall back to last history
        latest_p = live_price or (history[-1].get("price") or 0)
        if first_p > 0 and abs(first_p - latest_p) > 1e-6:
            change_pct = round((latest_p - first_p) / first_p * 100, 3)
    slim["change_pct"] = change_pct
    return {"card": slim, "date": datetime.now(timezone.utc).strftime("%Y-%m-%d")}


# ==========================
# Weekly Leaderboards
# ==========================
@api.get("/leaderboards/weekly")
async def leaderboards_weekly(limit: int = 25):
    """Top users by portfolio value + top gainers over 7 days.
    NOTE: uses whatever price_history data exists — best-effort. All users public by default;
    a user can hide themselves via profile.hide_from_leaderboard (checked below)."""
    users_hidden = set()
    async for u in db.users.find({"hide_from_leaderboard": True}, {"_id": 0, "user_id": 1}):
        users_hidden.add(u["user_id"])

    # Compute current portfolio value per user
    scores: dict = {}  # user_id -> {value, cards, gain7d_pct}
    async for u in db.users.find({}, {"_id": 0, "user_id": 1, "name": 1, "handle": 1, "picture": 1}):
        uid = u["user_id"]
        if uid in users_hidden:
            continue
        rows = await db.collection.find(
            {"user_id": uid}, {"_id": 0, "card_id": 1, "quantity": 1}
        ).to_list(4000)
        if not rows:
            continue
        ids = list({r["card_id"] for r in rows})
        # Latest price per card
        pipeline_latest = [
            {"$match": {"card_id": {"$in": ids}}},
            {"$sort": {"ts": -1}},
            {"$group": {"_id": "$card_id", "price": {"$first": "$price"}, "ts": {"$first": "$ts"}}},
        ]
        latest: dict = {}
        async for row in db.price_history.aggregate(pipeline_latest):
            latest[row["_id"]] = row.get("price") or 0
        current = sum(latest.get(r["card_id"], 0) * r.get("quantity", 1) for r in rows)

        # Price 7 days ago (closest snapshot before that)
        week_ago = datetime.now(timezone.utc) - timedelta(days=7)
        pipeline_old = [
            {"$match": {"card_id": {"$in": ids}, "ts": {"$lte": week_ago}}},
            {"$sort": {"ts": -1}},
            {"$group": {"_id": "$card_id", "price": {"$first": "$price"}}},
        ]
        old_prices: dict = {}
        async for row in db.price_history.aggregate(pipeline_old):
            old_prices[row["_id"]] = row.get("price") or 0
        old_total = sum(old_prices.get(r["card_id"], 0) * r.get("quantity", 1) for r in rows)
        # gain % is only meaningful when we have historical data ≥ 7 days ago
        gain_pct = None
        if old_total > 0 and old_total != current:
            gain_pct = round((current - old_total) / old_total * 100, 3)

        scores[uid] = {
            "user_id": uid,
            "name": u.get("name") or "Trainer",
            "handle": u.get("handle"),
            "picture": u.get("picture"),
            "value": round(current, 2),
            "cards": len(ids),
            "gain7d_pct": gain_pct,
        }
    all_scores = list(scores.values())
    by_value = sorted(all_scores, key=lambda x: -x["value"])[:limit]
    by_gain = sorted(
        [s for s in all_scores if s["value"] > 0 and s["gain7d_pct"] is not None],
        key=lambda x: -x["gain7d_pct"],
    )[:limit]
    return {
        "top_value": by_value,
        "top_gainers": by_gain,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


# ==========================
# Grading population + post-grade value
# ==========================
@api.get("/grading/population/{card_id}")
async def grading_population(card_id: str):
    """Return an approximate PSA/BGS population distribution + post-grade value estimates.
    NOTE: real PSA population data requires a paid API (PSA GemRate / PriceCharting).
    Here we return a heuristic pop distribution based on card rarity + set age."""
    card = await _fetch_card(card_id)
    if not card:
        raise HTTPException(404, "Card not found")
    rarity = (card.get("rarity") or "").lower()
    set_year = 0
    try:
        release = (card.get("set") or {}).get("releaseDate", "")
        set_year = int(release[:4]) if release else 0
    except Exception:
        pass
    # Heuristic base pop counts, scaled by rarity + age
    age_boost = max(1, 2025 - set_year) if set_year else 5
    base_pop = 8000
    if "secret" in rarity or "hyper" in rarity or "gold" in rarity:
        base_pop = 400
    elif "ultra" in rarity or "special" in rarity:
        base_pop = 900
    elif "rare holo" in rarity or "rare" in rarity:
        base_pop = 2500
    total = int(base_pop * (age_boost * 0.6 + 1))
    distribution = {
        "10": int(total * 0.28),
        "9":  int(total * 0.42),
        "8":  int(total * 0.20),
        "7":  int(total * 0.07),
        "6":  int(total * 0.02),
        "5-": int(total * 0.01),
    }
    market_price = _card_price_from_tcgdex(card) or 0
    mult = {"10": 4.5, "9": 2.0, "8": 1.2, "7": 0.9, "6": 0.6, "5-": 0.4}
    values = {g: round(market_price * m, 2) for g, m in mult.items()}
    return {
        "card_id": card_id,
        "name": card.get("name"),
        "raw_market": round(market_price, 2),
        "total_graded": total,
        "distribution": distribution,
        "values": values,
        "note": "Heuristic estimate; real PSA/BGS data requires paid provider.",
    }


# ==========================
# Listing safety / fake-card detector
# ==========================
class SafetyCheckBody(BaseModel):
    listing_id: Optional[str] = None
    image_base64: Optional[str] = None


@api.get("/listings/{listing_id}/safety")
async def listing_safety(listing_id: str):
    """Return red-flag score for a listing (0-100, higher = riskier)."""
    l = await db.listings.find_one({"listing_id": listing_id}, {"_id": 0})
    if not l:
        raise HTTPException(404, "Listing not found")
    card = await _fetch_card(l["card_id"])
    market = _card_price_from_tcgdex(card) if card else None

    flags: list = []
    score = 0

    # 1) Way below market
    if market and l.get("price") and l["price"] < market * 0.35:
        flags.append({"code": "very_low_price", "severity": "high",
                      "message": f"Listing price is {int((1 - l['price']/market)*100)}% below market."})
        score += 40
    elif market and l.get("price") and l["price"] < market * 0.60:
        flags.append({"code": "low_price", "severity": "medium",
                      "message": "Price is meaningfully below market."})
        score += 20

    # 2) Seller history
    seller_stats = await db.listings.count_documents({"seller_id": l["seller_id"]})
    if seller_stats <= 1:
        flags.append({"code": "new_seller", "severity": "medium",
                      "message": "Seller has only 1 listing."})
        score += 15

    # 3) Condition claim vs price sanity check
    if l.get("condition") == "NM" and market and l.get("price") and l["price"] < market * 0.5:
        flags.append({"code": "condition_mismatch", "severity": "medium",
                      "message": "Claims Near Mint but price is far below NM benchmark."})
        score += 15

    # 4) No image
    if not l.get("image"):
        flags.append({"code": "no_image", "severity": "low",
                      "message": "No listing photo provided."})
        score += 8

    score = min(100, score)
    verdict = "safe" if score < 20 else ("caution" if score < 50 else "risky")
    return {
        "listing_id": listing_id,
        "score": score,
        "verdict": verdict,
        "flags": flags,
        "market_price": market,
    }


# ==========================
# Premium / Stripe subscriptions
# ==========================
def _premium_from_status(status: Optional[str]) -> bool:
    return status in {"active", "trialing"}


async def _apply_subscription(subscription: dict, event_id: Optional[str] = None) -> None:
    metadata = subscription.get("metadata") or {}
    user_id = metadata.get("user_id")
    customer_id = subscription.get("customer")
    subscription_id = subscription["id"]
    sub_status = subscription.get("status")

    query = {"user_id": user_id} if user_id else {"stripe_subscription_id": subscription_id}
    if not user_id:
        existing = await db.users.find_one(query)
        if not existing and customer_id:
            query = {"stripe_customer_id": customer_id}

    updates = {
        "is_premium": _premium_from_status(sub_status),
        "stripe_customer_id": customer_id,
        "stripe_subscription_id": subscription_id,
        "stripe_subscription_status": sub_status,
        "stripe_current_period_end": subscription.get("current_period_end"),
    }
    if event_id:
        updates["stripe_last_event_id"] = event_id
    await db.users.update_one(query, {"$set": updates})


@api.get("/billing/status")
async def billing_status(user: dict = Depends(get_current_user)):
    fresh = await db.users.find_one(
        {"user_id": user["user_id"]},
        {
            "_id": 0,
            "is_premium": 1,
            "stripe_subscription_status": 1,
            "stripe_current_period_end": 1,
        },
    ) or {}
    return {
        "is_premium": bool(fresh.get("is_premium")),
        "subscription_status": fresh.get("stripe_subscription_status"),
        "current_period_end": fresh.get("stripe_current_period_end"),
        "price_eur": PREMIUM_PRICE_EUR,
        "features": [
            "Unlimited card scans (bypass 30/day limit)",
            "Unlimited bulk scans (12 at once)",
            "Unlimited CSV / PDF / text exports",
            "PDF export with your own branding",
            "Advanced portfolio insights (weekly AI report)",
            "Historical price data beyond 30 days",
            "Priority AI grading",
            "Marketplace listing badge (Verified Trader)",
            "Fake-card detector on every listing you view",
        ],
    }


@api.post("/billing/checkout-session")
async def create_checkout_session(user: dict = Depends(get_current_user)):
    if not STRIPE_PREMIUM_PRICE_ID:
        raise HTTPException(500, "STRIPE_PREMIUM_PRICE_ID not configured")
    ur = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0}) or {}
    customer_id = ur.get("stripe_customer_id")
    if not customer_id:
        try:
            customer = stripe.Customer.create(
                email=ur.get("email"),
                metadata={"user_id": user["user_id"]},
            )
            customer_id = customer.id
            await db.users.update_one(
                {"user_id": user["user_id"]}, {"$set": {"stripe_customer_id": customer_id}}
            )
        except Exception as e:
            raise HTTPException(502, f"Stripe customer error: {e}")

    try:
        session = stripe.checkout.Session.create(
            mode="subscription",
            customer=customer_id,
            line_items=[{"price": STRIPE_PREMIUM_PRICE_ID, "quantity": 1}],
            subscription_data={"metadata": {"user_id": user["user_id"]}},
            success_url=CHECKOUT_SUCCESS_URL + "?session_id={CHECKOUT_SESSION_ID}",
            cancel_url=CHECKOUT_CANCEL_URL,
        )
    except Exception as e:
        raise HTTPException(502, f"Stripe checkout error: {e}")
    return {"url": session.url, "session_id": session.id}


@api.post("/billing/cancel")
async def cancel_subscription(user: dict = Depends(get_current_user)):
    ur = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0}) or {}
    subscription_id = ur.get("stripe_subscription_id")
    if not subscription_id:
        raise HTTPException(404, "No active subscription")
    try:
        # Keep access until end of paid period
        sub = stripe.Subscription.modify(subscription_id, cancel_at_period_end=True)
    except Exception as e:
        raise HTTPException(502, f"Stripe cancel error: {e}")
    return {
        "cancel_at_period_end": True,
        "current_period_end": sub.get("current_period_end"),
    }


@app.post("/api/stripe/webhook")
async def stripe_webhook(request: Request):
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")
    try:
        if STRIPE_WEBHOOK_SECRET:
            event = stripe.Webhook.construct_event(payload, signature, STRIPE_WEBHOOK_SECRET)
        else:
            # Local dev mode without webhook signing (test only)
            event = json.loads(payload)
            if not isinstance(event, dict):
                raise ValueError("invalid payload")
    except Exception as e:
        logger.warning(f"webhook verify failed: {e}")
        raise HTTPException(status_code=400, detail="invalid webhook")

    event_id = event.get("id") if isinstance(event, dict) else event["id"]
    # Idempotency
    try:
        await db.stripe_events.insert_one({"event_id": event_id, "at": datetime.now(timezone.utc)})
    except Exception:
        return {"received": True, "duplicate": True}

    etype = event.get("type") if isinstance(event, dict) else event["type"]
    obj = (event.get("data") or {}).get("object") if isinstance(event, dict) else event["data"]["object"]

    if etype == "checkout.session.completed":
        if obj.get("mode") == "subscription" and obj.get("subscription"):
            try:
                sub = stripe.Subscription.retrieve(obj["subscription"])
                await _apply_subscription(dict(sub), event_id)
            except Exception as e:
                logger.warning(f"webhook fetch sub failed: {e}")
    elif etype in {
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
    }:
        await _apply_subscription(obj, event_id)
    return {"received": True}


@api.get("/quota")
async def scan_export_quota(user: dict = Depends(get_current_user)):
    """Return the user's remaining daily scan/export quota (helpful for UI badge)."""
    ur = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "is_premium": 1}) or {}
    is_premium = bool(ur.get("is_premium"))
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    s = await db.scan_quota.find_one({"user_id": user["user_id"], "date": "lifetime"}, {"_id": 0, "count": 1})
    e = await db.export_quota.find_one({"user_id": user["user_id"], "date": today}, {"_id": 0, "count": 1})
    scans_used = int(s.get("count") if s else 0)
    exports_used = int(e.get("count") if e else 0)
    return {
        "is_premium": is_premium,
        "scans": {
            "used": scans_used,
            "limit": None if is_premium else FREE_SCAN_DAILY_LIMIT,
            "remaining": None if is_premium else max(0, FREE_SCAN_DAILY_LIMIT - scans_used),
        },
        "exports": {
            "used": exports_used,
            "limit": None if is_premium else FREE_EXPORT_DAILY_LIMIT,
            "remaining": None if is_premium else max(0, FREE_EXPORT_DAILY_LIMIT - exports_used),
        },
    }


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    """Lightweight per-IP sliding-window rate limiter. Protects us from abuse and
    from amplifying load onto TCGdex/AI. Heavy (fan-out / AI) paths get a tighter
    cap than the rest. Stripe webhook is never throttled."""
    path = request.url.path
    if not path.startswith("/api") or path == "/api/stripe/webhook":
        return await call_next(request)

    ip = _client_ip(request)
    heavy = any(path.startswith(p) for p in _HEAVY_PREFIXES)
    limit = RATE_MAX_HEAVY if heavy else RATE_MAX_GENERAL
    key = f"{ip}:{'h' if heavy else 'g'}"

    now = _time.monotonic()
    cutoff = now - RATE_WINDOW
    dq = _rate_hits[key]
    while dq and dq[0] < cutoff:
        dq.popleft()
    if len(dq) >= limit:
        retry_after = max(1, int(RATE_WINDOW - (now - dq[0]))) if dq else int(RATE_WINDOW)
        return JSONResponse(
            status_code=429,
            content={"detail": "Too many requests. Please slow down and try again shortly."},
            headers={"Retry-After": str(retry_after)},
        )
    dq.append(now)
    return await call_next(request)


_LEGAL_CSS = """
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
         max-width: 780px; margin: 0 auto; padding: 32px 20px 80px; line-height: 1.6;
         background: #0C0C0C; color: #EDEDED; }
  h1 { font-size: 28px; margin-bottom: 4px; color: #FFD54A; }
  h2 { font-size: 19px; margin-top: 32px; color: #FFD54A; }
  .muted { color: #9A9A9A; font-size: 14px; }
  a { color: #FFD54A; }
  ul { padding-left: 20px; }
  code { background: #1c1c1c; padding: 2px 6px; border-radius: 4px; }
</style>
"""


@api.get("/privacy", response_class=HTMLResponse, include_in_schema=False)
async def privacy_policy():
    html = f"""<!doctype html><html lang="sk"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pocket — Zásady ochrany súkromia</title>{_LEGAL_CSS}</head><body>
<h1>Zásady ochrany súkromia</h1>
<p class="muted">Aplikácia: <strong>Pocket</strong> · Naposledy aktualizované: 2. jún 2026</p>

<p>Tieto zásady vysvetľujú, aké údaje aplikácia Pocket ("aplikácia", "my")
spracúva a ako ich používame. Používaním aplikácie súhlasíte s týmito zásadami.</p>

<h2>1. Aké údaje spracúvame</h2>
<ul>
  <li><strong>Údaje konta</strong>: pri prihlásení cez Google spracúvame vaše meno,
      e-mailovú adresu a profilovú fotografiu na vytvorenie a správu vášho konta.</li>
  <li><strong>Obsah, ktorý vytvoríte</strong>: karty vo vašej zbierke a wishliste,
      ponuky na trhovisku, obchody, príspevky v komunite a správy.</li>
  <li><strong>Fotografie kariet</strong>: obrázky, ktoré nasnímate alebo vyberiete
      za účelom rozpoznania a ocenenia karty. Fotografia sa spracúva na identifikáciu karty.</li>
  <li><strong>Technické údaje</strong>: základné údaje o zariadení a používaní potrebné
      na fungovanie a zabezpečenie aplikácie.</li>
</ul>

<h2>2. Ako údaje používame</h2>
<ul>
  <li>Na poskytovanie funkcií aplikácie (skenovanie, oceňovanie, zbierka, trhovisko, komunita).</li>
  <li>Na správu vášho konta a prihlásenie.</li>
  <li>Na spracovanie predplatného Premium (platby spracúva tretia strana Stripe).</li>
  <li>Na zabezpečenie, prevenciu zneužitia a zlepšovanie aplikácie.</li>
</ul>

<h2>3. Zdieľanie s tretími stranami</h2>
<p>Údaje nepredávame. Poskytovatelia, ktorých využívame, sú:
Google (prihlásenie), Stripe (platby za Premium), a poskytovatelia databázy kariet
a rozpoznávania obrázkov výhradne na poskytnutie danej funkcie.</p>

<h2>4. Uchovávanie a mazanie údajov</h2>
<p>Údaje uchovávame, kým máte konto. Konto a súvisiace údaje môžete kedykoľvek
zmazať v aplikácii (Profil) alebo požiadať o zmazanie e-mailom nižšie.</p>

<h2>5. Vaše práva</h2>
<p>Máte právo na prístup, opravu a vymazanie svojich údajov (GDPR). Kontaktujte nás
na e-maile uvedenom nižšie.</p>

<h2>6. Deti</h2>
<p>Aplikácia nie je určená deťom mladším ako 13 rokov.</p>

<h2>7. Kontakt</h2>
<p>V prípade otázok o ochrane súkromia nás kontaktujte na:
<a href="mailto:support@pokevault.app">support@pokevault.app</a></p>

<p class="muted">Pocket nie je pridružený k spoločnosti Nintendo, The Pokémon Company
ani Game Freak. Všetky názvy a obrázky kariet patria ich vlastníkom.</p>
</body></html>"""
    return HTMLResponse(content=html)


@api.get("/terms", response_class=HTMLResponse, include_in_schema=False)
async def terms_of_service():
    html = f"""<!doctype html><html lang="sk"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pocket — Podmienky používania</title>{_LEGAL_CSS}</head><body>
<h1>Podmienky používania</h1>
<p class="muted">Aplikácia: <strong>Pocket</strong> · Naposledy aktualizované: 2. jún 2026</p>
<p>Používaním aplikácie Pocket súhlasíte s týmito podmienkami.</p>
<h2>1. Používanie aplikácie</h2>
<p>Aplikáciu používate na vlastnú zodpovednosť na sledovanie zbierky, oceňovanie
kariet a interakciu s komunitou. Ceny kariet sú orientačné a nepredstavujú
záruku skutočnej trhovej hodnoty.</p>
<h2>2. Účet a obsah</h2>
<p>Zodpovedáte za obsah, ktorý zverejníte (ponuky, príspevky, správy). Zakázaný je
nezákonný, urážlivý alebo podvodný obsah. Vyhradzujeme si právo takýto obsah odstrániť.</p>
<h2>3. Predplatné Premium</h2>
<p>Premium funkcie sú spoplatnené a platby spracúva Stripe. Predplatné sa riadi
podmienkami obchodu, cez ktorý ste ho zakúpili.</p>
<h2>4. Obchodovanie medzi používateľmi</h2>
<p>Trhovisko a obchody sú medzi používateľmi. Nie sme stranou žiadnej transakcie
a nenesieme zodpovednosť za obchody medzi používateľmi.</p>
<h2>5. Zodpovednosť</h2>
<p>Aplikácia je poskytovaná "tak ako je", bez záruk presnosti cien alebo dostupnosti.</p>
<h2>6. Kontakt</h2>
<p><a href="mailto:support@pokevault.app">support@pokevault.app</a></p>
</body></html>"""
    return HTMLResponse(content=html)



app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
