"""Shared fixtures for PokeVault backend tests.

Uses per-xdist-worker test user/session to avoid cross-worker state conflicts
under the enforced `-n 2 --dist loadscope` config.
"""
import os
from datetime import datetime, timezone, timedelta

import pytest
import requests
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "http://localhost:8001"
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "pokevault")


def _ids_for(worker_id: str):
    """Build unique test user/session per xdist worker (or 'master' for serial)."""
    suffix = worker_id.replace("gw", "") if worker_id and worker_id != "master" else "m"
    return {
        "user_id": f"user_test_{suffix}",
        "email": f"tester_{suffix}@example.com",
        "name": f"Tester{suffix}",
        "token": f"test-tok-{suffix}",
    }


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def mongo():
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    yield db
    client.close()


@pytest.fixture(scope="session")
def test_ids(worker_id):
    return _ids_for(worker_id)


@pytest.fixture(scope="session", autouse=True)
def seed_test_user(mongo, test_ids):
    """Seed a unique test user + session per worker to avoid cross-worker races."""
    now = datetime.now(timezone.utc)
    uid = test_ids["user_id"]
    email = test_ids["email"]
    token = test_ids["token"]

    # Clean up prior artifacts for THIS worker's user only
    mongo.users.delete_many({"$or": [{"user_id": uid}, {"email": email}]})
    mongo.user_sessions.delete_many({"$or": [{"user_id": uid}, {"session_token": token}]})
    mongo.collection.delete_many({"user_id": uid})
    mongo.wishlist.delete_many({"user_id": uid})
    mongo.alerts.delete_many({"user_id": uid})
    mongo.push_devices.delete_many({"user_id": uid})

    try:
        mongo.users.insert_one({
            "user_id": uid, "email": email, "name": test_ids["name"],
            "picture": None, "created_at": now, "last_login": now,
            "is_premium": True,  # Bypass free-tier scan/export quotas for regression tests
        })
    except DuplicateKeyError:
        pass
    # Clear any quota counters for this worker to guarantee a clean state
    mongo.scan_quota.delete_many({"user_id": uid})
    mongo.export_quota.delete_many({"user_id": uid})
    try:
        mongo.user_sessions.insert_one({
            "session_token": token, "user_id": uid,
            "created_at": now, "expires_at": now + timedelta(days=7),
        })
    except DuplicateKeyError:
        pass

    yield

    # Teardown: only cleanup this worker's data
    mongo.users.delete_many({"user_id": uid})
    mongo.user_sessions.delete_many({"user_id": uid})
    mongo.collection.delete_many({"user_id": uid})
    mongo.wishlist.delete_many({"user_id": uid})
    mongo.alerts.delete_many({"user_id": uid})
    mongo.push_devices.delete_many({"user_id": uid})


@pytest.fixture(scope="session")
def auth_headers(test_ids):
    return {"Authorization": f"Bearer {test_ids['token']}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s
