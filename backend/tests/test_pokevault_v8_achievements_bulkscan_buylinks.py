"""Tests for iteration 8 new endpoints: achievements, bulk scan, real buy_links.

Uses per-worker seeded session from conftest (auth_headers/test_ids/base_url/mongo).
"""
import base64
import io

import pytest
import requests


# -------------------- helpers --------------------

# tiny 1x1 PNG (transparent) — valid base64, won't recognize as a card but should not crash server
_TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


def _clear_user_collection(mongo, uid):
    mongo.collection.delete_many({"user_id": uid})


# -------------------- Achievements --------------------

class TestAchievements:
    """GET /api/achievements shape + increments on adding a card."""

    def test_achievements_baseline_shape(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collection(mongo, uid)

        r = requests.get(f"{base_url}/api/achievements", headers=auth_headers, timeout=60)
        assert r.status_code == 200, r.text
        data = r.json()

        # top-level keys
        for k in ("stats", "achievements", "unlocked_count", "total"):
            assert k in data, f"missing top-level {k}"

        # stats shape
        stats = data["stats"]
        for sk in (
            "cards", "portfolio_value", "best_set_pct", "posts",
            "followers", "listings", "trades", "wishlist", "alerts",
        ):
            assert sk in stats, f"missing stats.{sk}"

        # total should be 18 per catalog
        assert data["total"] == 18, f"expected 18 achievements, got {data['total']}"
        assert isinstance(data["achievements"], list)
        assert len(data["achievements"]) == 18

        # achievement item shape
        sample = data["achievements"][0]
        for ak in ("code", "icon", "title", "desc", "target", "stat",
                   "current", "progress", "unlocked"):
            assert ak in sample, f"missing achievement field: {ak}"

        # unlocked_count is int and consistent
        unlocked_from_list = sum(1 for a in data["achievements"] if a["unlocked"])
        assert data["unlocked_count"] == unlocked_from_list

    def test_first_card_unlocks_after_adding(self, base_url, auth_headers, mongo, test_ids):
        uid = test_ids["user_id"]
        _clear_user_collection(mongo, uid)

        # baseline: cards=0, first_card locked
        r0 = requests.get(f"{base_url}/api/achievements", headers=auth_headers, timeout=60)
        assert r0.status_code == 200
        d0 = r0.json()
        assert d0["stats"]["cards"] == 0
        fc0 = next(a for a in d0["achievements"] if a["code"] == "first_card")
        assert fc0["unlocked"] is False
        assert fc0["current"] == 0
        assert fc0["target"] == 1

        # add one card — swsh1-25 (well-known Pikachu SWSH Base)
        card_id = "swsh1-25"
        add = requests.post(
            f"{base_url}/api/collection",
            headers=auth_headers,
            json={"card_id": card_id, "condition": "NM", "quantity": 1, "purchase_price": 1.0},
            timeout=60,
        )
        if add.status_code == 404:
            # fallback: search for a card and use its id
            s = requests.get(
                f"{base_url}/api/cards/search",
                headers=auth_headers,
                params={"q": "Pikachu"},
                timeout=60,
            )
            assert s.status_code == 200, s.text
            results = (s.json() or {}).get("results") or (s.json() or {}).get("cards") or s.json()
            # results might be list or dict — pick first id-ish
            if isinstance(results, dict):
                results = results.get("items") or results.get("results") or []
            assert results, "no cards found for fallback"
            card_id = results[0].get("card_id") or results[0].get("id")
            add = requests.post(
                f"{base_url}/api/collection",
                headers=auth_headers,
                json={"card_id": card_id, "condition": "NM", "quantity": 1, "purchase_price": 1.0},
                timeout=60,
            )
        assert add.status_code == 200, add.text

        # re-check achievements
        r1 = requests.get(f"{base_url}/api/achievements", headers=auth_headers, timeout=60)
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["stats"]["cards"] >= 1
        fc1 = next(a for a in d1["achievements"] if a["code"] == "first_card")
        assert fc1["current"] >= 1
        assert fc1["unlocked"] is True
        assert fc1["progress"] == 1.0
        assert d1["unlocked_count"] >= 1

        # cleanup for other tests
        _clear_user_collection(mongo, uid)


# -------------------- Bulk Scan --------------------

class TestBulkScan:
    """POST /api/scan/bulk"""

    def test_bulk_scan_empty(self, base_url, auth_headers):
        r = requests.post(
            f"{base_url}/api/scan/bulk",
            headers=auth_headers,
            json={"images": []},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        assert r.json() == {"results": []}

    def test_bulk_scan_returns_per_item_results(self, base_url, auth_headers):
        r = requests.post(
            f"{base_url}/api/scan/bulk",
            headers=auth_headers,
            json={"images": [_TINY_PNG_B64, _TINY_PNG_B64]},
            timeout=120,
        )
        # overall should be 200 even if items fail to recognize
        assert r.status_code == 200, r.text
        data = r.json()
        assert "results" in data and isinstance(data["results"], list)
        assert len(data["results"]) == 2
        # each item has an index
        for i, item in enumerate(data["results"]):
            assert item.get("index") == i
            # either a recognition object or an error string
            assert ("error" in item) or ("recognition" in item) or ("best_match" in item) or ("matches" in item)


# -------------------- Card detail + real buy_links --------------------

class TestCardBuyLinks:
    """GET /api/cards/{id} — buy_links.cardmarket + tcgplayer present & https."""

    def _resolve_a_card_id(self, base_url, auth_headers):
        # Try well-known first
        r = requests.get(f"{base_url}/api/cards/swsh1-25", headers=auth_headers, timeout=60)
        if r.status_code == 200:
            return "swsh1-25", r
        # Fallback via search
        s = requests.get(
            f"{base_url}/api/cards/search",
            headers=auth_headers,
            params={"q": "Pikachu"},
            timeout=60,
        )
        assert s.status_code == 200, s.text
        payload = s.json()
        if isinstance(payload, dict):
            items = payload.get("results") or payload.get("items") or payload.get("cards") or []
        else:
            items = payload
        assert items, "search returned no items"
        cid = items[0].get("card_id") or items[0].get("id")
        r2 = requests.get(f"{base_url}/api/cards/{cid}", headers=auth_headers, timeout=60)
        assert r2.status_code == 200, r2.text
        return cid, r2

    def test_card_detail_has_https_buy_links(self, base_url, auth_headers):
        cid, r = self._resolve_a_card_id(base_url, auth_headers)
        data = r.json()
        # card detail may be wrapped or flat — normalize
        card = data.get("card") if isinstance(data, dict) and "card" in data else data
        buy = card.get("buy_links")
        assert buy, f"buy_links missing on {cid}: {card}"
        assert "cardmarket" in buy and "tcgplayer" in buy, f"buy_links keys missing: {buy}"
        for k in ("cardmarket", "tcgplayer"):
            url = buy[k]
            assert isinstance(url, str), f"{k} not a string: {url!r}"
            assert url.startswith("https://"), f"{k} not https: {url}"
