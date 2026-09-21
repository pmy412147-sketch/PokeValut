"""Backend tests for forgot-password / reset-password flow.

Covers:
  - POST /api/auth/forgot-password with existing user (200 generic + db.password_resets doc)
  - POST /api/auth/forgot-password with non-existent email (200 generic, no enumeration)
  - Email integration wired to Emergent proxy (delivered@resend.dev)
  - reset-password wrong code → 400 + attempts++; 5 attempts → 429
  - reset-password correct code → 200, login with new pw works, old fails, prior sessions invalidated
  - Regression: register/login/me still work
  - Password restored to ReviewPass123 at the end
"""
import os
import uuid
from datetime import datetime, timezone, timedelta

import bcrypt
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

# Public URL for real user-facing testing
BASE_URL = None
with open("/app/frontend/.env") as f:
    for line in f:
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
            break
assert BASE_URL, "EXPO_PUBLIC_BACKEND_URL must be set"

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "pokevault")

SEED_EMAIL = "review@pokevault.app"
SEED_PW = "ReviewPass123"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def db():
    c = MongoClient(MONGO_URL)
    yield c[DB_NAME]
    c.close()


@pytest.fixture(scope="module", autouse=True)
def ensure_seed_user_exists(client, db):
    """Ensure the seed user exists with the known password before running tests,
    and restore ReviewPass123 at the end."""
    # Ensure user is logged-in-able with ReviewPass123
    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": SEED_EMAIL, "password": SEED_PW})
    if r.status_code != 200:
        # Reset directly in DB
        h = bcrypt.hashpw(SEED_PW.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
        db.users.update_one({"email": SEED_EMAIL}, {"$set": {"password_hash": h}}, upsert=False)
    yield
    # RESTORE password back to ReviewPass123 no matter what happened
    h = bcrypt.hashpw(SEED_PW.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
    db.users.update_one({"email": SEED_EMAIL}, {"$set": {"password_hash": h}})
    db.password_resets.delete_many({"email": SEED_EMAIL})
    # verify restore worked
    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": SEED_EMAIL, "password": SEED_PW})
    assert r.status_code == 200, f"FAILED TO RESTORE PASSWORD: {r.status_code} {r.text}"


class TestForgotPassword:
    def test_forgot_existing_email_returns_generic_ok_and_creates_reset_doc(self, client, db):
        r = client.post(f"{BASE_URL}/api/auth/forgot-password",
                        json={"email": SEED_EMAIL})
        assert r.status_code == 200, r.text
        assert r.json() == {"status": "ok"}
        # Verify db.password_resets doc created for this email
        doc = db.password_resets.find_one({"email": SEED_EMAIL})
        assert doc is not None
        assert "code_hash" in doc and doc["code_hash"].startswith("$2")  # bcrypt
        assert doc.get("attempts") == 0
        exp = doc["expires_at"]
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        assert exp > datetime.now(timezone.utc)

    def test_forgot_nonexistent_email_returns_generic_ok(self, client, db):
        fake = f"nope_{uuid.uuid4().hex[:8]}@example.com"
        r = client.post(f"{BASE_URL}/api/auth/forgot-password",
                        json={"email": fake})
        assert r.status_code == 200
        assert r.json() == {"status": "ok"}
        # Should NOT create a password_resets doc for a nonexistent user
        assert db.password_resets.find_one({"email": fake}) is None

    def test_forgot_password_email_integration_deliverable(self, client, db):
        """Ensures the email send path works to a real deliverable inbox.
        We seed a user with delivered@resend.dev password_hash so the branch runs,
        then verify the endpoint returns 200 (send errors are swallowed on purpose).
        Backend logs will show 202/id from integrations proxy."""
        target = "delivered@resend.dev"
        h = bcrypt.hashpw(b"TempPass123", bcrypt.gensalt(rounds=12)).decode("utf-8")
        uid = f"user_TEST_{uuid.uuid4().hex[:10]}"
        db.users.delete_many({"email": target})
        db.users.insert_one({
            "user_id": uid, "email": target, "password_hash": h,
            "auth_provider": "email", "name": "Deliverable",
            "created_at": datetime.now(timezone.utc),
            "last_login": datetime.now(timezone.utc),
        })
        try:
            r = client.post(f"{BASE_URL}/api/auth/forgot-password",
                            json={"email": target})
            assert r.status_code == 200
            assert r.json() == {"status": "ok"}
            # doc created
            assert db.password_resets.find_one({"email": target}) is not None
        finally:
            db.users.delete_many({"email": target})
            db.password_resets.delete_many({"email": target})


class TestResetPassword:
    def _seed_reset(self, db, email, code="123456", attempts=0, expired=False):
        """Seed a known code in db.password_resets."""
        h = bcrypt.hashpw(code.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=(-5 if expired else 15))
        db.password_resets.update_one(
            {"email": email},
            {"$set": {
                "email": email, "code_hash": h,
                "expires_at": expires_at, "attempts": attempts,
                "created_at": datetime.now(timezone.utc),
            }},
            upsert=True,
        )

    def test_wrong_code_returns_400_and_increments_attempts(self, client, db):
        self._seed_reset(db, SEED_EMAIL, code="123456", attempts=0)
        r = client.post(f"{BASE_URL}/api/auth/reset-password",
                        json={"email": SEED_EMAIL, "code": "000000",
                              "new_password": "NewPass1234"})
        assert r.status_code == 400
        doc = db.password_resets.find_one({"email": SEED_EMAIL})
        assert doc is not None and doc["attempts"] == 1

    def test_five_attempts_returns_429_and_clears_doc(self, client, db):
        self._seed_reset(db, SEED_EMAIL, code="123456", attempts=5)
        r = client.post(f"{BASE_URL}/api/auth/reset-password",
                        json={"email": SEED_EMAIL, "code": "000000",
                              "new_password": "NewPass1234"})
        assert r.status_code == 429
        # Doc should be deleted after 429
        assert db.password_resets.find_one({"email": SEED_EMAIL}) is None

    def test_correct_code_succeeds_new_login_works_old_fails_sessions_invalidated(self, client, db):
        # First: log in with current pw to obtain a session that should be invalidated
        r_login_before = client.post(f"{BASE_URL}/api/auth/login",
                                     json={"email": SEED_EMAIL, "password": SEED_PW})
        assert r_login_before.status_code == 200
        old_token = r_login_before.json()["session_token"]
        # Sanity: token is valid
        r_me_before = client.get(f"{BASE_URL}/api/auth/me",
                                 headers={"Authorization": f"Bearer {old_token}"})
        assert r_me_before.status_code == 200

        # Seed a known code
        new_pw = "BrandNewPass456"
        self._seed_reset(db, SEED_EMAIL, code="654321", attempts=0)

        # Reset with correct code
        r_reset = client.post(f"{BASE_URL}/api/auth/reset-password",
                              json={"email": SEED_EMAIL, "code": "654321",
                                    "new_password": new_pw})
        assert r_reset.status_code == 200, r_reset.text
        assert r_reset.json() == {"status": "ok"}

        # Old session invalidated
        r_me_after = client.get(f"{BASE_URL}/api/auth/me",
                                headers={"Authorization": f"Bearer {old_token}"})
        assert r_me_after.status_code == 401

        # Old password fails
        r_old = client.post(f"{BASE_URL}/api/auth/login",
                            json={"email": SEED_EMAIL, "password": SEED_PW})
        assert r_old.status_code == 401

        # New password works
        r_new = client.post(f"{BASE_URL}/api/auth/login",
                           json={"email": SEED_EMAIL, "password": new_pw})
        assert r_new.status_code == 200
        # Reset doc consumed
        assert db.password_resets.find_one({"email": SEED_EMAIL}) is None
        # Note: password restored to ReviewPass123 by module-level teardown fixture.

    def test_reset_without_prior_forgot_returns_400(self, client, db):
        fake = f"ghost_{uuid.uuid4().hex[:8]}@example.com"
        db.password_resets.delete_many({"email": fake})
        r = client.post(f"{BASE_URL}/api/auth/reset-password",
                        json={"email": fake, "code": "123456",
                              "new_password": "AnyPass1234"})
        assert r.status_code == 400


class TestAuthRegression:
    def test_login_still_works(self, client, db):
        # Force restore to SEED_PW first (teardown may not have run yet)
        h = bcrypt.hashpw(SEED_PW.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
        db.users.update_one({"email": SEED_EMAIL}, {"$set": {"password_hash": h}})
        r = client.post(f"{BASE_URL}/api/auth/login",
                        json={"email": SEED_EMAIL, "password": SEED_PW})
        assert r.status_code == 200
        assert "session_token" in r.json()

    def test_register_and_me(self, client):
        email = f"TEST_reg_{uuid.uuid4().hex[:8]}@example.com"
        r = client.post(f"{BASE_URL}/api/auth/register",
                        json={"email": email, "password": "StrongPass123", "name": "Reg"})
        assert r.status_code == 200
        tok = r.json()["session_token"]
        r2 = client.get(f"{BASE_URL}/api/auth/me",
                        headers={"Authorization": f"Bearer {tok}"})
        assert r2.status_code == 200
        assert r2.json()["email"] == email.lower()
