"""Post-lockfile-regeneration regression smoke test.

Covers:
- GET /api/               (health)
- POST /api/auth/register  (new smoketest user)
- POST /api/auth/login     (seed user; re-register if missing)
- GET /api/sets            (public read)
- GET /api/home            (auth-required read)
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
                break
BASE_URL = BASE_URL.rstrip("/")

SEED_EMAIL = "review@pokevault.app"
SEED_PW = "ReviewPass123"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def smoke_user():
    return {
        "email": f"smoketest+{uuid.uuid4().hex[:8]}@example.com",
        "password": "Test1234",
        "name": "Smoke Test",
    }


@pytest.fixture(scope="module")
def seed_token(client):
    """Login (re-register if needed) and return a session token."""
    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": SEED_EMAIL, "password": SEED_PW})
    if r.status_code == 401:
        # Register the seed account and try again
        rr = client.post(f"{BASE_URL}/api/auth/register",
                         json={"email": SEED_EMAIL, "password": SEED_PW, "name": "Review User"})
        assert rr.status_code == 200, f"seed register failed: {rr.status_code} {rr.text}"
        return rr.json()["session_token"]
    assert r.status_code == 200, r.text
    return r.json()["session_token"]


class TestHealth:
    def test_root(self, client):
        r = client.get(f"{BASE_URL}/api/")
        assert r.status_code == 200, r.text
        data = r.json()
        # Accept several health shapes
        assert any(k in data for k in ("status", "message", "ok"))


class TestAuth:
    def test_register_new(self, client, smoke_user):
        r = client.post(f"{BASE_URL}/api/auth/register", json=smoke_user)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data.get("session_token"), str) and len(data["session_token"]) > 10
        u = data["user"]
        assert u["email"] == smoke_user["email"].lower()
        assert u["name"] == smoke_user["name"]
        assert "password_hash" not in u
        pytest.smoke_token = data["session_token"]

    def test_login_seed(self, client, seed_token):
        # seed_token fixture already exercised login (or re-register). Assert non-empty.
        assert isinstance(seed_token, str) and len(seed_token) > 10


class TestReads:
    def test_sets_public(self, client):
        r = client.get(f"{BASE_URL}/api/sets")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "sets" in data and isinstance(data["sets"], list) and len(data["sets"]) > 0

    def test_home_authed(self, client, seed_token):
        r = client.get(f"{BASE_URL}/api/home",
                       headers={"Authorization": f"Bearer {seed_token}"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, dict) and len(data) > 0

    def test_home_unauthed(self, client):
        r = client.get(f"{BASE_URL}/api/home")
        assert r.status_code in (401, 403)
