"""PokeVault v5 social layer tests: profile, follow, users search, listings, messages, feed.

Uses two dedicated per-worker users (A and B) plus a couple of ephemeral users for
follow/feed edge cases. Cleans up all created social data between tests where needed.
"""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "http://localhost:8001"
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "pokevault")

CARD_A = "base1-4"      # Charizard
CARD_B = "base3-15"     # random valid TCGdex id
CARD_C = "base1-2"      # Blastoise
CARD_D = "base1-1"      # Alakazam


# -------------------------
# Fixtures
# -------------------------
@pytest.fixture(scope="module")
def mdb():
    c = MongoClient(MONGO_URL)
    yield c[DB_NAME]
    c.close()


@pytest.fixture(scope="module")
def users(mdb, worker_id):
    """Create two isolated users A and B for this worker with their own bearer tokens."""
    suffix = worker_id.replace("gw", "") if worker_id and worker_id != "master" else "m"
    tag = f"v5{suffix}{uuid.uuid4().hex[:4]}"
    now = datetime.now(timezone.utc)

    def _mk(label):
        uid = f"user_{tag}_{label}"
        tok = f"tok-{tag}-{label}"
        mdb.users.delete_many({"user_id": uid})
        mdb.user_sessions.delete_many({"user_id": uid})
        mdb.users.insert_one({
            "user_id": uid,
            "email": f"{tag}_{label}@example.com",
            "name": f"User {label.upper()} {tag}",
            "created_at": now, "last_login": now,
        })
        mdb.user_sessions.insert_one({
            "session_token": tok, "user_id": uid,
            "created_at": now, "expires_at": now + timedelta(days=7),
        })
        return {"user_id": uid, "token": tok, "headers": {"Authorization": f"Bearer {tok}",
                                                          "Content-Type": "application/json"}}

    A = _mk("a")
    B = _mk("b")
    yield {"A": A, "B": B, "tag": tag}

    for uid in [A["user_id"], B["user_id"]]:
        mdb.users.delete_many({"user_id": uid})
        mdb.user_sessions.delete_many({"user_id": uid})
        mdb.follows.delete_many({"$or": [{"follower_id": uid}, {"followee_id": uid}]})
        mdb.listings.delete_many({"seller_id": uid})
        mdb.messages.delete_many({"$or": [{"from_id": uid}, {"to_id": uid}]})


@pytest.fixture(autouse=True)
def _clean_between(mdb, users):
    """Wipe social state between tests so precise counts hold."""
    uids = [users["A"]["user_id"], users["B"]["user_id"]]
    mdb.follows.delete_many({"$or": [{"follower_id": {"$in": uids}}, {"followee_id": {"$in": uids}}]})
    mdb.listings.delete_many({"seller_id": {"$in": uids}})
    mdb.messages.delete_many({"$or": [{"from_id": {"$in": uids}}, {"to_id": {"$in": uids}}]})
    # reset profile fields we mutate
    mdb.users.update_many({"user_id": {"$in": uids}},
                          {"$unset": {"handle": "", "bio": "", "pinned_card_ids": ""}})
    yield


# -------------------------
# 2. Profile
# -------------------------
class TestProfile:
    def test_update_handle_and_bio(self, users):
        r = requests.patch(f"{BASE_URL}/api/profile",
                           json={"handle": f"ash{users['tag']}", "bio": "Trainer"},
                           headers=users["A"]["headers"])
        assert r.status_code == 200, r.text
        u = r.json()["user"]
        assert u["handle"] == f"ash{users['tag']}"
        assert u["bio"] == "Trainer"

    def test_handle_too_short(self, users):
        r = requests.patch(f"{BASE_URL}/api/profile", json={"handle": "AS"},
                           headers=users["A"]["headers"])
        assert r.status_code == 400

    def test_handle_with_space(self, users):
        r = requests.patch(f"{BASE_URL}/api/profile", json={"handle": "invalid handle"},
                           headers=users["A"]["headers"])
        assert r.status_code == 400

    def test_handle_conflict(self, users):
        h = f"ash{users['tag']}"
        r1 = requests.patch(f"{BASE_URL}/api/profile", json={"handle": h},
                            headers=users["A"]["headers"])
        assert r1.status_code == 200
        r2 = requests.patch(f"{BASE_URL}/api/profile", json={"handle": h},
                            headers=users["B"]["headers"])
        assert r2.status_code == 409

    def test_pinned_truncated_to_three(self, users):
        r = requests.patch(f"{BASE_URL}/api/profile",
                           json={"pinned_card_ids": [CARD_A, CARD_B, CARD_C, CARD_D]},
                           headers=users["A"]["headers"])
        assert r.status_code == 200
        assert len(r.json()["user"]["pinned_card_ids"]) == 3

    def test_public_profile_by_handle_with_pinned_enriched(self, users):
        h = f"ash{users['tag']}"
        requests.patch(f"{BASE_URL}/api/profile",
                       json={"handle": h, "pinned_card_ids": [CARD_A]},
                       headers=users["A"]["headers"])
        r = requests.get(f"{BASE_URL}/api/users/{h}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["handle"] == h
        assert "followers" in body and "following" in body
        assert "listings_count" in body and "portfolio_value" in body and "portfolio_count" in body
        assert isinstance(body["pinned"], list)
        assert len(body["pinned"]) == 1
        p0 = body["pinned"][0]
        assert p0["card_id"] == CARD_A
        assert p0.get("name")
        assert "image" in p0 and "price" in p0

    def test_get_user_nonexistent(self):
        r = requests.get(f"{BASE_URL}/api/users/nope_does_not_exist_xyz")
        assert r.status_code == 404


# -------------------------
# 3. Follow
# -------------------------
class TestFollow:
    def test_follow_flow(self, users, mdb):
        A, B = users["A"], users["B"]
        r = requests.post(f"{BASE_URL}/api/follow/{B['user_id']}", headers=A["headers"])
        assert r.status_code == 200

        # idempotent
        r2 = requests.post(f"{BASE_URL}/api/follow/{B['user_id']}", headers=A["headers"])
        assert r2.status_code == 200
        count = mdb.follows.count_documents(
            {"follower_id": A["user_id"], "followee_id": B["user_id"]})
        assert count == 1

        # status
        r3 = requests.get(f"{BASE_URL}/api/follow/status/{B['user_id']}", headers=A["headers"])
        assert r3.status_code == 200 and r3.json()["following"] is True

        # B's public profile shows followers=1
        pub = requests.get(f"{BASE_URL}/api/users/{B['user_id']}").json()
        assert pub["followers"] == 1

        # unfollow
        r4 = requests.delete(f"{BASE_URL}/api/follow/{B['user_id']}", headers=A["headers"])
        assert r4.status_code == 200
        r5 = requests.get(f"{BASE_URL}/api/follow/status/{B['user_id']}", headers=A["headers"])
        assert r5.json()["following"] is False
        pub2 = requests.get(f"{BASE_URL}/api/users/{B['user_id']}").json()
        assert pub2["followers"] == 0

    def test_follow_self_400(self, users):
        A = users["A"]
        r = requests.post(f"{BASE_URL}/api/follow/{A['user_id']}", headers=A["headers"])
        assert r.status_code == 400

    def test_follow_nonexistent_404(self, users):
        r = requests.post(f"{BASE_URL}/api/follow/user_does_not_exist_xyz",
                          headers=users["A"]["headers"])
        assert r.status_code == 404


# -------------------------
# 4. Users search
# -------------------------
class TestUsersSearch:
    def test_search_by_handle(self, users):
        h = f"ash{users['tag']}"
        requests.patch(f"{BASE_URL}/api/profile", json={"handle": h},
                       headers=users["A"]["headers"])
        r = requests.get(f"{BASE_URL}/api/users/search", params={"q": h})
        assert r.status_code == 200
        assert any(u.get("handle") == h for u in r.json()["users"])

    def test_search_short_query_empty(self, users):
        r = requests.get(f"{BASE_URL}/api/users/search", params={"q": "a"})
        assert r.status_code == 200
        assert r.json()["users"] == []

    def test_search_prefix_match(self, users):
        h = f"ash{users['tag']}"
        requests.patch(f"{BASE_URL}/api/profile", json={"handle": h},
                       headers=users["A"]["headers"])
        r = requests.get(f"{BASE_URL}/api/users/search", params={"q": h[:3]})
        assert r.status_code == 200
        assert any(u.get("handle") == h for u in r.json()["users"])


# -------------------------
# 5. Listings
# -------------------------
class TestListings:
    def test_listing_crud_and_filters(self, users):
        A, B = users["A"], users["B"]
        # create as A
        r = requests.post(f"{BASE_URL}/api/listings",
                          json={"card_id": CARD_A, "condition": "NM", "price": 400.5,
                                "quantity": 1, "shipping_note": "EU only"},
                          headers=A["headers"])
        assert r.status_code == 200, r.text
        ls = r.json()["listing"]
        assert ls["status"] == "active" and ls["listing_id"]
        lid = ls["listing_id"]

        # public listing index
        idx = requests.get(f"{BASE_URL}/api/listings").json()["listings"]
        match = next((x for x in idx if x["listing_id"] == lid), None)
        assert match is not None
        assert match.get("card") and match["card"].get("name")
        assert match["card"].get("image") and "set_name" in match["card"]
        assert "market_price" in match["card"]
        assert match.get("seller") and match["seller"]["user_id"] == A["user_id"]

        # q filter (charizard is CARD_A)
        idx_q = requests.get(f"{BASE_URL}/api/listings", params={"q": "charizard"}).json()["listings"]
        assert any(x["listing_id"] == lid for x in idx_q)

        # max_price filter excludes
        idx_mp = requests.get(f"{BASE_URL}/api/listings", params={"max_price": 100}).json()["listings"]
        assert not any(x["listing_id"] == lid for x in idx_mp)

        # condition filter excludes
        idx_c = requests.get(f"{BASE_URL}/api/listings", params={"condition": "LP"}).json()["listings"]
        assert not any(x["listing_id"] == lid for x in idx_c)

        # single get
        one = requests.get(f"{BASE_URL}/api/listings/{lid}")
        assert one.status_code == 200
        assert one.json()["listing_id"] == lid
        assert one.json().get("card") and one.json().get("seller")

        # user's listings (public)
        uls = requests.get(f"{BASE_URL}/api/users/{A['user_id']}/listings").json()["listings"]
        assert any(x["listing_id"] == lid for x in uls)

        # patch by A: allowed + ignored fields
        p = requests.patch(f"{BASE_URL}/api/listings/{lid}",
                          json={"price": 350, "unauthorized_field": "x"},
                          headers=A["headers"])
        assert p.status_code == 200
        got = requests.get(f"{BASE_URL}/api/listings/{lid}").json()
        assert got["price"] == 350
        assert "unauthorized_field" not in got

        # patch by B -> 404
        p2 = requests.patch(f"{BASE_URL}/api/listings/{lid}", json={"price": 1},
                            headers=B["headers"])
        assert p2.status_code == 404

        # delete by B -> 404
        d2 = requests.delete(f"{BASE_URL}/api/listings/{lid}", headers=B["headers"])
        assert d2.status_code == 404

        # delete by A -> 200
        d = requests.delete(f"{BASE_URL}/api/listings/{lid}", headers=A["headers"])
        assert d.status_code == 200

    def test_listing_get_404(self):
        r = requests.get(f"{BASE_URL}/api/listings/ls_does_not_exist")
        assert r.status_code == 404

    def test_create_listing_unauth(self):
        r = requests.post(f"{BASE_URL}/api/listings",
                         json={"card_id": CARD_A, "condition": "NM", "price": 5})
        assert r.status_code == 401


# -------------------------
# 6. Messages
# -------------------------
class TestMessages:
    def test_full_message_flow(self, users):
        A, B = users["A"], users["B"]
        # A -> B (x2)
        r1 = requests.post(f"{BASE_URL}/api/messages",
                           json={"to_user_id": B["user_id"], "text": "hey"},
                           headers=A["headers"])
        assert r1.status_code == 200, r1.text
        r2 = requests.post(f"{BASE_URL}/api/messages",
                           json={"to_user_id": B["user_id"], "text": "hey again"},
                           headers=A["headers"])
        assert r2.status_code == 200
        # B -> A (x1)
        r3 = requests.post(f"{BASE_URL}/api/messages",
                           json={"to_user_id": A["user_id"], "text": "yo"},
                           headers=B["headers"])
        assert r3.status_code == 200

        # BEFORE B fetches thread:
        # A has 1 unread (from B), B has 2 unread (from A)
        uc_a_before = requests.get(f"{BASE_URL}/api/messages/unread-count",
                                   headers=A["headers"]).json()["count"]
        uc_b_before = requests.get(f"{BASE_URL}/api/messages/unread-count",
                                   headers=B["headers"]).json()["count"]
        assert uc_a_before == 1
        assert uc_b_before == 2

        # A's threads BEFORE A fetches thread with B -> unread=1 (from B's message)
        threads_a = requests.get(f"{BASE_URL}/api/messages/threads",
                                 headers=A["headers"]).json()["threads"]
        assert len(threads_a) == 1
        t = threads_a[0]
        assert t["other_user_id"] == B["user_id"]
        assert t["unread"] == 1
        assert t["other"]["user_id"] == B["user_id"]
        assert t.get("last_message")

        # B fetches thread with A: returns 3 messages sorted asc + marks A's msgs as read
        gt = requests.get(f"{BASE_URL}/api/messages/{A['user_id']}", headers=B["headers"])
        assert gt.status_code == 200
        body = gt.json()
        assert len(body["messages"]) == 3
        ts = [m["created_at"] for m in body["messages"]]
        assert ts == sorted(ts)
        assert body["other"]["user_id"] == A["user_id"]

        # AFTER: B's unread count -> 0
        uc_b_after = requests.get(f"{BASE_URL}/api/messages/unread-count",
                                  headers=B["headers"]).json()["count"]
        assert uc_b_after == 0

        # A's threads still show unread=1 (A hasn't fetched thread yet)
        threads_a2 = requests.get(f"{BASE_URL}/api/messages/threads",
                                  headers=A["headers"]).json()["threads"]
        assert threads_a2[0]["unread"] == 1

        # Now A fetches its thread with B -> B's msg becomes read
        requests.get(f"{BASE_URL}/api/messages/{B['user_id']}", headers=A["headers"])
        uc_a_after = requests.get(f"{BASE_URL}/api/messages/unread-count",
                                  headers=A["headers"]).json()["count"]
        assert uc_a_after == 0

    def test_message_self_400(self, users):
        A = users["A"]
        r = requests.post(f"{BASE_URL}/api/messages",
                          json={"to_user_id": A["user_id"], "text": "hi"},
                          headers=A["headers"])
        assert r.status_code == 400

    def test_message_nonexistent_404(self, users):
        r = requests.post(f"{BASE_URL}/api/messages",
                          json={"to_user_id": "user_does_not_exist_xxx", "text": "hi"},
                          headers=users["A"]["headers"])
        assert r.status_code == 404


# -------------------------
# 7. Feed
# -------------------------
class TestFeed:
    def test_followed_feed(self, users, mdb):
        A, B = users["A"], users["B"]
        # A follows B
        requests.post(f"{BASE_URL}/api/follow/{B['user_id']}", headers=A["headers"])
        # B creates 2 listings
        for card in (CARD_A, CARD_B):
            r = requests.post(f"{BASE_URL}/api/listings",
                              json={"card_id": card, "condition": "NM", "price": 10.0},
                              headers=B["headers"])
            assert r.status_code == 200

        # C (unfollowed) creates 1 - use ephemeral seeded user
        now = datetime.now(timezone.utc)
        c_uid = f"user_feedC_{uuid.uuid4().hex[:6]}"
        c_tok = f"tok-{c_uid}"
        mdb.users.insert_one({"user_id": c_uid, "email": f"{c_uid}@x.com", "name": "C",
                              "created_at": now, "last_login": now})
        mdb.user_sessions.insert_one({"session_token": c_tok, "user_id": c_uid,
                                      "created_at": now,
                                      "expires_at": now + timedelta(days=7)})
        c_headers = {"Authorization": f"Bearer {c_tok}", "Content-Type": "application/json"}
        try:
            rC = requests.post(f"{BASE_URL}/api/listings",
                               json={"card_id": CARD_C, "condition": "NM", "price": 10.0},
                               headers=c_headers)
            assert rC.status_code == 200

            feed = requests.get(f"{BASE_URL}/api/feed", headers=A["headers"]).json()
            items = feed["items"]
            assert len(items) == 2
            seller_ids = {it["listing"]["seller_id"] for it in items}
            assert seller_ids == {B["user_id"]}
            for it in items:
                assert it["type"] == "listing"
                assert it["listing"].get("card") and it["listing"].get("seller")
        finally:
            mdb.listings.delete_many({"seller_id": c_uid})
            mdb.users.delete_many({"user_id": c_uid})
            mdb.user_sessions.delete_many({"user_id": c_uid})

    def test_zero_follows_returns_global(self, users, mdb):
        # ensure at least one active listing exists globally
        A = users["A"]
        r = requests.post(f"{BASE_URL}/api/listings",
                          json={"card_id": CARD_A, "condition": "NM", "price": 5.0},
                          headers=A["headers"])
        assert r.status_code == 200

        # fresh user with 0 follows
        now = datetime.now(timezone.utc)
        d_uid = f"user_feedD_{uuid.uuid4().hex[:6]}"
        d_tok = f"tok-{d_uid}"
        mdb.users.insert_one({"user_id": d_uid, "email": f"{d_uid}@x.com", "name": "D",
                              "created_at": now, "last_login": now})
        mdb.user_sessions.insert_one({"session_token": d_tok, "user_id": d_uid,
                                      "created_at": now,
                                      "expires_at": now + timedelta(days=7)})
        d_headers = {"Authorization": f"Bearer {d_tok}"}
        try:
            feed = requests.get(f"{BASE_URL}/api/feed", headers=d_headers).json()
            assert len(feed["items"]) >= 1
        finally:
            mdb.users.delete_many({"user_id": d_uid})
            mdb.user_sessions.delete_many({"user_id": d_uid})


# -------------------------
# 8. Auth guards
# -------------------------
class TestAuthGuards:
    @pytest.mark.parametrize("method,path,body", [
        ("PATCH", "/api/profile", {}),
        ("POST", "/api/follow/some_user", None),
        ("DELETE", "/api/follow/some_user", None),
        ("GET", "/api/follow/status/some_user", None),
        ("POST", "/api/listings", {"card_id": "x", "price": 1}),
        ("PATCH", "/api/listings/some_id", {}),
        ("DELETE", "/api/listings/some_id", None),
        ("GET", "/api/listings/mine", None),
        ("POST", "/api/messages", {"to_user_id": "x", "text": "y"}),
        ("GET", "/api/messages/threads", None),
        ("GET", "/api/messages/unread-count", None),
        ("GET", "/api/messages/some_user", None),
        ("GET", "/api/feed", None),
    ])
    def test_requires_auth(self, method, path, body):
        r = requests.request(method, f"{BASE_URL}{path}", json=body)
        assert r.status_code == 401, f"{method} {path} -> {r.status_code}"
