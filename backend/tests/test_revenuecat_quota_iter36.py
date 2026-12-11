# Iteration 36: RevenueCat migration - quota counting (no server-side 429), cache-hit refund, quota endpoint
import os
import json
import time
import uuid
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                BASE_URL = line.strip().split("=", 1)[1]
BASE_URL = BASE_URL.rstrip("/")


def _env(key):
    with open("/app/backend/.env") as f:
        for line in f:
            if line.startswith(key + "="):
                return line.strip().split("=", 1)[1].strip('"')


db = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]
CARD_BODY = json.load(open("/tmp/body.json")) if os.path.exists("/tmp/body.json") else None


def _login(email, pw):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw}, timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d.get("session_token")
    return d["session_token"], d["user"]["user_id"]


@pytest.fixture(scope="module")
def review():
    tok, uid = _login("review@pokevault.app", "ReviewPass123")
    return {"h": {"Authorization": f"Bearer {tok}"}, "uid": uid}


@pytest.fixture(scope="module")
def fresh_user():
    # TEST_ user registered then verified directly in Mongo
    email = f"test_rc_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "TestPass123!", "name": "TEST_RC"}, timeout=30)
    assert r.status_code == 200, r.text
    db.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    tok, uid = _login(email, "TestPass123!")
    yield {"h": {"Authorization": f"Bearer {tok}"}, "uid": uid, "email": email}
    db.scan_quota.delete_many({"user_id": uid})
    db.user_sessions.delete_many({"user_id": uid})
    db.users.delete_one({"user_id": uid})


# --- quota endpoint
def test_quota_shape(review):
    r = requests.get(f"{BASE_URL}/api/quota", headers=review["h"], timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert "scans" in d and set(["used", "limit", "remaining"]) <= set(d["scans"].keys())
    assert isinstance(d["scans"]["used"], int)


def test_quota_requires_auth():
    r = requests.get(f"{BASE_URL}/api/quota", timeout=30)
    assert r.status_code in (401, 403)


def test_fresh_user_quota_zero(fresh_user):
    d = requests.get(f"{BASE_URL}/api/quota", headers=fresh_user["h"], timeout=30).json()
    assert d["scans"]["used"] == 0
    assert d["scans"]["limit"] == 30
    assert d["scans"]["remaining"] == 30


def test_quota_reflects_db_count(fresh_user):
    db.scan_quota.update_one({"user_id": fresh_user["uid"], "date": "lifetime"},
                             {"$set": {"count": 30}}, upsert=True)
    d = requests.get(f"{BASE_URL}/api/quota", headers=fresh_user["h"], timeout=30).json()
    assert d["scans"]["used"] == 30 and d["scans"]["remaining"] == 0


# --- scan at limit: no 429 (client-side gating by RevenueCat by design)
@pytest.mark.skipif(CARD_BODY is None, reason="no /tmp/body.json")
def test_scan_over_limit_not_429(fresh_user):
    db.scan_quota.update_one({"user_id": fresh_user["uid"], "date": "lifetime"},
                             {"$set": {"count": 30}}, upsert=True)
    r = requests.post(f"{BASE_URL}/api/scan", headers=fresh_user["h"], json=CARD_BODY, timeout=120)
    assert r.status_code == 200, f"{r.status_code} {r.text[:200]}"
    d = r.json()
    used = db.scan_quota.find_one({"user_id": fresh_user["uid"], "date": "lifetime"})["count"]
    print("cache_hit", d.get("cache_hit"), "best", bool(d.get("best_match")), "count", used)
    # refunded if cache hit or no match, else counted
    if d.get("cache_hit") or not d.get("best_match"):
        assert used == 30
    else:
        assert used == 31


@pytest.mark.skipif(CARD_BODY is None, reason="no /tmp/body.json")
def test_scan_cache_hit_no_increment(fresh_user):
    db.scan_quota.update_one({"user_id": fresh_user["uid"], "date": "lifetime"},
                             {"$set": {"count": 5}}, upsert=True)
    r1 = requests.post(f"{BASE_URL}/api/scan", headers=fresh_user["h"], json=CARD_BODY, timeout=120)
    assert r1.status_code == 200
    c1 = db.scan_quota.find_one({"user_id": fresh_user["uid"], "date": "lifetime"})["count"]
    r2 = requests.post(f"{BASE_URL}/api/scan", headers=fresh_user["h"], json=CARD_BODY, timeout=120)
    assert r2.status_code == 200
    d2 = r2.json()
    c2 = db.scan_quota.find_one({"user_id": fresh_user["uid"], "date": "lifetime"})["count"]
    print("r2 cache_hit", d2.get("cache_hit"), "c1", c1, "c2", c2)
    assert d2.get("cache_hit") is True, "second identical scan should be cache hit"
    assert c2 == c1, "cache-hit must not increment count"


def test_no_revenuecat_backend_endpoints():
    for p in ["/api/subscription", "/api/subscription/status", "/api/revenuecat/webhook", "/api/webhooks/revenuecat"]:
        r = requests.get(f"{BASE_URL}{p}", timeout=30)
        assert r.status_code in (404, 405), p
