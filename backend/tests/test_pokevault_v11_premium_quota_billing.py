"""Iteration 11 tests: free-tier quotas, billing endpoints, scan cache, quota endpoint.

These tests spin up their own dedicated free-tier and premium users to isolate
quota state from the shared (premium) worker fixture user.
"""
import base64
import io
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from PIL import Image

BASE_URL = "http://localhost:8001"


# ---------- helpers ----------
def _mk_user(mongo, is_premium: bool):
    suffix = uuid.uuid4().hex[:8]
    uid = f"user_v11_{'prem' if is_premium else 'free'}_{suffix}"
    email = f"v11_{suffix}@example.com"
    token = f"v11-tok-{suffix}"
    now = datetime.now(timezone.utc)
    mongo.users.insert_one({
        "user_id": uid, "email": email, "name": f"V11{suffix}",
        "picture": None, "created_at": now, "last_login": now,
        "is_premium": is_premium,
    })
    mongo.user_sessions.insert_one({
        "session_token": token, "user_id": uid,
        "created_at": now, "expires_at": now + timedelta(days=1),
    })
    return {"user_id": uid, "email": email, "token": token,
            "headers": {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}}


def _cleanup_user(mongo, u):
    mongo.users.delete_many({"user_id": u["user_id"]})
    mongo.user_sessions.delete_many({"user_id": u["user_id"]})
    mongo.scan_quota.delete_many({"user_id": u["user_id"]})
    mongo.export_quota.delete_many({"user_id": u["user_id"]})


def _tiny_jpeg_b64(seed: int = 1) -> str:
    """Tiny 32×32 solid-color JPEG (fast phash + cheap AI tokens)."""
    img = Image.new("RGB", (32, 32), color=(seed % 255, (seed * 3) % 255, (seed * 7) % 255))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=70)
    return base64.b64encode(buf.getvalue()).decode("ascii")


@pytest.fixture
def free_user(mongo):
    u = _mk_user(mongo, is_premium=False)
    yield u
    _cleanup_user(mongo, u)


@pytest.fixture
def premium_user(mongo):
    u = _mk_user(mongo, is_premium=True)
    yield u
    _cleanup_user(mongo, u)


# ---------- 1. Free-tier scan quota ----------
class TestScanQuota:
    def test_free_user_hits_scan_limit_at_31(self, free_user, mongo):
        # Preload quota to 30 to avoid 30 real AI calls
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        mongo.scan_quota.update_one(
            {"user_id": free_user["user_id"], "date": today},
            {"$set": {"count": 30, "user_id": free_user["user_id"], "date": today}},
            upsert=True,
        )
        r = requests.post(
            f"{BASE_URL}/api/scan",
            headers=free_user["headers"],
            json={"image_base64": _tiny_jpeg_b64(1)},
            timeout=30,
        )
        assert r.status_code == 429, f"expected 429, got {r.status_code}: {r.text[:200]}"
        body = r.json()
        detail = body.get("detail", "")
        assert "Daily scan limit reached" in detail
        assert "Premium" in detail

    def test_premium_user_bypasses_scan_limit(self, premium_user, mongo):
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        mongo.scan_quota.update_one(
            {"user_id": premium_user["user_id"], "date": today},
            {"$set": {"count": 500, "user_id": premium_user["user_id"], "date": today}},
            upsert=True,
        )
        r = requests.post(
            f"{BASE_URL}/api/scan",
            headers=premium_user["headers"],
            json={"image_base64": _tiny_jpeg_b64(2)},
            timeout=60,
        )
        # Should NOT be 429 — anything else (200 / 502 / 500 vision failure) is fine
        assert r.status_code != 429, f"premium user incorrectly rate-limited: {r.text[:200]}"

    def test_different_users_have_separate_quota(self, mongo):
        u_a = _mk_user(mongo, is_premium=False)
        u_b = _mk_user(mongo, is_premium=False)
        try:
            today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            # Exhaust A
            mongo.scan_quota.update_one(
                {"user_id": u_a["user_id"], "date": today},
                {"$set": {"count": 30, "user_id": u_a["user_id"], "date": today}},
                upsert=True,
            )
            ra = requests.post(f"{BASE_URL}/api/scan", headers=u_a["headers"],
                               json={"image_base64": _tiny_jpeg_b64(3)}, timeout=30)
            assert ra.status_code == 429
            # B should still have quota available (quota check passes; vision may fail after)
            rb = requests.post(f"{BASE_URL}/api/scan", headers=u_b["headers"],
                               json={"image_base64": _tiny_jpeg_b64(4)}, timeout=60)
            assert rb.status_code != 429, f"user B wrongly rate-limited: {rb.text[:200]}"
        finally:
            _cleanup_user(mongo, u_a)
            _cleanup_user(mongo, u_b)


# ---------- 2. Free-tier export quota ----------
class TestExportQuota:
    def test_free_export_second_call_429(self, free_user):
        r1 = requests.get(f"{BASE_URL}/api/collection/export", headers=free_user["headers"], timeout=15)
        assert r1.status_code == 200, r1.text[:200]
        r2 = requests.get(f"{BASE_URL}/api/collection/export", headers=free_user["headers"], timeout=15)
        assert r2.status_code == 429
        assert "Daily export limit reached" in r2.json().get("detail", "")

    def test_free_export_text_shares_quota(self, free_user, mongo):
        # First CSV export consumes the free daily export
        r1 = requests.get(f"{BASE_URL}/api/collection/export", headers=free_user["headers"], timeout=15)
        assert r1.status_code == 200
        r2 = requests.get(f"{BASE_URL}/api/collection/export/text", headers=free_user["headers"], timeout=15)
        assert r2.status_code == 429
        assert "Daily export limit reached" in r2.json().get("detail", "")

    def test_premium_export_unlimited(self, premium_user):
        for _ in range(3):
            r = requests.get(f"{BASE_URL}/api/collection/export", headers=premium_user["headers"], timeout=15)
            assert r.status_code == 200


# ---------- 3. GET /api/quota ----------
class TestQuotaEndpoint:
    def test_free_user_quota_shape(self, free_user):
        r = requests.get(f"{BASE_URL}/api/quota", headers=free_user["headers"], timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["is_premium"] is False
        assert d["scans"]["limit"] == 30
        assert d["exports"]["limit"] == 1
        assert d["scans"]["remaining"] == 30
        assert d["exports"]["remaining"] == 1
        assert d["scans"]["used"] == 0

    def test_premium_user_null_limits(self, premium_user):
        r = requests.get(f"{BASE_URL}/api/quota", headers=premium_user["headers"], timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["is_premium"] is True
        assert d["scans"]["limit"] is None
        assert d["scans"]["remaining"] is None
        assert d["exports"]["limit"] is None
        assert d["exports"]["remaining"] is None

    def test_quota_endpoint_reflects_usage(self, free_user):
        # do one export to bump count
        r0 = requests.get(f"{BASE_URL}/api/collection/export", headers=free_user["headers"], timeout=15)
        assert r0.status_code == 200
        r = requests.get(f"{BASE_URL}/api/quota", headers=free_user["headers"], timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["exports"]["used"] == 1
        assert d["exports"]["remaining"] == 0


# ---------- 4. Perceptual-hash cache ----------
class TestScanCache:
    def test_second_scan_returns_cache_hit(self, premium_user, mongo):
        img = _tiny_jpeg_b64(42)
        r1 = requests.post(
            f"{BASE_URL}/api/scan",
            headers=premium_user["headers"],
            json={"image_base64": img},
            timeout=120,
        )
        if r1.status_code != 200:
            pytest.skip(f"AI provider unreachable, cannot test cache: {r1.status_code} {r1.text[:120]}")
        d1 = r1.json()
        # If no best_match, nothing was cached — skip
        if not d1.get("best_match"):
            pytest.skip("first scan yielded no best_match, cache not populated")
        assert d1.get("cache_hit") is False
        # Second call with the exact same image
        r2 = requests.post(
            f"{BASE_URL}/api/scan",
            headers=premium_user["headers"],
            json={"image_base64": img},
            timeout=30,
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2.get("cache_hit") is True
        assert (d2.get("best_match") or {}).get("card_id") == d1["best_match"]["card_id"]


# ---------- 5. Stripe billing endpoints ----------
class TestBilling:
    def test_billing_status_new_user(self, free_user):
        r = requests.get(f"{BASE_URL}/api/billing/status", headers=free_user["headers"], timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["is_premium"] is False
        assert d["subscription_status"] is None
        assert d["price_eur"] == 4.99
        assert isinstance(d["features"], list) and len(d["features"]) >= 5

    def test_billing_status_premium_user(self, premium_user):
        r = requests.get(f"{BASE_URL}/api/billing/status", headers=premium_user["headers"], timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["is_premium"] is True

    def test_checkout_session_missing_price_id(self, free_user):
        # We expect env not set → 500 with the specific detail
        r = requests.post(
            f"{BASE_URL}/api/billing/checkout-session",
            headers=free_user["headers"],
            timeout=10,
        )
        # Only meaningful when env var is genuinely missing
        if os.environ.get("STRIPE_PREMIUM_PRICE_ID"):
            pytest.skip("STRIPE_PREMIUM_PRICE_ID is set — cannot assert missing config")
        assert r.status_code == 500
        assert "STRIPE_PREMIUM_PRICE_ID not configured" in r.json().get("detail", "")

    def test_cancel_no_subscription_returns_404(self, free_user):
        r = requests.post(
            f"{BASE_URL}/api/billing/cancel",
            headers=free_user["headers"],
            timeout=10,
        )
        assert r.status_code == 404
        assert "No active subscription" in r.json().get("detail", "")

    def test_webhook_activates_premium_dev_mode(self, mongo):
        """When STRIPE_WEBHOOK_SECRET is empty, webhook accepts raw JSON and activates premium."""
        if os.environ.get("STRIPE_WEBHOOK_SECRET"):
            pytest.skip("STRIPE_WEBHOOK_SECRET set — dev mode fallback disabled")
        u = _mk_user(mongo, is_premium=False)
        try:
            payload = {
                "id": f"evt_test_{uuid.uuid4().hex[:8]}",
                "type": "customer.subscription.updated",
                "data": {
                    "object": {
                        "id": f"sub_test_{uuid.uuid4().hex[:8]}",
                        "status": "active",
                        "customer": f"cus_test_{uuid.uuid4().hex[:8]}",
                        "current_period_end": 9999999999,
                        "metadata": {"user_id": u["user_id"]},
                    }
                },
            }
            r = requests.post(f"{BASE_URL}/api/stripe/webhook", json=payload, timeout=10)
            assert r.status_code == 200, r.text[:200]
            assert r.json().get("received") is True

            fresh = mongo.users.find_one({"user_id": u["user_id"]})
            assert fresh is not None
            assert fresh.get("is_premium") is True
            assert fresh.get("stripe_subscription_status") == "active"
        finally:
            _cleanup_user(mongo, u)
            mongo.stripe_events.delete_many({})


# ---------- 6. Regression: scan response schema includes cache_hit ----------
class TestScanResponseSchema:
    def test_scan_response_has_cache_hit_field(self, premium_user):
        r = requests.post(
            f"{BASE_URL}/api/scan",
            headers=premium_user["headers"],
            json={"image_base64": _tiny_jpeg_b64(99)},
            timeout=120,
        )
        # We accept 502/500 if AI is down; only assert schema when 200
        if r.status_code != 200:
            pytest.skip(f"AI not reachable ({r.status_code}), skipping schema check")
        assert "cache_hit" in r.json()
