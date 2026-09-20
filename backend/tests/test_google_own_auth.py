"""Backend regression for the 'own Google OAuth' switch.

Covers:
- POST /api/auth/google with invalid id_token → 401
- Regression on protected endpoints (seeded QA Bearer token)
- Public endpoints /api/sets and /api/rates
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/") or "http://localhost:8001"
QA_TOKEN = "qa-test-token-001"

HDR = {"Authorization": f"Bearer {QA_TOKEN}", "Content-Type": "application/json"}


# --- Google auth endpoint (verification path) ---
class TestAuthGoogle:
    def test_invalid_token_returns_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/google", json={"id_token": "invalid-xyz"}, timeout=15)
        assert r.status_code == 401, f"expected 401, got {r.status_code}: {r.text[:200]}"
        body = r.json()
        assert "detail" in body

    def test_missing_body_returns_422(self):
        r = requests.post(f"{BASE_URL}/api/auth/google", json={}, timeout=15)
        assert r.status_code == 422

    def test_empty_token_returns_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/google", json={"id_token": ""}, timeout=15)
        assert r.status_code == 401


# --- Seeded Bearer token regression ---
class TestAuthMeSeeded:
    def test_auth_me_returns_qa_user(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=HDR, timeout=15)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert data["user_id"] == "user_testqa001"
        assert data["email"] == "qa@pokevault.test"

    def test_auth_me_unauthorized(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", timeout=15)
        assert r.status_code == 401


class TestProtectedRegression:
    def test_home(self):
        r = requests.get(f"{BASE_URL}/api/home", headers=HDR, timeout=30)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "total_value" in data
        assert "movers" in data

    def test_collection(self):
        r = requests.get(f"{BASE_URL}/api/collection", headers=HDR, timeout=30)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "items" in data and isinstance(data["items"], list)

    def test_quota(self):
        r = requests.get(f"{BASE_URL}/api/quota", headers=HDR, timeout=15)
        assert r.status_code == 200, r.text[:200]


# --- Public endpoints ---
class TestPublic:
    def test_sets(self):
        r = requests.get(f"{BASE_URL}/api/sets", timeout=30)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "sets" in data and isinstance(data["sets"], list)
        assert len(data["sets"]) > 0

    def test_rates(self):
        r = requests.get(f"{BASE_URL}/api/rates", timeout=15)
        assert r.status_code == 200, r.text[:200]
