"""Iteration 30 — Scan recognition test for Charmander 008/078 (Pokémon GO)."""
import base64
import io
import os
import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://ebc84ddc-1f88-44e5-a0ad-c8012a036037.preview.emergentagent.com").rstrip("/")
EMAIL = "review@pokevault.app"
PASSWORD = "ReviewPass123"
IMG_PATH = "/tmp/char.jpg"


# ---- Shared fixtures ----
@pytest.fixture(scope="module")
def token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=30)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    tok = r.json().get("session_token")
    assert tok, "no session_token"
    return tok


@pytest.fixture(scope="module")
def auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _b64(path):
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def _b64_cropped(path, crop_pct=0.05):
    """Crop crop_pct from each edge to defeat perceptual-hash cache."""
    im = Image.open(path).convert("RGB")
    w, h = im.size
    dx, dy = int(w * crop_pct), int(h * crop_pct)
    im2 = im.crop((dx, dy, w - dx, h - dy))
    buf = io.BytesIO()
    im2.save(buf, format="JPEG", quality=90)
    return base64.b64encode(buf.getvalue()).decode("ascii")


# ---- Scan recognition tests ----
def test_scan_charmander_original(auth_headers):
    body = {"image_base64": _b64(IMG_PATH)}
    r = requests.post(f"{BASE_URL}/api/scan", headers=auth_headers, json=body, timeout=120)
    assert r.status_code == 200, f"{r.status_code} {r.text[:500]}"
    data = r.json()
    rec = data.get("recognition") or {}
    print("ORIG recognition:", rec)
    print("ORIG best_match:", data.get("best_match"))
    print("ORIG cache_hit:", data.get("cache_hit"))
    print("ORIG matches[0]:", (data.get("matches") or [{}])[0])
    assert (rec.get("name") or "").lower() == "charmander"
    assert str(rec.get("number")) in ("008", "8")
    # Total/set checks (lenient on key name)
    total = rec.get("total") or rec.get("set_total")
    assert total is None or str(total) in ("078", "78")
    set_name = (rec.get("set_name") or rec.get("set") or "").lower()
    assert "pok" in set_name and "go" in set_name, f"unexpected set_name: {rec.get('set_name')}"
    matches = data.get("matches") or []
    assert matches, "no matches returned"
    assert matches[0].get("card_id") == "swsh10.5-008", f"got {matches[0].get('card_id')}"


def test_scan_charmander_cropped_bypass_cache(auth_headers):
    """Crop image 5% from each edge to force a different perceptual-hash and real Gemini call."""
    body = {"image_base64": _b64_cropped(IMG_PATH, 0.05)}
    r = requests.post(f"{BASE_URL}/api/scan", headers=auth_headers, json=body, timeout=120)
    assert r.status_code == 200, f"{r.status_code} {r.text[:500]}"
    data = r.json()
    rec = data.get("recognition") or {}
    print("CROP recognition:", rec)
    print("CROP cache_hit:", data.get("cache_hit"))
    print("CROP matches[0]:", (data.get("matches") or [{}])[0])
    assert (rec.get("name") or "").lower() == "charmander"
    assert str(rec.get("number")) in ("008", "8")
    matches = data.get("matches") or []
    assert matches and matches[0].get("card_id") == "swsh10.5-008"
