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
  - task: "Achievements screen /achievements"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/achievements.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "Bulk scan screen /bulk-scan"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/bulk-scan.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
  - task: "PDF export from Profile"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/(tabs)/profile.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
  - task: "Profile useT hook wiring fix"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/(tabs)/profile.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true

metadata:
  created_by: "main_agent"
  version: "1.0"
  test_sequence: 8
  run_ui: false

test_plan:
  current_focus:
    - "Achievements/Badges endpoint GET /api/achievements"
    - "Bulk scan endpoint POST /api/scan/bulk"
    - "Real buy_links from TCGdex pricing block"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: "Added achievements + bulk-scan backend endpoints, improved buy_links using TCGdex real URLs, added retry helper for TCGdex. Test with existing session token. Achievements returns {stats, achievements, unlocked_count, total}. Bulk scan takes {images: [b64]} and returns {results: [{index, best_match?, recognition?, error?}]}. Note: bulk-scan may take time due to per-image AI calls; test with 2 images to keep it fast."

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
      message: "EXPORT REWORK (user request): Collection export is now PDF-only WITHOUT prices; CSV + clipboard-text exports removed from Profile. Added price-free wishlist PDF export. New backend endpoints GET /api/collection/export/list and GET /api/wishlist/export/list return {items:[{name,set_name,number,variant,condition?,quantity?,rarity}], count, total_qty?} with NO price fields and are NOT gated by export quota (they carry no priced data). Frontend profile.tsx now has 2 export rows: 'Export collection (PDF)' and 'Export wishlist (PDF)', both building grouped-by-set HTML via expo-print. Verified both endpoints via curl with a real card (base1-4) + wishlist (base1-2)."
    - agent: "main"
      message: "CONTINUATION FIX (env restore): backend/.env and frontend/.env were MISSING (lost on container re-image) and backend deps (apscheduler, imagehash) were not installed. This caused the backend to be down and frontend BACKEND_URL=undefined, so ALL API calls failed -> reported as 'app crashes when reading a message'. Restored both .env files (MONGO_URL, DB_NAME, EMERGENT_LLM_KEY, EXPO_PUBLIC_BACKEND_URL etc), installed deps, restarted services. Verified messaging flow (send -> read thread -> list threads -> unread), billing/status and quota via direct DB session tokens. All working. Premium checkout still needs real STRIPE_API_KEY + STRIPE_PREMIUM_PRICE_ID to function (currently placeholder)."
    - agent: "main"
      message: "Iteration 9: 8 new features. Backend: sealed catalog+collection, set shopping-list, card-of-the-day, leaderboards/weekly, grading/population, listings/{id}/safety. Test with existing session token. Please regress achievements + bulk scan from iteration 8. Notable: /api/leaderboards/weekly is UNAUTH; others need bearer."
