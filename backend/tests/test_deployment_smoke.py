"""Deployment smoke test — verify backend boots + core APIs after .env/req fix."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else None
if not BASE_URL:
    # fallback to frontend/.env value
    from pathlib import Path
    for line in Path("/app/frontend/.env").read_text().splitlines():
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
            break

API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


# ---- Public / read endpoints ----
class TestPublicReads:
    def test_sets(self, s):
        r = s.get(f"{API}/sets", timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "sets" in data and isinstance(data["sets"], list)
        assert len(data["sets"]) > 0
        assert "set_id" in data["sets"][0]

    def test_cards_search(self, s):
        r = s.get(f"{API}/cards/search", params={"q": "pikachu", "limit": 5}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "cards" in data

    def test_variants(self, s):
        r = s.get(f"{API}/variants", timeout=15)
        assert r.status_code == 200, r.text

    def test_rates(self, s):
        r = s.get(f"{API}/rates", timeout=15)
        assert r.status_code == 200, r.text

    def test_leaderboards_weekly(self, s):
        r = s.get(f"{API}/leaderboards/weekly", timeout=20)
        assert r.status_code == 200, r.text


# ---- Auth flow ----
@pytest.fixture(scope="module")
def creds():
    return {
        "email": f"TEST_deploy_{uuid.uuid4().hex[:8]}@example.com",
        "password": "StrongPassw0rd!",
        "name": "Deploy Test",
    }


class TestAuthFlow:
    token = None

    def test_register(self, s, creds):
        r = s.post(f"{API}/auth/register", json=creds, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "session_token" in data and data["session_token"]
        assert data["user"]["email"] == creds["email"].casefold()
        TestAuthFlow.token = data["session_token"]

    def test_register_duplicate(self, s, creds):
        r = s.post(f"{API}/auth/register", json=creds, timeout=15)
        assert r.status_code == 400

    def test_login_success(self, s, creds):
        r = s.post(f"{API}/auth/login", json={"email": creds["email"], "password": creds["password"]}, timeout=15)
        assert r.status_code == 200, r.text
        assert "session_token" in r.json()

    def test_login_bad_password(self, s, creds):
        r = s.post(f"{API}/auth/login", json={"email": creds["email"], "password": "wrong-password"}, timeout=15)
        assert r.status_code == 401

    def test_login_unknown_email(self, s):
        r = s.post(f"{API}/auth/login", json={"email": "nobody_xx@example.com", "password": "x" * 10}, timeout=15)
        assert r.status_code == 401

    def test_me_valid(self, s, creds):
        assert TestAuthFlow.token, "register must run first"
        r = s.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {TestAuthFlow.token}"}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["email"] == creds["email"].casefold()

    def test_me_missing_token(self, s):
        r = s.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 401

    def test_me_invalid_token(self, s):
        r = s.get(f"{API}/auth/me", headers={"Authorization": "Bearer not-a-real-token"}, timeout=15)
        assert r.status_code == 401


# ---- Protected collection endpoints ----
class TestCollection:
    def test_collection_requires_auth(self, s):
        r = s.get(f"{API}/collection", timeout=15)
        assert r.status_code == 401

    def test_collection_with_token(self, s):
        assert TestAuthFlow.token
        r = s.get(f"{API}/collection", headers={"Authorization": f"Bearer {TestAuthFlow.token}"}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "items" in data and isinstance(data["items"], list)
        assert "total_value" in data

    def test_owned_ids_requires_auth(self, s):
        r = s.get(f"{API}/owned/ids", timeout=15)
        assert r.status_code == 401

    def test_owned_ids_with_token(self, s):
        assert TestAuthFlow.token
        r = s.get(f"{API}/owned/ids", headers={"Authorization": f"Bearer {TestAuthFlow.token}"}, timeout=20)
        assert r.status_code == 200, r.text
