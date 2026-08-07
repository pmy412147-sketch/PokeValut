"""Iteration 10 tests: variants catalog, collection variant field,
collection & wishlist exports, /api/owned/ids, and shopping-list mode filter.
"""
import requests


# ---------- 1) GET /api/variants (no auth) ----------
def test_variants_catalog_unauth(base_url):
    r = requests.get(f"{base_url}/api/variants", timeout=15)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "variants" in data
    variants = data["variants"]
    assert isinstance(variants, list) and len(variants) == 4
    codes = {v["code"] for v in variants}
    assert codes == {"normal", "holo", "reverse_holo", "first_edition"}
    labels = {v["code"]: v["label"] for v in variants}
    assert labels["reverse_holo"] == "Reverse Holo"
    assert labels["normal"] == "Normal"
    assert labels["holo"] == "Holo"
    assert labels["first_edition"] == "1st Edition"


# ---------- 2) POST /api/collection with variant ----------
def _cleanup_collection(mongo, uid):
    mongo.collection.delete_many({"user_id": uid})


def test_collection_variant_flow(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_collection(mongo, uid)

    card_id = "swsh1-25"
    # Add card with reverse_holo variant
    add = requests.post(
        f"{base_url}/api/collection",
        json={"card_id": card_id, "condition": "NM", "variant": "reverse_holo", "quantity": 1},
        headers=auth_headers,
        timeout=45,
    )
    assert add.status_code == 200, add.text
    entry_id = add.json()["entry_id"]

    # GET collection to verify enriched fields
    g = requests.get(f"{base_url}/api/collection", headers=auth_headers, timeout=45)
    assert g.status_code == 200
    items = g.json()["items"]
    assert len(items) == 1
    it = items[0]
    assert it["card_id"] == card_id
    assert it["variant"] == "reverse_holo"
    assert it["variant_label"] == "Reverse Holo"
    # variant_price should exist; expect >= base price for reverse_holo (1.6× heuristic or tcgdex)
    assert it.get("variant_price") is not None, f"variant_price missing: {it}"
    # Also verify variant_price is a positive number
    assert isinstance(it["variant_price"], (int, float)) and it["variant_price"] > 0

    # Fetch base card price to confirm variant_price >= base
    card_resp = requests.get(f"{base_url}/api/cards/{card_id}", timeout=45)
    assert card_resp.status_code == 200
    base_price = card_resp.json().get("price")
    if base_price:
        # reverse holo should be at least ~equal to base (heuristic 1.6×, tolerate any real value)
        assert it["variant_price"] >= base_price * 0.95, (
            f"reverse_holo variant_price={it['variant_price']} < base={base_price}"
        )

    # PATCH to change variant → holo
    p = requests.patch(
        f"{base_url}/api/collection/{entry_id}",
        json={"variant": "holo"},
        headers=auth_headers,
        timeout=30,
    )
    assert p.status_code == 200, p.text

    g2 = requests.get(f"{base_url}/api/collection", headers=auth_headers, timeout=45)
    items2 = g2.json()["items"]
    assert items2[0]["variant"] == "holo"
    assert items2[0]["variant_label"] == "Holo"

    _cleanup_collection(mongo, uid)


# ---------- Backward compat: default variant "normal" ----------
def test_collection_default_variant_backcompat(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_collection(mongo, uid)

    # Add without specifying variant → default "normal", label "Normal"
    add = requests.post(
        f"{base_url}/api/collection",
        json={"card_id": "swsh1-25", "condition": "NM", "quantity": 1},
        headers=auth_headers,
        timeout=45,
    )
    assert add.status_code == 200
    entry = add.json()["entry"]
    assert entry["variant"] == "normal"

    g = requests.get(f"{base_url}/api/collection", headers=auth_headers, timeout=45)
    it = g.json()["items"][0]
    assert it["variant"] == "normal"
    assert it["variant_label"] == "Normal"
    assert it.get("variant_price") is not None

    _cleanup_collection(mongo, uid)


# ---------- 3) GET /api/collection/export/text ----------
def test_collection_export_text_empty(base_url, auth_headers, test_ids, mongo):
    _cleanup_collection(mongo, test_ids["user_id"])
    r = requests.get(f"{base_url}/api/collection/export/text", headers=auth_headers, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["count"] == 0
    assert "filename" in data and data["filename"].endswith(".txt")
    assert isinstance(data.get("text"), str) and len(data["text"]) > 0


def test_collection_export_text_populated(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_collection(mongo, uid)

    # Seed 2 cards
    for cid in ("swsh1-25", "swsh1-1"):
        requests.post(
            f"{base_url}/api/collection",
            json={"card_id": cid, "condition": "NM", "quantity": 1},
            headers=auth_headers,
            timeout=45,
        )

    r = requests.get(f"{base_url}/api/collection/export/text", headers=auth_headers, timeout=60)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["count"] == 2
    assert isinstance(data["text"], str) and len(data["text"]) > 0
    assert "PokéVault collection" in data["text"]
    # Set grouping line "— <set> —"
    assert "—" in data["text"]
    # Totals line
    assert "Total value" in data["text"]

    _cleanup_collection(mongo, uid)


# ---------- 4) GET /api/wishlist/export ----------
def _cleanup_wishlist(mongo, uid):
    mongo.wishlist.delete_many({"user_id": uid})


def test_wishlist_export_text_empty(base_url, auth_headers, test_ids, mongo):
    _cleanup_wishlist(mongo, test_ids["user_id"])
    r = requests.get(f"{base_url}/api/wishlist/export?fmt=text", headers=auth_headers, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert data["count"] == 0
    assert data["filename"].endswith(".txt")
    assert isinstance(data.get("text"), str) and len(data["text"]) > 0


def test_wishlist_export_csv_empty(base_url, auth_headers, test_ids, mongo):
    _cleanup_wishlist(mongo, test_ids["user_id"])
    r = requests.get(f"{base_url}/api/wishlist/export?fmt=csv", headers=auth_headers, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert data["count"] == 0
    assert data["filename"].endswith(".csv")
    assert "csv" in data and isinstance(data["csv"], str)
    # CSV should at least have header line
    assert "card_id" in data["csv"]


def test_wishlist_export_populated_text_and_csv(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_wishlist(mongo, uid)

    # Seed wishlist
    add = requests.post(
        f"{base_url}/api/wishlist",
        json={"card_id": "swsh1-25", "target_price": 5.0},
        headers=auth_headers,
        timeout=30,
    )
    assert add.status_code == 200, add.text

    t = requests.get(f"{base_url}/api/wishlist/export?fmt=text", headers=auth_headers, timeout=45)
    assert t.status_code == 200
    tdata = t.json()
    assert tdata["count"] == 1
    assert "text" in tdata and len(tdata["text"]) > 0
    # Expect the card line (name is present in enrichment)
    assert "•" in tdata["text"] or "swsh1" in tdata["text"] or len(tdata["text"]) > 20

    c = requests.get(f"{base_url}/api/wishlist/export?fmt=csv", headers=auth_headers, timeout=45)
    assert c.status_code == 200
    cdata = c.json()
    assert cdata["count"] == 1
    assert "csv" in cdata
    # CSV should include the card_id
    assert "swsh1-25" in cdata["csv"]

    _cleanup_wishlist(mongo, uid)


# ---------- 5) GET /api/owned/ids ----------
def test_owned_ids(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_collection(mongo, uid)
    _cleanup_wishlist(mongo, uid)

    # Empty case
    r0 = requests.get(f"{base_url}/api/owned/ids", headers=auth_headers, timeout=15)
    assert r0.status_code == 200
    d0 = r0.json()
    assert d0["owned"] == []
    assert d0["wishlist"] == []

    # Add collection + wishlist
    requests.post(
        f"{base_url}/api/collection",
        json={"card_id": "swsh1-25", "quantity": 1},
        headers=auth_headers,
        timeout=45,
    )
    requests.post(
        f"{base_url}/api/wishlist",
        json={"card_id": "swsh1-1"},
        headers=auth_headers,
        timeout=30,
    )
    r = requests.get(f"{base_url}/api/owned/ids", headers=auth_headers, timeout=15)
    assert r.status_code == 200
    d = r.json()
    assert "swsh1-25" in d["owned"]
    assert "swsh1-1" in d["wishlist"]

    _cleanup_collection(mongo, uid)
    _cleanup_wishlist(mongo, uid)


# ---------- 6) GET /api/sets/{set_id}/shopping-list with mode ----------
def test_shopping_list_modes(base_url, auth_headers, test_ids, mongo):
    uid = test_ids["user_id"]
    _cleanup_collection(mongo, uid)
    set_id = "sv03"

    # First: mode=missing (default) with empty collection → all cards missing
    r_missing = requests.get(
        f"{base_url}/api/sets/{set_id}/shopping-list?mode=missing",
        headers=auth_headers,
        timeout=120,
    )
    assert r_missing.status_code == 200, r_missing.text
    d_missing = r_missing.json()
    assert "owned_count" in d_missing and "missing_count" in d_missing
    assert d_missing["owned_count"] == 0
    assert d_missing["missing_count"] >= 1
    # Each item must have owned=false
    for it in d_missing["missing"]:
        assert it["owned"] is False, f"missing-mode item has owned=true: {it}"

    # Add one card from this set
    # Pick one from the missing list
    sample_card = d_missing["missing"][0]["card_id"]
    add = requests.post(
        f"{base_url}/api/collection",
        json={"card_id": sample_card, "quantity": 1},
        headers=auth_headers,
        timeout=45,
    )
    assert add.status_code == 200

    # mode=owned → returns only owned cards, each with owned=true
    r_owned = requests.get(
        f"{base_url}/api/sets/{set_id}/shopping-list?mode=owned",
        headers=auth_headers,
        timeout=120,
    )
    assert r_owned.status_code == 200
    d_owned = r_owned.json()
    assert d_owned["owned_count"] >= 1
    assert "missing_count" in d_owned
    items_owned = d_owned["missing"]  # kept name for backward compat
    assert len(items_owned) >= 1
    for it in items_owned:
        assert it["owned"] is True, f"owned-mode item has owned=false: {it}"
    ids_owned = {it["card_id"] for it in items_owned}
    assert sample_card in ids_owned

    # mode=all → returns all cards, mixed flags
    r_all = requests.get(
        f"{base_url}/api/sets/{set_id}/shopping-list?mode=all",
        headers=auth_headers,
        timeout=120,
    )
    assert r_all.status_code == 200
    d_all = r_all.json()
    assert "owned_count" in d_all and "missing_count" in d_all
    items_all = d_all["missing"]
    owned_true = [it for it in items_all if it["owned"]]
    owned_false = [it for it in items_all if not it["owned"]]
    assert len(owned_true) >= 1
    assert len(owned_false) >= 1
    assert sample_card in {it["card_id"] for it in owned_true}

    # mode=missing again → sample_card should NOT be in results
    r_missing2 = requests.get(
        f"{base_url}/api/sets/{set_id}/shopping-list?mode=missing",
        headers=auth_headers,
        timeout=120,
    )
    assert r_missing2.status_code == 200
    d_missing2 = r_missing2.json()
    ids_missing2 = {it["card_id"] for it in d_missing2["missing"]}
    assert sample_card not in ids_missing2
    for it in d_missing2["missing"]:
        assert it["owned"] is False

    _cleanup_collection(mongo, uid)
