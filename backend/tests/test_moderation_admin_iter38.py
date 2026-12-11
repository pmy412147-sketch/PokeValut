# Iteration 38: admin moderation dashboard (reports overview, resolve remove/dismiss/ban) + blocking completion
import os
import uuid
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

ADMIN = ("pmy412147@gmail.com", "TestPass123")
REVIEW = ("review@pokevault.app", "ReviewPass123")
PW = "TestPass123!"
S = {}  # shared state


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def login(email, pw):
    return requests.post(f"{API}/auth/login", json={"email": email, "password": pw}, timeout=30)


def make_user(tag):
    email = f"test_{tag.lower()}_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": PW, "name": f"TEST_{tag}"}, timeout=30)
    assert r.status_code == 200, r.text
    mdb.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    lr = login(email, PW)
    assert lr.status_code == 200, lr.text
    return email, lr.json()["session_token"], lr.json()["user"]["user_id"]


@pytest.fixture(scope="module", autouse=True)
def setup_module_data():
    S["admin"] = login(*ADMIN).json()["session_token"]
    S["review"] = login(*REVIEW).json()["session_token"]
    S["a_email"], S["a"], S["a_id"] = make_user("A")
    S["b_email"], S["b"], S["b_id"] = make_user("B")
    S["report_ids"] = []
    yield
    ids = [S["a_id"], S["b_id"]]
    mdb.reports.delete_many({"report_id": {"$in": S["report_ids"]}})
    mdb.blocks.delete_many({"$or": [{"blocker_id": {"$in": ids}}, {"blocked_id": {"$in": ids}}]})
    mdb.posts.delete_many({"user_id": {"$in": ids}})
    mdb.comments.delete_many({"user_id": {"$in": ids}})
    mdb.listings.delete_many({"seller_id": {"$in": ids}})
    mdb.user_sessions.delete_many({"user_id": {"$in": ids}})
    mdb.users.delete_many({"user_id": {"$in": ids}})


# --- admin access ---
def test_admin_me_admin():
    d = requests.get(f"{API}/admin/me", headers=H(S["admin"])).json()
    assert d["is_admin"] is True and isinstance(d["open_reports"], int)


def test_admin_me_non_admin_and_403():
    d = requests.get(f"{API}/admin/me", headers=H(S["review"])).json()
    assert d["is_admin"] is False and d["open_reports"] == 0
    assert requests.get(f"{API}/admin/reports", headers=H(S["review"])).status_code == 403
    assert requests.post(f"{API}/admin/reports/x/resolve", json={"action": "dismiss"}, headers=H(S["review"])).status_code == 403
    assert requests.get(f"{API}/admin/reports").status_code == 401


# --- B content ---
def test_b_creates_content():
    for k in ("p1", "p2"):
        r = requests.post(f"{API}/posts", json={"text": f"TEST_{k} post"}, headers=H(S["b"]))
        assert r.status_code == 200, r.text
        S[k] = r.json()["post"]["post_id"]
    r = requests.post(f"{API}/posts/{S['p1']}/comments", json={"text": "TEST_comment"}, headers=H(S["b"]))
    assert r.status_code == 200, r.text
    S["c1"] = r.json()["comment"]["comment_id"]
    for k in ("l1", "l2"):
        r = requests.post(f"{API}/listings", json={"card_id": "swsh10.5-008", "price": 3.5, "description": f"TEST_{k}"}, headers=H(S["b"]))
        assert r.status_code == 200, r.text
        S[k] = r.json()["listing"]["listing_id"]


# --- blocking ---
def test_block_hides_b_from_a():
    assert requests.get(f"{API}/posts/{S['p1']}", headers=H(S["a"])).status_code == 200
    r = requests.post(f"{API}/users/{S['b_id']}/block", headers=H(S["a"]))
    assert r.status_code == 200 and r.json()["blocked"] is True
    assert requests.get(f"{API}/posts/{S['p1']}", headers=H(S["a"])).status_code == 404
    assert requests.get(f"{API}/users/{S['b_id']}", headers=H(S["a"])).status_code == 404
    assert requests.get(f"{API}/users/{S['b_id']}/listings", headers=H(S["a"])).json()["listings"] == []
    ls = requests.get(f"{API}/listings?limit=200", headers=H(S["a"])).json()["listings"]
    assert all(l["seller_id"] != S["b_id"] for l in ls)
    # reverse direction: B can't see A either
    assert requests.get(f"{API}/users/{S['a_id']}", headers=H(S["b"])).status_code == 404
    blocks = requests.get(f"{API}/blocks", headers=H(S["a"])).json()["blocks"]
    assert [b["user_id"] for b in blocks] == [S["b_id"]]
    assert blocks[0]["user"].get("name") == "TEST_B"


def test_unblock_restores():
    r = requests.delete(f"{API}/users/{S['b_id']}/block", headers=H(S["a"]))
    assert r.status_code == 200 and r.json()["blocked"] is False
    assert requests.get(f"{API}/blocks", headers=H(S["a"])).json()["blocks"] == []
    assert requests.get(f"{API}/posts/{S['p1']}", headers=H(S["a"])).status_code == 200
    assert requests.get(f"{API}/users/{S['b_id']}", headers=H(S["a"])).status_code == 200
    assert len(requests.get(f"{API}/users/{S['b_id']}/listings", headers=H(S["a"])).json()["listings"]) == 2


# --- reports ---
def test_a_reports_content():
    items = [("post", S["p1"], "spam"), ("post", S["p1"], "offensive"), ("comment", S["c1"], "spam"),
             ("listing", S["l1"], "scam"), ("post", S["p2"], "abuse")]
    for t, tid, reason in items:
        r = requests.post(f"{API}/reports", json={"target_type": t, "target_id": tid, "reason": reason}, headers=H(S["a"]))
        assert r.status_code == 200, r.text
        S["report_ids"].append(r.json()["report_id"])


def test_admin_reports_grouped():
    d = requests.get(f"{API}/admin/reports?status=open", headers=H(S["admin"])).json()["reports"]
    by = {(x["target_type"], x["target_id"]): x for x in d}
    p1 = by[("post", S["p1"])]
    assert p1["report_count"] == 2 and p1["reasons"] == ["offensive", "spam"]
    assert p1["target"]["exists"] is True and p1["target"]["text"] == "TEST_p1 post"
    assert p1["author"]["user_id"] == S["b_id"] and p1["author"]["banned"] is False
    assert by[("comment", S["c1"])]["target"]["text"] == "TEST_comment"
    assert by[("listing", S["l1"])]["target"]["price"] == 3.5
    assert "_id" not in p1
    S["rep"] = {k: by[k]["report_id"] for k in by}
    assert requests.get(f"{API}/admin/me", headers=H(S["admin"])).json()["open_reports"] >= 5


def test_resolve_invalid():
    assert requests.post(f"{API}/admin/reports/nope/resolve", json={"action": "dismiss"}, headers=H(S["admin"])).status_code == 404
    rid = S["rep"][("post", S["p1"])]
    assert requests.post(f"{API}/admin/reports/{rid}/resolve", json={"action": "nuke"}, headers=H(S["admin"])).status_code == 400


def test_dismiss_comment_keeps_content():
    rid = S["rep"][("comment", S["c1"])]
    r = requests.post(f"{API}/admin/reports/{rid}/resolve", json={"action": "dismiss"}, headers=H(S["admin"]))
    assert r.status_code == 200
    assert mdb.comments.find_one({"comment_id": S["c1"]}) is not None
    assert mdb.reports.find_one({"report_id": rid})["resolution"] == "dismiss"


def test_remove_post_deletes_and_resolves_all():
    rid = S["rep"][("post", S["p1"])]
    r = requests.post(f"{API}/admin/reports/{rid}/resolve", json={"action": "remove"}, headers=H(S["admin"]))
    assert r.status_code == 200
    assert requests.get(f"{API}/posts/{S['p1']}", headers=H(S["a"])).status_code == 404
    assert mdb.reports.count_documents({"target_id": S["p1"], "status": "open"}) == 0
    open_ = requests.get(f"{API}/admin/reports?status=open", headers=H(S["admin"])).json()["reports"]
    assert all(x["target_id"] != S["p1"] for x in open_)
    res = requests.get(f"{API}/admin/reports?status=resolved", headers=H(S["admin"])).json()["reports"]
    m = [x for x in res if x["target_id"] == S["p1"]]
    assert m and m[0]["resolution"] == "remove" and m[0]["target"]["exists"] is False
    # B not banned by a plain remove
    assert requests.get(f"{API}/auth/me", headers=H(S["b"])).status_code == 200


def test_remove_listing():
    rid = S["rep"][("listing", S["l1"])]
    assert requests.post(f"{API}/admin/reports/{rid}/resolve", json={"action": "remove"}, headers=H(S["admin"])).status_code == 200
    assert mdb.listings.find_one({"listing_id": S["l1"]}) is None


def test_ban_author():
    rid = S["rep"][("post", S["p2"])]
    assert requests.post(f"{API}/admin/reports/{rid}/resolve", json={"action": "ban"}, headers=H(S["admin"])).status_code == 200
    assert mdb.posts.find_one({"post_id": S["p2"]}) is None
    assert mdb.user_sessions.count_documents({"user_id": S["b_id"]}) == 0
    assert requests.get(f"{API}/auth/me", headers=H(S["b"])).status_code in (401, 403)
    assert mdb.listings.find_one({"listing_id": S["l2"]})["status"] == "removed"
    assert requests.get(f"{API}/users/{S['b_id']}", headers=H(S["a"])).status_code == 404


def test_banned_login_rejected():
    r = login(S["b_email"], PW)
    S["banned_login"] = (r.status_code, r.text[:200])
    assert r.status_code == 403, f"banned user login returned {r.status_code}: {r.text[:200]}"
    assert "suspended" in r.json().get("detail", "").lower()
