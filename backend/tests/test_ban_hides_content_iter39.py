# Iter39: admin ban (report resolve action=ban) hides ALL of the banned author's posts/comments/listings/profile
import os, uuid
import pytest, requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env"); load_dotenv("/app/frontend/.env")
API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
PW = "TestPass123!"


def _mk(tag):
    email = f"test_ban{tag}_{uuid.uuid4().hex[:6]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": PW, "name": f"TEST_Ban{tag}"})
    assert r.status_code in (200, 201), r.text
    db.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "tok": d["session_token"], "id": d["user"]["user_id"]}


def H(u):
    return {"Authorization": f"Bearer {u['tok']}"}


@pytest.fixture(scope="module")
def S():
    a, b = _mk("a"), _mk("b")
    st = {"a": a, "b": b, "posts": [], "reports": [], "listings": []}
    try:
        st["a_post"] = requests.post(f"{API}/posts", json={"text": "TEST_ban A post"}, headers=H(a)).json()["post"]["post_id"]
        st["posts"].append(st["a_post"])
        for i in range(2):
            p = requests.post(f"{API}/posts", json={"text": f"TEST_ban B post {i}"}, headers=H(b)).json()["post"]["post_id"]
            st["posts"].append(p)
        st["b_posts"] = st["posts"][1:]
        c = requests.post(f"{API}/posts/{st['a_post']}/comments", json={"text": "TEST_ban B comment"}, headers=H(b))
        assert c.status_code in (200, 201), c.text
        st["b_comment"] = (c.json().get("comment") or c.json()).get("comment_id")
        lr = requests.post(f"{API}/listings", json={"card_id": "base1-4", "price": 12.5, "condition": "NM"}, headers=H(b))
        assert lr.status_code in (200, 201), lr.text
        lj = lr.json()
        st["listing"] = (lj.get("listing") or lj).get("listing_id")
        rr = requests.post(f"{API}/reports", json={"target_type": "post", "target_id": st["b_posts"][0], "reason": "Spam"}, headers=H(a))
        assert rr.status_code == 200, rr.text
        st["reports"].append(rr.json()["report_id"])
        adm = requests.post(f"{API}/auth/login", json={"email": "pmy412147@gmail.com", "password": "TestPass123"})
        assert adm.status_code == 200, adm.text
        st["adm"] = {"tok": adm.json()["session_token"]}
        yield st
    finally:
        ids = [a["id"], b["id"]]
        db.reports.delete_many({"report_id": {"$in": st["reports"]}})
        db.reports.delete_many({"target_id": {"$in": st["posts"]}})
        db.comments.delete_many({"user_id": {"$in": ids}})
        db.posts.delete_many({"user_id": {"$in": ids}})
        db.listings.delete_many({"seller_id": {"$in": ids}})
        db.likes.delete_many({"user_id": {"$in": ids}}) if "likes" in db.list_collection_names() else None
        db.user_sessions.delete_many({"user_id": {"$in": ids}})
        db.users.delete_many({"user_id": {"$in": ids}})


# Pre-ban sanity: B content is visible
def test_pre_ban_visible(S):
    ids = [p["post_id"] for p in requests.get(f"{API}/posts", params={"limit": 100}).json()["posts"]]
    assert all(p in ids for p in S["b_posts"])
    cm = requests.get(f"{API}/posts/{S['a_post']}/comments").json()["comments"]
    assert any(c["user_id"] == S["b"]["id"] for c in cm)
    ls = requests.get(f"{API}/listings", params={"limit": 200}).json()
    ls = ls.get("listings", ls)
    assert any(l.get("seller_id") == S["b"]["id"] for l in ls)


# Admin bans via report resolve
def test_ban_resolve(S):
    r = requests.post(f"{API}/admin/reports/{S['reports'][0]}/resolve", json={"action": "ban"}, headers=H(S["adm"]))
    assert r.status_code == 200, r.text
    assert r.json()["action"] == "ban"
    u = db.users.find_one({"user_id": S["b"]["id"]})
    assert u["banned"] is True
    assert db.reports.find_one({"report_id": S["reports"][0]})["status"] == "resolved"


@pytest.mark.parametrize("who", ["anon", "a"])
def test_posts_hidden(S, who):
    h = H(S["a"]) if who == "a" else {}
    posts = requests.get(f"{API}/posts", params={"limit": 100}, headers=h).json()["posts"]
    assert not any(p["user_id"] == S["b"]["id"] for p in posts)
    assert any(p["post_id"] == S["a_post"] for p in posts)  # non-banned unaffected
    # filtered by author
    assert requests.get(f"{API}/posts", params={"user_id": S["b"]["id"]}, headers=h).json()["posts"] == []


def test_feed_hidden(S):
    r = requests.get(f"{API}/feed", headers=H(S["a"]))
    assert r.status_code == 200, r.text
    items = r.json().get("items", [])
    for it in items:
        if it["type"] == "post":
            assert it["post"]["user_id"] != S["b"]["id"]
        else:
            assert it["listing"].get("seller_id") != S["b"]["id"]


@pytest.mark.parametrize("who", ["anon", "a"])
def test_other_post_404(S, who):
    h = H(S["a"]) if who == "a" else {}
    assert requests.get(f"{API}/posts/{S['b_posts'][1]}", headers=h).status_code == 404
    assert requests.get(f"{API}/posts/{S['a_post']}", headers=h).status_code == 200


@pytest.mark.parametrize("who", ["anon", "a"])
def test_comments_hidden(S, who):
    h = H(S["a"]) if who == "a" else {}
    cm = requests.get(f"{API}/posts/{S['a_post']}/comments", headers=h).json()["comments"]
    assert not any(c["user_id"] == S["b"]["id"] for c in cm)


def test_listings_hidden(S):
    for h in ({}, H(S["a"])):
        ls = requests.get(f"{API}/listings", params={"limit": 200}, headers=h).json()
        ls = ls.get("listings", ls)
        assert not any(l.get("seller_id") == S["b"]["id"] for l in ls)
    r = requests.get(f"{API}/users/{S['b']['id']}/listings")
    assert r.status_code == 404 or r.json().get("listings", []) == []


def test_user_profile_404(S):
    assert requests.get(f"{API}/users/{S['b']['id']}").status_code == 404
    assert requests.get(f"{API}/users/{S['b']['id']}", headers=H(S["a"])).status_code == 404


def test_banned_login_403_and_session_revoked(S):
    r = requests.post(f"{API}/auth/login", json={"email": S["b"]["email"], "password": PW})
    assert r.status_code == 403, r.text
    assert requests.get(f"{API}/auth/me", headers=H(S["b"])).status_code in (401, 403)


def test_message_to_banned_blocked(S):
    r = requests.post(f"{API}/messages", json={"to_user_id": S["b"]["id"], "text": "TEST_hi"}, headers=H(S["a"]))
    assert r.status_code in (403, 404), r.text
    th = requests.get(f"{API}/messages/threads", headers=H(S["a"])).json()["threads"]
    assert not any(t["other_user_id"] == S["b"]["id"] for t in th)


def test_review_user_regression():
    r = requests.post(f"{API}/auth/login", json={"email": "review@pokevault.app", "password": "ReviewPass123"})
    assert r.status_code == 200
    h = {"Authorization": f"Bearer {r.json()['session_token']}"}
    assert requests.get(f"{API}/feed", headers=h).status_code == 200
    posts = requests.get(f"{API}/posts", headers=h).json()["posts"]
    if posts:
        assert requests.get(f"{API}/posts/{posts[0]['post_id']}", headers=h).status_code == 200
