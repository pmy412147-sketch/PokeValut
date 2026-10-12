"""Iter 31 regression:
- Collection: DELETE /api/collection/{entry_id} removes the entry and GET no longer returns it.
- Quota is lifetime: /api/quota reads scan_quota by date='lifetime' and limit is 30.
  POST /api/scan over the limit returns 429 and detail contains 'scans total'.
"""
import os
import asyncio

import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "pokevault")

EMAIL = "review@pokevault.app"
PASSWORD = "ReviewPass123"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=30)
    assert r.status_code == 200, f"login failed {r.status_code} {r.text[:200]}"
    tok = r.json()["session_token"]
    s.headers["Authorization"] = f"Bearer {tok}"
    yield s


@pytest.fixture(scope="module")
def user_id(session):
    r = session.get(f"{BASE_URL}/api/auth/me", timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["user_id"]


def _mongo_reset_quota(user_id: str, count: int) -> None:
    async def _run():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            db = client[DB_NAME]
            await db.scan_quota.update_one(
                {"user_id": user_id, "date": "lifetime"},
                {"$set": {"user_id": user_id, "date": "lifetime", "count": count}},
                upsert=True,
            )
        finally:
            client.close()
    asyncio.run(_run())


# --- Collection delete ---
class TestCollectionDelete:
    def test_add_then_delete_entry_is_removed(self, session):
        # Add a card to collection
        r = session.post(
            f"{BASE_URL}/api/collection",
            json={"card_id": "swsh10.5-008", "quantity": 1, "condition": "NM"},
            timeout=30,
        )
        assert r.status_code == 200, f"add failed {r.status_code} {r.text[:200]}"
        entry_id = r.json()["entry_id"]
        assert entry_id

        # Confirm it is listed
        r = session.get(f"{BASE_URL}/api/collection", timeout=30)
        assert r.status_code == 200
        ids = [it["entry_id"] for it in r.json()["items"]]
        assert entry_id in ids

        # Delete it
        r = session.delete(f"{BASE_URL}/api/collection/{entry_id}", timeout=30)
        assert r.status_code == 200, f"delete failed {r.status_code} {r.text[:200]}"
        assert r.json().get("status") == "ok"

        # Confirm it is gone
        r = session.get(f"{BASE_URL}/api/collection", timeout=30)
        assert r.status_code == 200
        ids = [it["entry_id"] for it in r.json()["items"]]
        assert entry_id not in ids

        # Deleting again returns 404
        r = session.delete(f"{BASE_URL}/api/collection/{entry_id}", timeout=30)
        assert r.status_code == 404


# --- Lifetime scan quota ---
class TestLifetimeScanQuota:
    def test_quota_endpoint_uses_lifetime_doc(self, session, user_id):
        # Set lifetime count to 7 and verify /api/quota reflects it with limit=30
        _mongo_reset_quota(user_id, 7)
        r = session.get(f"{BASE_URL}/api/quota", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["scans"]["limit"] == 30, body
        assert body["scans"]["used"] == 7, body
        assert body["scans"]["remaining"] == 23, body

    def test_scan_returns_429_when_lifetime_limit_reached(self, session, user_id):
        # Push lifetime count to 30 (the limit)
        _mongo_reset_quota(user_id, 30)
        r = session.post(f"{BASE_URL}/api/scan", json={"image_base64": "x"}, timeout=30)
        assert r.status_code == 429, f"expected 429, got {r.status_code} {r.text[:200]}"
        detail = r.json().get("detail", "")
        assert "scans total" in detail, f"detail missing 'scans total': {detail!r}"
        # After the rejected call, lifetime count must still be 30 (rolled back)
        r = session.get(f"{BASE_URL}/api/quota", timeout=30)
        assert r.status_code == 200
        assert r.json()["scans"]["used"] == 30

    def test_reset_quota_to_zero_at_end(self, session, user_id):
        _mongo_reset_quota(user_id, 0)
        r = session.get(f"{BASE_URL}/api/quota", timeout=30)
        assert r.status_code == 200
        assert r.json()["scans"]["used"] == 0
        assert r.json()["scans"]["remaining"] == 30
