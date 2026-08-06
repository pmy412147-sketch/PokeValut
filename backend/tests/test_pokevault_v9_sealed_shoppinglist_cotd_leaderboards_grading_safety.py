"""Iteration 9 tests: sealed catalog/collection, set shopping-list, card-of-the-day,
weekly leaderboards, grading population, and listing safety.

Uses per-worker seeded session from conftest (auth_headers/test_ids/base_url/mongo).
"""
from datetime import datetime

import pytest
import requests


# ==========================
# Helpers
# ==========================

def _clear_user_collections(mongo, uid):
    mongo.collection.delete_many({"user_id": uid})
    mongo.sealed_collection.delete_many({"user_id": uid})


# ==========================
# 1) GET /api/sealed/catalog
# ==========================
class TestSealedCatalog:
    def test_catalog_shape_and_content(self, base_url):
        r = requests.get(f"{base_url}/api/sealed/catalog", timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "items" in data and "kinds" in data
        assert isinstance(data["items"], list)
        assert len(data["items"]) >= 14, f"expected >=14 items, got {len(data['items'])}"

        # kinds coverage
        kinds = set(data["kinds"])
        for expected in ("ETB", "Booster Box", "Bundle"):
            assert expected in kinds, f"missing kind {expected} in {kinds}"

        # Every item has required fields
        for item in data["items"]:
            for key in ("id", "name", "kind", "msrp", "market", "gain_pct"):
                assert key in item, f"item missing {key}: {item}"
            assert isinstance(item["gain_pct"], (int, float))

    def test_catalog_kind_filter_etb(self, base_url):
        r = requests.get(f"{base_url}/api/sealed/catalog", params={"kind": "ETB"}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["items"], "expected ETB items"
        for item in data["items"]:
            assert item["kind"].lower() == "etb"
        # kinds field should still reflect the full catalog (not filtered)
        assert "ETB" in data["kinds"]


# ==========================
# 2) & 3) & 4) Sealed collection CRUD
# ==========================
class TestSealedCollection:
    def test_empty_then_add_then_delete(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collections(mongo, uid)

        # Initially empty
        r0 = requests.get(f"{base_url}/api/sealed/collection", headers=auth_headers, timeout=30)
        assert r0.status_code == 200, r0.text
        d0 = r0.json()
        assert d0.get("items") == []
        assert d0.get("total_cost") == 0

        # Add a sealed product
        add = requests.post(
            f"{base_url}/api/sealed/collection",
            headers=auth_headers,
            json={"sealed_id": "seal-sv08-etb", "quantity": 1, "purchase_price": 45},
            timeout=30,
        )
        assert add.status_code == 200, add.text
        added = add.json()
        assert "entry_id" in added and added.get("status") == "added"
        entry_id = added["entry_id"]

        # GET returns 1 item, correct cost/value
        r1 = requests.get(f"{base_url}/api/sealed/collection", headers=auth_headers, timeout=30)
        assert r1.status_code == 200
        d1 = r1.json()
        assert len(d1["items"]) == 1
        item = d1["items"][0]
        assert item["sealed_id"] == "seal-sv08-etb"
        assert item["cost"] == 45.0
        # market for seal-sv08-etb is 55.0
        assert item["value"] == 55.0
        assert d1["total_cost"] == 45.0
        assert d1["total_value"] == 55.0

        # Invalid sealed_id → 404
        bad = requests.post(
            f"{base_url}/api/sealed/collection",
            headers=auth_headers,
            json={"sealed_id": "nonexistent", "quantity": 1, "purchase_price": 10},
            timeout=30,
        )
        assert bad.status_code == 404

        # DELETE removes it
        dele = requests.delete(
            f"{base_url}/api/sealed/collection/{entry_id}",
            headers=auth_headers,
            timeout=30,
        )
        assert dele.status_code == 200, dele.text
        assert dele.json().get("status") == "removed"

        # Verify empty again
        r2 = requests.get(f"{base_url}/api/sealed/collection", headers=auth_headers, timeout=30)
        assert r2.status_code == 200
        assert r2.json()["items"] == []

        # Delete again → 404
        dele2 = requests.delete(
            f"{base_url}/api/sealed/collection/{entry_id}",
            headers=auth_headers,
            timeout=30,
        )
        assert dele2.status_code == 404


# ==========================
# 5) GET /api/sets/{set_id}/shopping-list
# ==========================
class TestSetShoppingList:
    def test_shopping_list_excludes_owned(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collections(mongo, uid)

        # Baseline: full set is missing
        r = requests.get(
            f"{base_url}/api/sets/swsh1/shopping-list", headers=auth_headers, timeout=90
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert "set" in data and isinstance(data["set"], dict)
        assert data["set"].get("id") == "swsh1"
        assert "name" in data["set"]
        assert isinstance(data["set"].get("total"), int)
        assert isinstance(data["missing_count"], int)
        assert isinstance(data["estimated_cost"], (int, float))
        assert isinstance(data["missing"], list)
        assert data["missing_count"] > 0
        total = data["set"]["total"]
        baseline_missing = data["missing_count"]
        # Note: baseline_missing may exceed set.total when set has secret rares beyond the
        # "official" count. What matters is decrement by 1 after adding one card.

        # First missing card should have buy_links (may also have cheapest_listing key)
        first = data["missing"][0]
        assert "card_id" in first
        assert "buy_links" in first
        # cheapest_listing key must exist (value may be None)
        assert "cheapest_listing" in first

        # Add a card from the set to collection
        card_id = "swsh1-25"
        add = requests.post(
            f"{base_url}/api/collection",
            headers=auth_headers,
            json={"card_id": card_id, "condition": "NM", "quantity": 1, "purchase_price": 1.0},
            timeout=60,
        )
        assert add.status_code == 200, add.text

        # Re-check shopping list — card_id should not appear
        r2 = requests.get(
            f"{base_url}/api/sets/swsh1/shopping-list", headers=auth_headers, timeout=90
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["missing_count"] == baseline_missing - 1, (
            f"expected missing_count to drop by 1 (owned 1), got {d2['missing_count']} vs baseline {baseline_missing}"
        )
        missing_ids = {m["card_id"] for m in d2["missing"]}
        assert card_id not in missing_ids

        # Cleanup collection for downstream tests
        _clear_user_collections(mongo, uid)


# ==========================
# 6) GET /api/card-of-the-day
# ==========================
class TestCardOfTheDay:
    def test_empty_collection_returns_null(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collections(mongo, uid)

        r = requests.get(f"{base_url}/api/card-of-the-day", headers=auth_headers, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("card") is None
        assert d.get("reason") == "empty_collection"

    def test_card_after_add_and_deterministic(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collections(mongo, uid)

        add = requests.post(
            f"{base_url}/api/collection",
            headers=auth_headers,
            json={"card_id": "swsh1-25", "condition": "NM", "quantity": 1, "purchase_price": 1.0},
            timeout=60,
        )
        assert add.status_code == 200, add.text

        r1 = requests.get(f"{base_url}/api/card-of-the-day", headers=auth_headers, timeout=60)
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1.get("card") is not None
        card = d1["card"]
        assert "card_id" in card and "name" in card
        assert "history" in card and isinstance(card["history"], list)
        assert "change_pct" in card
        # date shape YYYY-MM-DD
        assert "date" in d1
        try:
            datetime.strptime(d1["date"], "%Y-%m-%d")
        except ValueError:
            pytest.fail(f"date not YYYY-MM-DD: {d1['date']}")

        # Deterministic: two calls same day → same card
        r2 = requests.get(f"{base_url}/api/card-of-the-day", headers=auth_headers, timeout=60)
        assert r2.status_code == 200
        assert r2.json()["card"]["card_id"] == card["card_id"]

        _clear_user_collections(mongo, uid)


# ==========================
# 7) GET /api/leaderboards/weekly
# ==========================
class TestWeeklyLeaderboards:
    def test_shape_public(self, base_url):
        r = requests.get(f"{base_url}/api/leaderboards/weekly", timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "top_value" in d and isinstance(d["top_value"], list)
        assert "top_gainers" in d and isinstance(d["top_gainers"], list)
        assert "generated_at" in d

    def test_zero_cards_excluded_and_hidden_users_excluded(
        self, base_url, mongo, test_ids
    ):
        """Test user with 0 cards should NOT appear; hidden users NEVER appear."""
        uid = test_ids["user_id"]
        # Ensure collection empty
        mongo.collection.delete_many({"user_id": uid})

        r = requests.get(f"{base_url}/api/leaderboards/weekly", timeout=60)
        assert r.status_code == 200
        d = r.json()
        top_value_uids = {u["user_id"] for u in d["top_value"]}
        assert uid not in top_value_uids, "user with 0 cards leaked into top_value"

        # Now flag ourselves as hidden and add a card — must still be excluded
        mongo.users.update_one({"user_id": uid}, {"$set": {"hide_from_leaderboard": True}})
        try:
            mongo.collection.insert_one({
                "user_id": uid,
                "card_id": "swsh1-25",
                "condition": "NM",
                "quantity": 1,
                "purchase_price": 1.0,
                "created_at": datetime.utcnow(),
            })
            r2 = requests.get(f"{base_url}/api/leaderboards/weekly", timeout=60)
            assert r2.status_code == 200
            d2 = r2.json()
            uids2 = {u["user_id"] for u in d2["top_value"]} | {u["user_id"] for u in d2["top_gainers"]}
            assert uid not in uids2, "hidden user leaked into leaderboards"
        finally:
            # Cleanup
            mongo.users.update_one({"user_id": uid}, {"$unset": {"hide_from_leaderboard": ""}})
            mongo.collection.delete_many({"user_id": uid})


# ==========================
# 8) GET /api/grading/population/{card_id}
# ==========================
class TestGradingPopulation:
    def test_shape_and_totals(self, base_url):
        r = requests.get(f"{base_url}/api/grading/population/swsh1-25", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ("card_id", "name", "raw_market", "total_graded", "distribution", "values", "note"):
            assert k in d, f"missing {k}"
        assert d["card_id"] == "swsh1-25"
        assert isinstance(d["total_graded"], int)
        assert d["total_graded"] >= 400, f"total_graded too low: {d['total_graded']}"

        # distribution keys
        for g in ("10", "9", "8", "7", "6", "5-"):
            assert g in d["distribution"]
            assert isinstance(d["distribution"][g], int)
            assert g in d["values"]
            assert isinstance(d["values"][g], (int, float))

    def test_grading_not_found(self, base_url):
        r = requests.get(f"{base_url}/api/grading/population/nonexistent-999", timeout=30)
        assert r.status_code == 404


# ==========================
# 9) GET /api/listings/{listing_id}/safety
# ==========================
class TestListingSafety:
    def test_low_price_flagged(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        # Create a listing at way-below-market price for a well-known card
        card_id = "swsh1-25"
        # Get market price via cards endpoint
        cr = requests.get(f"{base_url}/api/cards/{card_id}", headers=auth_headers, timeout=60)
        assert cr.status_code == 200, cr.text
        market = cr.json().get("price") or 5.0

        # Very low: 10% of market → should trigger very_low_price
        low_price = max(0.01, round(market * 0.10, 2))
        cl = requests.post(
            f"{base_url}/api/listings",
            headers=auth_headers,
            json={
                "card_id": card_id,
                "condition": "NM",
                "price": low_price,
                "currency": "EUR",
                "quantity": 1,
                "description": "TEST_v9_safety",
            },
            timeout=60,
        )
        assert cl.status_code == 200, cl.text
        listing_id = cl.json()["listing"]["listing_id"]

        try:
            r = requests.get(f"{base_url}/api/listings/{listing_id}/safety", timeout=30)
            assert r.status_code == 200, r.text
            d = r.json()
            assert set(("score", "verdict", "flags", "market_price")).issubset(d.keys())
            assert isinstance(d["score"], int)
            assert 0 <= d["score"] <= 100
            assert d["verdict"] in ("safe", "caution", "risky")
            assert isinstance(d["flags"], list)
            codes = {f["code"] for f in d["flags"]}
            assert "very_low_price" in codes, f"expected very_low_price flag, got flags: {d['flags']}"
            assert d["score"] >= 40
            # Each flag has required keys
            for f in d["flags"]:
                for key in ("code", "severity", "message"):
                    assert key in f
        finally:
            # Cleanup listing
            mongo.listings.delete_one({"listing_id": listing_id, "seller_id": uid})

    def test_safety_not_found(self, base_url):
        r = requests.get(f"{base_url}/api/listings/does-not-exist/safety", timeout=30)
        assert r.status_code == 404
