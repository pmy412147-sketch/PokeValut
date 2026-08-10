"""Tests for new PokeVault features:
- FX rates /api/rates (public)
- Price snapshot on view/add
- Portfolio history /api/portfolio/history
- CSV export /api/collection/export
- Set completion /api/collection/sets
- Buy links in card detail
- Auth guard on new endpoints
"""
import time
import urllib.parse
from datetime import datetime, timezone, timedelta

import pytest

from conftest import BASE_URL


# ---------- FX rates (public) ----------
class TestRates:
    def test_rates_shape_and_positive(self, api):
        r = api.get(f"{BASE_URL}/api/rates", timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("base") == "EUR"
        rates = d.get("rates") or {}
        for k in ("EUR", "USD", "GBP"):
            assert k in rates, f"{k} missing from rates: {rates}"
            assert isinstance(rates[k], (int, float))
            assert rates[k] > 0
        assert rates["EUR"] == 1.0 or abs(rates["EUR"] - 1.0) < 1e-6

    def test_rates_cached_second_call_ok(self, api):
        # Second call must not 500 (proves cache path works)
        r1 = api.get(f"{BASE_URL}/api/rates", timeout=15)
        r2 = api.get(f"{BASE_URL}/api/rates", timeout=15)
        assert r1.status_code == 200
        assert r2.status_code == 200
        assert r2.json()["base"] == "EUR"

    def test_rates_public_no_auth(self, api):
        # Must NOT require auth
        r = api.get(f"{BASE_URL}/api/rates", timeout=15)
        assert r.status_code == 200


# ---------- Buy links + price snapshot on view ----------
class TestCardDetailBuyLinksAndSnapshot:
    def test_price_snapshot_on_view_and_dedupe(self, api, mongo):
        # Clean
        mongo.price_history.delete_many({"card_id": "base1-4"})
        r = api.get(f"{BASE_URL}/api/cards/base1-4", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert isinstance(d.get("price"), (int, float)) and d["price"] > 0

        bl = d.get("buy_links") or {}
        assert bl.get("cardmarket", "").startswith("https://www.cardmarket.com/")
        assert bl.get("tcgplayer", "").startswith("https://www.tcgplayer.com/")

        # Snapshot recorded
        cnt = mongo.price_history.count_documents({"card_id": "base1-4"})
        assert cnt == 1, f"expected 1 history entry, got {cnt}"

        # Second call same day = dedupe
        r2 = api.get(f"{BASE_URL}/api/cards/base1-4", timeout=30)
        assert r2.status_code == 200
        cnt2 = mongo.price_history.count_documents({"card_id": "base1-4"})
        assert cnt2 == 1, f"expected dedupe (1), got {cnt2}"

    def test_buy_links_contain_card_name(self, api):
        r = api.get(f"{BASE_URL}/api/cards/base1-4", timeout=30)
        assert r.status_code == 200
        bl = r.json().get("buy_links") or {}
        # server uses '+' encoding for spaces
        assert "Charizard" in bl["cardmarket"], bl["cardmarket"]
        assert "Charizard" in bl["tcgplayer"], bl["tcgplayer"]


# ---------- Price snapshot on add ----------
class TestPriceSnapshotOnAdd:
    def test_add_seeds_history(self, api, auth_headers, mongo, test_ids):
        # Clean
        mongo.price_history.delete_many({"card_id": "base3-15"})
        mongo.collection.delete_many({"user_id": test_ids["user_id"], "card_id": "base3-15"})

        r = api.post(
            f"{BASE_URL}/api/collection", headers=auth_headers,
            json={"card_id": "base3-15", "condition": "NM", "quantity": 1, "purchase_price": 20},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "ok"

        cnt = mongo.price_history.count_documents({"card_id": "base3-15"})
        assert cnt == 1, f"expected 1 snapshot after add, got {cnt}"

        # cleanup
        eid = r.json()["entry_id"]
        api.delete(f"{BASE_URL}/api/collection/{eid}", headers=auth_headers)


# ---------- Portfolio history ----------
class TestPortfolioHistory:
    CARDS = ["base1-4", "base1-2"]

    @pytest.fixture(autouse=True)
    def _seed(self, mongo, auth_headers, api, test_ids):
        uid = test_ids["user_id"]
        # Clean collection & price_history for these cards
        mongo.collection.delete_many({"user_id": uid})
        for cid in self.CARDS:
            mongo.price_history.delete_many({"card_id": cid})

        # Insert 2 collection entries (qty=2 each) directly
        now = datetime.now(timezone.utc)
        mongo.collection.insert_many([
            {"entry_id": "col_hist1", "user_id": uid, "card_id": self.CARDS[0],
             "condition": "NM", "quantity": 2, "purchase_price": 50.0, "added_at": now},
            {"entry_id": "col_hist2", "user_id": uid, "card_id": self.CARDS[1],
             "condition": "NM", "quantity": 1, "purchase_price": 30.0, "added_at": now},
        ])
        # Insert 3 price_history entries per card, spread across 5 days
        entries = []
        for cid, prices in [(self.CARDS[0], [10.0, 12.0, 15.0]), (self.CARDS[1], [5.0, 6.0, 8.0])]:
            for i, p in enumerate(prices):
                # days ago: 4, 2, 0
                days_ago = 4 - i * 2
                ts = now - timedelta(days=days_ago, hours=1)
                entries.append({"card_id": cid, "price": p, "ts": ts})
        mongo.price_history.insert_many(entries)
        yield
        # Teardown
        mongo.collection.delete_many({"user_id": uid})
        for cid in self.CARDS:
            mongo.price_history.delete_many({"card_id": cid})

    def test_portfolio_history_days7(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/portfolio/history?days=7", headers=auth_headers, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "series" in d
        series = d["series"]
        assert len(series) >= 3, f"expected >=3 daily points, got {len(series)}: {series}"
        for point in series:
            assert "date" in point and "value" in point
            assert isinstance(point["value"], (int, float))
            assert point["value"] > 0

        # Final day should reflect last known price for both cards:
        # card0 latest 15 * qty 2 = 30, card1 latest 8 * qty 1 = 8 → 38
        assert abs(series[-1]["value"] - 38.0) < 0.01, series[-1]

    def test_portfolio_history_days1_filters(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/portfolio/history?days=1", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "series" in d
        # With days=1 only the freshest (0 days ago) entries qualify.
        # Both cards have their latest snapshot within the last day.
        assert len(d["series"]) >= 1


# ---------- CSV export ----------
class TestCsvExport:
    @pytest.fixture(autouse=True)
    def _seed(self, mongo, test_ids):
        uid = test_ids["user_id"]
        mongo.collection.delete_many({"user_id": uid})
        now = datetime.now(timezone.utc)
        mongo.collection.insert_many([
            {"entry_id": "col_csv1", "user_id": uid, "card_id": "base1-4",
             "condition": "NM", "quantity": 2, "purchase_price": 100.0, "added_at": now},
            {"entry_id": "col_csv2", "user_id": uid, "card_id": "base1-2",
             "condition": "LP", "quantity": 1, "purchase_price": 40.0, "added_at": now},
            {"entry_id": "col_csv3", "user_id": uid, "card_id": "base3-15",
             "condition": "MP", "quantity": 3, "purchase_price": 15.0, "added_at": now},
        ])
        yield
        mongo.collection.delete_many({"user_id": uid})

    def test_csv_export_shape(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/collection/export", headers=auth_headers, timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["filename"] == "pokevault_collection.csv"
        assert d["count"] == 3
        csv = d["csv"]
        header = "card_id,name,set_name,number,variant,condition,quantity,purchase_price,current_price,value"
        assert csv.startswith(header), csv[:200]
        lines = csv.split("\n")
        assert len(lines) == 4, f"expected 4 lines (header+3), got {len(lines)}: {lines}"
        # each data row has 10 comma-separated fields
        expected_cols = header.count(",") + 1
        for row in lines[1:]:
            parts = row.split(",")
            assert len(parts) == expected_cols, f"row must have {expected_cols} fields: {row!r} → {len(parts)}"


# ---------- Set completion ----------
class TestSetCompletion:
    @pytest.fixture(autouse=True)
    def _seed(self, mongo, test_ids):
        uid = test_ids["user_id"]
        mongo.collection.delete_many({"user_id": uid})
        now = datetime.now(timezone.utc)
        # base1-4 (Base Set), base1-2 (Base Set), base3-15 (Fossil)
        # base1-4 added twice with different conditions to test dedupe of owned
        mongo.collection.insert_many([
            {"entry_id": "col_s1", "user_id": uid, "card_id": "base1-4",
             "condition": "NM", "quantity": 1, "added_at": now},
            {"entry_id": "col_s2", "user_id": uid, "card_id": "base1-4",
             "condition": "LP", "quantity": 1, "added_at": now},
            {"entry_id": "col_s3", "user_id": uid, "card_id": "base1-2",
             "condition": "NM", "quantity": 1, "added_at": now},
            {"entry_id": "col_s4", "user_id": uid, "card_id": "base3-15",
             "condition": "NM", "quantity": 1, "added_at": now},
        ])
        yield
        mongo.collection.delete_many({"user_id": uid})

    def test_sets_shape(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/collection/sets", headers=auth_headers, timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "sets" in d
        sets = d["sets"]
        assert len(sets) >= 2, f"expected >=2 sets, got {len(sets)}: {sets}"
        for s in sets:
            assert "set_id" in s and "name" in s
            assert isinstance(s["total"], int)
            assert isinstance(s["owned"], int)
            assert isinstance(s["pct"], (int, float))
            assert 0 <= s["pct"] <= 100

        by_id = {s["set_id"]: s for s in sets}
        # base1 owned should be 2 (base1-4 + base1-2), not 3 (dedupe same card_id)
        assert by_id.get("base1"), sets
        assert by_id["base1"]["owned"] == 2, by_id["base1"]
        # base3 owned should be 1
        assert by_id.get("base3"), sets
        assert by_id["base3"]["owned"] == 1, by_id["base3"]

    def test_sets_empty_collection(self, api, auth_headers, mongo, test_ids):
        mongo.collection.delete_many({"user_id": test_ids["user_id"]})
        r = api.get(f"{BASE_URL}/api/collection/sets", headers=auth_headers, timeout=30)
        assert r.status_code == 200
        assert r.json() == {"sets": []}


# ---------- Auth guard on new endpoints ----------
NEW_AUTH_ENDPOINTS = [
    ("GET", "/api/portfolio/history"),
    ("GET", "/api/collection/export"),
    ("GET", "/api/collection/sets"),
]


class TestAuthGuardNewEndpoints:
    @pytest.mark.parametrize("method,path", NEW_AUTH_ENDPOINTS)
    def test_no_token_returns_401(self, api, method, path):
        r = api.request(method, f"{BASE_URL}{path}")
        assert r.status_code == 401, f"{method} {path} expected 401, got {r.status_code}"

    @pytest.mark.parametrize("method,path", NEW_AUTH_ENDPOINTS)
    def test_invalid_token_returns_401(self, api, method, path):
        r = api.request(method, f"{BASE_URL}{path}", headers={"Authorization": "Bearer bad-token"})
        assert r.status_code == 401
