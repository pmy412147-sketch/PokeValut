# PokeVault - Product Requirements

## Overview
PokeVault is a native mobile app (Expo React Native) for Pokémon TCG collectors. Users can scan any Pokémon card with their camera, get an AI-powered identification with real market prices, save cards to a personal collection, track portfolio value over time, and get notified when prices move.

## Core Features
- **AI Card Recognition** — Camera / gallery photo → Gemini 3 Flash vision → TCGdex catalog match. Returns card name, set, number, prices.
- **Bulk Scan** — Pick up to 12 photos from gallery, identify + match all in one shot, add matches to collection with a tap.
- **Real market prices** — Cardmarket (EUR) + TCGplayer (USD) prices via TCGdex API. Per-condition price estimates (NM / LP / MP / HP / DMG). Real product URLs when available (fallback to search).
- **My Collection** — Save cards with condition, quantity, purchase price. Live portfolio value, gain/loss %, per-card P&L.
- **Wishlist** — Save cards to track without owning.
- **Price History Chart** — 7/30-day sparkline per card + portfolio sparkline. Backed by a daily APScheduler cron job that snapshots every card in any user's collection or wishlist.
- **Price Alerts + Push** — Set threshold (default ±10%). Delivered via Emergent-managed push (SuprSend relay).
- **Google Auth** — Emergent-managed Google Sign-In, 7-day sessions.
- **Social feed / marketplace / trades / grading estimator** — Posts, likes, comments, follows, P2P listings, messaging, grade estimator, QR share, deals feed.
- **Achievements / Badges** — 18-badge catalog auto-tracked from collection, portfolio value, set completion, social & marketplace activity.
- **Exports** — CSV + PDF (via expo-print) for the whole collection.
- **i18n** — English, Slovak, Czech.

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
