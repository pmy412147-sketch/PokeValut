# RevenueCat
- rc_project_id: proj102d1130 — https://app.revenuecat.com/projects/proj102d1130
- apple_app_id appee1916c273 (bundle com.emergent.pokemoncardtracker.pocket), play_app_id appbb5e54c5b5 (package com.emergent.pokemoncardtracker.b3hhf2)
- entitlement: pro; offering: default; packages $rc_monthly (prodb738eeec5f), $rc_annual (prod238b39a37c)
- Public keys in frontend/.env (EXPO_PUBLIC_REVENUECAT_*). Code: frontend/src/lib/revenuecat.tsx, wired in app/_layout.tsx; paywall app/premium.tsx.
- Gating client-side only (isSubscribed). Backend only counts scans/exports for display; no server premium enforcement. Stripe premium endpoints remain in backend but are unused by the app.
