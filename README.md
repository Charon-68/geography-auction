<div align="center">

<img src="docs/images/emblem.jpg" alt="Meridian Atlas Emblem" width="128" style="border-radius: 16px;" />

# M E R I D I A N

**Outbid your friends. Claim the globe. Unseal the hidden scores.**

*An IPL-style live geography auction game wrapped in a tactile vintage atlas — complete with a nocturnal dark mode, zoomable Natural Earth cartography, Web Audio gavel cues, and real-time online multiplayer rooms.*

<br />

### [Play Live on Render → https://meridian-auction.onrender.com/](https://meridian-auction.onrender.com/)

[![Play Live](https://img.shields.io/badge/Play_Live-Render-46E3B7?style=for-the-badge&logo=render&logoColor=0E141B)](https://meridian-auction.onrender.com/)
[![React 19](https://img.shields.io/badge/React-19-1E4D6B?style=for-the-badge&logo=react&logoColor=EAE3D2)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-2E5A3E?style=for-the-badge&logo=typescript&logoColor=EAE3D2)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8-C6922C?style=for-the-badge&logo=vite&logoColor=1F2922)](https://vite.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-B84A35?style=for-the-badge&logo=tailwindcss&logoColor=EAE3D2)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-Server-0E141B?style=for-the-badge&logo=express&logoColor=D9A744)](https://expressjs.com/)
[![Deploy to Render](https://img.shields.io/badge/Deploy-Render-2E3B4A?style=for-the-badge&logo=render&logoColor=46E3B7)](https://render.com/deploy?repo=https://github.com/Charon-68/geography-auction)

<br />

[**Play Live (Render)**](https://meridian-auction.onrender.com/) · [**Deploy**](https://render.com/deploy?repo=https://github.com/Charon-68/geography-auction) · [**Game Modes**](#-two-decks-two-ways-to-play) · [**Features**](#-whats-inside) · [**Controls**](#-keyboard-shortcuts) · [**Architecture**](#-architecture)

</div>

---

<p align="center">
  <img src="docs/images/auction-stage.jpg" alt="Meridian Auction Stage Artwork" width="100%" />
</p>

## Why Meridian?

Most trivia games reward whoever remembers the most capital cities. **Meridian** rewards *valuation, nerve, and auction psychology*.

Every lot goes on the block with its **500-point hidden score sealed**. Players take turns raising or passing under a brisk **10-second shot clock** while balancing their purse, counting remaining open roster slots, and reading the room. Once every portfolio is full (with suspenseful automatic free picks filling any leftovers), the **Reveal Ceremony** unseals each city or country one by one—complete with ascending score ticks, live rank deltas, fair-value verdicts, and a dramatic expedition route across the world map.

---

## Two Decks, Two Ways to Play

| | **World Cities Deck** | **Sovereign Countries Deck** |
| :--- | :--- | :--- |
| **Vibe** | Urban rivalries, skylines, culture & livability | Geopolitical heft, heritage, economy & global reach |
| **Scoring** | **10 hidden factors** × 50 pts = **500 pts max** | **10 hidden factors** × 50 pts = **500 pts max** |
| **Accent** | Forest & Terracotta | Ocean & Brass |

| | **Pass & Play** | **Online Multiplayer Rooms** |
| :--- | :--- | :--- |
| **Best For** | Couch game nights, TV casting, classrooms, or **playing alone against the computer** | Friends joining on their own phones or laptops |
| **Players** | Local shared screen (custom buy-in & lot counts) | **2–8 players** via shareable room code |
| **Undo Policy** | Available locally for accidental taps | **Disabled** (all bids & passes are final) |
| **Turn Clock** | 10-second auto-pass countdown | **Server-authoritative 10s clock** synced to all devices |
| **Reveal Sync** | Host drives pace, auto-voice & stepping | **Real-time SSE/WS sync** across every connected screen |

---

## What's Inside

### Cartographic Atlas UI & Nocturnal Dark Mode
Two handcrafted visual themes inspired by **Natural Earth**, **Civilization VI's war room**, **Lichess**, **GeoGuessr**, and **CARTO Dark Matter** — never harsh `#000000` black and never lazy CSS inversion filters.

| Token | Vintage Atlas (Light) | Nocturnal Atlas (Dark) | Role |
| :--- | :---: | :---: | :--- |
| **Canvas** | `#F2E9D5` | `#0E141B` | Warm parchment / deep maritime slate |
| **Plate** | `#FAF4E6` | `#161F29` | Primary cards & bidding desk |
| **Ocean** | `#C7DCE2` | `#0D1926` | World atlas sea bathymetry |
| **Primary Ink** | `#1F2922` | `#EAE3D2` | High-contrast archival typography |
| **Accent — Forest** | `#2E5A3E` | `#3E7C58` | Positive bids, steals & online presence |
| **Accent — Brass** | `#C6922C` | `#D9A744` | Active focus, spotlights & standout lots |
| **Accent — Terracotta** | `#B84A35` | `#C95B44` | Timer urgency, hammers & overpays |

*Zero-flash theme persistence via a pre-paint bootstrap script and instant CSS custom-property switching on the SVG world map.*

### Live Auction Mechanics
- **10-Second Shot Clock**: Every turn ticks down smoothly (forest → amber at `4s` → terracotta at `2s`). Hit `0s` and you automatically pass.
- **One-Tap Quick Bids**: Preset raise buttons above the custom bid box place your bid immediately—no redundant second confirmation click.
- **Real-Time Presence & Reconnect**: Online rooms track player connection dots, survive brief refreshes, and synchronize every lot, gavel, and reveal beat with server clock-offset correction.
- **Suspenseful Auto Free Picks**: When only one bidder needs remaining slots, leftover lots drop in with dramatic pacing before transitioning straight into the Reveal Ceremony.

### Play Alone, Offline, or Later
- **Computer players**: In Pass & Play, hand any seat but one to the computer. Three characters guess scores with a blurred eye, never see them, and bid or push in both games.
- **Nothing gets lost**: A refresh, a crash or a closed tab offers your match back where it stopped. A closed tab can also rejoin its online room.
- **Works offline**: After the first visit the app opens without a connection and can be installed. Pass & Play, the Daily and Mapple all play offline; rooms and leaderboards need the server.
- **Absent players do not stall a room**: Someone who has gone gets 3 seconds instead of 10, and an empty table waits for the first to return.

### Interactive World Map & Audio
- **Zoomable Natural Earth Map**: Pinch or two-finger trackpad scroll directly over the map block to zoom in/out, drag to pan, and use hover-revealed zoom/reset controls.
- **Live Expedition Routes**: During the Reveal Ceremony, a dashed route trail traces each player's portfolio across the globe.
- **Procedural Sound & Auctioneer Voice**: Synthesized Web Audio clicks, ascending count-up ratchets, stamp slams, gavel strikes, and victory fanfare—plus toggleable spoken auctioneer calls (automatically reciting countries and scores in Auto mode).

### Reveal Ceremony & Post-Game Analytics
- **Synchronized Spotlight**: Portfolios stay anchored on top while the active flag/postcard, world map, and reveal button stay locked to the exact same pick.
- **Fair-Value Verdicts**: Every reveal stamps whether you pulled off a **steal** (`+$`) or suffered an **overpay** (`-$`) compared to the pool's expected bid.
- **Full Analytics Suite**: Completed Territory Map, Standings Ledger, MVP Postcard, Awards (**Best Bargain**, **Worst Purchase**, **Highest Hammer**), Recharts **Portfolio Bar**, **10-Factor Radar**, and **Price vs. Score Scatter** plots, expandable Factor Breakdown table, Passed Lots, and **Past Champions** history.

---

<p align="center">
  <img src="docs/images/reveal-ceremony.jpg" alt="Meridian Reveal Ceremony Artwork" width="100%" />
</p>

## How to Play

1. **Choose a Mode** — Pick **Cities** or **Countries**, set the shared **Buy-In** and **Lots per Player**, and launch either **Pass & Play** or an **Online Room**.
2. **Bid Under the Clock** — On your turn, tap a quick-bid price button (or press `1–4`), type a custom amount, or **Pass** before the 10-second clock hits zero.
3. **Outlast the Table** — Winning a lot deducts the hammer price from your purse and lights up your territory on the world map.
4. **Unseal the Scores** — Once rosters fill, watch the **Reveal Ceremony** flip every sealed pick in round-by-round order with live rank deltas (`▲`/`▼`) and fair-value verdicts.
5. **Crown the Champion** — Explore the full 10-factor breakdown, trade banter over the boldest overpay, and hit **Shuffle Rematch**.

---

## Keyboard Shortcuts

| Key | Action | Context |
| :--- | :--- | :--- |
| `1` – `4` | Instant one-tap quick bid | Active bidding turn |
| `B` / `Enter` | Submit custom bid / advance | Bidding & Reveal |
| `P` | Pass on current lot | Active bidding turn |
| `Z` | Undo last action | Pass & Play only *(disabled online)* |
| `Space` | Reveal next pick / open standings | Reveal Ceremony |
| `Tab`, then `Enter` | Press the button you are on | Everywhere |

---

## Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/Charon-68/geography-auction.git
cd geography-auction

# 2. Install dependencies
npm install

# 3. Start the full-stack dev server (Express + Vite middleware on port 3000)
npm run dev
```

Open `http://localhost:3000` in two browser windows to test online multiplayer rooms right away.

Guest play needs no configuration. To enable Google sign-in and cloud records locally, copy `.env.example` to `.env` and fill it in.

### Checks

```bash
npm run lint   # types + Firestore rules lint
npm test       # build + end-to-end and browser tests on local Firebase emulators (needs Java 21+ and Chrome)
```

### Production Build & Start

```bash
npm run build
npm start
```

---

## One-Click Deploy on Render

This repository ships with a ready-to-use **`render.yaml`** Blueprint (Node 22, health checks on `/api/health`, graceful shutdown, and static asset caching).

1. Click **[Deploy to Render](https://render.com/deploy?repo=https://github.com/Charon-68/geography-auction)** — or create a new **Blueprint** service in Render pointed at this repo.
2. Render runs `npm install --include=dev && npm run build` and starts `node dist/server.mjs`.
3. For accounts and the leaderboard, set the `FIREBASE_*` and `VITE_FIREBASE_*` variables from `.env.example` in Render, then rebuild (Vite reads `VITE_*` at build time).
4. Share your live Render URL with friends—create a room, read out the code, and play!

Changes reach production through a pull request: GitHub Actions runs the checks, and once merged to `main` Render deploys after they pass. See [STATUS.md](STATUS.md) for current status and roadmap.

> **Note:** On Render's free tier, idle instances spin down briefly. Meridian detects slow wake-ups automatically and displays a friendly `"Waking server…"` indicator while the instance boots.

---

## Architecture

```text
geography-auction/
├── render.yaml                  # Render Blueprint deployment config
├── server.ts                    # Authoritative Express + room state + 10s turn clock server
├── server/firebaseAdmin.ts      # Token checks, verified match ledger & leaderboard
├── firestore.rules              # Firestore security rules (+ firestore.indexes.json)
├── tests/                       # End-to-end and security-rules tests
├── index.html                   # Pre-paint theme bootstrap & typography
└── src/
    ├── App.tsx                  # Mode routing, online/local bridge & theme controller
    ├── index.css                # Light & Nocturnal Atlas semantic CSS variables
    ├── data/                    # Cities & Countries decks + 10-factor ratings
    ├── engine/auction.ts        # Decks, bid checks, valuation & analytics
    ├── engine/turns.ts          # Every move of a match, shared by Pass & Play and the server
    ├── engine/bots.ts           # Computer players for Pass & Play
    ├── types/                   # Game & multiplayer snapshot contracts
    ├── utils/                   # Procedural Web Audio, speech synthesis & match history
    └── components/
        ├── SetupView.tsx        # Buy-in, deck size, roster & Pass & Play / Online hub
        ├── OnlineLobby.tsx      # Room creation, code join, live presence & host settings
        ├── AuctionStage.tsx     # Live lot desk, 10s clock, instant quick-bids & portfolios
        ├── WorldAtlasMap.tsx    # Zoomable Natural Earth SVG map + route trails
        ├── RevealCeremony.tsx   # Synchronized score unsealing & fair-value verdicts
        ├── ResultsView.tsx      # Theme-aware Recharts analytics & territory atlas
        └── TopBar.tsx           # Voice, sound, rules & Light/Dark atlas toggle
```

<div align="center">

<br />

<sub>Built with care for geography nerds, auction bluffers, and late-night map watchers.</sub>

</div>
