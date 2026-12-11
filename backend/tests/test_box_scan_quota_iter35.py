# Box scanner (/api/scan/box) + lifetime free scan quota tests (iteration 35)
import base64
import json
import os
from io import BytesIO

import pytest
import requests
from PIL import Image
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", os.environ.get("EXPO_BACKEND_URL", "")).rstrip("/")
EMAIL = "review@pokevault.app"
PASSWORD = "ReviewPass123"

mongo = MongoClient(os.environ["MONGO_URL"])[os.environ.get("DB_NAME", "pokevault")]


def _b64_variant(transform):
    img = Image.open("/tmp/box.png").convert("RGB")
    img = transform(img)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return base64.b64encode(buf.getvalue()).decode()


@pytest.fixture(scope="module")
def auth():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    d = r.json()
    tok = d.get("token") or d.get("access_token") or d.get("session_token")
    uid = (d.get("user") or {}).get("user_id")
    return {"h": {"Authorization": f"Bearer {tok}"}, "uid": uid}


def _quota_used(auth):
    r = requests.get(f"{BASE_URL}/api/quota", headers=auth["h"], timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


def _set_count(uid, n):
    mongo.scan_quota.update_one({"user_id": uid, "date": "lifetime"}, {"$set": {"count": n}}, upsert=True)


class TestBoxScan:
    # Quota endpoint shape
    def test_quota_shape(self, auth):
        _set_count(auth["uid"], 0)
        q = _quota_used(auth)
        print("quota:", q)
        assert q["scans"]["limit"] == 30
        assert q["scans"]["remaining"] == 30

    # Cached Surging Sparks box: correct set, top cards, sealed, no quota usage
    def test_box_scan_cached_surging_sparks(self, auth):
        body = json.load(open("/tmp/boxbody.json"))
        before = _quota_used(auth)["scans"]["used"]
        r = requests.post(f"{BASE_URL}/api/scan/box", headers=auth["h"], json=body, timeout=180)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["set"]["set_id"] == "sv08"
        assert d["set"]["name"] == "Surging Sparks"
        top = d["top_cards"]
        assert len(top) == 12
        prices = [c["price"] for c in top]
        assert prices == sorted(prices, reverse=True)
        for c in top:
            assert c["card_id"] and c["name"] and isinstance(c["price"], (int, float))
        names = [s.get("name", "") for s in d["sealed"]]
        print("sealed:", names, "cache_hit:", d["cache_hit"])
        assert any("Elite Trainer Box" in n or "ETB" in n for n in names)
        assert any("Booster Box" in n for n in names)
        assert all("gain_pct" in s for s in d["sealed"])
        # repeat -> cache hit, no quota consumed
        r2 = requests.post(f"{BASE_URL}/api/scan/box", headers=auth["h"], json=body, timeout=180)
        assert r2.status_code == 200
        assert r2.json()["cache_hit"] is True
        after = _quota_used(auth)["scans"]["used"]
        assert after == before + (0 if d["cache_hit"] else 1)

    # Non-cached (mirrored image -> new phash) consumes exactly one scan
    def test_box_scan_noncached_consumes_quota(self, auth):
        b64 = _b64_variant(lambda i: i.transpose(Image.FLIP_LEFT_RIGHT))
        before = _quota_used(auth)["scans"]["used"]
        r = requests.post(f"{BASE_URL}/api/scan/box", headers=auth["h"], json={"image_base64": b64}, timeout=180)
        assert r.status_code == 200, r.text
        d = r.json()
        print("noncached set:", d.get("set"), "cache_hit:", d["cache_hit"], "rec:", d.get("recognition"))
        after = _quota_used(auth)["scans"]["used"]
        if d["cache_hit"]:
            pytest.skip("variant hit cache unexpectedly")
        assert after == before + 1

    # At 30 used, a new non-cached scan returns 429 without consuming
    def test_box_scan_limit_429(self, auth):
        _set_count(auth["uid"], 30)
        b64 = _b64_variant(lambda i: i.rotate(90, expand=True))
        r = requests.post(f"{BASE_URL}/api/scan/box", headers=auth["h"], json={"image_base64": b64}, timeout=60)
        print("429 resp:", r.status_code, r.text[:200])
        q = _quota_used(auth)
        assert r.status_code == 429
        assert q["scans"]["used"] == 30
        assert q["scans"]["remaining"] == 0
        # cached image still works at limit
        body = json.load(open("/tmp/boxbody.json"))
        r2 = requests.post(f"{BASE_URL}/api/scan/box", headers=auth["h"], json=body, timeout=60)
        assert r2.status_code == 200 and r2.json()["cache_hit"] is True

    # Unauthenticated access rejected
    def test_box_scan_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/scan/box", json={"image_base64": "x"}, timeout=30)
        assert r.status_code in (401, 403)

    def test_zz_reset(self, auth):
        _set_count(auth["uid"], 0)
        assert _quota_used(auth)["scans"]["used"] == 0
