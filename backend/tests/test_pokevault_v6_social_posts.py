"""PokeVault v6 social posts backend tests.

Covers: posts CRUD, likes, comments, feed w/ mixed posts+listings, enrichment,
auth guards. Uses per-worker isolated users to keep state deterministic under
xdist `loadscope`.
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

CARD_ID = "base1-4"  # Charizard

# 1x1 transparent PNG (from spec)
TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)


# -------------------------
# Fixtures
# -------------------------
@pytest.fixture(scope="module")
def mdb():
    c = MongoClient(MONGO_URL)
    yield c[DB_NAME]
    c.close()


def _mk_user(mdb, tag: str, label: str):
    uid = f"user_{tag}_{label}"
    tok = f"tok-{tag}-{label}"
    now = datetime.now(timezone.utc)
    mdb.users.delete_many({"user_id": uid})
    mdb.user_sessions.delete_many({"user_id": uid})
    mdb.users.insert_one({
        "user_id": uid,
        "email": f"{tag}_{label}@example.com",
        "name": f"User {label.upper()} {tag}",
        "handle": f"h{tag}{label}",
        "picture": None,
        "created_at": now,
        "last_login": now,
    })
    mdb.user_sessions.insert_one({
        "session_token": tok, "user_id": uid,
        "created_at": now, "expires_at": now + timedelta(days=7),
    })
    return {
        "user_id": uid,
        "token": tok,
        "headers": {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
    }


@pytest.fixture(scope="module")
def users(mdb, worker_id):
    suffix = worker_id.replace("gw", "") if worker_id and worker_id != "master" else "m"
    tag = f"v6{suffix}{uuid.uuid4().hex[:4]}"
    A = _mk_user(mdb, tag, "a")
    B = _mk_user(mdb, tag, "b")
    C = _mk_user(mdb, tag, "c")
    D = _mk_user(mdb, tag, "d")
    yield {"A": A, "B": B, "C": C, "D": D, "tag": tag}
    for u in (A, B, C, D):
        uid = u["user_id"]
        mdb.users.delete_many({"user_id": uid})
        mdb.user_sessions.delete_many({"user_id": uid})
        mdb.follows.delete_many({"$or": [{"follower_id": uid}, {"followee_id": uid}]})
        mdb.listings.delete_many({"seller_id": uid})
        mdb.posts.delete_many({"user_id": uid})
        mdb.comments.delete_many({"user_id": uid})


@pytest.fixture(autouse=True)
def _clean_between(mdb, users):
    """Reset posts, comments, listings, follows for our 4 users between tests."""
    uids = [users[k]["user_id"] for k in ("A", "B", "C", "D")]
    mdb.posts.delete_many({"user_id": {"$in": uids}})
    mdb.comments.delete_many({"user_id": {"$in": uids}})
    mdb.listings.delete_many({"seller_id": {"$in": uids}})
    mdb.follows.delete_many(
        {"$or": [{"follower_id": {"$in": uids}}, {"followee_id": {"$in": uids}}]}
    )
    yield


def _create_post(users_key, users, **body):
    r = requests.post(f"{BASE_URL}/api/posts", json=body, headers=users[users_key]["headers"])
    return r


# =========================
# 1. Post creation & validation
# =========================
class TestPostCreate:
    def test_empty_post_400(self, users):
        r = _create_post("A", users)
        assert r.status_code == 400, r.text

    def test_empty_post_whitespace_only_400(self, users):
        r = _create_post("A", users, text="   ")
        assert r.status_code == 400, r.text

    def test_text_only_post(self, users):
        r = _create_post("A", users, text="hello world")
        assert r.status_code == 200, r.text
        p = r.json()["post"]
        assert p["post_id"]
        assert p["like_count"] == 0
        assert p["comment_count"] == 0
        assert p["liked_by_me"] is False
        assert p["author"]["user_id"] == users["A"]["user_id"]
        # verify text saved and returned
        assert p["text"] == "hello world"

    def test_post_with_card_id_enriched(self, users):
        r = _create_post("A", users, card_id=CARD_ID)
        assert r.status_code == 200, r.text
        p = r.json()["post"]
        assert p.get("card"), f"no card enrichment: {p}"
        card = p["card"]
        for k in ("card_id", "name", "image", "price", "set_name"):
            assert k in card, f"missing {k} in card: {card}"
        assert card["card_id"] == CARD_ID
        assert isinstance(card["price"], (int, float))
        assert card["price"] > 0

    def test_post_with_image(self, users):
        r = _create_post("A", users, image_base64=TINY_PNG_B64)
        assert r.status_code == 200, r.text
        pid = r.json()["post"]["post_id"]
        # Retrieve full post — image_base64 should be present
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got.get("image_base64") == TINY_PNG_B64

    def test_text_truncated_to_1000(self, users, mdb):
        long_text = "x" * 1500
        r = _create_post("A", users, text=long_text)
        assert r.status_code == 200
        pid = r.json()["post"]["post_id"]
        doc = mdb.posts.find_one({"post_id": pid})
        assert doc is not None
        assert len(doc["text"]) == 1000

    def test_post_response_no_raw_likes_array(self, users):
        r = _create_post("A", users, text="privacy check")
        assert r.status_code == 200
        p = r.json()["post"]
        assert "likes" not in p
        assert "like_count" in p and "liked_by_me" in p


# =========================
# 2. List / get posts
# =========================
class TestPostListGet:
    def test_list_all_newest_first(self, users):
        r1 = _create_post("A", users, text="one").json()["post"]
        r2 = _create_post("A", users, text="two").json()["post"]
        r3 = _create_post("B", users, text="three").json()["post"]
        idx = requests.get(f"{BASE_URL}/api/posts").json()["posts"]
        ids = [p["post_id"] for p in idx]
        # our posts should be present, newest first (r3 came last)
        assert r3["post_id"] in ids
        assert r2["post_id"] in ids
        assert r1["post_id"] in ids
        pos = {pid: i for i, pid in enumerate(ids)}
        assert pos[r3["post_id"]] < pos[r2["post_id"]] < pos[r1["post_id"]]

    def test_list_filtered_by_user_id(self, users):
        pA = _create_post("A", users, text="A1").json()["post"]
        _create_post("B", users, text="B1")
        r = requests.get(f"{BASE_URL}/api/posts", params={"user_id": users["A"]["user_id"]})
        assert r.status_code == 200
        posts = r.json()["posts"]
        assert all(p["author"]["user_id"] == users["A"]["user_id"] for p in posts)
        assert any(p["post_id"] == pA["post_id"] for p in posts)

    def test_get_post_public_no_auth(self, users):
        p = _create_post("A", users, text="pub").json()["post"]
        r = requests.get(f"{BASE_URL}/api/posts/{p['post_id']}")
        assert r.status_code == 200
        body = r.json()
        assert body["liked_by_me"] is False

    def test_get_post_bearer_reflects_like(self, users):
        p = _create_post("A", users, text="mine").json()["post"]
        # A likes own post
        lr = requests.post(f"{BASE_URL}/api/posts/{p['post_id']}/like",
                           headers=users["A"]["headers"])
        assert lr.status_code == 200
        # With A bearer -> liked_by_me True, count 1
        r = requests.get(f"{BASE_URL}/api/posts/{p['post_id']}",
                         headers=users["A"]["headers"])
        assert r.status_code == 200
        b = r.json()
        assert b["like_count"] == 1
        assert b["liked_by_me"] is True

    def test_get_post_404(self):
        r = requests.get(f"{BASE_URL}/api/posts/post_does_not_exist_xxx")
        assert r.status_code == 404


# =========================
# 3. Delete post
# =========================
class TestPostDelete:
    def test_non_owner_delete_404(self, users):
        p = _create_post("A", users, text="mine").json()["post"]
        r = requests.delete(f"{BASE_URL}/api/posts/{p['post_id']}",
                            headers=users["B"]["headers"])
        assert r.status_code == 404

    def test_owner_delete_and_cascade_comments(self, users):
        p = _create_post("A", users, text="tbd").json()["post"]
        pid = p["post_id"]
        # add a comment
        c = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                          json={"text": "hi"}, headers=users["B"]["headers"])
        assert c.status_code == 200
        # owner delete
        r1 = requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=users["A"]["headers"])
        assert r1.status_code == 200
        # 2nd delete -> 404
        r2 = requests.delete(f"{BASE_URL}/api/posts/{pid}", headers=users["A"]["headers"])
        assert r2.status_code == 404
        # comments gone
        cr = requests.get(f"{BASE_URL}/api/posts/{pid}/comments")
        # post gone so comments endpoint returns empty list (comments are cascade-deleted)
        assert cr.status_code == 200
        assert cr.json()["comments"] == []


# =========================
# 4. Likes
# =========================
class TestLikes:
    def test_like_idempotent(self, users):
        p = _create_post("A", users, text="l").json()["post"]
        pid = p["post_id"]
        r1 = requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        assert r1.status_code == 200
        assert r1.json()["liked"] is True
        r2 = requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        assert r2.status_code == 200  # still 200 (idempotent)
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got["like_count"] == 1

    def test_unlike_idempotent(self, users):
        p = _create_post("A", users, text="l2").json()["post"]
        pid = p["post_id"]
        requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        r1 = requests.delete(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        assert r1.status_code == 200
        assert r1.json()["liked"] is False
        r2 = requests.delete(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        assert r2.status_code == 200  # idempotent
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got["like_count"] == 0

    def test_two_users_like_then_unlike(self, users):
        p = _create_post("A", users, text="lots").json()["post"]
        pid = p["post_id"]
        requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["A"]["headers"])
        requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got["like_count"] == 2
        requests.delete(f"{BASE_URL}/api/posts/{pid}/like", headers=users["A"]["headers"])
        got2 = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got2["like_count"] == 1

    def test_like_nonexistent_404(self, users):
        r = requests.post(f"{BASE_URL}/api/posts/post_missing_xxx/like",
                          headers=users["A"]["headers"])
        assert r.status_code == 404


# =========================
# 5. Comments
# =========================
class TestComments:
    def test_create_comment_and_count(self, users):
        p = _create_post("A", users, text="pc").json()["post"]
        pid = p["post_id"]
        r = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                          json={"text": "nice"}, headers=users["B"]["headers"])
        assert r.status_code == 200, r.text
        c = r.json()["comment"]
        assert c["comment_id"]
        assert c["text"] == "nice"
        assert c["author"]["user_id"] == users["B"]["user_id"]
        # post comment_count is 1
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got["comment_count"] == 1

    def test_add_multiple_comments_asc_order(self, users):
        p = _create_post("A", users, text="pc").json()["post"]
        pid = p["post_id"]
        c1 = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                           json={"text": "first"}, headers=users["B"]["headers"]).json()["comment"]
        c2 = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                           json={"text": "second"}, headers=users["B"]["headers"]).json()["comment"]
        c3 = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                           json={"text": "third"}, headers=users["A"]["headers"]).json()["comment"]
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert got["comment_count"] == 3
        lst = requests.get(f"{BASE_URL}/api/posts/{pid}/comments").json()["comments"]
        ids = [c["comment_id"] for c in lst]
        assert ids == [c1["comment_id"], c2["comment_id"], c3["comment_id"]]
        # author enrichment on each
        for c in lst:
            a = c["author"]
            assert "user_id" in a
            assert "name" in a
            assert "picture" in a
            assert "handle" in a

    def test_comment_text_truncated_500(self, users, mdb):
        p = _create_post("A", users, text="p").json()["post"]
        pid = p["post_id"]
        long_text = "y" * 800
        r = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                          json={"text": long_text}, headers=users["B"]["headers"])
        assert r.status_code == 200
        cid = r.json()["comment"]["comment_id"]
        doc = mdb.comments.find_one({"comment_id": cid})
        assert len(doc["text"]) == 500

    def test_comment_on_missing_post_404(self, users):
        r = requests.post(f"{BASE_URL}/api/posts/post_missing_xxx/comments",
                          json={"text": "hey"}, headers=users["B"]["headers"])
        assert r.status_code == 404

    def test_delete_comment_non_owner_404(self, users):
        p = _create_post("A", users, text="p").json()["post"]
        pid = p["post_id"]
        c = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                          json={"text": "hey"}, headers=users["B"]["headers"]).json()["comment"]
        r = requests.delete(f"{BASE_URL}/api/posts/{pid}/comments/{c['comment_id']}",
                            headers=users["A"]["headers"])
        assert r.status_code == 404

    def test_delete_comment_owner_decrements(self, users):
        p = _create_post("A", users, text="p").json()["post"]
        pid = p["post_id"]
        c1 = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                           json={"text": "1"}, headers=users["B"]["headers"]).json()["comment"]
        c2 = requests.post(f"{BASE_URL}/api/posts/{pid}/comments",
                           json={"text": "2"}, headers=users["B"]["headers"]).json()["comment"]
        pre = requests.get(f"{BASE_URL}/api/posts/{pid}").json()["comment_count"]
        assert pre == 2
        r = requests.delete(f"{BASE_URL}/api/posts/{pid}/comments/{c1['comment_id']}",
                            headers=users["B"]["headers"])
        assert r.status_code == 200
        post_c = requests.get(f"{BASE_URL}/api/posts/{pid}").json()["comment_count"]
        assert post_c == 1
        # ensure remaining comment is c2
        remaining = requests.get(f"{BASE_URL}/api/posts/{pid}/comments").json()["comments"]
        assert len(remaining) == 1
        assert remaining[0]["comment_id"] == c2["comment_id"]


# =========================
# 6. Auth guards
# =========================
class TestAuthGuards:
    @pytest.mark.parametrize("method,path,body", [
        ("POST", "/api/posts", {"text": "x"}),
        ("DELETE", "/api/posts/xxx", None),
        ("POST", "/api/posts/xxx/like", None),
        ("DELETE", "/api/posts/xxx/like", None),
        ("POST", "/api/posts/xxx/comments", {"text": "x"}),
        ("DELETE", "/api/posts/xxx/comments/yyy", None),
    ])
    def test_requires_auth(self, method, path, body):
        r = requests.request(method, f"{BASE_URL}{path}", json=body)
        assert r.status_code == 401, f"{method} {path} → {r.status_code} {r.text}"


# =========================
# 7. Feed (posts + listings)
# =========================
class TestFeed:
    def test_feed_follows_and_own(self, users):
        A, B, C = users["A"], users["B"], users["C"]
        # A follows B
        rf = requests.post(f"{BASE_URL}/api/follow/{B['user_id']}",
                           headers=A["headers"])
        assert rf.status_code == 200, rf.text
        # B: 2 posts + 1 listing
        pB1 = requests.post(f"{BASE_URL}/api/posts", json={"text": "B1"},
                            headers=B["headers"]).json()["post"]
        pB2 = requests.post(f"{BASE_URL}/api/posts", json={"text": "B2"},
                            headers=B["headers"]).json()["post"]
        lB = requests.post(f"{BASE_URL}/api/listings",
                           json={"card_id": CARD_ID, "condition": "NM", "price": 200.0, "quantity": 1},
                           headers=B["headers"])
        assert lB.status_code == 200, lB.text
        lB_id = lB.json()["listing"]["listing_id"]
        # C (unfollowed): 1 post + 1 listing
        pC = requests.post(f"{BASE_URL}/api/posts", json={"text": "C1"},
                           headers=C["headers"]).json()["post"]
        lC = requests.post(f"{BASE_URL}/api/listings",
                           json={"card_id": CARD_ID, "condition": "NM", "price": 50.0, "quantity": 1},
                           headers=C["headers"])
        assert lC.status_code == 200
        # A owns 1 post
        pA = requests.post(f"{BASE_URL}/api/posts", json={"text": "A own"},
                           headers=A["headers"]).json()["post"]

        # Feed as A
        r = requests.get(f"{BASE_URL}/api/feed", headers=A["headers"])
        assert r.status_code == 200, r.text
        items = r.json()["items"]
        # Filter to items we recognize (safe against noise from other workers)
        expected_post_ids = {pB1["post_id"], pB2["post_id"], pA["post_id"]}
        expected_listing_ids = {lB_id}
        my_posts = [
            i for i in items
            if i["type"] == "post" and i["post"]["post_id"] in expected_post_ids
        ]
        my_listings = [
            i for i in items
            if i["type"] == "listing" and i["listing"]["listing_id"] in expected_listing_ids
        ]
        # No C content
        C_ids = {pC["post_id"]}
        assert not any(i["type"] == "post" and i["post"]["post_id"] in C_ids for i in items)
        assert not any(
            i["type"] == "listing" and i["listing"]["seller_id"] == C["user_id"] for i in items
        )
        assert len(my_posts) == 3, f"expected 3 posts (2B + 1A), got {len(my_posts)}"
        assert len(my_listings) == 1
        # every item has proper type
        for i in items:
            assert i["type"] in ("post", "listing")
            if i["type"] == "post":
                assert "post" in i and "post_id" in i["post"]
            else:
                assert "listing" in i and "listing_id" in i["listing"]
        # Sorted desc by created_at
        cats = [i["created_at"] for i in items]
        assert cats == sorted(cats, reverse=True)

    def test_feed_limit(self, users):
        A, B = users["A"], users["B"]
        requests.post(f"{BASE_URL}/api/follow/{B['user_id']}", headers=A["headers"])
        for i in range(3):
            requests.post(f"{BASE_URL}/api/posts", json={"text": f"p{i}"},
                          headers=B["headers"])
        r = requests.get(f"{BASE_URL}/api/feed", params={"limit": 2}, headers=A["headers"])
        assert r.status_code == 200
        assert len(r.json()["items"]) == 2

    def test_fresh_user_bootstrap_global(self, users, mdb):
        # D has zero follows and zero posts. Seed at least 1 global post so bootstrap has content.
        # Create a post from B so the global timeline is non-empty
        B = users["B"]
        requests.post(f"{BASE_URL}/api/posts", json={"text": "for global"},
                      headers=B["headers"])
        D = users["D"]
        # sanity
        assert mdb.follows.count_documents({"follower_id": D["user_id"]}) == 0
        assert mdb.posts.count_documents({"user_id": D["user_id"]}) == 0
        r = requests.get(f"{BASE_URL}/api/feed", headers=D["headers"])
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) > 0, "bootstrap should return non-empty global feed"


# =========================
# 8. Enrichment sanity
# =========================
class TestEnrichment:
    def test_post_author_enrichment(self, users):
        p = _create_post("A", users, text="hi").json()["post"]
        a = p["author"]
        assert a["user_id"] == users["A"]["user_id"]
        assert "handle" in a
        assert "name" in a
        assert "picture" in a

    def test_post_with_card_price_positive(self, users):
        r = _create_post("A", users, card_id=CARD_ID)
        assert r.status_code == 200
        card = r.json()["post"]["card"]
        assert isinstance(card["price"], (int, float))
        assert card["price"] > 0
        assert card["name"]
        assert card["image"]
        assert "set_name" in card

    def test_no_raw_likes_in_get(self, users):
        p = _create_post("A", users, text="pv").json()["post"]
        pid = p["post_id"]
        requests.post(f"{BASE_URL}/api/posts/{pid}/like", headers=users["B"]["headers"])
        got = requests.get(f"{BASE_URL}/api/posts/{pid}").json()
        assert "likes" not in got
        assert got["like_count"] == 1
