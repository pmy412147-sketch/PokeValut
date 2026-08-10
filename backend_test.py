"""
PokeVault Backend Regression + New Feature Tests
Tests CORE REGRESSION, NEW PRICE-FREE EXPORTS, and NEW ABUSE PROTECTIONS
"""
import asyncio
import httpx
import uuid
from datetime import datetime, timezone, timedelta
from motor.motor_asyncio import AsyncIOMotorClient

# Configuration
BACKEND_URL = "https://1893a346-fc71-4fdf-9959-1b56fce783d4.preview.emergentagent.com"
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "pokevault"

# Test state
test_users = []
test_sessions = []
test_collection_entries = []
test_wishlist_entries = []
test_messages = []
test_posts = []

class TestResult:
    def __init__(self):
        self.passed = []
        self.failed = []
        self.warnings = []
    
    def add_pass(self, test_name):
        self.passed.append(test_name)
        print(f"✅ PASS: {test_name}")
    
    def add_fail(self, test_name, reason):
        self.failed.append((test_name, reason))
        print(f"❌ FAIL: {test_name} - {reason}")
    
    def add_warning(self, test_name, reason):
        self.warnings.append((test_name, reason))
        print(f"⚠️  WARNING: {test_name} - {reason}")
    
    def summary(self):
        print("\n" + "="*80)
        print("TEST SUMMARY")
        print("="*80)
        print(f"✅ Passed: {len(self.passed)}")
        print(f"❌ Failed: {len(self.failed)}")
        print(f"⚠️  Warnings: {len(self.warnings)}")
        
        if self.failed:
            print("\n❌ FAILED TESTS:")
            for test_name, reason in self.failed:
                print(f"  - {test_name}: {reason}")
        
        if self.warnings:
            print("\n⚠️  WARNINGS:")
            for test_name, reason in self.warnings:
                print(f"  - {test_name}: {reason}")
        
        print("="*80)
        return len(self.failed) == 0

result = TestResult()

async def create_test_user(db, email_suffix):
    """Create a test user and session directly in MongoDB"""
    user_id = f"test_user_{uuid.uuid4().hex[:12]}"
    email = f"test_{email_suffix}@pokevault.test"
    name = f"Test User {email_suffix}"
    
    # Insert user
    await db.users.insert_one({
        "user_id": user_id,
        "email": email,
        "name": name,
        "created_at": datetime.now(timezone.utc),
        "last_login": datetime.now(timezone.utc),
    })
    
    # Create session token
    session_token = f"test_session_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
    })
    
    test_users.append(user_id)
    test_sessions.append(session_token)
    
    return user_id, session_token

async def cleanup(db):
    """Clean up all test data"""
    print("\n🧹 Cleaning up test data...")
    
    # Delete test users
    if test_users:
        await db.users.delete_many({"user_id": {"$in": test_users}})
    
    # Delete test sessions
    if test_sessions:
        await db.user_sessions.delete_many({"session_token": {"$in": test_sessions}})
    
    # Delete test collection entries
    if test_collection_entries:
        await db.collection.delete_many({"entry_id": {"$in": test_collection_entries}})
    
    # Delete test wishlist entries
    if test_wishlist_entries:
        await db.wishlist.delete_many({"entry_id": {"$in": test_wishlist_entries}})
    
    # Delete test messages
    if test_messages:
        await db.messages.delete_many({"msg_id": {"$in": test_messages}})
    
    # Delete test posts
    if test_posts:
        await db.posts.delete_many({"post_id": {"$in": test_posts}})
    
    print("✅ Cleanup complete")

async def test_auth_me(client, token):
    """Test GET /api/auth/me"""
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}
        )
        if r.status_code == 200:
            data = r.json()
            if "user_id" in data and "email" in data:
                result.add_pass("GET /api/auth/me returns user fields")
            else:
                result.add_fail("GET /api/auth/me", f"Missing user fields: {data}")
        else:
            result.add_fail("GET /api/auth/me", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/auth/me", str(e))

async def test_collection_crud(client, token):
    """Test Collection CRUD operations"""
    # POST - Add to collection
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/collection",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "card_id": "base1-4",
                "condition": "NM",
                "variant": "holo",
                "quantity": 2
            }
        )
        if r.status_code == 200:
            data = r.json()
            entry_id = data.get("entry_id")
            if entry_id:
                test_collection_entries.append(entry_id)
                result.add_pass("POST /api/collection")
            else:
                result.add_fail("POST /api/collection", "No entry_id returned")
        else:
            result.add_fail("POST /api/collection", f"Status {r.status_code}: {r.text}")
            return
    except Exception as e:
        result.add_fail("POST /api/collection", str(e))
        return
    
    # GET - List collection
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/collection",
            headers={"Authorization": f"Bearer {token}"}
        )
        if r.status_code == 200:
            data = r.json()
            items = data.get("items", [])
            if any(item.get("card_id") == "base1-4" for item in items):
                result.add_pass("GET /api/collection includes added item")
            else:
                result.add_fail("GET /api/collection", "Added item not found in collection")
        else:
            result.add_fail("GET /api/collection", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/collection", str(e))
    
    # PATCH - Update collection
    if entry_id:
        try:
            r = await client.patch(
                f"{BACKEND_URL}/api/collection/{entry_id}",
                headers={"Authorization": f"Bearer {token}"},
                json={"quantity": 3}
            )
            if r.status_code == 200:
                result.add_pass("PATCH /api/collection/{entry_id}")
            else:
                result.add_fail("PATCH /api/collection/{entry_id}", f"Status {r.status_code}: {r.text}")
        except Exception as e:
            result.add_fail("PATCH /api/collection/{entry_id}", str(e))
        
        # DELETE - Remove from collection
        try:
            r = await client.delete(
                f"{BACKEND_URL}/api/collection/{entry_id}",
                headers={"Authorization": f"Bearer {token}"}
            )
            if r.status_code == 200:
                result.add_pass("DELETE /api/collection/{entry_id}")
                test_collection_entries.remove(entry_id)
            else:
                result.add_fail("DELETE /api/collection/{entry_id}", f"Status {r.status_code}: {r.text}")
        except Exception as e:
            result.add_fail("DELETE /api/collection/{entry_id}", str(e))

async def test_wishlist(client, token):
    """Test Wishlist operations"""
    # POST - Add to wishlist
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/wishlist",
            headers={"Authorization": f"Bearer {token}"},
            json={"card_id": "base1-2"}
        )
        if r.status_code == 200:
            data = r.json()
            entry = data.get("entry")
            if entry and entry.get("entry_id"):
                test_wishlist_entries.append(entry["entry_id"])
                result.add_pass("POST /api/wishlist")
            else:
                result.add_fail("POST /api/wishlist", "No entry returned")
        else:
            result.add_fail("POST /api/wishlist", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("POST /api/wishlist", str(e))
    
    # GET - List wishlist
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/wishlist",
            headers={"Authorization": f"Bearer {token}"}
        )
        if r.status_code == 200:
            data = r.json()
            items = data.get("items", [])
            if any(item.get("card_id") == "base1-2" for item in items):
                result.add_pass("GET /api/wishlist includes added item")
            else:
                result.add_fail("GET /api/wishlist", "Added item not found")
        else:
            result.add_fail("GET /api/wishlist", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/wishlist", str(e))

async def test_messaging(client, user_a_id, token_a, user_b_id, token_b):
    """Test Messaging (the crash area)"""
    # User A sends message to User B
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/messages",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"to_user_id": user_b_id, "text": "Hello from User A"}
        )
        if r.status_code == 200:
            data = r.json()
            msg = data.get("message")
            if msg and msg.get("msg_id"):
                test_messages.append(msg["msg_id"])
                result.add_pass("POST /api/messages (User A -> User B)")
            else:
                result.add_fail("POST /api/messages", "No message returned")
        else:
            result.add_fail("POST /api/messages", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("POST /api/messages", str(e))
    
    # User B reads thread with User A (this was the crash area)
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/messages/{user_a_id}",
            headers={"Authorization": f"Bearer {token_b}"}
        )
        if r.status_code == 200:
            data = r.json()
            messages = data.get("messages", [])
            other = data.get("other", {})
            if messages and other:
                result.add_pass("GET /api/messages/{user_id} (read thread - crash area)")
            else:
                result.add_fail("GET /api/messages/{user_id}", "Missing messages or other user")
        else:
            result.add_fail("GET /api/messages/{user_id}", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/messages/{user_id}", str(e))
    
    # User B lists threads
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/messages/threads",
            headers={"Authorization": f"Bearer {token_b}"}
        )
        if r.status_code == 200:
            data = r.json()
            threads = data.get("threads", [])
            result.add_pass("GET /api/messages/threads")
        else:
            result.add_fail("GET /api/messages/threads", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/messages/threads", str(e))
    
    # User B checks unread count
    try:
        r = await client.get(
            f"{BACKEND_URL}/api/messages/unread-count",
            headers={"Authorization": f"Bearer {token_b}"}
        )
        if r.status_code == 200:
            data = r.json()
            if "count" in data:
                result.add_pass("GET /api/messages/unread-count")
            else:
                result.add_fail("GET /api/messages/unread-count", "No count field")
        else:
            result.add_fail("GET /api/messages/unread-count", f"Status {r.status_code}: {r.text}")
    except Exception as e:
        result.add_fail("GET /api/messages/unread-count", str(e))

async def test_cards_cache(client):
    """Test Cards endpoint with cache"""
    # First call
    try:
        r1 = await client.get(f"{BACKEND_URL}/api/cards/base1-4")
        if r1.status_code == 200:
            result.add_pass("GET /api/cards/base1-4 (first call)")
        else:
            result.add_fail("GET /api/cards/base1-4 (first call)", f"Status {r1.status_code}: {r1.text}")
    except Exception as e:
        result.add_fail("GET /api/cards/base1-4 (first call)", str(e))
    
    # Second call (should be cached)
    try:
        r2 = await client.get(f"{BACKEND_URL}/api/cards/base1-4")
        if r2.status_code == 200:
            result.add_pass("GET /api/cards/base1-4 (second call - cached)")
        else:
            result.add_fail("GET /api/cards/base1-4 (second call)", f"Status {r2.status_code}: {r2.text}")
    except Exception as e:
        result.add_fail("GET /api/cards/base1-4 (second call)", str(e))

async def test_price_free_exports(client, token):
    """Test NEW PRICE-FREE EXPORTS"""
    # First, add a card to collection for testing
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/collection",
            headers={"Authorization": f"Bearer {token}"},
            json={"card_id": "base1-4", "condition": "NM", "variant": "holo", "quantity": 1}
        )
        if r.status_code == 200:
            entry_id = r.json().get("entry_id")
            if entry_id:
                test_collection_entries.append(entry_id)
    except:
        pass
    
    # Add to wishlist
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/wishlist",
            headers={"Authorization": f"Bearer {token}"},
            json={"card_id": "base1-2"}
        )
        if r.status_code == 200:
            entry = r.json().get("entry")
            if entry and entry.get("entry_id"):
                test_wishlist_entries.append(entry["entry_id"])
    except:
        pass
    
    # Test collection export list (call 3 times to verify no quota blocking)
    for i in range(3):
        try:
            r = await client.get(
                f"{BACKEND_URL}/api/collection/export/list",
                headers={"Authorization": f"Bearer {token}"}
            )
            if r.status_code == 200:
                data = r.json()
                items = data.get("items", [])
                count = data.get("count")
                total_qty = data.get("total_qty")
                
                # Verify structure
                if count is None or total_qty is None:
                    result.add_fail(f"GET /api/collection/export/list (call {i+1})", "Missing count or total_qty")
                    continue
                
                # Verify NO price fields
                has_price_fields = False
                for item in items:
                    if any(key in item for key in ["current_price", "price", "purchase_price", "value", "variant_price"]):
                        has_price_fields = True
                        result.add_fail(f"GET /api/collection/export/list (call {i+1})", f"Contains price fields: {item}")
                        break
                
                if not has_price_fields:
                    # Verify required fields
                    if items:
                        required_fields = ["name", "set_name", "number", "variant", "condition", "quantity", "rarity"]
                        missing_fields = [f for f in required_fields if f not in items[0]]
                        if missing_fields:
                            result.add_fail(f"GET /api/collection/export/list (call {i+1})", f"Missing fields: {missing_fields}")
                        else:
                            result.add_pass(f"GET /api/collection/export/list (call {i+1}) - NO price fields")
                    else:
                        result.add_pass(f"GET /api/collection/export/list (call {i+1}) - NO price fields (empty)")
            elif r.status_code == 429:
                result.add_fail(f"GET /api/collection/export/list (call {i+1})", "Blocked by quota (should NOT be blocked)")
            else:
                result.add_fail(f"GET /api/collection/export/list (call {i+1})", f"Status {r.status_code}: {r.text}")
        except Exception as e:
            result.add_fail(f"GET /api/collection/export/list (call {i+1})", str(e))
    
    # Test wishlist export list (call 3 times)
    for i in range(3):
        try:
            r = await client.get(
                f"{BACKEND_URL}/api/wishlist/export/list",
                headers={"Authorization": f"Bearer {token}"}
            )
            if r.status_code == 200:
                data = r.json()
                items = data.get("items", [])
                count = data.get("count")
                
                if count is None:
                    result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", "Missing count")
                    continue
                
                # Verify NO price fields
                has_price_fields = False
                for item in items:
                    if any(key in item for key in ["current_price", "price", "target_price", "value"]):
                        has_price_fields = True
                        result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", f"Contains price fields: {item}")
                        break
                
                if not has_price_fields:
                    # Verify required fields
                    if items:
                        required_fields = ["name", "set_name", "number", "variant", "rarity"]
                        missing_fields = [f for f in required_fields if f not in items[0]]
                        if missing_fields:
                            result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", f"Missing fields: {missing_fields}")
                        else:
                            result.add_pass(f"GET /api/wishlist/export/list (call {i+1}) - NO price fields")
                    else:
                        result.add_pass(f"GET /api/wishlist/export/list (call {i+1}) - NO price fields (empty)")
            elif r.status_code == 429:
                result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", "Blocked by quota (should NOT be blocked)")
            else:
                result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", f"Status {r.status_code}: {r.text}")
        except Exception as e:
            result.add_fail(f"GET /api/wishlist/export/list (call {i+1})", str(e))

async def test_anti_spam_messages(client, user_a_id, token_a, user_b_id):
    """Test anti-spam for messages (20/min limit)"""
    success_count = 0
    rate_limited_count = 0
    
    for i in range(25):
        try:
            r = await client.post(
                f"{BACKEND_URL}/api/messages",
                headers={"Authorization": f"Bearer {token_a}"},
                json={"to_user_id": user_b_id, "text": f"Spam test message {i+1}"}
            )
            if r.status_code == 200:
                success_count += 1
                msg = r.json().get("message")
                if msg and msg.get("msg_id"):
                    test_messages.append(msg["msg_id"])
            elif r.status_code == 429:
                rate_limited_count += 1
        except Exception as e:
            result.add_fail("Anti-spam messages test", f"Exception on message {i+1}: {str(e)}")
    
    # Should have ~20 successes and ~5 rate limited
    if success_count == 20 and rate_limited_count == 5:
        result.add_pass("Anti-spam messages: exactly 20 pass, 5 blocked")
    elif success_count >= 18 and success_count <= 22 and rate_limited_count >= 3:
        result.add_pass(f"Anti-spam messages: ~20 pass ({success_count}), rest blocked ({rate_limited_count})")
    else:
        result.add_fail("Anti-spam messages", f"Expected ~20 pass, got {success_count} pass and {rate_limited_count} blocked")

async def test_empty_content_guards(client, token, user_b_id):
    """Test empty content guards"""
    # Empty message
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/messages",
            headers={"Authorization": f"Bearer {token}"},
            json={"to_user_id": user_b_id, "text": ""}
        )
        if r.status_code == 400:
            result.add_pass("Empty message rejected (400)")
        else:
            result.add_fail("Empty message guard", f"Expected 400, got {r.status_code}")
    except Exception as e:
        result.add_fail("Empty message guard", str(e))
    
    # Empty post
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/posts",
            headers={"Authorization": f"Bearer {token}"},
            json={"text": ""}
        )
        if r.status_code == 400:
            result.add_pass("Empty post rejected (400)")
        else:
            result.add_fail("Empty post guard", f"Expected 400, got {r.status_code}")
    except Exception as e:
        result.add_fail("Empty post guard", str(e))
    
    # Create a post first for comment test
    post_id = None
    try:
        r = await client.post(
            f"{BACKEND_URL}/api/posts",
            headers={"Authorization": f"Bearer {token}"},
            json={"text": "Test post for comment", "card_id": "base1-4"}
        )
        if r.status_code == 200:
            post_id = r.json().get("post", {}).get("post_id")
            if post_id:
                test_posts.append(post_id)
    except:
        pass
    
    # Empty comment
    if post_id:
        try:
            r = await client.post(
                f"{BACKEND_URL}/api/posts/{post_id}/comments",
                headers={"Authorization": f"Bearer {token}"},
                json={"text": ""}
            )
            if r.status_code == 400:
                result.add_pass("Empty comment rejected (400)")
            else:
                result.add_fail("Empty comment guard", f"Expected 400, got {r.status_code}")
        except Exception as e:
            result.add_fail("Empty comment guard", str(e))
    else:
        result.add_warning("Empty comment guard", "Could not create test post")

async def test_rate_limiter(client):
    """Test rate limiter on heavy endpoint (100/min limit)"""
    print("\n⏳ Testing rate limiter (this will take a moment)...")
    
    success_count = 0
    rate_limited_count = 0
    has_retry_after = False
    
    # Hammer /api/leaderboards/weekly ~130 times
    for i in range(130):
        try:
            r = await client.get(f"{BACKEND_URL}/api/leaderboards/weekly")
            if r.status_code == 200:
                success_count += 1
            elif r.status_code == 429:
                rate_limited_count += 1
                if "Retry-After" in r.headers:
                    has_retry_after = True
        except Exception as e:
            result.add_fail("Rate limiter test", f"Exception on request {i+1}: {str(e)}")
    
    # Should have ~100 successes and ~30 rate limited (allow some variance due to sliding window)
    if success_count >= 85 and success_count <= 110 and rate_limited_count >= 20:
        result.add_pass(f"Rate limiter heavy path: ~100 pass ({success_count}), rest blocked ({rate_limited_count})")
    else:
        result.add_fail("Rate limiter heavy path", f"Expected ~100 pass, got {success_count} pass and {rate_limited_count} blocked")
    
    if has_retry_after:
        result.add_pass("Rate limiter includes Retry-After header")
    else:
        result.add_fail("Rate limiter", "Missing Retry-After header in 429 responses")
    
    # Wait a bit before testing general bucket
    print("⏳ Waiting 5 seconds before testing general bucket...")
    await asyncio.sleep(5)
    
    # Test that general bucket is separate
    try:
        r = await client.get(f"{BACKEND_URL}/api/")
        if r.status_code == 200:
            result.add_pass("Rate limiter: general bucket separate from heavy bucket")
        else:
            result.add_fail("Rate limiter general bucket", f"Expected 200, got {r.status_code}")
    except Exception as e:
        result.add_fail("Rate limiter general bucket", str(e))

async def main():
    print("="*80)
    print("PokeVault Backend Regression + New Feature Tests")
    print("="*80)
    
    # Wait for rate limit to reset from any previous test runs
    print("\n⏳ Waiting 65 seconds for rate limit to reset from previous runs...")
    await asyncio.sleep(65)
    print("✅ Rate limit should be reset\n")
    
    # Connect to MongoDB
    mongo_client = AsyncIOMotorClient(MONGO_URL)
    db = mongo_client[DB_NAME]
    
    # Create HTTP client
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            # Create test users
            print("\n📝 Creating test users...")
            user_a_id, token_a = await create_test_user(db, "a")
            user_b_id, token_b = await create_test_user(db, "b")
            print(f"✅ Created User A: {user_a_id}")
            print(f"✅ Created User B: {user_b_id}")
            
            # CORE REGRESSION TESTS
            print("\n" + "="*80)
            print("CORE REGRESSION TESTS")
            print("="*80)
            
            print("\n🔐 Testing Auth...")
            await test_auth_me(client, token_a)
            
            print("\n📦 Testing Collection CRUD...")
            await test_collection_crud(client, token_a)
            
            print("\n⭐ Testing Wishlist...")
            await test_wishlist(client, token_a)
            
            print("\n💬 Testing Messaging (crash area)...")
            await test_messaging(client, user_a_id, token_a, user_b_id, token_b)
            
            print("\n🃏 Testing Cards with Cache...")
            await test_cards_cache(client)
            
            # NEW PRICE-FREE EXPORTS
            print("\n" + "="*80)
            print("NEW PRICE-FREE EXPORTS")
            print("="*80)
            await test_price_free_exports(client, token_a)
            
            # NEW ABUSE PROTECTIONS
            print("\n" + "="*80)
            print("NEW ABUSE PROTECTIONS")
            print("="*80)
            
            print("\n🚫 Testing Anti-spam Messages...")
            await test_anti_spam_messages(client, user_a_id, token_a, user_b_id)
            
            print("\n🚫 Testing Empty Content Guards...")
            await test_empty_content_guards(client, token_a, user_b_id)
            
            print("\n🚫 Testing Rate Limiter...")
            await test_rate_limiter(client)
            
        finally:
            # Cleanup
            await cleanup(db)
            mongo_client.close()
    
    # Print summary
    success = result.summary()
    return 0 if success else 1

if __name__ == "__main__":
    exit_code = asyncio.run(main())
    exit(exit_code)
