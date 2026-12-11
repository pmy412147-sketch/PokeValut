# Iter37: App Store / Play readiness - account deletion, Apple sign-in, reports, block, support/privacy/terms
import os
import uuid
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
mongo = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))[os.environ.get("DB_NAME", "pokevault")]
REVIEW_EMAIL = "review@pokevault.app"
REVIEW_PW = "ReviewPass123"


def _mk_user(tag):
    email = f"test_{tag}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "TestPass1234"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": pw, "name": f"TEST_{tag}"})
    assert r.status_code == 200, r.text
    mongo.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "token": d["session_token"], "user_id": d.get("user_id") or d["user"]["user_id"]}


def H(u):
    return {"Authorization": f"Bearer {u['token']}"}


@pytest.fixture(scope="module")
def review():
    r = requests.post(f"{API}/auth/login", json={"email": REVIEW_EMAIL, "password": REVIEW_PW})
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["session_token"], "user_id": d.get("user_id") or d["user"]["user_id"]}


@pytest.fixture(scope="module")
def pair():
    a, b = _mk_user("blocker"), _mk_user("blocked")
    yield a, b
    for u in (a, b):
        requests.delete(f"{API}/auth/account", headers=H(u))


# Support / legal pages
class TestLegal:
    def test_support(self):
        r = requests.get(f"{API}/support")
        assert r.status_code == 200 and "email" in r.json()
        print("support:", r.json())

    @pytest.mark.parametrize("path", ["privacy", "terms"])
    def test_html(self, path):
        r = requests.get(f"{API}/{path}")
        assert r.status_code == 200 and "text/html" in r.headers.get("content-type", "")
        assert "<html" in r.text.lower()


# Apple sign-in backend
class TestApple:
    def test_invalid_token(self):
        r = requests.post(f"{API}/auth/apple", json={"identity_token": "not.a.jwt"})
        assert r.status_code == 401 and r.json()["detail"] == "Invalid Apple identity token"

    def test_me_no_token_401(self):
        assert requests.get(f"{API}/auth/me").status_code == 401
        assert requests.get(f"{API}/auth/me", headers={"Authorization": "Bearer bogus"}).status_code == 401


# Reports
class TestReports:
    def test_report_types(self, pair):
        a, b = pair
        for t in ("post", "comment", "user", "listing", "message"):
            r = requests.post(f"{API}/reports", headers=H(a), json={"target_type": t, "target_id": b["user_id"], "reason": "spam"})
            assert r.status_code == 200, r.text
            rid = r.json()["report_id"]
            assert mongo.reports.find_one({"report_id": rid, "target_type": t, "user_id": a["user_id"]})

    def test_invalid_type(self, pair):
        r = requests.post(f"{API}/reports", headers=H(pair[0]), json={"target_type": "bogus", "target_id": "x"})
        assert r.status_code == 400

    def test_unauth(self):
        assert requests.post(f"{API}/reports", json={"target_type": "post", "target_id": "x"}).status_code == 401


# Block
class TestBlock:
    def test_block_flow(self, pair):
        a, b = pair
        p = requests.post(f"{API}/posts", headers=H(b), json={"text": "TEST_blocked post"}).json()["post"]
        pa = requests.post(f"{API}/posts", headers=H(a), json={"text": "TEST_blocker post"}).json()["post"]
        r = requests.post(f"{API}/posts/{pa['post_id']}/comments", headers=H(b), json={"text": "TEST_cmt"})
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/messages", headers=H(b), json={"to_user_id": a["user_id"], "text": "TEST hi"})
        assert r.status_code == 200, r.text
        # pre-block visibility
        th = requests.get(f"{API}/messages/threads", headers=H(a)).json()["threads"]
        assert any(t["other_user_id"] == b["user_id"] for t in th)
        assert requests.post(f"{API}/users/{a['user_id']}/block", headers=H(a)).status_code == 400
        r = requests.post(f"{API}/users/{b['user_id']}/block", headers=H(a))
        assert r.status_code == 200 and r.json()["blocked"] is True
        posts = requests.get(f"{API}/posts?limit=100", headers=H(a)).json()["posts"]
        assert all(x["user_id"] != b["user_id"] for x in posts)
        assert requests.get(f"{API}/posts?user_id={b['user_id']}", headers=H(a)).json()["posts"] == []
        feed = requests.get(f"{API}/feed", headers=H(a)).json()["items"]
        assert all(i.get("post", {}).get("user_id") != b["user_id"] for i in feed)
        cm = requests.get(f"{API}/posts/{pa['post_id']}/comments", headers=H(a)).json()["comments"]
        assert all(c["user_id"] != b["user_id"] for c in cm)
        cm_anon = requests.get(f"{API}/posts/{pa['post_id']}/comments").json()["comments"]
        assert any(c["user_id"] == b["user_id"] for c in cm_anon)
        th = requests.get(f"{API}/messages/threads", headers=H(a)).json()["threads"]
        assert all(t["other_user_id"] != b["user_id"] for t in th)
        assert requests.post(f"{API}/messages", headers=H(a), json={"to_user_id": b["user_id"], "text": "x"}).status_code == 403
        assert requests.post(f"{API}/messages", headers=H(b), json={"to_user_id": a["user_id"], "text": "x"}).status_code == 403
        # blocked user also doesn't see blocker posts
        posts_b = requests.get(f"{API}/posts?limit=100", headers=H(b)).json()["posts"]
        assert all(x["user_id"] != a["user_id"] for x in posts_b)
        bl = requests.get(f"{API}/blocks", headers=H(a)).json()["blocks"]
        assert [x["user_id"] for x in bl] == [b["user_id"]]
        r = requests.delete(f"{API}/users/{b['user_id']}/block", headers=H(a))
        assert r.status_code == 200 and r.json()["blocked"] is False
        assert requests.get(f"{API}/blocks", headers=H(a)).json()["blocks"] == []
        assert requests.post(f"{API}/messages", headers=H(a), json={"to_user_id": b["user_id"], "text": "back"}).status_code == 200
        posts = requests.get(f"{API}/posts?limit=100", headers=H(a)).json()["posts"]
        assert any(x["post_id"] == p["post_id"] for x in posts)


# Account deletion
class TestDeleteAccount:
    def test_delete(self, review):
        c = _mk_user("delete")
        uid = c["user_id"]
        r = requests.post(f"{API}/collection", headers=H(c), json={"card_id": "swsh10.5-008", "quantity": 1, "condition": "NM"})
        assert r.status_code == 200, r.text
        post = requests.post(f"{API}/posts", headers=H(c), json={"text": "TEST_del post"}).json()["post"]
        assert requests.post(f"{API}/posts/{post['post_id']}/comments", headers=H(c), json={"text": "TEST c"}).status_code == 200
        r = requests.post(f"{API}/messages", headers=H(c), json={"to_user_id": review["user_id"], "text": "TEST_del msg"})
        assert r.status_code == 200, r.text
        assert requests.delete(f"{API}/auth/account").status_code == 401
        r = requests.delete(f"{API}/auth/account", headers=H(c))
        assert r.status_code == 200 and r.json() == {"status": "deleted"}
        assert requests.get(f"{API}/auth/me", headers=H(c)).status_code == 401
        assert mongo.users.find_one({"user_id": uid}) is None
        assert mongo.posts.count_documents({"user_id": uid}) == 0
        assert mongo.comments.count_documents({"user_id": uid}) == 0
        assert mongo.collection.count_documents({"user_id": uid}) == 0
        assert mongo.messages.count_documents({"$or": [{"from_id": uid}, {"to_id": uid}]}) == 0
        assert mongo.user_sessions.count_documents({"user_id": uid}) == 0
        # review user unaffected
        assert requests.get(f"{API}/auth/me", headers=H(review)).status_code == 200
        th = requests.get(f"{API}/messages/threads", headers=H(review)).json()["threads"]
        assert all(t["other_user_id"] != uid for t in th)
