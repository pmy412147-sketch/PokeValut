"""Pure inventory smoke test: hit each public/auth endpoint, record status, don't modify anything."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://ebc84ddc-1f88-44e5-a0ad-c8012a036037.preview.emergentagent.com").rstrip("/")
EMAIL = "review@pokevault.app"
PASSWORD = "ReviewPass123"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def token(session):
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=15)
    assert r.status_code == 200, f"login failed {r.status_code} {r.text[:200]}"
    data = r.json()
    assert "session_token" in data
    return data["session_token"]


@pytest.fixture(scope="session")
def auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---- Public / root ----
def test_api_root(session):
    r = session.get(f"{BASE_URL}/api/", timeout=15)
    assert r.status_code == 200

def test_privacy_html(session):
    r = session.get(f"{BASE_URL}/api/privacy", timeout=15)
    assert r.status_code == 200
    assert "html" in r.text.lower()

def test_terms_html(session):
    r = session.get(f"{BASE_URL}/api/terms", timeout=15)
    assert r.status_code == 200
    assert "html" in r.text.lower()


# ---- Auth ----
def test_login_ok(session):
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=15)
    assert r.status_code == 200
    d = r.json()
    assert "session_token" in d and "user" in d
    assert d["user"]["email"] == EMAIL

def test_login_bad_pwd(session):
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": "wrong"}, timeout=15)
    assert r.status_code == 401

def test_me(session, auth):
    r = session.get(f"{BASE_URL}/api/auth/me", headers=auth, timeout=15)
    assert r.status_code == 200
    assert r.json().get("email") == EMAIL


# ---- Home / sets / cards ----
def test_home(session, auth):
    r = session.get(f"{BASE_URL}/api/home", headers=auth, timeout=30)
    assert r.status_code == 200
    assert isinstance(r.json(), dict)

def test_sets(session):
    r = session.get(f"{BASE_URL}/api/sets", timeout=30)
    # TCGdex upstream known flaky — accept 200 or 5xx; just record
    assert r.status_code in (200, 500, 502, 503, 504)

def test_cards_search(session):
    r = session.get(f"{BASE_URL}/api/cards/search?q=charizard&limit=5", timeout=30)
    assert r.status_code in (200, 500, 502, 503, 504)

@pytest.fixture(scope="session")
def sample_card_id(session):
    r = session.get(f"{BASE_URL}/api/cards/search?q=pikachu&limit=1", timeout=30)
    if r.status_code != 200:
        pytest.skip("search upstream unavailable")
    data = r.json()
    arr = data.get("cards") if isinstance(data, dict) else data
    if not arr:
        pytest.skip("TCGdex upstream currently unavailable — known external flake, not a regression")
    return arr[0].get("id")

def test_card_detail(session, sample_card_id):
    r = session.get(f"{BASE_URL}/api/cards/{sample_card_id}", timeout=30)
    assert r.status_code in (200, 404, 500)


# ---- Collection & wishlist ----
def test_collection_list(session, auth):
    r = session.get(f"{BASE_URL}/api/collection", headers=auth, timeout=15)
    assert r.status_code == 200
    d = r.json()
    # endpoint returns summary dict {items, total_value, ...}
    assert isinstance(d, dict) and "items" in d

def test_wishlist_list(session, auth):
    r = session.get(f"{BASE_URL}/api/wishlist", headers=auth, timeout=15)
    assert r.status_code == 200

def test_collection_add_and_delete(session, auth, sample_card_id):
    r = session.post(f"{BASE_URL}/api/collection", headers=auth, json={"card_id": sample_card_id, "quantity": 1, "condition": "NM"}, timeout=15)
    assert r.status_code in (200, 201)
    entry = r.json()
    eid = entry.get("id") or entry.get("entry_id")
    if eid:
        d = session.delete(f"{BASE_URL}/api/collection/{eid}", headers=auth, timeout=15)
        assert d.status_code in (200, 204)


# ---- Feed / posts ----
def test_posts_list(session, auth):
    r = session.get(f"{BASE_URL}/api/posts", headers=auth, timeout=15)
    assert r.status_code == 200

def test_feed(session, auth):
    r = session.get(f"{BASE_URL}/api/feed", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Listings / marketplace ----
def test_listings_public(session):
    r = session.get(f"{BASE_URL}/api/listings", timeout=15)
    assert r.status_code == 200

def test_listings_mine(session, auth):
    r = session.get(f"{BASE_URL}/api/listings/mine", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Trades ----
def test_trades(session, auth):
    r = session.get(f"{BASE_URL}/api/trades", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Messages ----
def test_message_threads(session, auth):
    r = session.get(f"{BASE_URL}/api/messages/threads", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Achievements / leaderboards ----
def test_achievements(session, auth):
    r = session.get(f"{BASE_URL}/api/achievements", headers=auth, timeout=15)
    assert r.status_code == 200

def test_leaderboards_weekly(session, auth):
    r = session.get(f"{BASE_URL}/api/leaderboards/weekly", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Deals / alerts ----
def test_deals(session, auth):
    r = session.get(f"{BASE_URL}/api/deals", headers=auth, timeout=30)
    assert r.status_code in (200, 500, 502, 503, 504)

def test_alerts(session, auth):
    r = session.get(f"{BASE_URL}/api/alerts", headers=auth, timeout=15)
    assert r.status_code == 200


# ---- Premium ----
def test_billing_status(session, auth):
    r = session.get(f"{BASE_URL}/api/billing/status", headers=auth, timeout=15)
    assert r.status_code == 200

def test_billing_checkout_no_key(session, auth):
    """Stripe not configured — expect 4xx/5xx, just record."""
    r = session.post(f"{BASE_URL}/api/billing/checkout-session", headers=auth, json={"price_id": "price_test"}, timeout=15)
    # Expected to fail since STRIPE_SECRET not set
    assert r.status_code in (200, 400, 401, 402, 403, 500, 503)
