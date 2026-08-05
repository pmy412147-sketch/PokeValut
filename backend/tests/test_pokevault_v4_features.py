"""V4 backend tests: Deals, Trades, QR Share, Grading estimator.

Uses conftest.py fixtures (per-worker user + bearer token).
"""
import base64
import time
from datetime import datetime, timezone

import pytest
import requests

BASE_URL = "http://localhost:8001"


# ==========================
# Deals feed (public)
# ==========================
class TestDeals:
    def test_deals_public_no_auth(self, api):
        r = api.get(f"{BASE_URL}/api/deals?limit=5", timeout=120)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "deals" in data and isinstance(data["deals"], list)
        assert len(data["deals"]) <= 5

    def test_deals_shape_and_thresholds(self, api):
        r = api.get(f"{BASE_URL}/api/deals?limit=20", timeout=120)
        assert r.status_code == 200
        deals = r.json()["deals"]
        assert len(deals) >= 1, "Expected at least one deal to surface"
        prev = None
        for d in deals:
            for k in ("card_id", "name", "image", "set_name", "current", "trend", "diff_pct"):
                assert k in d, f"Missing {k} in {d}"
            assert isinstance(d["current"], (int, float)) and d["current"] > 0
            assert isinstance(d["trend"], (int, float)) and d["trend"] > 0
            assert isinstance(d["diff_pct"], (int, float))
            assert d["diff_pct"] <= -8, f"Expected -8%+ discount, got {d['diff_pct']}"
            assert d["trend"] >= 1.0, f"Expected trend>=1.0, got {d['trend']}"
            if prev is not None:
                assert d["diff_pct"] >= prev, "Deals not sorted ascending by diff_pct"
            prev = d["diff_pct"]

    def test_deals_no_auth_header_still_works(self):
        # explicit new session with no headers to ensure PUBLIC access
        r = requests.get(f"{BASE_URL}/api/deals?limit=3", timeout=120)
        assert r.status_code == 200


# ==========================
# Trades (auth)
# ==========================
class TestTrades:
    @pytest.fixture(autouse=True)
    def _cleanup(self, mongo, test_ids):
        mongo.trades.delete_many({"user_id": test_ids["user_id"]})
        yield
        mongo.trades.delete_many({"user_id": test_ids["user_id"]})

    def test_create_trade_computes_values(self, api, auth_headers):
        body = {
            "counterparty": "Peter",
            "given": [{"card_id": "base1-4", "quantity": 1, "value": 400}],
            "received": [{"card_id": "base1-2", "quantity": 2, "value": 150}],
            "note": "Split box",
        }
        r = api.post(f"{BASE_URL}/api/trades", json=body, headers=auth_headers, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["status"] == "ok"
        trade = data["trade"]
        assert trade["given_value"] == 400
        assert trade["received_value"] == 300
        assert trade["net_value"] == -100
        assert trade["counterparty"] == "Peter"
        assert trade["note"] == "Split box"
        assert trade["trade_id"].startswith("tr_")

    def test_list_trades_returns_created(self, api, auth_headers):
        body = {
            "counterparty": "Peter",
            "given": [{"card_id": "base1-4", "quantity": 1, "value": 400}],
            "received": [{"card_id": "base1-2", "quantity": 2, "value": 150}],
        }
        create = api.post(f"{BASE_URL}/api/trades", json=body, headers=auth_headers, timeout=30)
        assert create.status_code == 200
        tid = create.json()["trade"]["trade_id"]

        r = api.get(f"{BASE_URL}/api/trades", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        trades = r.json()["trades"]
        assert len(trades) >= 1
        assert trades[0]["trade_id"] == tid

    def test_delete_trade_and_second_delete_404(self, api, auth_headers):
        body = {
            "counterparty": "X",
            "given": [{"card_id": "base1-4", "quantity": 1, "value": 10}],
            "received": [],
        }
        create = api.post(f"{BASE_URL}/api/trades", json=body, headers=auth_headers, timeout=30)
        tid = create.json()["trade"]["trade_id"]

        r1 = api.delete(f"{BASE_URL}/api/trades/{tid}", headers=auth_headers, timeout=30)
        assert r1.status_code == 200

        r2 = api.delete(f"{BASE_URL}/api/trades/{tid}", headers=auth_headers, timeout=30)
        assert r2.status_code == 404

    def test_get_trades_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/trades", timeout=30)
        assert r.status_code == 401

    def test_post_trade_requires_auth(self):
        r = requests.post(
            f"{BASE_URL}/api/trades",
            json={"counterparty": "X", "given": [], "received": []},
            timeout=30,
        )
        assert r.status_code == 401


# ==========================
# QR Share
# ==========================
class TestShare:
    @pytest.fixture(autouse=True)
    def _cleanup(self, mongo, test_ids):
        mongo.shares.delete_many({"user_id": test_ids["user_id"]})
        yield
        mongo.shares.delete_many({"user_id": test_ids["user_id"]})

    def test_enable_share_idempotent(self, api, auth_headers):
        r1 = api.post(f"{BASE_URL}/api/share", json={"enabled": True}, headers=auth_headers, timeout=30)
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["enabled"] is True
        assert isinstance(d1["share_id"], str)
        assert len(d1["share_id"]) == 10

        r2 = api.post(f"{BASE_URL}/api/share", json={"enabled": True}, headers=auth_headers, timeout=30)
        assert r2.json()["share_id"] == d1["share_id"], "Enable share must be idempotent"

    def test_get_share_returns_same_id(self, api, auth_headers):
        create = api.post(f"{BASE_URL}/api/share", json={"enabled": True}, headers=auth_headers, timeout=30)
        sid = create.json()["share_id"]
        g = api.get(f"{BASE_URL}/api/share", headers=auth_headers, timeout=30)
        assert g.status_code == 200
        assert g.json()["enabled"] is True
        assert g.json()["share_id"] == sid

    def test_public_collection_view(self, api, auth_headers, mongo, test_ids):
        # seed at least one collection entry so items is non-empty
        mongo.collection.delete_many({"user_id": test_ids["user_id"]})
        # Use base1-2 (Blastoise) to avoid cross-worker contention on base1-4's
        # global price_history rows that v3's snapshot test asserts on.
        add = api.post(
            f"{BASE_URL}/api/collection",
            json={"card_id": "base1-2", "condition": "NM", "quantity": 2, "purchase_price": 100.0},
            headers=auth_headers,
            timeout=60,
        )
        assert add.status_code == 200

        create = api.post(f"{BASE_URL}/api/share", json={"enabled": True}, headers=auth_headers, timeout=30)
        sid = create.json()["share_id"]

        r = requests.get(f"{BASE_URL}/api/public/collection/{sid}", timeout=60)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "owner" in data and "total_value" in data and "count" in data and "items" in data
        assert isinstance(data["items"], list)
        assert data["count"] >= 2
        assert any(it["card_id"] == "base1-2" for it in data["items"])
        first = next(it for it in data["items"] if it["card_id"] == "base1-2")
        for k in ("card_id", "name", "image", "set_name", "quantity", "condition", "current_price"):
            assert k in first, f"Missing {k} in item"

        # cleanup collection
        mongo.collection.delete_many({"user_id": test_ids["user_id"]})

    def test_public_collection_bogus_id_returns_404(self):
        r = requests.get(f"{BASE_URL}/api/public/collection/bogus-nonexistent-id", timeout=30)
        assert r.status_code == 404

    def test_disable_share_invalidates_public(self, api, auth_headers):
        create = api.post(f"{BASE_URL}/api/share", json={"enabled": True}, headers=auth_headers, timeout=30)
        sid = create.json()["share_id"]

        disable = api.post(f"{BASE_URL}/api/share", json={"enabled": False}, headers=auth_headers, timeout=30)
        assert disable.status_code == 200
        assert disable.json()["enabled"] is False

        r = requests.get(f"{BASE_URL}/api/public/collection/{sid}", timeout=30)
        assert r.status_code == 404

    def test_share_requires_auth(self):
        r1 = requests.get(f"{BASE_URL}/api/share", timeout=30)
        assert r1.status_code == 401
        r2 = requests.post(f"{BASE_URL}/api/share", json={"enabled": True}, timeout=30)
        assert r2.status_code == 401


# ==========================
# Grading
# ==========================
class TestGrading:
    @pytest.fixture(scope="class")
    def charizard_b64(self):
        # Download once per class
        for attempt in range(3):
            try:
                r = requests.get("https://assets.tcgdex.net/en/base/base1/4/high.png", timeout=30)
                if r.status_code == 200:
                    return base64.b64encode(r.content).decode("ascii")
            except Exception:
                time.sleep(2)
        pytest.skip("Could not download reference image")

    def test_grading_requires_auth(self, charizard_b64):
        r = requests.post(
            f"{BASE_URL}/api/grading/estimate",
            json={"image_base64": charizard_b64, "card_id": "base1-4"},
            timeout=90,
        )
        assert r.status_code == 401

    def _call_grading(self, api, auth_headers, body):
        last_exc = None
        for attempt in range(2):
            try:
                r = api.post(
                    f"{BASE_URL}/api/grading/estimate",
                    json=body,
                    headers=auth_headers,
                    timeout=180,
                )
                if r.status_code == 200:
                    return r
                last_exc = f"status={r.status_code} body={r.text[:300]}"
            except Exception as e:
                last_exc = str(e)
            time.sleep(3)
        pytest.fail(f"Grading call failed twice: {last_exc}")

    def test_grading_happy_path_with_card_id(self, api, auth_headers, charizard_b64):
        r = self._call_grading(
            api, auth_headers, {"image_base64": charizard_b64, "card_id": "base1-4"}
        )
        data = r.json()
        assert "estimate" in data
        est = data["estimate"]
        assert "overall" in est
        overall = est["overall"]
        assert isinstance(overall, (int, float))
        assert 1 <= float(overall) <= 10
        for k in ("centering", "corners", "edges", "surface", "confidence"):
            assert k in est, f"Missing {k}"

        # Market price + graded value
        market = data["market_price_raw"]
        graded = data["graded_value_estimate"]
        assert isinstance(market, (int, float)) and market > 0
        assert isinstance(graded, (int, float)) and graded > 0

        mult_table = {10: 4.5, 9: 2.0, 8: 1.2, 7: 0.9, 6: 0.6, 5: 0.45, 4: 0.35, 3: 0.28, 2: 0.22, 1: 0.15}
        g = max(1, min(10, int(round(float(overall)))))
        expected = market * mult_table[g]
        # allow +/- 5% for rounding
        assert abs(graded - expected) / expected <= 0.05, (
            f"graded={graded} expected≈{expected} (market={market} grade={g})"
        )

    def test_grading_without_card_id_null_graded(self, api, auth_headers, charizard_b64):
        r = self._call_grading(api, auth_headers, {"image_base64": charizard_b64})
        data = r.json()
        assert data["market_price_raw"] is None
        assert data["graded_value_estimate"] is None
        assert "estimate" in data
