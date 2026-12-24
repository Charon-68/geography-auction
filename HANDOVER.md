# Meridian — Engineering Handover (`HANDOVER.md`)

> Since 2026-12-25 the site is called **Huhdle** and lives at https://huhdle.onrender.com, and its auction game is called **Auctionle**. This snapshot keeps the old names.

> Snapshot from 2026-12-22. For current commands, status and rules see `CLAUDE.md` and `STATUS.md`.

**Prepared for:** Ongoing development in Claude Code / Cowork  
**Date:** 2026-12-22  
**Live Production URL (Render Free):** `https://meridian-auction.onrender.com/`  
**Repository:** `https://github.com/Charon-68/geography-auction`  
**AI Studio Preview (Dev):** `https://ais-dev-dzbsppnssc34omxt225mye-29614356727.asia-east1.run.app`  
**AI Studio Preview (Shared):** `https://ais-pre-dzbsppnssc34omxt225mye-29614356727.asia-east1.run.app`

> **Hard Constraint — Strict Zero-Cost Infrastructure**  
> Meridian **must** run on a zero-cost (₹0 / $0) infrastructure budget:
> - **Firebase Spark free plan only** — never enable billing, never upgrade to Blaze, never activate paid trials, never add Cloud Functions, Blaze-only TTL auto-delete, PITR, or scheduled backups.
> - **Render Free Web Service** — no persistent paid disks (`LEDGER_FILE_PATH` was intentionally removed).
> - **Zero paid third-party APIs** — photography uses Wikipedia's free public REST API, audio uses native Web Audio API / Web Speech API, daily challenges & bots are deterministic rule-based algorithms.
> - **Preview Environment Rule:** `FIREBASE_SERVICE_ACCOUNT_JSON` and `FIRESTORE_DATABASE_ID` are **strictly optional** in local dev and AI Studio preview. Private service account credentials live **exclusively on Render** (never committed, never placed in AI Studio). Preview uses the standard `(default)` database default and graceful `MemoryMatchLedger` fallback.

---

## 1. Executive Summary & Current Status

Meridian is a real-time multiplayer (and local Pass & Play) IPL-style geography auction game wrapped in a vintage cartographic atlas aesthetic (with a handcrafted nocturnal dark mode). Players bid under a 10-second shot clock on sealed world cities (**778**) or sovereign countries (**197**), each scored privately across 10 hidden factors (500 pts max), then reveal portfolios dramatically with fair-value verdicts and Recharts analytics.

### Status Snapshot

| Area | Status | Notes |
| --- | --- | --- |
| Core gameplay (Pass & Play + Online Rooms) | **Completed & Tested** | Setup, Bidding, 10s clock, instant quick-bids, Auto-Award, Reveal Ceremony, Results analytics |
| Light (Vintage Atlas) & Dark (Nocturnal Atlas) theme | **Completed & Tested** | Pre-paint bootstrap in `index.html`, semantic CSS vars in `src/index.css`, SVG map + Recharts support |
| Zoomable Natural Earth SVG map & expedition routes | **Completed & Tested** | `d3-geo` + `topojson-client` + `world-atlas`, pan/zoom/pinch, route trails |
| Procedural Web Audio & Web Speech auctioneer | **Completed & Tested** | `src/utils/sound.ts` + server-synced sound cues in online rooms |
| Render Blueprint deployment config | **Completed** | `render.yaml` configured (Node 22, free tier, Singapore, `/api/health`) |
| v2 HMAC-SHA256 receipt signing & security audit | **Completed & Tested** | Seat ownership binding, 15-min expiry, nonce + receiptId replay protection, anti-proto-pollution |
| Migration to standalone standard Firebase Spark + `firebase-admin` | **Code Completed & Tested** | Atomic 4-doc transactions, 60s leaderboard cache, client `VITE_FIREBASE_*` migration, rules & indexes ready |
| AI Studio preview graceful fallback (no service account) | **Completed & Tested** | `server/firebaseAdmin.ts` boots in `persistence: "memory"`; client boots cleanly in guest mode |
| Standalone Firebase Console provisioning & Render env vars | **Pending (Manual)** | Requires user's personal Google/Firebase/Render console access (see Section 12) |
| Daily Challenge & Rule-Based Bots UI | **Unfinished** | Pure engine exists in `src/engine/daily.ts` + `/dailyEntries` rules exist, not wired to UI yet |

---

## 2. Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                        Browser (React 19 + Vite 8)                      │
│  - Pass & Play: runs 100% locally via src/engine/auction.ts             │
│  - Online Mode: HTTP POST (/api/rooms/*) + SSE (/api/rooms/:code/stream)│
│                 + state polling fallback (/api/rooms/:code/state)       │
│  - Optional Google Auth: Firebase Web SDK (VITE_FIREBASE_*)             │
│  - Personal local archive: Firestore /matches (verified=false)          │
│  - Public photos: Wikipedia REST API (sessionStorage cached)            │
└───────────────────┬─────────────────────────────────┬───────────────────┘
                    │ HTTPS / SSE (or WS /ws)         │ HTTPS (optional)
                    ▼                                 ▼
┌───────────────────────────────────────┐  ┌──────────────────────────────┐
│   Render Node 22 Server (server.ts)   │  │   Standard Firebase Spark    │
│  - Express 4 + ws (single process)    │  │  - Auth (Google sign-in)     │
│  - Authoritative room state (memory)  │  │  - Cloud Firestore (default) │
│  - 10s turn timer & reveal choreography│ │  - Strict firestore.rules    │
│  - Score masking until reveal/results │  │  - 4 composite indexes       │
│  - v2 HMAC-SHA256 receipt minting     │  │                              │
│  - Rate limiting (in-memory per IP)   │  │  Collections:                │
│  - Serves built SPA from dist/        │  │  - /leaderboard  (admin R/W) │
│                                       │  │  - /verifiedMatches (admin W)│
│  server/firebaseAdmin.ts              │  │  - /usedReceipts (admin only)│
│  - firebase-admin (if SA JSON set) ───┼─►│  - /usedNonces   (admin only)│
│  - Atomic 4-doc tx on match submit    │  │  - /users        (owner R/W) │
│  - 60s per-mode leaderboard cache     │  │  - /matches      (local only)│
│  - MemoryMatchLedger fallback (dev)   │  │  - /dailyEntries (unverified)│
└───────────────────────────────────────┘  └──────────────────────────────┘
```

### Key Architectural Decisions
1. **Live gameplay is completely decoupled from Firebase.** Room state, bidding, 10-second timers, score masking, and reveal choreography live purely in Render Node.js memory (`server.ts`). Even if Firestore quotas hit 100% or Firebase is unreachable, live games and guest play continue uninterrupted.
2. **Authoritative score verification lives on Render, not clients.** Clients never write to `/leaderboard` or `/verifiedMatches`. Clients submit a server-signed v2 receipt to `POST /api/matches/submit`, where `server.ts` verifies the Firebase ID token, HMAC signature, expiry, seat ownership (`seatOwners`), and delegates atomic persistence to `FirestoreAdminLedger`.
3. **Zero-cost persistence via `firebase-admin` on a standard Spark project.** AI Studio's Starter Tier project (`curious-plateau-f4cnq`) did not allow IAM / service account keys. Migrating to a standalone user-owned Spark project unlocks `firebase-admin` at $0 within Spark limits (1 GiB storage, 50k reads/day, 20k writes/day, 20k deletes/day, 10 GiB/mo egress).
4. **Minimal Firestore read/write budget.** Public leaderboard queries are cached for 60s per mode (`all` / `cities` / `countries`) in server memory and invalidated on write. Client `cloudSync.ts` also caches leaderboard (60s) and profile (2m) in `localStorage`. Match submissions avoid a redundant pre-read by performing all checks inside the single atomic Firestore transaction.
5. **Transport choice:** `useMultiplayerRoom.ts` uses **HTTP POST + Server-Sent Events (SSE) + revision-based polling fallback** (`/api/rooms/:code/state?since=<rev>`) because SSE survives corporate proxies and Render cold starts reliably. `server.ts` *also* keeps a `/ws` `WebSocketServer` mounted for compatibility.
6. **Production asset copying:** `vite.config.ts` includes a `copy-unbundled-src-assets` plugin that copies `src/assets/` into `dist/src/assets/` so root-relative image URLs (`/src/assets/images/...`) work in production builds. Do not remove it unless all image imports are converted to ES module imports.

---

## 3. Tech Stack

| Layer | Technology | Version (from `package.json`) |
| --- | --- | --- |
| Frontend UI | React + TypeScript | `react` `^19.0.1`, `typescript` `^7.0.2` |
| Bundler / Dev | Vite + `@vitejs/plugin-react` | `vite` `^8.3.0` |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) | `tailwindcss` `^4.3.3` |
| Animation | Framer Motion | `framer-motion` `^15.0.3` |
| Icons & Flags | Lucide React, flag SVGs in `src/assets/flags` | `^0.546.0` |
| Cartography | `d3-geo`, `topojson-client`, `world-atlas` | `^3.1.2`, `^3.1.0`, `^2.0.2` |
| Charts | Recharts | `^3.11.3` |
| Backend Server | Express 4 + `ws` (ESM bundled via `esbuild`) | `express` `^4.21.2`, `ws` `^8.23.4`, `tsx` `^4.21.0` |
| Cloud / Auth / DB | Firebase Web SDK + Firebase Admin SDK | `firebase` `^13.5.1`, `firebase-admin` `^14.7.0` |
| Security Rules Lint | ESLint + `@firebase/eslint-plugin-security-rules` | `eslint` `^10.17.0`, plugin `^0.0.2` |
| Runtime | Node.js | `>=20.0.0` (Render pinned to `NODE_VERSION=22`) |
| Package Lock | Bun (`bun.lock`) + npm (`npm install` on Render) | — |

> **Note on unused dependencies:** `three`, `@types/three`, and `@google/genai` are currently installed in `package.json` but **not imported anywhere** in `src/`, `server/`, or `server.ts`. Safe to audit and prune if desired (see Technical Debt).

---

## 4. Directory Structure

Total source footprint: **~13,308 lines** across `src/`, `server.ts`, and `server/firebaseAdmin.ts` (excluding data tuples).

```text
/
├── HANDOVER.md                    # This document
├── README.md                      # Public GitHub showcase README
├── security_spec.md               # Threat model & trust-boundary spec
├── render.yaml                    # Render Blueprint (free tier, Node 22, Singapore)
├── firebase.json                  # Firebase CLI config (rules + indexes)
├── firestore.rules                # Hardened Spark Firestore security rules
├── firestore.indexes.json         # 4 composite indexes (leaderboard, verifiedMatches, matches)
├── firebase-blueprint.json        # Entity & path schema documentation
├── firebase-applet-config.json    # LEGACY Starter Tier config (unreferenced; do NOT delete old project)
├── eslint.config.js               # Flat config for Firestore security rules linting
├── .env.example                   # Safe env var template (zero secrets)
├── .gitignore                     # Ignores .env*, dist/, *serviceAccount*.json, *-firebase-adminsdk-*.json
├── metadata.json                  # AI Studio app metadata (legacy description text)
├── index.html                     # Entry HTML, Google Fonts, pre-paint dark mode bootstrap
├── package.json                   # Scripts & dependencies
├── tsconfig.json                  # TS config (ES2022, bundler resolution, noEmit)
├── vite.config.ts                 # Vite config + copy-unbundled-src-assets plugin
├── server.ts                      # Express + SSE/WS authoritative multiplayer & API server (~2,538 LOC)
├── server/
│   └── firebaseAdmin.ts           # firebase-admin init, token verifier, FirestoreAdminLedger & MemoryMatchLedger (~613 LOC)
└── src/
    ├── main.tsx                   # React root mount
    ├── vite-env.d.ts              # Typed VITE_FIREBASE_* ImportMetaEnv
    ├── index.css                  # Tailwind v4 @theme + Light/Dark CSS custom properties + tactile button styles
    ├── App.tsx                    # Top-level mode routing, local/online state bridge, theme & auto-sync (~1,003 LOC)
    ├── assets/images/             # 4 generated editorial illustrations (.jpg)
    ├── contexts/
    │   └── AuthContext.tsx        # Optional Firebase Google Auth context + guest fallback (~176 LOC)
    ├── lib/
    │   └── firebase.ts            # Env-driven Firebase Web SDK init (nullable db/auth when unconfigured) (~146 LOC)
    ├── services/
    │   └── cloudSync.ts           # Local match save, server verified submit, leaderboard/history fetches + caches (~568 LOC)
    ├── hooks/
    │   └── useMultiplayerRoom.ts  # Room create/join/rejoin/action/bind-auth + SSE + polling fallback (~599 LOC)
    ├── engine/
    │   ├── auction.ts             # Deck balancing, validation, turn rotation, auto-award, fair-value analytics (~377 LOC)
    │   └── daily.ts               # Deterministic UTC daily challenge + rule-based AI bot (NOT wired to UI yet) (~118 LOC)
    ├── data/
    │   ├── cities.ts              # Aggregates citiesPart1 + citiesPart2 (778 cities)
    │   ├── citiesPart1.ts         # City tuple data (part 1)
    │   ├── citiesPart2.ts         # City tuple data (part 2)
    │   ├── countries.ts           # 197 sovereign countries tuple data
    │   ├── countryCodes.ts        # Country name -> ISO 2-letter mapping
    │   └── isoNumeric.ts          # ISO numeric <-> alpha mapping for world-atlas TopoJSON
    ├── types/
    │   ├── game.ts                # Core game types, 10 FACTORS, constants, analytics types
    │   └── multiplayer.ts         # RoomSnapshot, ClientMessage, ServerMessage, SignedMatchReceipt (v2), maskCityForClient
    ├── utils/
    │   ├── sound.ts               # Procedural Web Audio synthesizer + Web Speech auctioneer (~531 LOC)
    │   ├── locationPhoto.ts       # Wikipedia REST API photo fetcher + sessionStorage cache (~155 LOC)
    │   └── history.ts             # LocalStorage match history (max 12 records) (~45 LOC)
    └── components/
        ├── TopBar.tsx             # Header nav, theme toggle, voice/sound toggles, rules & cloud modal triggers
        ├── MeridianLogo.tsx       # Compass/atlas wordmark component
        ├── AtlasControls.tsx      # AtlasButton & AtlasSegmented reusable tactile controls
        ├── SetupView.tsx          # Mode/deck/budget/lots config + Pass & Play vs Online launch hub (~428 LOC)
        ├── OnlineLobby.tsx        # Create/join room code, live presence, host kick/settings/start (~508 LOC)
        ├── AuctionStage.tsx       # Bidding desk, 10s clock, instant quick-bids, postcard, map, portfolios (~1,387 LOC)
        ├── WorldAtlasMap.tsx      # Zoomable/pannable Natural Earth SVG map + highlight & route trails (~745 LOC)
        ├── LocationPostcard.tsx   # Vintage postcard photo print frame + fallback cartographic plate
        ├── CountryFlag.tsx        # Real flags in their real shapes (src/assets/flags)
        ├── RevealCeremony.tsx     # Synchronized score unsealing, live rank deltas, fair-value stamps (~950 LOC)
        ├── ResultsView.tsx        # Standings, awards, MVP postcard, Recharts suite, history ledger (~1,081 LOC)
        ├── CloudModal.tsx         # Google Auth card, verified online leaderboard, verified & local match tabs (~511 LOC)
        └── RulesModal.tsx         # Interactive rules & 10-factor guide
```

---

## 5. Game Mechanics & Data

### Datasets (Verified Exact Counts)
- **Cities deck (`src/data/cities.ts`)**: **778** world cities
  - Tiers: `high`: **199**, `medium`: **341**, `low`: **238**
- **Countries deck (`src/data/countries.ts`)**: **197** sovereign countries
  - Tiers: `high`: **50**, `medium`: **87**, `low`: **60**

### Scoring System
Each city/country holds a hidden tuple of **10 factors** (max 50 pts each, **500 pts total**):
1. Economy and wealth (`economy`)
2. Infrastructure and transport (`infrastructure`)
3. Beauty and architecture (`beauty`)
4. Quality of life (`qol`)
5. Safety and stability (`safety`)
6. Culture and heritage (`culture`)
7. Technology and innovation (`tech`)
8. Tourism and entertainment (`tourism`)
9. Global influence (`influence`)
10. Climate and environment (`climate`)

During active online play, `maskCityForClient()` zeroes out `scores`, `total`, and sets `tier: 'medium'` on the server before broadcasting snapshots so inspecting network traffic cannot reveal hidden scores. In `AUTO_AWARD`, even city names are masked as `"Sealed"` until flipped. Scores are only exposed during `REVEAL_CEREMONY` (as each item is revealed) and `RESULTS`.

### Core Constants (`src/types/game.ts`)
- `STARTING_BUDGET = 1000` (configurable, server clamps `max(50, citiesPerPlayer*10)` to `50000`)
- `CITIES_PER_PLAYER = 6` (configurable `2..12`)
- `MIN_BID = 10`, `MIN_INCREMENT = 10`
- Online players: `MIN_PLAYERS = 2`, `MAX_PLAYERS = 8`
- Turn shot clock: `TURN_DURATION_MS = 10_000` (auto-passes at 0s)
- Receipt TTL: `RECEIPT_TTL_MS = 15 * 60_000` (15 minutes)
- Room TTLs: `HOST_FAILOVER_MS = 18_000`, `EMPTY_ROOM_TTL_MS = 15 min`, `MAX_ROOM_IDLE_MS = 3 hr`

### State Machine (`GamePhase`)
`SETUP` → `REVEALING` → `BIDDING` → (`SOLD_BANNER` | `UNSOLD_BANNER`) → (`AUTO_AWARD` when 1 eligible player remains or nobody can afford `MIN_BID`) → `REVEAL_CEREMONY` → `RESULTS`

### Key Gameplay Rules
- **Instant quick-bids**: Clicking preset raise buttons (or keys `1`–`4`) places the bid immediately with no second confirmation click.
- **Undo policy**: Allowed in Pass & Play (`Z` key); **strictly disabled online** (`auction:undo` returns `UNDO_DISABLED`).
- **Auto-pass on unpayable raise**: After a bid, the server skips & auto-passes any player whose balance `< currentBid + MIN_INCREMENT`.
- **Fair Market Value (`computeGameAnalytics`)**: Calibrates `fairValue` proportionally to actual game spend above `max(80, poolMinScore - 55)`, stamping steals (`valueGap > 0`) vs overpays (`valueGap < 0`).
- **Tie-breaking**: Standings sort by `totalScore DESC`, then `totalSpent ASC`, then `name ASC`.

### Keyboard Shortcuts
`1`–`4` (instant quick-bid), `B`/`Enter` (submit custom bid / advance), `P` (pass), `Z` (undo — Pass & Play only), `Space` (reveal next / open standings).

---

## 6. Design System

**Aesthetic:** Tactile vintage printed cartographic atlas (Light) paired with a nocturnal maritime war-room (Dark) inspired by *Civilization VI*, *Lichess*, *GeoGuessr*, and *CARTO Dark Matter* (zero pure `#000000`, zero CSS invert filters).

- **Typography (`index.html` + `src/index.css`)**:
  - Display: `"Fraunces"` (variable `SOFT` / `WONK`)
  - Body/UI: `"DM Sans"`
  - Numeric/Scores: `"IBM Plex Mono"` with `tabular-nums`
- **Theme Switching**: Class-based Tailwind v4 dark variant (`@custom-variant dark (&:where(.dark, .dark *));`) backed by semantic `--atlas-*` CSS custom properties in `src/index.css`. Pre-paint inline `<script>` in `index.html` reads `localStorage.getItem('meridian_theme')` to prevent flash of unstyled theme.
- **Key Palette Tokens**:

| Token | Light (Vintage Atlas) | Dark (Nocturnal Atlas) |
| --- | --- | --- |
| `--atlas-canvas` | `#F2E9D5` | `#0E141B` |
| `--atlas-plate` | `#FAF4E6` | `#161F29` |
| `--atlas-paper` | `#FCF8EE` | `#1C2733` |
| `--atlas-ocean` | `#C7DCE2` | `#0D1926` |
| `--atlas-ink` | `#1F2922` | `#EAE3D2` |
| `--atlas-forest` | `#2E5A3E` | `#3E7C58` |
| `--atlas-ocean-btn` | `#1E4D6B` | `#2B6E96` |
| `--atlas-mustard-btn` | `#D9A438` | `#D9A744` |
| `--atlas-terracotta-btn` | `#B84A35` | `#C95B44` |

- **Tactile Surface Classes**: `.atlas-plate`, `.atlas-plate-soft`, `.atlas-paper-sheet`, `.atlas-postcard-frame`, `.atlas-btn` (+ `-forest`/`-ocean`/`-mustard`/`-terracotta`/`-paper`/`-ghost`), `.atlas-stamp`, `.paper-grain-overlay`, `.atlas-ocean-lines`, and reduced-motion media query support.

---

## 7. Backend API & Storage Keys

### Express Endpoints (`server.ts`)
| Method & Path | Rate Limit | Auth | Purpose |
| --- | --- | --- | --- |
| `GET /api/health` | — | None | `{ ok, rooms, uptimeSec, persistence: "firestore" \| "memory" }` |
| `POST /api/rooms/create` | 60/s | Optional `X-Firebase-Id-Token` | Creates room, returns `{ roomCode, playerId, sessionToken, snapshot }` |
| `POST /api/rooms/join` | 60/s | Optional `X-Firebase-Id-Token` | Joins LOBBY room; blocks duplicate UID in same room |
| `POST /api/rooms/rejoin` | 60/s | `playerId` + `sessionToken` | Restores seat after refresh/disconnect |
| `POST /api/rooms/action` | 60/s | `Bearer <sessionToken>` | Executes any `ClientMessage` command on room |
| `GET /api/rooms/:code/state` | 60/s | `Bearer <sessionToken>` + `X-Player-Id` | Revision-checked polling fallback (`?since=<rev>`) |
| `GET /api/rooms/:code/stream` | 60/s | `Bearer <sessionToken>` + `X-Player-Id` | SSE stream pushing `room:state` snapshots + 15s keepalive |
| `POST /api/rooms/bind-auth` | 60/s | Room Bearer + `X-Firebase-Id-Token` | Binds Google UID to seat **strictly prior to `RESULTS`** |
| `POST /api/receipts/verify` | 20/s | Optional token | Validates v2 receipt HMAC, expiry, optional ownership & replay status |
| `POST /api/matches/submit` | 20/s | **Required** `Bearer <firebaseIdToken>` | Verifies receipt & writes atomically to ledger (`409` replay, `503` outage) |
| `GET /api/leaderboard` | 30/s | None (`Cache-Control: max-age=15`) | Server-verified entries (`?mode=all\|cities\|countries&limit=1..50`) |
| `GET /api/matches/mine` | 20/s | **Required** `Bearer <firebaseIdToken>` | Owner-scoped server-verified match records |
| `WS /ws` | 30 msg/s | Room messages | Optional WebSocket endpoint (client currently uses HTTP+SSE) |

### Browser Storage Keys
- `localStorage['meridian_theme']` — `'light' | 'dark'`
- `localStorage['meridian_match_history_v1']` — Local Pass & Play history (max 12)
- `localStorage['meridian_verified_lb_v2_<mode>']` — 60s verified leaderboard cache
- `localStorage['meridian_profile_cache_v1_<uid>']` — 2m user profile cache
- `sessionStorage['meridian_online_session_v1']` — Active online room rejoin credentials
- `sessionStorage['meridian_photo_v1:<kind>:<name>|<country>']` — Wikipedia photo cache

---

## 8. Firebase Migration State

### Background
The app originally used AI Studio's Starter Tier Firebase project (`curious-plateau-f4cnq`, database `ai-studio-citycapital-2375b0ec-2cde-4adc-8d87-7b08bba7fda0`). Because Starter Tier projects do not grant IAM or service account key management, `firebase-admin` could not persist verified matches from Render.

### What Was Migrated (Completed & Verified)
- Installed `firebase-admin` (`^14.7.0`).
- Created `server/firebaseAdmin.ts` with `createFirebaseServerRuntime()`, `FirestoreAdminLedger`, `MemoryMatchLedger`, and `ReplayDetectedError`.
- Rewired `server.ts` to remove `firebase-applet-config.json` loading, inline cert verifier, and `LEDGER_FILE_PATH` disk persistence.
- Rewrote `src/lib/firebase.ts` (+ `src/vite-env.d.ts`) to read strictly from `VITE_FIREBASE_*` env vars with nullable `db`/`auth` and clean guest fallback.
- Updated `AuthContext.tsx`, `cloudSync.ts`, and `CloudModal.tsx` to handle unconfigured preview environments cleanly and replaced the quota upgrade link with the standard Firestore usage console URL (`FIREBASE_USAGE_URL`).
- Updated `firestore.rules` (closed `/usedReceipts` and `/usedNonces`), created `firestore.indexes.json` (4 composite indexes), created `firebase.json`, updated `firebase-blueprint.json`, `render.yaml`, `.env.example`, `.gitignore`, and `security_spec.md`.
- Left `curious-plateau-f4cnq` and `firebase-applet-config.json` **untouched on disk** (never deleted, never redeployed). Do **not** run `DeployRules` against `curious-plateau-f4cnq`.

---

## 9. Environment Variables

| Variable | Scope | AI Studio Preview / Local | Render Production | Notes |
| --- | --- | --- | --- | --- |
| `RECEIPT_SECRET` | Backend | Optional (ephemeral random fallback) | **Required** (`generateValue: true` in `render.yaml`) | 32+ byte hex (`openssl rand -hex 32`) |
| `FIREBASE_PROJECT_ID` | Backend | Optional | **Required** | Standalone Spark project ID |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Backend | **Optional (omit in preview)** | **Required** (exclusive to Render) | Single-line JSON key; unescapes `\\n` in private key. Never commit! |
| `GOOGLE_APPLICATION_CREDENTIALS` | Backend | Optional | Not needed on Render | File-path alternative to `FIREBASE_SERVICE_ACCOUNT_JSON` for local testing |
| `FIRESTORE_DATABASE_ID` | Backend | **Optional** | **Optional** | Leave blank for standard `(default)` database |
| `MAX_ACTIVE_ROOMS` | Backend | Optional | Optional | Defaults to `500` (clamped `20..5000`) |
| `PORT` | Backend | Optional | Set by Render | Defaults to `3000` |
| `NODE_ENV` | Backend | `development` | `production` | Controls Vite middleware vs `dist/` static serving |
| `DISABLE_HMR` | Vite Dev | Managed by AI Studio | Not used | Set `'true'` to disable Vite file watcher/HMR |
| `VITE_FIREBASE_API_KEY` | Build-time Client | Optional | **Required** | From Firebase Console Web App config |
| `VITE_FIREBASE_AUTH_DOMAIN` | Build-time Client | Optional | **Required** | From Firebase Console Web App config |
| `VITE_FIREBASE_PROJECT_ID` | Build-time Client | Optional | **Required** | From Firebase Console Web App config |
| `VITE_FIREBASE_STORAGE_BUCKET` | Build-time Client | Optional | Recommended | From Firebase Console Web App config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Build-time Client | Optional | Recommended | From Firebase Console Web App config |
| `VITE_FIREBASE_APP_ID` | Build-time Client | Optional | **Required** | From Firebase Console Web App config |
| `VITE_FIREBASE_DATABASE_ID` | Build-time Client | Optional | Optional | Leave blank for `(default)` |

> **Remember:** Vite bakes `VITE_*` variables into the client bundle **at build time**. After changing any `VITE_FIREBASE_*` value on Render, trigger a rebuild/redeploy.

---

## 10. Security Model Summary

See `security_spec.md` for full threat table. Core guarantees:
1. **Strict `firestore.rules` (linted via `@firebase/eslint-plugin-security-rules`)**:
   - Default-deny catch-all at root.
   - `/leaderboard` & `/verifiedMatches`: **write-locked** (`create, update, delete: if false`). Admin SDK only.
   - `/usedReceipts` & `/usedNonces`: **completely closed** (`read, write: if false`). Admin SDK only.
   - `/users/{uid}`: owner-only, `list: if false`, zero-initialized on create, bounded `+1` increment updates, **non-deletable** (`delete: if false`).
   - `/matches/{id}`: owner-only personal **local** archive (`source == 'local'`, `verified == false`, empty receipt fields).
   - `/dailyEntries/{id}`: keyed `{dayKey}_{uid}`, locked to current UTC date (2h grace), `verified == false`, immutable.
2. **Authoritative v2 HMAC-SHA256 receipts (`server.ts`)**:
   - Minted **once** upon transitioning to `RESULTS`.
   - Canonical sorted JSON payload with `v: 2`, `receiptId` (`rcpt_` + 24 hex), 128-bit `nonce`, `seatOwners`, `playerScores`, `issuedAt`, 15-min `expiresAt`.
   - Verified with `crypto.timingSafeEqual`. Plain-object checks block `__proto__`, `constructor`, `prototype` injection.
3. **Atomic replay protection (`server/firebaseAdmin.ts`)**:
   - `db.runTransaction` reads `usedReceipts`, `usedNonces`, and `verifiedMatches` before creating all 4 documents. Duplicate `receiptId` or `nonce` fails atomically (`409 RECEIPT_REPLAYED`).
4. **UI integrity**:
   - Green verified `<ShieldCheck>` badge renders **only** when `serverVerified === true` from the backend (never from a bare client-side `receiptSig`).
5. **Secrets hygiene**:
   - `.gitignore` excludes `.env*`, `*serviceAccount*.json`, `*service-account*.json`, `firebase-sa*.json`, `*-firebase-adminsdk-*.json`.
   - Helmet-lite headers set (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`); `x-powered-by` disabled; JSON body limit `32kb`; WebSocket payload limit `16kb`; `trust proxy` set to `1`.

---

## 11. Commands (Local Dev, Testing, Build & Deploy)

```bash
# Install dependencies (either npm or bun)
npm install
# or: bun install

# Local full-stack dev server (Express + Vite middleware on http://localhost:3000)
npm run dev

# Type-check (TypeScript 7)
npm run lint          # runs: tsc --noEmit

# Lint Firestore security rules
npx eslint firestore.rules

# Dependency vulnerability audit
bun audit             # or: npm audit

# Production build (Vite SPA -> dist/, esbuild server -> dist/server.mjs, copies src/assets)
npm run build

# Run production build locally
npm start             # runs: node dist/server.mjs

# Clean build output
npm run clean

# Deploy Firestore rules & composite indexes to your standalone Spark project
firebase login
firebase use <YOUR_NEW_SPARK_PROJECT_ID>
firebase deploy --only firestore:rules,firestore:indexes
```

### Verified Test Results (Last Run: 2026-12-22)
- `npm run build` (`vite build` + `esbuild server.ts`): **Passed**
- `npm run lint` (`tsc --noEmit`): **Passed (0 errors)**
- `npx eslint firestore.rules`: **Passed (exit 0)**
- `bun audit`: **0 vulnerabilities (549 packages checked)**
- `FirestoreAdminLedger` + `MemoryMatchLedger` unit/integration tests (`npx tsx` with transaction-order simulator): **8/8 Passed**
  - Verified read-before-write transaction ordering, atomic 4-doc write, rollback on duplicate `receiptId` / `nonce`, 60s leaderboard cache hit & invalidation, mode filtering, owner-scoped history, and `MemoryMatchLedger` parity.
- Live HTTP security checks against `http://127.0.0.1:3000`: **11/11 Passed**
  - `/api/health` (`persistence: "memory"`), unauth submit `401`, forged JWT `401`, unauth `/api/matches/mine` `401`, `/api/leaderboard` `200`, legacy v1 receipt `400`, forged v2 signature `valid: false`, `__proto__` pollution `400`, guest room create `200`, `bind-auth` missing token `401`, room leave cleanup (`rooms: 0`).
- **Not yet tested against real cloud:** Live `firebase-admin` writes/reads against the new standalone Spark Firestore instance (blocked until manual setup in Section 12 is completed).

---

## 12. Remaining Manual Checklist (Deployment & Firebase Go-Live)

1. Go to `https://console.firebase.google.com/` → **Add project** → stay strictly on **Spark (free, no credit card)**.
2. **Build → Authentication → Sign-in method → Google → Enable** (set support email, Save). Under **Settings → Authorized domains**, add `meridian-auction.onrender.com`.
3. **Project settings → Your apps → Web (`</>`)** → register app → copy the 6 config values into `VITE_FIREBASE_*` on Render.
4. **Build → Firestore Database → Create database** → **Start in production mode**, keep database ID `(default)`, select region closest to Render (e.g., `asia-southeast1` for Singapore).
5. Deploy `firestore.rules` and `firestore.indexes.json` (paste into Console or run `firebase deploy --only firestore:rules,firestore:indexes`). Wait until all 4 composite indexes finish building (`Enabled`).
6. **Project settings → Service accounts → Generate new private key** → minify JSON to a single line → paste **only** into Render's `FIREBASE_SERVICE_ACCOUNT_JSON` env var. Delete local copy or store securely outside git.
7. Set all required variables from Section 9 in **Render Dashboard → `meridian-auction` → Environment**, push to GitHub, and confirm:
   - `curl https://meridian-auction.onrender.com/api/health` returns `"persistence":"firestore"`.
   - Finish a 2-player signed-in online match, verify leaderboard entry persists across a Render restart, and verify re-submitting the same receipt returns `409 RECEIPT_REPLAYED`.

---

## 13. Known Bugs, Technical Debt & Unfinished Work

### Known Gaps / Quirks
1. **No automated test suite committed in repo:** The 8 ledger tests and 11 HTTP security checks were run as inline `npx tsx -e` / `node -e` scripts; commit them into a `tests/` directory (e.g. using Node's built-in `node:test`) as a first cleanup task in Claude Code.
2. **Dual transport overhead:** `server.ts` maintains both SSE (`/api/rooms/:code/stream`) and WebSocket (`/ws`), while `useMultiplayerRoom.ts` uses HTTP+SSE exclusively. Confirm whether `/ws` is needed before modifying room logic.
3. **Single-instance in-memory rooms:** Live rooms and per-IP rate-limit buckets live in Render process memory. Restarting/deploying drops active rooms (expected on Render free tier). Do not horizontally scale to >1 instance without a shared pub/sub layer (out of scope on $0 budget).
4. **Unverified `countries` / `cities` metadata mismatches:** `metadata.json` says `"liquid-glass 3D ... 778 world cities or 195 sovereign countries"`, and `README.md` badge says `TypeScript-5.x`. Actual values are **778 cities**, **197 countries**, and **`typescript ^7.0.2`**.
5. **Cold-start UX:** Render free tier sleeps when idle; wake-up can take ~30–50 seconds. `useMultiplayerRoom.ts` handles slow wake-ups gracefully.
6. **Legacy file on disk:** `firebase-applet-config.json` remains at repo root unreferenced. Confirm with the project owner before ever deleting it.
7. **Large monolithic components:** `AuctionStage.tsx` (1,387 LOC), `ResultsView.tsx` (1,081 LOC), `App.tsx` (1,003 LOC), `RevealCeremony.tsx` (950 LOC), and `server.ts` (2,538 LOC) are good candidates for gradual decomposition (do not refactor unless needed).
8. **Unused dependencies:** `three`, `@types/three`, and `@google/genai` are in `package.json` without active imports. Verify before removing (`@google/genai` may be left over from the template).
9. **Wikipedia photo API reliability:** Client-side `fetchLocationPhoto()` hits Wikipedia directly; some cities with ambiguous names fall back to country photos or cartographic plates. No server proxy or offline image cache exists beyond `sessionStorage`.
10. **Non-CSPRNG deck shuffling:** `src/engine/auction.ts` uses `Math.random()` for lot shuffling (`server.ts` uses `crypto.randomInt` for room codes, seat shuffles, receipt IDs, and nonces). Upgrading deck shuffle in `server.ts` is optional hardening.
11. **`daily.ts` not wired:** `src/engine/daily.ts` implements `buildDailyChallenge(dayKey)` and `computeRuleBasedBotBid()` (`shark` / `bargain` / `wildcard`), and `firestore.rules` already guards `/dailyEntries/{dayKey}_{uid}`, but no Daily Challenge view or solo vs. bots mode exists in the UI yet.

---

## 14. Suggested Future Roadmap (Zero-Cost Compatible)

1. **Commit automated tests** (`node:test` + `tsx`): ledger transaction tests, receipt signing/expiry/ownership/replay tests, `auction.ts` edge-case tests, and `firestore.rules` emulator tests.
2. **Wire Daily Challenge & Solo vs. Bots mode** using the already-written `src/engine/daily.ts` (deterministic UTC seed, zero backend cost) and `/dailyEntries` rules.
3. **Verify live Spark Firestore integration** end-to-end (including testing `503` quota-exhausted fallback and confirming the 4 composite indexes cover all queries with zero `FAILED_PRECONDITION` errors).
4. **Cleanup & bundle diet:** Remove unused `three` / `@types/three` / `@google/genai` (after confirming), fix `README.md` TS badge & `metadata.json` country count (197), and optionally split `server.ts` into `server/rooms.ts`, `server/receipts.ts`, and `server/routes.ts`.
5. **Gameplay polish:**
   - Optional spectator mode in online rooms.
   - Post-match shareable scorecard card (client-side HTML Canvas PNG export — zero server cost).
   - Regional / themed decks (e.g., Europe Only, Capitals, Coastal Metros) derived from existing `region` field in `cities.ts`/`countries.ts`.
   - Player rivalry / head-to-head stats stored compactly in `/users/{uid}` or derived from `/verifiedMatches`.
6. **PWA offline support** for Pass & Play (manifest + service worker caching static assets and datasets; keep API calls network-only).
