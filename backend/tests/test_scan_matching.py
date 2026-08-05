"""Tests for the improved /api/scan matching (bug fix: wrong-card recognition).

Verifies:
1. `_score_match` unit tests (pure function - no API needed).
2. `/api/scan` picks correct card by HP + number + total + name (not just name).
"""
import base64
import sys

import pytest
import requests

sys.path.insert(0, "/app/backend")
from server import _score_match  # noqa: E402

from conftest import BASE_URL  # noqa: E402


# ---------- _score_match unit tests ----------
class TestScoreMatch:
    """Direct unit tests for the scoring function used by /api/scan."""

    def test_perfect_match_scores_90(self):
        card = {
            "hp": 120,
            "localId": "4",
            "name": "Charizard",
            "set": {"cardCount": {"official": 102}, "name": "Base Set"},
        }
        rec = {"hp": 120, "number": "4", "total": "102", "name": "Charizard"}
        # 40 (hp) + 30 (localId) + 15 (total) + 5 (name) = 90
        assert _score_match(card, rec) == 90

    def test_perfect_match_with_leading_zeros(self):
        """Leading zeros in `number` (e.g. '047') should be stripped before comparison."""
        card = {
            "hp": 120,
            "localId": "4",
            "name": "Charizard",
            "set": {"cardCount": {"official": 102}, "name": "Base Set"},
        }
        rec = {"hp": 120, "number": "004", "total": "102", "name": "Charizard"}
        assert _score_match(card, rec) == 90

    def test_wrong_hp_wrong_number_only_name_matches(self):
        """The exact user-reported Claydol case: name matches but hp+number don't → score = 5."""
        card = {"hp": 80, "localId": "2", "name": "Claydol", "set": {"cardCount": {"official": 101}}}
        rec = {"hp": 120, "number": "47", "total": "86", "name": "Claydol"}
        assert _score_match(card, rec) == 5

    def test_correct_hp_number_beats_name_only(self):
        """Ensure a wrong-name card with matching hp+number scores higher than name-only match."""
        wrong_name = {"hp": 120, "localId": "47", "name": "Blastoise", "set": {"cardCount": {"official": 86}}}
        name_only = {"hp": 60, "localId": "3", "name": "Claydol", "set": {"cardCount": {"official": 101}}}
        rec = {"hp": 120, "number": "47", "total": "86", "name": "Claydol"}
        assert _score_match(wrong_name, rec) == 40 + 30 + 15  # 85
        assert _score_match(name_only, rec) == 5
        assert _score_match(wrong_name, rec) > _score_match(name_only, rec)

    def test_hp_type_mismatch_still_works(self):
        """rec.hp may be str; card.hp is int. Function should still match on hp+number."""
        card = {"hp": 120, "localId": "4", "name": "Foo"}
        rec = {"hp": "120", "number": "4", "name": "Bar"}
        # 40 (hp) + 30 (localId) + 0 (name differs) = 70
        assert _score_match(card, rec) == 70

    def test_name_case_insensitive(self):
        card = {"hp": 60, "localId": "1", "name": "Charizard"}
        rec = {"hp": 120, "number": "4", "name": "CHARIZARD"}
        # hp differs, number differs, but name matches (case-insensitive) → +5
        assert _score_match(card, rec) == 5

    def test_partial_hp_only(self):
        card = {"hp": 120, "localId": "99", "name": "Foo"}
        rec = {"hp": 120, "number": "4", "name": "Bar"}
        assert _score_match(card, rec) == 40


# ---------- Integration: /api/scan picks the RIGHT card ----------
def _download_b64(url: str) -> str:
    r = requests.get(url, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"Could not download {url}: {r.status_code}")
    return base64.b64encode(r.content).decode("ascii")


class TestScanMatchingCharizard:
    """Charizard Base Set #4/102 HP=120 — should now match base1-4 exactly."""

    def test_scan_matches_base1_4(self, api, auth_headers):
        b64 = _download_b64("https://assets.tcgdex.net/en/base/base1/4/high.png")
        r = api.post(
            f"{BASE_URL}/api/scan",
            headers=auth_headers,
            json={"image_base64": b64},
            timeout=180,
        )
        assert r.status_code == 200, f"scan failed: {r.status_code} {r.text[:400]}"
        d = r.json()

        rec = d.get("recognition") or {}
        assert (rec.get("name") or "").lower().startswith("charizard"), f"name={rec.get('name')}"
        # HP should be 120 (may be int or str)
        assert rec.get("hp") in (120, "120"), f"hp={rec.get('hp')}"
        # number should be 4 or 004 (leading-zero form allowed)
        num = str(rec.get("number") or "").lstrip("0") or "0"
        assert num == "4", f"number={rec.get('number')}"

        bm = d.get("best_match") or {}
        assert bm.get("card_id") == "base1-4", (
            f"best_match should be base1-4 (Base Set Charizard). Got: {bm.get('card_id')} / {bm.get('name')}"
        )


class TestScanMatchingNinetales:
    """Fossil card #15/62 — verify the matcher picks base3-15 (not some other Ninetales/Zapdos).

    Note: base3-15 in TCGdex is actually Fossil Zapdos (HP 90, #15/62), not Ninetales.
    Regardless of which Pokemon the vision model identifies, the matcher's job is
    to pick the card whose HP+number+total actually match — which is base3-15.
    """

    def test_scan_matches_base3_15(self, api, auth_headers):
        b64 = _download_b64("https://assets.tcgdex.net/en/base/base3/15/high.png")
        r = api.post(
            f"{BASE_URL}/api/scan",
            headers=auth_headers,
            json={"image_base64": b64},
            timeout=180,
        )
        assert r.status_code == 200, f"scan failed: {r.status_code} {r.text[:400]}"
        d = r.json()

        rec = d.get("recognition") or {}
        # Vision should identify the correct number (15)
        num = str(rec.get("number") or "").lstrip("0") or ""
        assert num == "15", f"expected number '15', got {rec.get('number')}"

        bm = d.get("best_match") or {}
        assert bm.get("card_id") == "base3-15", (
            f"best_match should be base3-15 (Fossil #15). "
            f"Got: {bm.get('card_id')} / {bm.get('name')} / hp={bm.get('hp')} / #{bm.get('number')}"
        )
