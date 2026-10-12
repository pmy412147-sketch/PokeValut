"""Iteration 28: verify Google ID-token validation now returns 401 when
GOOGLE_WEB_CLIENT_ID is configured (not 500), email/password login still
works for the seeded reviewer account, and registration triggers
verification_sent without a server error."""

import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# -- Google OAuth config -------------------------------------------------
class TestGoogleAuth:
    def test_google_invalid_token_returns_401(self, api):
        r = api.post(
            f"{BASE_URL}/api/auth/google",
            json={"id_token": "not-a-real-token"},
            timeout=15,
        )
        # With GOOGLE_WEB_CLIENT_ID configured, invalid token must fail
        # verification → 401. 500 would mean config missing / crash.
        assert r.status_code == 401, (r.status_code, r.text)
        body = r.json()
        detail = body.get("detail") or body.get("message") or ""
        assert "Invalid Google ID token" in detail or "google" in detail.lower()

    def test_google_missing_body_returns_4xx(self, api):
        r = api.post(f"{BASE_URL}/api/auth/google", json={}, timeout=15)
        assert r.status_code in (400, 401, 422), (r.status_code, r.text)


# -- Email / password login ---------------------------------------------
class TestEmailLogin:
    def test_seeded_reviewer_login(self, api):
        r = api.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": "review@pokevault.app", "password": "ReviewPass123"},
            timeout=15,
        )
        assert r.status_code == 200, (r.status_code, r.text)
        data = r.json()
        assert "session_token" in data and data["session_token"]
        assert "user" in data and data["user"].get("email") == "review@pokevault.app"
        token = data["session_token"]

        me = api.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"},
            timeout=15,
        )
        assert me.status_code == 200
        assert me.json().get("email") == "review@pokevault.app"


# -- Registration + email verification ----------------------------------
class TestRegisterEmail:
    def test_register_returns_verification_sent(self, api):
        email = f"TEST_iter28_{uuid.uuid4().hex[:10]}@pokevault.app"
        r = api.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": email, "password": "TestPass123!", "name": "iter28"},
            timeout=30,
        )
        assert r.status_code in (200, 201), (r.status_code, r.text)
        data = r.json()
        # Backend returns {"status": "verification_sent", "email": email}
        assert data.get("status") == "verification_sent"
        assert data.get("email") == email.lower()
