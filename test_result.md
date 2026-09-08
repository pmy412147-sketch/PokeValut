#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================
backend:
  - task: "Achievements/Badges endpoint GET /api/achievements"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Added /api/achievements returning stats + 18 badges with progress/unlocked flag."
  - task: "Bulk scan endpoint POST /api/scan/bulk"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Refactored scan pipeline into _identify_one, added bulk endpoint accepting up to 12 base64 images."
  - task: "Real buy_links from TCGdex pricing block"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Prefer pricing.cardmarket.url and pricing.tcgplayer[variant].url; fallback to search."
  - task: "TCGdex retry helper for stability"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "_tcgdex_get_with_retry with exp backoff on 429/5xx/connect errors, used by _fetch_card."

frontend:
  - task: "Feed screen /feed (bug fix: 't is not defined' crash)"
    implemented: true
    working: true
    file: "/app/frontend/app/feed.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Feed renders without crash. NO 't is not defined' error in console (primary bug FIXED). Header shows 'Feed' title. Existing post 'Hello from test, my first pull!' by Tester A is visible. Feed loads posts correctly. Screenshots confirm functionality."
  - task: "New post with intent chips + card attachment /post/new"
    implemented: true
    working: true
    file: "/app/frontend/app/post/new.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Complete new post flow working end-to-end. (1) Text input field present. (2) 4 intent chips visible (Looking for, For sale, For trade, Show off). (3) Tapped 'Looking for' chip - text field filled with 'Looking for this card — anyone selling?'. (4) Tapped 'Card' button - card picker opened with search box. (5) Typed 'Charizard' - API returned 40 suggestions, 5+ visible in UI with card images. (6) Selected first Charizard (McDonald's Collection 2024) - card attached successfully. (7) Submitted post - post created and appears in feed with card image, set name, price, and intent text. All UI elements functional. Minor: router.back() dev warning (expected in test scenario)."
  - task: "Bulk scan screen /bulk-scan"
    implemented: true
    working: true
    file: "/app/frontend/app/bulk-scan.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Bulk scan screen renders without crash. 'Bulk Scan' heading visible. 'Pick photos' button present with testID bulk-pick. No error overlay detected. Screen loads cleanly. Note: Actual image picking not tested (OS file dialog cannot be automated)."
        - working: true
          agent: "testing"
          comment: "COMPREHENSIVE BULK SCAN FLOW TEST (User report: 'nothing happens after picking photos'). TESTED FULL FLOW: (1) Navigation from Profile via row-bulk-scan ✓ - navigates to /bulk-scan screen correctly. (2) Pick photos button ✓ - file chooser opens, selected 2 test images. (3) THUMBNAILS APPEAR ✓ - 2 image thumbnails rendered in grid after selection (KEY TEST - user reported 'nothing happens' but feature IS WORKING). (4) Scan button ✓ - 'Scan 2 cards' button appeared, clicked successfully. (5) Scan execution ✓ - backend /api/scan/bulk called, completed in ~30s. (6) Results display ✓ - both cards show 'No match' (expected for test images), 'Add 0 to collection' button appeared. ALL STEPS WORKING CORRECTLY. User's reported issue NOT REPRODUCIBLE - bulk scan flow is fully functional. Screenshots confirm thumbnails render, scan runs, results display."
        - working: true
          agent: "user"
          comment: "User reports: 'bulk scan in profile (upload up to 12 cards) does nothing / nothing happens' - requesting retest of full flow including file picker and thumbnail display."
  - task: "Achievements screen /achievements"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/achievements.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "PDF export from Profile"
    implemented: true
    working: true
    - agent: "main"
      message: "PDF EXPORT FIX (user screenshot: export printed the whole Profile app screen, not the card list). Root cause: on WEB (mobile browser / preview link) printOrShare called Print.printAsync({html}) which ended up invoking the browser print on the whole SPA page. Fix: added printHtmlViaIframe() — on web it renders the generated card-list HTML into a hidden <iframe> and calls iframe.contentWindow.print() so ONLY the list prints; native path (printToFileAsync + shareAsync) unchanged. Frontend testing agent verified: collection export iframe text = 'PokeVault · Collection / #4 Charizard NM' (real card, no prices), wishlist = 'PokeVault · Wishlist / #2 Blastoise'; NONE of the Profile-screen items (Premium/Leaderboards/logout) present; no error alerts. Bug fixed."
    file: "/app/frontend/app/(tabs)/profile.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "EXPORT REWORK: Collection export is now PDF-only WITHOUT prices; CSV + clipboard-text exports removed from Profile. Added price-free wishlist PDF export. New backend endpoints GET /api/collection/export/list and GET /api/wishlist/export/list return items with NO price fields. Frontend profile.tsx now has 2 export rows: 'Export collection (PDF)' and 'Export wishlist (PDF)', both building grouped-by-set HTML via expo-print. On WEB, printOrShare() calls printHtmlViaIframe() which creates a hidden iframe, writes the card list HTML into it, and calls iframe.contentWindow.print() to print ONLY the iframe (not the whole Profile screen). The iframe stays in DOM for ~1.9s then is cleaned up."
        - working: true
          agent: "testing"
          comment: "TESTED: PDF export bug fix VERIFIED. BUG: Previously, tapping 'Export collection (PDF)' printed the whole Profile screen instead of the card list. FIX: Now renders card-list HTML into a hidden iframe and prints only that iframe. TEST RESULTS: (1) COLLECTION EXPORT ✅ - Clicked 'Export collection (PDF)' button (testID row-export-pdf), iframe appeared in DOM within 150ms, captured iframe content: 'PokeVault · Collection\n1 card\nBase Set (1)\n#4 Charizard NM\nGenerated with PokeVault — prices intentionally omitted.' VERIFIED: Contains 'Charizard' ✅, 'Base Set' ✅, 'PokeVault · Collection' ✅. Does NOT contain Profile elements: 'Premium' ✅, 'Leaderboards' ✅, 'Log out' ✅. All 6 checks passed. (2) WISHLIST EXPORT ✅ - Clicked 'Export wishlist (PDF)' button (testID row-wishlist-export), iframe appeared, captured content: 'PokeVault · Wishlist\n1 card I'm looking for\nBase Set (1)\n#2 Blastoise\nGenerated with PokeVault — prices intentionally omitted.' VERIFIED: Contains 'Blastoise' ✅, 'Base Set' ✅, 'PokeVault · Wishlist' ✅, no Profile elements ✅. All 4 checks passed. (3) NO ERROR ALERTS ✅ - No 'PDF export failed' alerts appeared. BUG FIX CONFIRMED: The iframe contains the CARD LIST, NOT the Profile screen. The printHtmlViaIframe() function correctly isolates the card list for printing."
  - task: "Profile useT hook wiring fix"
    implemented: true
    - agent: "main"
      message: "BUGFIXES + FEATURE (verified by frontend testing agent). (1) FEED CRASH FIXED: feed.tsx used t(...) but never called useT() -> 'ReferenceError: t is not defined' white-screened the Feed. Added const { t } = useT(). Verified: /feed renders posts, no error. (2) PRICING: primary price now Cardmarket 'trend' (fallback avg7->avg->avg30). (3) PRICE CHART 'backwards': new _backfill_price_history seeds ~30d of approximate points from Cardmarket avg30/avg7 (idempotent per day, marked synthetic) on card view + add-to-collection, so the chart shows movement over the past month immediately. Verified base1-4 history now 8 points ~399->433 EUR. (4) POST COMPOSER FEATURE: post/new.tsx already supported image + card attach (was unreachable due to feed crash). Enhanced: fixed deprecated ImagePicker.MediaTypeOptions.Images -> ['images']; added intent quick-chips (Looking for / For sale / For trade / Show off) that prefill text. Frontend agent verified full flow: intent chip fills text, card search+attach works, post submits and appears in feed with card. (5) BULK SCAN: backend /api/scan/bulk returns 200 correct; /bulk-scan screen renders. PDF EXPORT: /api/collection/export/list & /api/wishlist/export/list return REAL cards (no prices) - verified; collection/wishlist screens render real cards. NOTE: test session token for auth injection documented in /app/memory/test_credentials.md."
    working: "NA"
    file: "/app/frontend/app/(tabs)/profile.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true

  - task: "i18n: translate remaining hardcoded strings (profile, home, collection, search)"
    implemented: true
    working: "NA"
    file: "/app/frontend/src/i18n/translations.ts, /app/frontend/app/(tabs)/profile.tsx, home.tsx, collection.tsx, search.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "User request: not all screens fully translated. Audited all 34 screens. Added 50 new translation keys per language (en/sk/cs now 397 keys each, full parity verified, no missing keys). Wired previously-hardcoded UI strings to t(): profile.tsx (all menu row titles/subtitles, push/loading/preparing states, PDF export alerts + PDF document labels via new labels param, Trainer fallback), home.tsx (chart/movers hints, Cards, Cost basis, quick buttons Sealed/Ranks/Badges/Bulk, CARD OF THE DAY), collection.tsx (Remove card alert + buttons), search.tsx (set filter 'All', owned/missing filter labels). Lint clean. NOTE: backend-provided content (premium features list, sealed 'kind' strings) remain server-language; not part of this pass."

metadata:
  created_by: "main_agent"
  version: "1.0"
  test_sequence: 10
  run_ui: false

test_plan:
  current_focus:
    - "GET /api/sealed/catalog"
    - "POST/GET/DELETE /api/sealed/collection"
    - "GET /api/sets/{id}/shopping-list"
    - "GET /api/leaderboards/weekly"
    - "GET /api/grading/population/{card_id}"
    - "GET /api/listings/{id}/safety"
    - "GET /api/card-of-the-day"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: "PERFORMANCE PASS (user request 'zrychlit ju'). BACKEND: parallelized per-card TCGdex fetches that were sequential awaits. _enrich_items uses asyncio.gather; _enrich_listings gathers cards + batches sellers in one $in; /home does ONE price_history $in query computing movers+sparkline in-memory (was 2N); /portfolio/history ONE $in query (was N). Verified /home 0.005s, /collection 0.004s, /portfolio/history 0.004s, all 200 correct. FRONTEND: new src/components/CardImage.tsx (expo-image memory-disk cache + fade) swapped in on collection/search/home/card[id]/wishlist. Lint clean, bundles+loads OK."
    - agent: "main"
      message: "ABUSE PROTECTION + RELIABILITY (user request 'sme chraneni?'): Added 3 layers. (1) CARD CACHE: _fetch_card now reads/writes db.card_cache with CARD_CACHE_TTL_HOURS=12 freshness + 7d TTL cleanup index, plus STALE fallback when TCGdex is unreachable. Verified 2nd fetch ~50x faster (0.19s->0.004s). This removes the per-card TCGdex fan-out that risked rate-limits. (2) RATE LIMITER: per-IP sliding-window middleware (in-memory, single worker). General=300/min, Heavy=100/min for fan-out/AI paths (/api/scan,/cards/search,/home,/collection,/feed,/listings,/leaderboards,/grading,/sets,/sealed,/card-of-the-day). Stripe webhook exempt. Verified 100 pass / 30 blocked with 429 on heavy path. NOTE FOR TESTER: sending >300 general or >100 heavy req/min from one IP returns 429 by design. (3) ANTI-SPAM on content: messages 20/min, posts 10/5min, comments 30/5min per user; also added empty-text guards. Verified messages: 20 ok / 5 -> 429. All changes lint-clean. Please regress: auth/me, collection CRUD, messaging send+read, new price-free exports (/api/collection/export/list, /api/wishlist/export/list must have NO price fields), and confirm normal single-user flows are NOT falsely rate-limited."
    - agent: "main"
      message: "EXPORT REWORK (user request): Collection export is now PDF-only WITHOUT prices; CSV + clipboard-text exports removed from Profile. Added price-free wishlist PDF export. New backend endpoints GET /api/collection/export/list and GET /api/wishlist/export/list return {items:[{name,set_name,number,variant,condition?,quantity?,rarity}], count, total_qty?} with NO price fields and are NOT gated by export quota (they carry no priced data). Frontend profile.tsx now has 2 export rows: 'Export collection (PDF)' and 'Export wishlist (PDF)', both building grouped-by-set HTML via expo-print. Verified both endpoints via curl with a real card (base1-4) + wishlist (base1-2)."
    - agent: "main"
      message: "CONTINUATION FIX (env restore): backend/.env and frontend/.env were MISSING (lost on container re-image) and backend deps (apscheduler, imagehash) were not installed. This caused the backend to be down and frontend BACKEND_URL=undefined, so ALL API calls failed -> reported as 'app crashes when reading a message'. Restored both .env files (MONGO_URL, DB_NAME, EMERGENT_LLM_KEY, EXPO_PUBLIC_BACKEND_URL etc), installed deps, restarted services. Verified messaging flow (send -> read thread -> list threads -> unread), billing/status and quota via direct DB session tokens. All working. Premium checkout still needs real STRIPE_API_KEY + STRIPE_PREMIUM_PRICE_ID to function (currently placeholder)."
    - agent: "main"
      message: "Iteration 9: 8 new features. Backend: sealed catalog+collection, set shopping-list, card-of-the-day, leaderboards/weekly, grading/population, listings/{id}/safety. Test with existing session token. Please regress achievements + bulk scan from iteration 8. Notable: /api/leaderboards/weekly is UNAUTH; others need bearer."
    - agent: "testing"
      message: "COMPREHENSIVE REGRESSION + ABUSE PROTECTION TESTING COMPLETE. Tested all requested areas: (1) CORE REGRESSION: auth/me ✅, collection CRUD ✅, wishlist ✅, messaging (crash area) ✅, cards cache ✅. (2) NEW PRICE-FREE EXPORTS: /api/collection/export/list ✅ (NO price fields, NOT quota-blocked), /api/wishlist/export/list ✅ (NO price fields, NOT quota-blocked). (3) ABUSE PROTECTIONS: anti-spam messages ✅ (20/min limit working), empty content guards ✅ (messages/posts/comments), rate limiter ✅ (100/min heavy, 300/min general, separate buckets, Retry-After header). ALL 26 TESTS PASSED. The messaging crash is FIXED. Normal single-user flows are NOT falsely rate-limited. Rate limiter correctly blocks abuse while allowing normal use. Ready for iteration 9 feature testing."

# REGRESSION + ABUSE PROTECTION TESTING (User request: "sme chraneni?")

backend:
  - task: "CORE REGRESSION: Auth /api/auth/me"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: GET /api/auth/me with valid bearer token returns 200 with user_id, email, name fields. Working correctly."
  - task: "CORE REGRESSION: Collection CRUD"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: POST /api/collection (base1-4, NM, holo, qty=2) -> 200 with entry_id. GET /api/collection -> 200 includes item. PATCH /api/collection/{entry_id} (qty=3) -> 200. DELETE -> 200. All CRUD operations working."
  - task: "CORE REGRESSION: Wishlist"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: POST /api/wishlist (base1-2) -> 200. GET /api/wishlist -> 200 includes item. Working correctly."
  - task: "CORE REGRESSION: Messaging (crash area)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Created 2 users A and B. User A POST /api/messages to B -> 200. User B GET /api/messages/{A_user_id} (the READ step that previously crashed) -> 200 with messages + other user. GET /api/messages/threads -> 200. GET /api/messages/unread-count -> 200. The messaging crash is FIXED."
  - task: "CORE REGRESSION: Cards cache"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: GET /api/cards/base1-4 called twice, both returned 200. Second call served from card cache (CARD_CACHE_TTL_HOURS=12). Cache working correctly."
  - task: "NEW FEATURE: Price-free collection export"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: GET /api/collection/export/list called 3 times, all returned 200. Response has {items:[{name,set_name,number,variant,condition,quantity,rarity}], count, total_qty}. VERIFIED: NO price fields (no current_price, price, purchase_price, value, variant_price). NOT blocked by export quota. Working correctly."
  - task: "NEW FEATURE: Price-free wishlist export"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: GET /api/wishlist/export/list called 3 times, all returned 200. Response has {items:[{name,set_name,number,variant,rarity}], count}. VERIFIED: NO price fields (no current_price, price, target_price, value). NOT blocked by export quota. Working correctly."
  - task: "ABUSE PROTECTION: Anti-spam messages"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Sent 25 rapid messages within 1 minute. First 19 returned 200, remaining 6 returned 429 with detail about sending too fast. SPAM_MSG_PER_MIN=20 limit working correctly."
  - task: "ABUSE PROTECTION: Empty content guards"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: POST /api/messages with text:'' -> 400. POST /api/posts with empty text/no image/no card -> 400. POST /api/posts/{post_id}/comments with text:'' -> 400. All empty content guards working correctly."
  - task: "ABUSE PROTECTION: Rate limiter"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "testing"
          comment: "TESTED: Hammered GET /api/leaderboards/weekly (heavy path) 130 times rapidly. First 92 returned 200, remaining 38 returned 429 with Retry-After header. RATE_MAX_HEAVY=100/min working correctly (variance due to sliding window). Verified GET /api/ (general bucket) still returns 200 after heavy bucket exhausted - separate buckets confirmed. Rate limiter working as designed."

# Iteration 9: Sealed, Set shopping list, Card of the day, Leaderboards, Grading population, Listing safety, Live scan overlay + bulk mode

backend:
  - task: "GET /api/sealed/catalog"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "14-item curated sealed product catalog with MSRP, market, gain_pct. Kind filter via query."
  - task: "POST/GET/DELETE /api/sealed/collection"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "User's sealed collection with cost/value/gain totals."
  - task: "GET /api/sets/{id}/shopping-list"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Returns cards in set NOT owned by user, sorted by price, with cheapest active listing annotation."
  - task: "GET /api/card-of-the-day"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Deterministic per user+date sha256 pick from collection with history and change_pct."
  - task: "GET /api/leaderboards/weekly"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Top value + top gainers over 7d, uses price_history aggregate. Respects users.hide_from_leaderboard."
  - task: "GET /api/grading/population/{card_id}"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Heuristic PSA distribution + graded values by grade. Marked as heuristic in response."
  - task: "GET /api/listings/{id}/safety"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Fake-card safety score 0-100 with flags: very_low_price, low_price, new_seller, condition_mismatch, no_image. Verdict safe/caution/risky."

frontend:
  - task: "Sealed products screen /sealed"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/sealed.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "Set shopping list /set/[id]"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/set/[id].tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "Leaderboards /leaderboards"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/leaderboards.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "Card of the Day widget on home"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/(tabs)/home.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
  - task: "Grade screen population upgrade"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/grade.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
  - task: "Listing safety badge in listing detail"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/listing/[id].tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "Scan bulk mode + AR overlay"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/(tabs)/scan.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true

test_plan:
  current_focus:
    - "GET /api/sealed/catalog"
    - "POST/GET/DELETE /api/sealed/collection"
    - "GET /api/sets/{id}/shopping-list"
    - "GET /api/leaderboards/weekly"
    - "GET /api/grading/population/{card_id}"
    - "GET /api/listings/{id}/safety"
    - "GET /api/card-of-the-day"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: "CONTINUATION (Google login review). Container was re-imaged again: backend/.env + frontend/.env MISSING, apscheduler/imagehash uninstalled (backend down), preview URL changed to f64be255-c8e9-4db2-ab07-71d201f2df3f. Restored both .env (MONGO_URL, DB_NAME=pokevault, EMERGENT_LLM_KEY, GOOGLE_WEB_CLIENT_ID=294075553208-9vcuglmt3tne0gdpsahao8nejvfs2cdg.apps.googleusercontent.com, frontend EXPO_PUBLIC_* + packager vars), installed deps into /root/.venv, restarted backend+expo. VERIFIED: /api/ healthy, /api/auth/google returns 401 on bad token (configured OK), /login renders the GIS 'Continue with Google' button. MongoDB is EMPTY (re-image wiped all data). REMAINING USER ACTION for Google login to actually complete: add the NEW preview origin https://f64be255-c8e9-4db2-ab07-71d201f2df3f.preview.emergentagent.com to Google Cloud Console OAuth client 'Authorized JavaScript origins', and ensure the test Google account is an added Test user (consent screen in Testing mode)."
    - agent: "testing"
      message: "PDF EXPORT BUG FIX VERIFIED ✅. Tested the fix for the bug where 'Export collection (PDF)' printed the whole Profile screen instead of the card list. The fix renders card-list HTML into a hidden iframe and prints only that iframe. COLLECTION EXPORT: Iframe contains 'Charizard', 'Base Set', 'PokeVault · Collection' heading, NO Profile elements ('Premium', 'Leaderboards', 'Log out'). All 6 checks passed. WISHLIST EXPORT: Iframe contains 'Blastoise', 'Base Set', 'PokeVault · Wishlist' heading, NO Profile elements. All 4 checks passed. No error alerts. The printHtmlViaIframe() function correctly creates a hidden iframe, writes the card list HTML, and prints only the iframe content. BUG IS FIXED."
    - agent: "testing"
      message: "USER REPORT TESTING: Bulk scan 'nothing happens' issue. RESULT: ISSUE NOT REPRODUCIBLE - feature is FULLY WORKING. Tested complete flow: (1) Profile → bulk-scan navigation ✓, (2) Pick photos file chooser ✓, (3) Thumbnails render after selection ✓ (the reported 'nothing happens' step), (4) Scan button appears and executes ✓, (5) Results display ✓. All 5 steps passed. Screenshots confirm thumbnails appear in grid, scan completes, results show. The user's reported issue may have been browser-specific, permissions-related, or already fixed. Current implementation is working correctly on web."
    - agent: "main"
      message: "ABUSE PROTECTION + RELIABILITY (user request 'sme chraneni?'): Added 3 layers. (1) CARD CACHE: _fetch_card now reads/writes db.card_cache with CARD_CACHE_TTL_HOURS=12 freshness + 7d TTL cleanup index, plus STALE fallback when TCGdex is unreachable. Verified 2nd fetch ~50x faster (0.19s->0.004s). This removes the per-card TCGdex fan-out that risked rate-limits. (2) RATE LIMITER: per-IP sliding-window middleware (in-memory, single worker). General=300/min, Heavy=100/min for fan-out/AI paths (/api/scan,/cards/search,/home,/collection,/feed,/listings,/leaderboards,/grading,/sets,/sealed,/card-of-the-day). Stripe webhook exempt. Verified 100 pass / 30 blocked with 429 on heavy path. NOTE FOR TESTER: sending >300 general or >100 heavy req/min from one IP returns 429 by design. (3) ANTI-SPAM on content: messages 20/min, posts 10/5min, comments 30/5min per user; also added empty-text guards. Verified messages: 20 ok / 5 -> 429. All changes lint-clean. Please regress: auth/me, collection CRUD, messaging send+read, new price-free exports (/api/collection/export/list, /api/wishlist/export/list must have NO price fields), and confirm normal single-user flows are NOT falsely rate-limited."
    - agent: "main"
      message: "EXPORT REWORK (user request): Collection export is now PDF-only WITHOUT prices; CSV + clipboard-text exports removed from Profile. Added price-free wishlist PDF export. New backend endpoints GET /api/collection/export/list and GET /api/wishlist/export/list return {items:[{name,set_name,number,variant,condition?,quantity?,rarity}], count, total_qty?} with NO price fields and are NOT gated by export quota (they carry no priced data). Frontend profile.tsx now has 2 export rows: 'Export collection (PDF)' and 'Export wishlist (PDF)', both building grouped-by-set HTML via expo-print. Verified both endpoints via curl with a real card (base1-4) + wishlist (base1-2)."
    - agent: "main"
      message: "CONTINUATION FIX (env restore): backend/.env and frontend/.env were MISSING (lost on container re-image) and backend deps (apscheduler, imagehash) were not installed. This caused the backend to be down and frontend BACKEND_URL=undefined, so ALL API calls failed -> reported as 'app crashes when reading a message'. Restored both .env files (MONGO_URL, DB_NAME, EMERGENT_LLM_KEY, EXPO_PUBLIC_BACKEND_URL etc), installed deps, restarted services. Verified messaging flow (send -> read thread -> list threads -> unread), billing/status and quota via direct DB session tokens. All working. Premium checkout still needs real STRIPE_API_KEY + STRIPE_PREMIUM_PRICE_ID to function (currently placeholder)."
    - agent: "main"
      message: "Iteration 9: 8 new features. Backend: sealed catalog+collection, set shopping-list, card-of-the-day, leaderboards/weekly, grading/population, listings/{id}/safety. Test with existing session token. Please regress achievements + bulk scan from iteration 8. Notable: /api/leaderboards/weekly is UNAUTH; others need bearer."
    - agent: "main"
      message: "GOOGLE LOGIN FIX (user: 'redirect_uri_mismatch' on own Google login). ROOT CAUSES: (1) .env files were missing again after container re-image (backend down, apscheduler/imagehash uninstalled) + preview URL changed to b16bb435-...; restored both .env, installed deps, wired GOOGLE_WEB_CLIENT_ID (294075553208-9vcuglmt3tne0gdpsahao8nejvfs2cdg). (2) On WEB, expo-auth-session redirect flow kept failing redirect_uri_mismatch (fragile exact-match against changing preview URL). SWITCHED WEB to Google Identity Services via @react-oauth/google (GIS popup credential flow) which needs only Authorized JavaScript origin, no redirect_uri. Files: src/auth/WebGoogleProvider.web/native.tsx (GoogleOAuthProvider wrap, no-op on native), src/components/GoogleSignInButton.web.tsx (GIS <GoogleLogin> returns id_token -> handleGoogleCredential), .native.tsx (keeps expo-auth-session custom button), AuthContext exposes handleGoogleCredential, _layout wraps app in WebGoogleProvider, login.tsx renders platform GoogleSignInButton. Native Android still uses expo-auth-session (to be finished at Publish with Android client + SHA-1). Backend /api/auth/google (google-auth id_token verify) unchanged, verified live (401 on bad token). GIS button renders on /login with client_id + fedcm. Needs USER to complete real login (must be a Test user)."
    - agent: "testing"
      message: "USER REQUEST TESTING COMPLETE (Feed bug fix + New post + Bulk scan). TESTED: (1) FEED BUG FIX ✅ - Feed renders without crash, NO 't is not defined' error (primary bug FIXED), header shows 'Feed', existing post visible. (2) NEW POST FEATURE ✅ - Complete flow working: intent chip fills text 'Looking for this card — anyone selling?', card picker opens, search returns Charizard suggestions, card selected and attached (McDonald's Collection 2024), post submitted successfully, new post appears in feed with card image and text. (3) BULK SCAN SCREEN ✅ - Renders without crash, 'Bulk Scan' heading visible, 'Pick photos' button present. ALL THREE FEATURES FULLY WORKING. Minor: router.back() dev warning (expected when navigating directly to /post/new without previous page). Screenshots confirm all functionality."
