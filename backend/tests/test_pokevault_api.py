"""PokeVault backend integration tests (pytest)."""
import base64
import time

import pytest
import requests

from conftest import BASE_URL


# ---------- Public / Health ----------
class TestHealthAndPublic:
    def test_health(self, api):
        r = api.get(f"{BASE_URL}/api/")
        assert r.status_code == 200
        assert r.json() == {"service": "pokevault", "ok": True}

    def test_list_sets(self, api):
        r = api.get(f"{BASE_URL}/api/sets", timeout=30)
        assert r.status_code == 200
        data = r.json()
        assert "sets" in data
        assert isinstance(data["sets"], list) and len(data["sets"]) > 0
        first = data["sets"][0]
        assert "set_id" in first and "name" in first

    def test_cards_search_by_name(self, api):
        r = api.get(f"{BASE_URL}/api/cards/search", params={"q": "charizard", "limit": 5}, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "cards" in d and len(d["cards"]) > 0
        c = d["cards"][0]
        assert "card_id" in c and "name" in c and "image" in c

    def test_cards_search_by_set(self, api):
        r = api.get(f"{BASE_URL}/api/cards/search", params={"set_id": "base1", "limit": 10}, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "cards" in d and len(d["cards"]) > 0

    def test_card_detail(self, api):
        r = api.get(f"{BASE_URL}/api/cards/base1-4", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["card_id"] == "base1-4"
        assert d.get("name")
        assert isinstance(d.get("price"), (int, float)) and d["price"] > 0
        pbc = d.get("prices_by_condition") or {}
        for k in ("NM", "LP", "MP", "HP", "DMG"):
            assert k in pbc
        assert isinstance(d.get("history"), list)
        assert d.get("set_id") == "base1"
        assert d.get("image", "").endswith("/high.png")

    def test_card_history_empty_or_shape(self, api):
        r = api.get(f"{BASE_URL}/api/cards/base1-4/history", params={"days": 30}, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "history" in d and isinstance(d["history"], list)


# ---------- Auth guard ----------
AUTH_ENDPOINTS = [
    ("GET", "/api/home"),
    ("GET", "/api/collection"),
    ("GET", "/api/wishlist"),
    ("GET", "/api/alerts"),
    ("GET", "/api/auth/me"),
    ("POST", "/api/scan"),
    ("POST", "/api/register-push"),
    ("POST", "/api/admin/tick-prices"),
]


class TestAuthGuard:
    @pytest.mark.parametrize("method,path", AUTH_ENDPOINTS)
    def test_no_token_returns_401(self, api, method, path):
        r = api.request(method, f"{BASE_URL}{path}", json={})
        assert r.status_code == 401, f"{method} {path} expected 401, got {r.status_code}"

    @pytest.mark.parametrize("method,path", AUTH_ENDPOINTS)
    def test_invalid_token_returns_401(self, api, method, path):
        r = api.request(method, f"{BASE_URL}{path}",
                        json={}, headers={"Authorization": "Bearer bad-token"})
        assert r.status_code == 401


# ---------- Auth /me ----------
class TestAuthMe:
    def test_auth_me(self, api, auth_headers, test_ids):
        r = api.get(f"{BASE_URL}/api/auth/me", headers=auth_headers)
        assert r.status_code == 200
        d = r.json()
        assert d["user_id"] == test_ids["user_id"]
        assert d["email"] == test_ids["email"]
        assert d["name"] == test_ids["name"]
        assert "picture" in d


# ---------- Collection CRUD ----------
class TestCollectionCRUD:
    entry_id = None

    def test_add_to_collection(self, api, auth_headers):
        r = api.post(f"{BASE_URL}/api/collection", headers=auth_headers,
                     json={"card_id": "base1-4", "condition": "NM", "quantity": 2, "purchase_price": 100.0},
                     timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["status"] == "ok"
        assert d["entry_id"].startswith("col_")
        assert d["entry"]["card_id"] == "base1-4"
        TestCollectionCRUD.entry_id = d["entry_id"]

    def test_get_collection_enriched(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/collection", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["count"] == 2
        assert d["total_cost"] == 200.0
        items = d["items"]
        assert len(items) == 1
        it = items[0]
        assert it.get("name")
        assert it.get("image")
        assert it.get("set_name")
        assert isinstance(it.get("current_price"), (int, float))

    def test_patch_collection(self, api, auth_headers):
        assert TestCollectionCRUD.entry_id
        r = api.patch(f"{BASE_URL}/api/collection/{TestCollectionCRUD.entry_id}",
                      headers=auth_headers, json={"quantity": 3})
        assert r.status_code == 200
        assert r.json()["status"] == "ok"
        # Verify persisted
        r2 = api.get(f"{BASE_URL}/api/collection", headers=auth_headers, timeout=30)
        assert r2.json()["count"] == 3

    def test_delete_collection(self, api, auth_headers):
        assert TestCollectionCRUD.entry_id
        r = api.delete(f"{BASE_URL}/api/collection/{TestCollectionCRUD.entry_id}",
                       headers=auth_headers)
        assert r.status_code == 200
        r2 = api.get(f"{BASE_URL}/api/collection", headers=auth_headers, timeout=30)
        assert r2.json()["count"] == 0


# ---------- Wishlist ----------
class TestWishlist:
    def test_add(self, api, auth_headers):
        r = api.post(f"{BASE_URL}/api/wishlist", headers=auth_headers,
                     json={"card_id": "base1-4"}, timeout=30)
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

    def test_add_duplicate_409(self, api, auth_headers):
        r = api.post(f"{BASE_URL}/api/wishlist", headers=auth_headers,
                     json={"card_id": "base1-4"}, timeout=30)
        assert r.status_code == 409

    def test_get_enriched(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/wishlist", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) >= 1
        assert items[0].get("name") and items[0].get("image")

    def test_delete(self, api, auth_headers):
        r = api.delete(f"{BASE_URL}/api/wishlist/base1-4", headers=auth_headers)
        assert r.status_code == 200


# ---------- Alerts ----------
class TestAlerts:
    alert_id = None

    def test_create(self, api, auth_headers):
        r = api.post(f"{BASE_URL}/api/alerts", headers=auth_headers,
                     json={"card_id": "base1-4", "threshold_percent": 15, "direction": "up"})
        assert r.status_code == 200
        d = r.json()
        assert d["status"] == "ok"
        TestAlerts.alert_id = d["alert"]["alert_id"]

    def test_list(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/alerts", headers=auth_headers)
        assert r.status_code == 200
        alerts = r.json()["alerts"]
        assert any(a["alert_id"] == TestAlerts.alert_id for a in alerts)

    def test_delete(self, api, auth_headers):
        r = api.delete(f"{BASE_URL}/api/alerts/{TestAlerts.alert_id}", headers=auth_headers)
        assert r.status_code == 200


# ---------- Home dashboard ----------
class TestHome:
    def test_home_empty(self, api, auth_headers, mongo, test_ids):
        # Ensure collection empty
        mongo.collection.delete_many({"user_id": test_ids["user_id"]})
        r = api.get(f"{BASE_URL}/api/home", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["total_value"] == 0
        assert d["count"] == 0
        assert d["movers"] == []
        assert d["sparkline"] == []

    def test_home_with_card(self, api, auth_headers):
        # Add a card, check home reflects
        add = api.post(f"{BASE_URL}/api/collection", headers=auth_headers,
                       json={"card_id": "base1-4", "condition": "NM", "quantity": 1, "purchase_price": 50},
                       timeout=30)
        assert add.status_code == 200
        eid = add.json()["entry_id"]
        r = api.get(f"{BASE_URL}/api/home", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["count"] == 1
        assert d["total_value"] > 0
        # cleanup
        api.delete(f"{BASE_URL}/api/collection/{eid}", headers=auth_headers)


# ---------- Admin tick-prices ----------
class TestTickPrices:
    def test_tick_creates_history(self, api, auth_headers, mongo):
        # Ensure a card in collection so tick has something to process
        add = api.post(f"{BASE_URL}/api/collection", headers=auth_headers,
                       json={"card_id": "base1-4", "condition": "NM", "quantity": 1},
                       timeout=30)
        assert add.status_code == 200
        eid = add.json()["entry_id"]

        # Clear old price_history for this card to make assertion deterministic
        mongo.price_history.delete_many({"card_id": "base1-4"})

        r1 = api.post(f"{BASE_URL}/api/admin/tick-prices", headers=auth_headers, timeout=60)
        assert r1.status_code == 200
        assert r1.json()["status"] == "ok"

        time.sleep(1)
        r2 = api.post(f"{BASE_URL}/api/admin/tick-prices", headers=auth_headers, timeout=60)
        assert r2.status_code == 200

        # price_history should have entries now
        count = mongo.price_history.count_documents({"card_id": "base1-4"})
        assert count >= 1

        # GET /api/cards/base1-4/history returns non-empty
        hr = api.get(f"{BASE_URL}/api/cards/base1-4/history", timeout=30)
        assert hr.status_code == 200
        assert len(hr.json()["history"]) >= 1

        api.delete(f"{BASE_URL}/api/collection/{eid}", headers=auth_headers)


# ---------- Register Push ----------
class TestRegisterPush:
    def test_register_push_graceful(self, api, auth_headers, mongo, test_ids):
        r = api.post(f"{BASE_URL}/api/register-push", headers=auth_headers,
                     json={"user_id": test_ids["user_id"], "platform": "android", "device_token": "fake-token-xyz"},
                     timeout=15)
        assert r.status_code in (200, 201), f"expected 2xx, got {r.status_code} {r.text}"
        d = r.json()
        assert d.get("status") in ("registered", "queued", "disabled")
        # Verify Mongo upsert
        doc = mongo.push_devices.find_one({"user_id": test_ids["user_id"], "device_token": "fake-token-xyz"})
        assert doc is not None
        assert doc["platform"] == "android"


# ---------- Vision scan (real image) ----------
class TestVisionScan:
    def test_scan_charizard(self, api, auth_headers):
        # Download a real Pokemon card image
        try:
            img_resp = requests.get("https://assets.tcgdex.net/en/base/base1/4/high.png", timeout=30)
        except Exception as e:
            pytest.skip(f"Could not download test image: {e}")
        if img_resp.status_code != 200:
            pytest.skip(f"Image download failed: {img_resp.status_code}")

        b64 = base64.b64encode(img_resp.content).decode("ascii")
        assert len(b64) > 100

        r = api.post(f"{BASE_URL}/api/scan", headers=auth_headers,
                     json={"image_base64": b64}, timeout=120)
        assert r.status_code == 200, f"scan failed: {r.status_code} {r.text[:300]}"
        d = r.json()
        assert "recognition" in d
        rec = d["recognition"]
        assert isinstance(rec, dict)
        # Should have name and confidence (may be None if parsing failed)
        assert "name" in rec
        assert "confidence" in rec
        # matches / best_match should exist
        assert "matches" in d
        assert "best_match" in d
        # For a Charizard image we expect at least a best_match
        if d.get("best_match"):
            bm = d["best_match"]
            assert bm.get("card_id")
            assert bm.get("name")
