"""PokeVault backend - Pokemon card tracker with AI recognition and market prices."""
import os
import uuid
import json
import base64
import logging
import asyncio
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Any

import httpx
from fastapi import FastAPI, APIRouter, HTTPException, Header, Depends
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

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
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
EMERGENT_PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
PUSH_BASE_URL = "https://integrations.emergentagent.com"

# --- HTTP clients ---
tcgdex_client = httpx.AsyncClient(base_url="https://api.tcgdex.net/v2/en", timeout=15.0)
push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL, headers={"X-Push-Key": EMERGENT_PUSH_KEY}, timeout=10.0
)
auth_client = httpx.AsyncClient(base_url="https://demobackend.emergentagent.com", timeout=15.0)
fx_client = httpx.AsyncClient(base_url="https://api.frankfurter.dev/v1", timeout=10.0)

# In-memory FX cache (refreshed every 6h)
_fx_cache: dict = {"ts": None, "rates": {"EUR": 1.0, "USD": 1.08, "GBP": 0.86}}

app = FastAPI(title="PokeVault API")
api = APIRouter(prefix="/api")


# ==========================
# Models
# ==========================
class SessionExchangeBody(BaseModel):
    session_id: str


class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str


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
    quantity: int = 1
    purchase_price: Optional[float] = None
    snapshot: Optional[CardSnapshot] = None


class UpdateCollectionBody(BaseModel):
    condition: Optional[str] = None
    quantity: Optional[int] = None
    purchase_price: Optional[float] = None


class WishlistBody(BaseModel):
    card_id: str
    target_price: Optional[float] = None
    snapshot: Optional[CardSnapshot] = None


class ScanBody(BaseModel):
    image_base64: str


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
    # cardmarket → EUR trend price
    cm = pricing.get("cardmarket") or {}
    if isinstance(cm, dict):
        val = cm.get("avg") or cm.get("trendPrice") or cm.get("avg30") or cm.get("avg7")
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


def _slim_card(card: dict) -> dict:
    """Shape a card object for the frontend."""
    base_price = _card_price_from_tcgdex(card)
    name = card.get("name") or ""
    set_name = (card.get("set") or {}).get("name") or ""
    q = f"{name} {set_name}".strip().replace(" ", "+")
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
        "buy_links": {
            "cardmarket": f"https://www.cardmarket.com/en/Pokemon/Products/Search?searchString={q}",
            "tcgplayer": f"https://www.tcgplayer.com/search/pokemon/product?q={q}",
        },
    }


async def _fetch_card(card_id: str) -> Optional[dict]:
    r = await tcgdex_client.get(f"/cards/{card_id}")
    if r.status_code != 200:
        return None
    return r.json()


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


@api.get("/sets")
async def list_sets():
    r = await tcgdex_client.get("/sets")
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail="TCGdex unavailable")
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

    r = await tcgdex_client.get("/cards", params=params)
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail="TCGdex unavailable")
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
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key missing")

    # strip data-uri prefix if present
    b64 = body.image_base64
    if "," in b64 and b64.strip().startswith("data:"):
        b64 = b64.split(",", 1)[1]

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
    # Extract JSON block
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    try:
        parsed = json.loads(text)
    except Exception:
        # last-ditch: try to find { ... }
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
        r = await tcgdex_client.get(
            "/cards", params={"name": f"like:{name}", "pagination:itemsPerPage": 60}
        )
        if r.status_code == 200:
            raw = r.json()
            # Fetch details in parallel for scoring (limit to first 30 to keep it snappy)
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

    return {
        "recognition": parsed,
        "matches": matches,
        "best_match": best_full,
    }


# ==========================
# Collection
# ==========================
async def _enrich_items(items: list) -> list:
    """Attach current price and image for each collection/wishlist item."""
    out = []
    for it in items:
        card = await _fetch_card(it["card_id"])
        if card:
            slim = _slim_card(card)
            base_price = slim.get("price")
            cond_prices = slim.get("prices_by_condition") or {}
            cond = it.get("condition", "NM")
            current = cond_prices.get(cond) or base_price
            it["current_price"] = current
            it["name"] = slim.get("name")
            it["image"] = slim.get("image_low")
            it["set_name"] = slim.get("set_name")
            it["rarity"] = slim.get("rarity")
        out.append(it)
    return out


@api.get("/collection")
async def get_collection(user: dict = Depends(get_current_user)):
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    items = await _enrich_items(items)
    total_value = sum((i.get("current_price") or 0) * (i.get("quantity", 1)) for i in items)
    total_cost = sum((i.get("purchase_price") or 0) * (i.get("quantity", 1)) for i in items)
    gain = total_value - total_cost
    gain_pct = (gain / total_cost * 100) if total_cost > 0 else 0.0
    return {
        "items": items,
        "total_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "gain": round(gain, 2),
        "gain_pct": round(gain_pct, 2),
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

    # Movers: per-card diff between latest and 7 days ago
    card_ids = list({i["card_id"] for i in enriched})
    since = datetime.now(timezone.utc) - timedelta(days=7)
    movers = []
    for cid in card_ids:
        entries = await db.price_history.find(
            {"card_id": cid, "ts": {"$gte": since}}, {"_id": 0}
        ).sort("ts", 1).to_list(30)
        if len(entries) >= 2:
            old = entries[0]["price"]
            new = entries[-1]["price"]
            if old and old > 0:
                pct = (new - old) / old * 100
                card_item = next((i for i in enriched if i["card_id"] == cid), {})
                movers.append(
                    {
                        "card_id": cid,
                        "name": card_item.get("name"),
                        "image": card_item.get("image"),
                        "price": new,
                        "change_pct": round(pct, 2),
                    }
                )
    movers.sort(key=lambda m: abs(m["change_pct"]), reverse=True)

    # Portfolio 7-day sparkline
    sparkline = await _portfolio_sparkline(user["user_id"], enriched, days=7)

    return {
        "total_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "gain": round(gain, 2),
        "gain_pct": round((gain / total_cost * 100) if total_cost > 0 else 0, 2),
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


@app.on_event("startup")
async def _startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.collection.create_index([("user_id", 1), ("card_id", 1)])
    await db.wishlist.create_index([("user_id", 1), ("card_id", 1)])
    await db.price_history.create_index([("card_id", 1), ("ts", -1)])
    await db.alerts.create_index([("user_id", 1), ("card_id", 1)])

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
    items = await db.collection.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(2000)
    items = await _enrich_items(items)
    lines = ["card_id,name,set_name,condition,quantity,purchase_price,current_price,value"]
    for it in items:
        qty = it.get("quantity", 1)
        cur = float(it.get("current_price") or 0)
        value = round(cur * qty, 2)
        row = [
            it.get("card_id", ""),
            (it.get("name") or "").replace(",", " "),
            (it.get("set_name") or "").replace(",", " "),
            it.get("condition", ""),
            str(qty),
            f"{it.get('purchase_price') or 0:.2f}",
            f"{cur:.2f}",
            f"{value:.2f}",
        ]
        lines.append(",".join(row))
    csv = "\n".join(lines)
    return {"filename": "pokevault_collection.csv", "csv": csv, "count": len(items)}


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
        e["pct"] = round(pct, 1)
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
    # For each day, sum (price × qty) using the latest observed price up to that day.
    # Simpler: bucket every history entry into its day, then compute daily portfolio total.
    buckets: dict = {}  # {date: {card_id: latest_price}}
    for it in items:
        entries = await db.price_history.find(
            {"card_id": it["card_id"], "ts": {"$gte": since}}, {"_id": 0}
        ).sort("ts", 1).to_list(days * 5 + 5)
        for e in entries:
            ts = e["ts"]
            day_key = ts.strftime("%Y-%m-%d") if isinstance(ts, datetime) else str(ts)[:10]
            b = buckets.setdefault(day_key, {})
            b[it["card_id"]] = (e["price"] or 0) * it.get("quantity", 1)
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


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
