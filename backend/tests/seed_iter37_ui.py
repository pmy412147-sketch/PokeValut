# Iter37 UI seed: throwaway users A (UI tester) and B (author of post/comment/listing/message)
import json, uuid, requests
from pymongo import MongoClient
API = "https://pokevault-dev.preview.emergentagent.com/api"
db = MongoClient("mongodb://localhost:27017")["pokevault"]

def mk(tag):
    email = f"test_ui{tag}_{uuid.uuid4().hex[:6]}@example.com"
    requests.post(f"{API}/auth/register", json={"email": email, "password": "TestPass1234", "name": f"TEST_UI{tag}"}).raise_for_status()
    db.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    d = requests.post(f"{API}/auth/login", json={"email": email, "password": "TestPass1234"}).json()
    return {"email": email, "token": d["session_token"], "user_id": d.get("user_id") or d["user"]["user_id"]}

a, b = mk("a"), mk("b")
hb = {"Authorization": f"Bearer {b['token']}"}
post = requests.post(f"{API}/posts", headers=hb, json={"text": "TEST_UI post by B"}).json()["post"]
requests.post(f"{API}/posts/{post['post_id']}/comments", headers=hb, json={"text": "TEST_UI comment by B"}).raise_for_status()
lst = requests.post(f"{API}/listings", headers=hb, json={"card_id": "swsh10.5-008", "price": 1.5}).json()
requests.post(f"{API}/messages", headers=hb, json={"to_user_id": a["user_id"], "text": "TEST_UI hello A"}).raise_for_status()
out = {"a": a, "b": b, "post_id": post["post_id"], "listing": lst.get("listing", lst)}
json.dump(out, open("/tmp/iter37_seed.json", "w"))
print(json.dumps({"a": a["email"], "a_id": a["user_id"], "b_id": b["user_id"], "post": post["post_id"], "listing": str(lst)[:200]}))
