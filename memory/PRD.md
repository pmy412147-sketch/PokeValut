# PokeVault — PRD

## Original problem statement
User's existing Expo/React Native app "PokeVault" (Pokémon card collection tracker) was on Expo SDK 54 and would not launch in Expo Go. Request: upgrade to Expo SDK 57 so Expo Go can launch it, keeping all features and design unchanged.

## Architecture
- Frontend: Expo (SDK 57, React Native 0.86), expo-router file-based routing, custom API client (`src/api/client.ts`), i18n, currency + owned contexts, Google auth (web via GIS, native via expo-auth-session).
- Backend: FastAPI + Motor/MongoDB, TCGdex external card DB, emergentintegrations LLM (scan/grade), Stripe premium, APScheduler daily job, Emergent + Google auth.
- DB: MongoDB `pokevault`.

## User personas
- Collectors tracking card portfolio value in real time.
- Traders/sellers using the marketplace, trades, and social feed.

## Core requirements (static)
- Scan/identify cards, track market value, collection & wishlist, sets completion, marketplace listings, trades, social posts/feed, messages, achievements, leaderboards, premium.

## Work done (dated)
- 2026-09-11: Upgraded Expo SDK 54 → 57.
  - `expo@57.0.22`, `react-native@0.86.3`, `react@19.2.3`, `react-native-reanimated@4.5.1`, `react-native-worklets@0.10.1`, all `expo-*` and RN companion libs realigned to SDK 57 via `expo install --fix`. Non-Expo libs (@gorhom/bottom-sheet, @react-oauth/google, react-native-qrcode-svg, date-fns, dayjs, react-native-dotenv) left unchanged.
  - Reconstructed lost untracked `.env` files: backend (MONGO_URL, DB_NAME, EMERGENT_LLM_KEY, EMERGENT_PUSH_KEY=placeholder) and frontend (EXPO_PUBLIC_BACKEND_URL).
  - Reinstalled missing backend python deps (apscheduler, imagehash, tzlocal).
  - Minimal safety fix: `GoogleSignInButton.web.tsx` shows a "Google sign-in not configured" fallback instead of crashing when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is absent (no behavior change when the key is present).
  - Verified by testing_agent: app boots on SDK 57 with no red-screen; backend healthy; 15 authenticated + public endpoints pass (only external TCGdex flakes fail, not a regression).

- 2026-09-12: Fixed EAS Android production build failure.
  - Root cause: `package.json` declared `packageManager: yarn@1.22.22` but the repo had only npm's `package-lock.json` and no `yarn.lock`; EAS aborted with "No lockfile found in the project directory."
  - Fix: generated `/app/frontend/yarn.lock` via `yarn install` (expo@57.0.22, react-native@0.86.3) and removed the conflicting `package-lock.json` so the deploy source uses yarn only.
  - Verified: Android native bundle compiles (HTTP 200); testing_agent regression 29/29 backend + SDK 57 app boot PASS.

- 2026-09-20: Switched Google login to the developer's OWN Google OAuth client (PokeVault branding) + fixed login layout.
  - Web: `@react-oauth/google` GIS button with own Web client (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`). Native Android: `@react-native-google-signin/google-signin@16.1.5` (config plugin auto-added, Android-only, no iosUrlScheme), configured with `webClientId`; lazy-required so Expo Go / web don't crash. Both send the Google ID token to `POST /api/auth/google` → `{session_token, user}`.
  - AuthContext simplified to token restore + `loginWithIdToken` + `signOut` + `refresh` (removed Emergent WebBrowser flow and `signIn`).
  - Login screen rebuilt to a fixed single screen (no ScrollView), smaller headline — scrollHeight == viewport (no scroll).
  - Extracted the Android signing SHA-1 from the user's uploaded APK (v2 signer): `7B:A2:DA:4C:FD:B5:69:66:22:F2:9A:38:C5:3A:C1:01:00:F0:E2:09`; user created the Android OAuth client with it.
  - Verified by testing_agent (iter 15): 10/10 backend, web one-screen + GIS button render, no crash. Native Android Google login only works in a real build (not Expo Go).

## Known gaps / backlog
- P0: Google OAuth client IDs (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / `_ANDROID_` / `_IOS_` and backend `GOOGLE_WEB_CLIENT_ID`...) and Stripe keys were in the lost `.env` and must be re-added by the user to restore Google login + premium checkout.
- P2: External TCGdex reliability — add retry/cache around `/api/sets` and `/api/deals`.
- P2: Migrate deprecated RN style props (`shadow*` → `boxShadow`, `Image resizeMode` prop) for a warning-clean SDK 57 build (user asked for no changes; deferred).

## Next tasks
- Collect Google client IDs + Stripe keys from user, restore env, retest full authenticated screen flows.

- 2026-06-02: Google Play store-listing prep.
  - Added public `/api/privacy` + `/api/terms` HTML pages (SK) to backend for the required Play privacy-policy URL (verified HTTP 200).
  - Produced `/app/memory/google-play-listing-SK.md`: app name, short/full description (SK), category, graphics specs, App content answers (App access test-account note, IARC content rating incl. user-interaction disclosure, Data safety, target audience 13+), contact + package id.
  - Reconstructed lost `backend/.env` (MONGO_URL, DB_NAME, EMERGENT_LLM_KEY, placeholders for Google/Stripe) so backend boots; installed apscheduler/imagehash/tzlocal.

- 2026-06-02 (b): Added email/password auth alongside Google (for Google Play reviewer access).
  - Backend: POST /api/auth/register + /api/auth/login (bcrypt hashing, unique email index, dummy-hash timing, generic 401), both return {session_token, user} and reuse db.user_sessions + get_current_user. Restored lost backend/.env (+ apscheduler/imagehash/tzlocal) and frontend/.env (EXPO_PUBLIC_BACKEND_URL + packager proxy/hostname) so preview works.
  - Frontend: AuthContext.loginWithPassword/registerWithPassword, api.loginEmail/registerEmail, rewritten app/login.tsx (email+password form, sign-in/create-account toggle, show/hide password, validation) with KeyboardProvider + KeyboardAwareScrollView (installed react-native-keyboard-controller). i18n keys added for en/sk/cs.
  - Seeded test account review@pokevault.app / ReviewPass123 (in test_credentials.md); used as Google Play "App access" reviewer login.
  - Verified: testing_agent iter 17 — 11/11 backend pass + frontend login→home flow pass.

- 2026-06-02 (c): Forgot-password via email + new logo + catchier login copy.
  - Backend: /api/auth/forgot-password (6-digit code, bcrypt-hashed in db.password_resets, 15-min TTL, generic response = no enumeration) + /api/auth/reset-password (wrong code 400 + attempts++, 5 attempts → 429, success updates password & invalidates all sessions). Emergent-managed Resend wired (EMERGENT_EMAIL_KEY + EMAIL_FROM_NAME=PokeVault in backend/.env), SK HTML email with the code, guardrail gate included.
  - Frontend: src/components/Logo.tsx (vector Pokéball+vault mark) on login + forgot screens; app/forgot-password.tsx (email step → code+new-password step); login.tsx now shows Logo, "Forgot password?" link (sign-in only), and reset-success notice; headline changed to "Collect. Value. Trade." + market/social subtext. i18n keys added en/sk/cs.
  - Provided Google Play privacy-policy URL: <backend>/api/privacy (preview URL works now; swap to production URL after Publish).
  - Verified: testing_agent iter 18 — 9/9 backend + full UI reset flow pass. Test account review@pokevault.app / ReviewPass123.

---
## Update — 2026-09-30 (Deployment build fix)
- Fixed failing EAS Android deployment: error "No lockfile found in the project directory".
- Root cause: frontend uses yarn (package.json `packageManager: yarn@1.22.22`) but repo had only `package-lock.json` and no `yarn.lock`; the deploy PRE_BUILD step deletes package-lock.json, leaving no lockfile for `eas build`.
- Fix: generated `/app/frontend/yarn.lock` via `yarn install` and removed `package-lock.json` (avoids mixed-lockfile warning). yarn.lock is not gitignored, so it commits with the repo.
- Also earlier this session: restored missing `frontend/.env` + `backend/.env`, installed missing backend deps (APScheduler, ImageHash, emergentintegrations==0.2.0).
- Verified via testing_agent (iteration_21): backend health/auth/home OK, frontend login→home OK, no regression.

---
## Update — 2026-09-30 (Blank login on Android APK fix)
- Bug: on installed Android .APK build, login screen showed only the hero background + logo; the login FORM and gradient were invisible → user couldn't sign in.
- Root cause: login.tsx & forgot-password.tsx used `KeyboardAwareScrollView` from `react-native-keyboard-controller` — a native module with a known bug rendering BLANK/zero-height content on Android RELEASE builds under the New Architecture (Fabric) on RN 0.83+ (this project: RN 0.86, newArchEnabled=true). Web preview always worked (keyboard-controller works on web), which is why it wasn't caught before.
- Fix: replaced with React Native core `KeyboardAvoidingView` + `ScrollView` (same pattern already used by all other screens); removed `KeyboardProvider` from `app/_layout.tsx`; fully removed `react-native-keyboard-controller` from package.json + yarn.lock (no autolinking in next build).
- Verified: testing_agent iteration_22 — auth flow (login, sign-up toggle, forgot-password, navigation to home) works with no regression in preview.
- IMPORTANT: user must generate a NEW Android build (redeploy) to get the fix on-device; the currently installed APK has the old code.


## Update (2026-06) — Prázdna prihlasovacia obrazovka v Android APK
- Symptóm: po Android builde sa na `/login` zobrazí len pozadie + logo POKEVAULT, chýba formulár. V preview/prehliadači funguje.
- Root cause (potvrdené): starý APK bol zbuildovaný s knižnicou `react-native-keyboard-controller` (`KeyboardAwareScrollView`), ktorá v release Android builde (Fabric/newArch) vykreslí obsah ako neviditeľný. Brand + hero sú `position:absolute`, preto sa zobrazia; formulár bol vo vnútri problémového scrollu.
- Stav kódu: knižnica je úplne odstránená (package.json, node_modules, importy). `login.tsx` aj `forgot-password.tsx` používajú štandardný `KeyboardAvoidingView + ScrollView`. Overené v preview — formulár sa vykresľuje.
- Pridané: root-level `ErrorBoundary` (`src/components/ErrorBoundary.tsx`) wrapnutý v `app/_layout.tsx` — akákoľvek budúca render chyba v release builde sa teraz zobrazí ako čitateľná hláška namiesto prázdnej obrazovky.
- AKCIA PRE POUŽÍVATEĽA: nainštalovaný APK má stále starý kód — treba vygenerovať NOVÝ Android build a nainštalovať ho.


## Update (2026-06) — Čierna obrazovka na login v Android builde (robustný prepis)
- Symptóm: v Android release builde login ukázal len brand na čiernom pozadí, formulár chýbal (v preview OK).
- Príčina: (1) remote hero Image z Pexels sa na zariadení nenačítal → čierna; (2) ScrollView mal contentContainerStyle s flexGrow:1 + justifyContent:flex-end, čo na Android release zkolabovalo na nulovú výšku → formulár neviditeľný.
- Oprava: app/login.tsx prepísaný — pozadie je LinearGradient (žiadny network image), obsah je v normálnom toku (brand hore, formulár v bottomBlock). Aj keby flex priestor zkolaboval, obsah sa naskladá pod brand a zostane viditeľný. Dizajn-nezávislé a robustné.
- Commit: 8aee328. Overené testing agentom (7/7 scenárov). yarn.lock commitnutý (75a0aed) pre EAS build.

- 2026-06 (rebrand to "Pocket"): Loaded user's existing repo (pmy412147-sketch/PokeValut) into /app. Reconstructed lost .env files (backend MONGO_URL/DB_NAME=pokevault/EMERGENT_LLM_KEY/EMAIL_FROM_NAME=Pocket; frontend EXPO_PUBLIC_BACKEND_URL + packager proxy/hostname) and reinstalled apscheduler/imagehash/tzlocal.
  - Renamed app PokeVault → Pocket everywhere (app.json name, FastAPI title, email templates, legal pages, i18n pdf_footer, profile footer, ErrorBoundary, permission strings). Bundle id / slug unchanged.
  - New brand assets from user: square "P + Pokéball" app icon (pocket-mark.png / pocket-logo-a) and "Pocket" wordmark (pocket-wordmark.png). Regenerated icon.png, adaptive-icon.png (bg #111C2E), splash-image.png (bg #111C2E), favicon, store icons. Logo.tsx now renders pocket-mark image.
  - Login screen: shows Pocket wordmark, headline "Collect. Value. Trade." with middle word amber; later reduced headline(24)/sub(13) sizes + tightened spacing so it fits one screen without scroll.
  - Test account review@pocket.app / ReviewPass123 (test_credentials.md).
- 2026-06 (keyboard + welcome redesign): Fixed keyboard covering TextInputs. Installed react-native-keyboard-controller@1.21.9, wrapped root _layout in KeyboardProvider. Chat screens (thread/[id], post/[id]) use library KeyboardAvoidingView behavior="translate-with-padding". Form screens (post/new, trade/new, listing/new, edit-profile, forgot-password) converted outer ScrollView+KeyboardAvoidingView → library KeyboardAwareScrollView (bottomOffset=24). NOTE: native keyboard overlap only testable on real device, not web.
  - welcome-language screen redesigned: square Pocket logo on top (pocket-mark.png), greeting per-language with new name ("Welcome to Pocket!"/"Vitaj v Pocket!"/"Vítej v Pocket!"), real flag PNGs (gb/sk/cz via flagcdn, bundled in assets/images/flags) in each language row (replaced broken emoji flags). No flag above greeting per user request.
  - Verified by testing_agent iter 25 + 26 (frontend): all screens render, inputs typeable, submit works, welcome screen correct, no red-screen.


## Update — 2026-10-12 (re-setup + BYOK keys)
- Repo already = github pmy412147-sketch/PokeValut @18ac637. Recreated lost .env files, reinstalled backend deps, seeded review@pokevault.app / ReviewPass123. Inventory test (iter 27): all endpoints + screens OK.
- AI scan/grade now uses user's own Gemini key (GEMINI_API_KEY in backend/.env, falls back to EMERGENT_LLM_KEY), model gemini-3-flash-preview.
- Emails (verification + password reset) sent via Emergent-managed email (EMERGENT_EMAIL_KEY, from_name Pocket) — works for all recipients, no domain needed. Resend BYOK code path kept but RESEND_API_KEY is empty.
- Pending from user: Google OAuth client IDs, Stripe keys, own Resend domain.
- 2026-10-12: Google OAuth configured — Web client 294075553208-9vcuglmt3tne0gdpsahao8nejvfs2cdg (backend GOOGLE_WEB_CLIENT_ID + frontend EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID), Android client 294075553208-t74vhepvs4d8tn77lo422u1ql9ubbfh8 (backend GOOGLE_ANDROID_CLIENT_ID). Generated new upload keystore (PKCS12, alias pocket) for user's own expo.dev build, SHA-1 0D:C4:AE:34:0D:AC:4D:A9:83:4D:23:AC:65:C3:84:EB:A6:4A:DA:52; temp download in frontend/public/<token>/ (gitignored) – delete after user confirms. Testing iter 28 pass.
- 2026-10-12: Atlas cluster pokeweb reachable (ping/write OK after IP allowlist). Fixed expo.dev build 'yarn install --frozen-lockfile' failure: committed yarn.lock was out of sync; working yarn.lock verified with frozen install; removed stray package-lock.json. User must Save to GitHub.
- 2026-10-12: Collection delete fixed (Alert.alert -> in-app confirm modal, works on web+native). Free plan = 30 scans TOTAL (scan_quota date='lifetime'), texts updated SK/EN/CS. Scan recognition verified (Charmander PGO 008/078) with user's Gemini key. Testing iter 30+31 pass. Note: 33 other Alert.alert usages remain (don't work on web).
- 2026-10-12: EAS frozen-lockfile build failure root cause: platform auto-commit skips frontend/yarn.lock. Fixed by manual local commit cbdab4c. If yarn.lock changes again (after installing packages), it must be committed manually. Testing iter 32 pass.
- 2026-10-12: Home quick tiles labels (Zapečatené/Hromadne) overflowing fixed: numberOfLines=1 + adjustsFontSizeToFit, letterSpacing 0, padding.
- 2026-10-12: iOS linked to existing App Store Connect app 'Pocket Collector' (team S62R54Q9F3): ios.bundleIdentifier=com.emergent.pokemoncardtracker.pocket, version 1.0.2, ios.buildNumber 103, ITSAppUsesNonExemptEncryption=false. Android package unchanged (b3hhf2).
- 2026-12-11: Box scanner (POST /api/scan/box + app/box-scan.tsx): Gemini identifies set from box/pack photo → top 12 priced cards + sealed catalog value; cached by phash ("box:" prefix). Scan quota chip (X/30) on Scan tab + box screen; smart UpgradeSheet nudge at 10/5/3/1 remaining (once per threshold, max 1/24h) and at limit (src/components/ScanQuota.tsx). Scans refunded on cache hit / no match / AI failure (_refund_scan). Testing iter 35 pass.
- TODO P0 for store: Premium currently Stripe → must move to RevenueCat (App Store/Google Play IAP) or Apple rejects (3.1.1). iOS Google client ID missing.
- 2026-12-11: RevenueCat in-app subscriptions (pro entitlement, monthly $9.99 / annual $79.99) replace Stripe in app/premium.tsx; src/lib/revenuecat.tsx + RevenueCatIdentity (logIn with user_id). Backend no longer enforces scan/export limits (client-side gating via isSubscribed per RevenueCat rules); counts still tracked. yarn.lock committed manually.
- 2026-12-11: Fixed RevenueCat identityReady (use Purchases.isAnonymous instead of originalAppUserId) and cache update after purchase/restore. Testing iter 36 (purchase flow OK with patch). Pending: formal store readiness review, Stripe leftovers in backend, bulk-scan sheet, legal link tap size.
- 2026-12-11: Prices updated in RevenueCat: $rc_monthly €4.99, $rc_annual €39.99 (-33%).
- Store readiness review (source-based) BLOCKERS: no in-app account deletion (Apple 5.1.1(v), Play account deletion), Google login without Sign in with Apple (Apple 4.8), UGC (feed/posts/messages/trades) lacks report/block/moderation (Apple 1.2). WARNINGS: no Privacy/Terms/support links in Profile, joke login_terms text, READ_EXTERNAL_STORAGE permission unneeded, 29 Alert.alert (web only), privacy manifest manual check, Stripe leftovers.
- 2026-12-11: Store readiness fixes: DELETE /api/auth/account, POST /api/auth/apple (APPLE_AUDIENCES), /api/reports (emails SUPPORT_EMAIL), block/unblock + filtering (posts, comments, feed, threads, messages, marketplace listings), Profile help/legal/support rows + delete account modal, login terms links, ModerationMenu on post/comment/user/thread/listing, app.json usesAppleSignIn + plugin, removed READ_EXTERNAL_STORAGE, camera recordAudioAndroid false. Testing iter 37 pass.
- Android blockedPermissions: RECORD_AUDIO, READ/WRITE_EXTERNAL_STORAGE; marketplace /api/listings filters blocked sellers (client sends token).
- 2026-12-11: Moderation dashboard app/admin-reports.tsx (ADMIN_EMAILS server-side require_admin; GET /api/admin/me, /api/admin/reports, POST /api/admin/reports/{id}/resolve remove|ban|dismiss; banned users 403 + hidden). Blocked users screen app/blocked.tsx. Blocking finished: post detail 404, user profile 404, user listings empty for blocked; nav fallback to home.
- 2026-12-11: Banned users blocked at every session issue (_issue_session, google, apple) → 403. Post/listing detail show 'content unavailable' + back instead of infinite spinner. Testing iter 38 pass (12/13 → fixed).
- 2026-12-11: Banned users hidden everywhere (_blocked_ids includes banned ids globally; user search excludes banned). Testing iter 39 pass.
