# PokeVault - Product Requirements

## Overview
PokeVault is a native mobile app (Expo React Native) for Pokémon TCG collectors. Users can scan any Pokémon card with their camera, get an AI-powered identification with real market prices, save cards to a personal collection, track portfolio value over time, and get notified when prices move.

## Core Features
- **Sealed Product Tracking** — Curated catalog of 14 booster boxes, ETBs, bundles and packs. Add to personal sealed collection, track MSRP → current market with gain%.
- **Set Shopping List** — For any set you don't complete, see missing cards sorted cheapest-first, with real Cardmarket/TCGplayer buy links and interior marketplace listings when available.
- **Card of the Day** — Daily deterministic pick from your collection, shown on Home with price + 30-day change.
- **Weekly Leaderboards** — Top collectors by portfolio value and top gainers over 7 days. Opt-out via profile.hide_from_leaderboard.
- **PSA Population Estimator** — Heuristic PSA/BGS grade distribution + predicted post-grade values by grade.
- **Listing Safety / Fake Detector** — Every marketplace listing gets a 0-100 risk score with named red-flag reasons (below-market, new seller, condition mismatch, no image).
- **Live AR-style Scan Overlay** — After capture, a floating HUD chip appears over the camera preview with card name + price + confidence.
- **Bulk Scan Mode in Camera** — Toggle bulk in scan tab, rapid-fire scans queue up, "Add N to collection" button finishes the session.
- **Core Features** — AI Card Recognition (Gemini 3 Flash), Bulk Scan (12 images), real market prices with real product URLs, per-condition pricing, portfolio value + P&L, price history charts, price alerts + Emergent push, Google Auth, social feed / marketplace / trades / grading / QR share / deals, Achievements (18-badge catalog), CSV + PDF exports, i18n (EN/SK/CZ).

## Screens
- `/login` — Sign-in with Google.
- `/(tabs)/home` — Portfolio dashboard: total value, gain/loss, 7-day sparkline, top movers.
- `/(tabs)/search` — Card catalog: text search + set filter chips, 2-col grid.
- `/(tabs)/scan` — Full-screen camera with targeting reticle, capture button, gallery picker fallback, result bottom-sheet.
- `/(tabs)/collection` — List of owned cards with per-item gain/loss, filter chips (All / Gainers / Losers), total portfolio value.
- `/(tabs)/profile` — User info, push toggle, wishlist / alerts entry points, logout.
- `/card/[id]` — Card detail: hero art with holo background, 5-way condition selector, price history chart, add-to-collection sticky CTA, wishlist heart, "notify me ±10%" alert button.
- `/wishlist` — Wishlist manager.
- `/alerts` — Price-alert manager.

## Design
- Dark theme, obsidian surfaces, amber-gold (#F59E0B) accent to evoke holo foil.
- System-serif display font, system sans for body.
- Blurred glass tab bar with elevated center FAB for scan.
- 5-tab bottom navigation (Home / Search / Scan / Collection / Profile).

## Data Sources
- **TCGdex REST v2** (`https://api.tcgdex.net/v2/en`) — free, includes cardmarket + tcgplayer pricing.
- **Emergent LLM key** — Gemini 3 Flash vision for card recognition.
- **Emergent Auth** — Google OAuth.
- **Emergent Push** — SuprSend relay for alert notifications.

## Storage
MongoDB collections:
- `users`, `user_sessions`
- `collection`, `wishlist`, `alerts`
- `price_history` (per card, per day)
- `push_devices`

## Environment
- `EXPO_PUBLIC_BACKEND_URL`, `MONGO_URL`, `DB_NAME`, `EMERGENT_LLM_KEY`, `EMERGENT_PUSH_KEY` (placeholder in preview, replaced at deploy).

## Build notes
- Push notifications require production build with `google-services.json` (Android) and APNs key (iOS). Preview via Expo Go **cannot** deliver push.
- All camera / library permissions declared in `app.json`.
