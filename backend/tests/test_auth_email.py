"""Backend tests for email/password auth flow (register, login, me) and /api/sets regression."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else None
if not BASE_URL:
    # Fallback: read frontend/.env
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

SEED_EMAIL = "review@pokevault.app"
SEED_PW = "ReviewPass123"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def new_email():
    return f"TEST_user_{uuid.uuid4().hex[:8]}@example.com"


# -------- Register --------
class TestRegister:
    def test_register_new_user(self, client, new_email):
        r = client.post(f"{BASE_URL}/api/auth/register",
                        json={"email": new_email, "password": "StrongPass123", "name": "Test User"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert "session_token" in data and isinstance(data["session_token"], str) and len(data["session_token"]) > 10
        u = data["user"]
        assert set(u.keys()) == {"user_id", "email", "name", "picture"}
        assert u["email"] == new_email.lower()
        assert u["name"] == "Test User"
        # No password hash leaked
        assert "password_hash" not in u
        assert "password" not in u
        # persist for later tests
        pytest.new_token = data["session_token"]
        pytest.new_user_id = u["user_id"]

    def test_register_duplicate_email(self, client, new_email):
        r = client.post(f"{BASE_URL}/api/auth/register",
                        json={"email": new_email, "password": "StrongPass123"})
        assert r.status_code == 400

    def test_register_invalid_email(self, client):
        r = client.post(f"{BASE_URL}/api/auth/register",
                        json={"email": "not-an-email", "password": "StrongPass123"})
        assert r.status_code == 400

    def test_register_short_password(self, client):
        r = client.post(f"{BASE_URL}/api/auth/register",
                        json={"email": f"TEST_short_{uuid.uuid4().hex[:6]}@example.com",
                              "password": "short"})
        assert r.status_code in (400, 422)


# -------- Login --------
class TestLogin:
    def test_login_seed_user(self, client):
        r = client.post(f"{BASE_URL}/api/auth/login",
                        json={"email": SEED_EMAIL, "password": SEED_PW})
        assert r.status_code == 200, r.text
        data = r.json()
        assert "session_token" in data
        u = data["user"]
        assert u["email"] == SEED_EMAIL.lower()
        assert "password_hash" not in u
        pytest.seed_token = data["session_token"]

    def test_login_wrong_password(self, client):
        r = client.post(f"{BASE_URL}/api/auth/login",
                        json={"email": SEED_EMAIL, "password": "WrongPass999"})
        assert r.status_code == 401
        detail = r.json().get("detail", "").lower()
        # Generic message: shouldn't reveal whether email or password wrong
        assert "invalid" in detail or "incorrect" in detail
        assert "email" in detail or "password" in detail  # something generic

    def test_login_nonexistent_email(self, client):
        r = client.post(f"{BASE_URL}/api/auth/login",
                        json={"email": f"nope_{uuid.uuid4().hex}@none.com", "password": "AnyPassword1"})
        assert r.status_code == 401


# -------- /auth/me with bearer --------
class TestMe:
    def test_me_with_bearer(self, client):
        token = getattr(pytest, "seed_token", None)
        assert token, "Need seed_token from TestLogin"
        r = client.get(f"{BASE_URL}/api/auth/me",
                       headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200, r.text
        u = r.json()
        assert u["email"] == SEED_EMAIL.lower()
        assert "password_hash" not in u

    def test_me_without_bearer(self, client):
        r = client.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_me_invalid_token(self, client):
        r = client.get(f"{BASE_URL}/api/auth/me",
                       headers={"Authorization": "Bearer invalidtoken12345"})
        assert r.status_code == 401


# -------- Regression: /api/sets still public --------
class TestSetsRegression:
    def test_sets_public(self, client):
        r = client.get(f"{BASE_URL}/api/sets")
        assert r.status_code == 200
        data = r.json()
        assert "sets" in data and isinstance(data["sets"], list)
        assert len(data["sets"]) > 0
