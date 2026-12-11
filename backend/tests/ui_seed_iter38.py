# UI test helper (iter38): `seed` creates TEST users A,B + B posts + A reports; `cleanup <json>` removes them by id
import json, sys, uuid, os
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env"); load_dotenv("/app/frontend/.env")
API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
STATE = "/tmp/iter38_ui.json"


def mk(tag):
    email = f"test_ui{tag}_{uuid.uuid4().hex[:6]}@example.com"
    requests.post(f"{API}/auth/register", json={"email": email, "password": "TestPass123!", "name": f"TEST_UI{tag}"}).raise_for_status()
    db.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": "TestPass123!"}).json()
    return {"email": email, "tok": r["session_token"], "id": r["user"]["user_id"]}


if sys.argv[1] == "seed":
    a, b = mk("a"), mk("b")
    H = lambda u: {"Authorization": f"Bearer {u['tok']}"}
    posts, reports = [], []
    for i in range(4):
        p = requests.post(f"{API}/posts", json={"text": f"TEST_ui post {i}"}, headers=H(b)).json()["post"]["post_id"]
        posts.append(p)
    for p in posts[:3]:
        reports.append(requests.post(f"{API}/reports", json={"target_type": "post", "target_id": p, "reason": "Spam"}, headers=H(a)).json()["report_id"])
    st = {"a": a, "b": b, "posts": posts, "reports": reports}
    json.dump(st, open(STATE, "w"))
    print(json.dumps({"b_id": b["id"], "posts": posts, "reports": reports}))
else:
    st = json.load(open(STATE))
    ids = [st["a"]["id"], st["b"]["id"]]
    rv = db.users.find_one({"email": "review@pokevault.app"})["user_id"]
    print("review reports by ui:", db.reports.count_documents({"user_id": rv, "target_id": {"$in": st["posts"]}}))
    db.reports.delete_many({"target_id": {"$in": st["posts"]}})
    db.reports.delete_many({"report_id": {"$in": st["reports"]}})
    db.blocks.delete_many({"$or": [{"blocker_id": {"$in": ids + [rv]}, "blocked_id": {"$in": ids}}, {"blocker_id": {"$in": ids}}]})
    db.posts.delete_many({"user_id": {"$in": ids}})
    db.user_sessions.delete_many({"user_id": {"$in": ids}})
    db.users.delete_many({"user_id": {"$in": ids}})
    print("open reports:", db.reports.count_documents({"status": "open"}), "review blocks:", db.blocks.count_documents({"blocker_id": rv}))
