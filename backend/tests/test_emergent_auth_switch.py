"""
Regression tests for Emergent-managed Google auth switch + one-screen login layout.

Verifies:
  - POST /api/auth/session with invalid session_id returns 401
  - Seeded Bearer 'qa-test-token-001' unlocks /auth/me, /home, /collection, /quota
  - Public endpoints /api/sets and /api/rates still work
"""
import os
import pytest
import requests


def _base_url() -> str:
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.strip().split("=", 1)[1]
                    break
    assert url, "EXPO_PUBLIC_BACKEND_URL must be set"
    return url.rstrip("/")


BASE_URL = _base_url()
TOKEN = "qa-test-token-001"
AUTH_HEADERS = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---- Emergent-managed auth exchange endpoint ----
class TestAuthSessionExchange:
    def test_invalid_session_id_returns_401(self, api):
        r = api.post(
            f"{BASE_URL}/api/auth/session",
            json={"session_id": "invalid-xyz"},
            timeout=20,
        )
        assert r.status_code == 401, f"expected 401, got {r.status_code}: {r.text[:300]}"

    def test_missing_session_id_returns_4xx(self, api):
        r = api.post(f"{BASE_URL}/api/auth/session", json={}, timeout=15)
        assert r.status_code in (400, 401, 422), r.text[:300]


# ---- Seeded Bearer regression ----
class TestSeededBearer:
    def test_auth_me_returns_qa_user(self, api):
        r = api.get(f"{BASE_URL}/api/auth/me", headers=AUTH_HEADERS, timeout=15)
        assert r.status_code == 200, r.text[:300]
        body = r.json()
        assert body.get("user_id") == "user_testqa001" or body.get("email") == "qa@pokevault.test", body

    @pytest.mark.parametrize("path", ["/api/home", "/api/collection", "/api/quota"])
    def test_authenticated_endpoint_200(self, api, path):
        r = api.get(f"{BASE_URL}{path}", headers=AUTH_HEADERS, timeout=30)
        assert r.status_code == 200, f"{path} -> {r.status_code}: {r.text[:300]}"
        r.json()  # must be valid JSON


# ---- Public endpoints ----
class TestPublic:
    def test_sets(self, api):
        r = api.get(f"{BASE_URL}/api/sets", timeout=20)
        if r.status_code == 503:
            import time
            time.sleep(2)
            r = api.get(f"{BASE_URL}/api/sets", timeout=20)
        assert r.status_code == 200, r.text[:300]
        assert isinstance(r.json(), (list, dict))

    def test_rates(self, api):
        r = api.get(f"{BASE_URL}/api/rates", timeout=20)
        assert r.status_code == 200, r.text[:300]
