# Meridian gameplay plan

> **For agentic workers:** run one phase per session with superpowers:executing-plans. Steps use checkboxes. Each phase ships on its own.

**Goal:** make matches faster, less predictable and worth returning to daily, without changing Classic rules or the atlas look.

**Architecture:** rules stay in pure functions in `src/engine/`, shared by client and server. The server stays authoritative. New modes are options; Classic stays the default.

**Stack:** the existing one. One small QR dependency is allowed (task 1.5).

## Global constraints
- Free only: Firebase Spark, Render Free. No paid services, AI calls or keep-alive pings (one always-on service uses about all of Render's 750 free hours a month).
- Classic scoring, 10-second turns, $10 minimum raise, existing screens and `src/index.css` tokens stay as they are.
- Each phase: branch, tests first, `npm run lint` and `npm test`, browser check in light and dark at phone and desktop width, then merge.
- Scores ship in the client bundle, so no feature may depend on players being unable to look them up.
- Each new interaction works by keyboard and respects `prefers-reduced-motion`.

## What the evidence says
Measured on this repo's data and engine with throwaway simulations. Bidders were simple bots, so treat win rates as directional. No human playtests yet.

| Claim in the AI Studio report | Result | Decision |
|---|---|---|
| The game is close to a wealth quiz | True. Economy alone explains 81% of a city's score and 88% of a country's | Fix in phase 2 |
| "2× Climate and Beauty" lenses fix it | False. Ranking barely moves (correlation 0.99); 17 of the top 20 cities stay | Score only three factors instead |
| Regional bonus: 3 in one region = +40 | Weak. A random six-city hand does this 49% of the time, and Europe is 31% of the deck | Reject |
| One private clue per lot | Depends on the factor. An Economy clue halves the uncertainty; a Climate clue barely helps | Use only the six weaker factors (phase 4) |
| Fair value swings between games | True. The lowest lot in a deck ranges from 136 to 233 and moves every value | Fix in phase 1 |
| Opening seat may be unfair | Not seen. The first opener wins 50%, 25% and 17% with 2, 4 and 6 players, which is fair | No change |
| No accounts, history or leaderboard | Outdated. Built; production still needs setup | Phase 0 |

**Missed by the report:** length. If every raise is $10, a four-player match takes about 455 turns (23 minutes at 3 seconds each) and eight players about 1,270. Bigger raises shorten this, but waiting is still the main cost, so phase 1 starts there.

## Chosen, deferred, rejected
**Chosen:** bid limits, $ per slot, stamps, QR invite, share receipt, score insight, fair-value fix (phase 1); Commissions, crown-jewel reveal order (2); Daily Meridian, practice against bots (3).
**Deferred until people have played phases 1 to 3:** sealed-envelope lots, Field Notes (4).
**Rejected:** regional bonuses (above); Right-to-Match and scout tokens (another rule to learn, and bid limits already keep late bidding alive); cash-based elimination (changes who wins Classic); text chat (needs moderation); ELO (too few players, and second accounts can farm it); spectator mode (no demand yet); splitting large files for its own sake (split only what a task touches).

---

## Phase 0: production works (owner, about 10 minutes)
- [x] Render → Environment: the six `VITE_FIREBASE_*` names must match `.env.example` exactly. The live bundle is byte-for-byte the one built without them, so sign-in is off. Then Manual Deploy → Clear build cache & deploy.
- [x] Firebase → Authentication → Settings → Authorized domains: add `meridian-auction.onrender.com`.
- [x] Run `firebase login`, then give Claude the project ID and approval to deploy rules and indexes. `/api/leaderboard` returns 503 until then (likely cause: missing indexes).
- [ ] Done when: two Google accounts finish a match and it appears on the leaderboard after a restart.

## Phase 1: faster, livelier matches

### 1.1 Bid limits (online)
A player sets "bid for me up to $X" at any time during a lot. $0 means "pass this lot". The server raises by the minimum on their turn until the limit, then passes.
**Files:** `server.ts`, `src/types/multiplayer.ts`, `src/hooks/useMultiplayerRoom.ts`, `src/components/AuctionStage.tsx`, `tests/online.test.ts`
**Produces:** `ClientMessage` `{ type: 'auction:setLimit'; limit: number | null }`; `RoomSnapshot.myLimit?: number | null`; `buildSnapshot(room, viewerId?)`; `performBidServer(room, bidderId, amount)`, extracted from the `auction:bid` case.
- [x] Failing tests: two limits of 100 and 60 end with the first player paying 70 (or 60 if they already held the bid at 60); limit 0 passes without waiting; one player's snapshot never contains another's limit; limits clear on the next lot; a limit above balance, negative, or not a multiple of 10 is rejected.
- [x] Store limits per room and lot. In `startTurnTimer`, when the active player has a limit, act after 700 ms so the bidding still reads as an auction. A manual bid or pass clears that player's limit.
- [x] Send `myLimit` on SSE, WebSocket and polling, so a refresh still shows an active limit.
- [x] UI: one field and a "Pass this lot" button in the bidding desk, usable while waiting.

### 1.2 Money per open slot
**Files:** `src/engine/auction.ts`, `src/components/AuctionStage.tsx`, new `tests/engine.test.ts`
**Produces:** `cashPerSlot(player: Player, targetCities: number): number | null` (null when full)
- [x] Test: $600 with 4 of 6 filled gives 300; a full portfolio gives null.
- [x] Show "$165/slot" muted under each purse, online and Pass & Play.

### 1.3 Steadier fair value
**Files:** `src/engine/auction.ts` (`computeGameAnalytics`), `tests/engine.test.ts`
- [x] Test: swapping the lowest-scoring lot for another low lot changes other lots' fair value by under 5%; fair values of paid lots sum to money spent (±1 per lot); free lots do not take a share.
- [x] Replace `max(80, poolMinScore - 55)` with `FAIR_VALUE_FLOOR = 125` (about today's median floor) and total the weights over paid lots only. Existing no-spend fallback stays.

### 1.4 Stamps (online)
Five one-tap reactions: Hot lot, Trap, Bluff, Steal, Overpay. No text.
**Files:** as 1.1
**Produces:** `STAMPS` const and `StampKind`; `{ type: 'room:stamp'; stamp: StampKind }`; `RoomSnapshot.stamp?: { seq: number; playerId: string; stamp: StampKind }`
- [x] Tests: other players receive a stamp; an unknown stamp is rejected; a second within 1.5 seconds is ignored; a stamp never resets the turn clock.
- [x] Show by the sender's name for 2 seconds. It fades without movement under reduced motion.

### 1.5 QR invite and share receipt
**Files:** `src/components/OnlineLobby.tsx`, `src/components/ResultsView.tsx`, new `src/utils/share.ts`, `tests/engine.test.ts`
**Produces:** `buildReceiptText(analytics: GameAnalytics, mode: GameMode, url: string): string`; `shareText(text: string): Promise<'shared' | 'copied' | 'failed'>` (Web Share, then clipboard)
- [x] Test: the text has mode, champion, score out of maximum, best bargain and the URL; with no paid lots, the bargain line is left out.
- [x] QR of the existing `?room=CODE` link as SVG, dark on light in both themes so phones can scan it. Check current library docs before choosing the package.

### 1.6 Why it scored that
**Files:** `src/engine/auction.ts`, `src/components/RevealCeremony.tsx`, `tests/engine.test.ts`
**Produces:** `scoreInsight(city: City): string`, such as "Carried by Culture 48, held back by Safety 19."
- [x] Test: names the highest and lowest factors; ties take the earlier factor.
- [x] Show it only after that card's score is revealed.

## Phase 2: Commissions (breaks the wealth quiz)
A lobby option. The table bids for a client who cares about three factors only. **Classic is the default.**

| Commission | Factors | Top 10% shared with Classic (cities / countries) |
|---|---|---|
| Heritage | Beauty, Culture, Tourism | 49% / 40% |
| Escape | Beauty, Tourism, Climate | 37% / 45% |
| Refuge | Quality of life, Safety, Climate | 44% / 60% |

"Power" (Economy, Technology, Influence) was tested and dropped: 73% / 80% shared, too close to Classic.

### 2.1 Engine
**Files:** new `src/engine/commissions.ts`, `src/engine/auction.ts`, `src/types/game.ts`, `tests/engine.test.ts`
**Produces:** `type CommissionId = 'classic' | 'heritage' | 'escape' | 'refuge'`; `COMMISSIONS`; `applyCommission(cities: City[], id: CommissionId): City[]`; `createNewGameState(..., commission: CommissionId = 'classic')`; `AuctionGameState.commission`
- [x] Tests: `classic` returns the pool unchanged; a commission total is `round(sum of its three factors × 10 / 3)`, never above 500; tiers are recalculated with the 25/45/30 split; each commission keeps at most 65% of the Classic top 10%.
- [x] Apply it to the pool before the deck is built. Reveal, results and map all read `city.total`, so they need no scoring changes.

### 2.2 Setup, lobby, stage
**Files:** `SetupView.tsx`, `OnlineLobby.tsx`, `AuctionStage.tsx`, `ResultsView.tsx`, `RevealCeremony.tsx`, `RulesModal.tsx`, `App.tsx`, `server.ts` (`sanitizeSettings`)
- [x] The three factors stay visible beside each lot; the other seven are muted in results. `scoreInsight` uses only counting factors.
- [x] Test: an unknown commission from a client falls back to the current one; the server applies the chosen one.

### 2.3 Records
Commission scores average 6 to 16% higher than Classic, so they must not share its leaderboard.
**Files:** `server.ts`, `server/firebaseAdmin.ts`, `src/services/cloudSync.ts`, `tests/` (rules unchanged: Pass & Play saves do not store the commission)
- [x] Add `commission` to the signed receipt as `v: 3`. Receipts last 15 minutes; one issued before the deploy is refused as an older version.
- [x] Tests: a commission match is saved to history and still replay-protected, but adds no leaderboard entry; changing `commission` breaks the signature.

### 2.4 Crown jewel last
**Files:** `server.ts` (reveal sequence near line 508), `RevealCeremony.tsx`, `tests/engine.test.ts`
**Produces:** `revealOrder(players: Player[], picks: number): string[]`, used by both. Online, clients cannot see sealed scores, so the server sends `revealSync.nextRevealId`: only the next lot, never the full order.
- [x] Test: each player's lots appear in ascending score, players alternate, each lot appears once.

## Phase 3: Daily Meridian and practice
Everyone gets the same lots each UTC day against three bots, with three picks. For each lot you set one maximum; the highest pays $10 more than the second-highest, capped at their own maximum. That is about 10 decisions, against about 60 with open bidding. In simulation a sharp player wins 36%, an average one 29%, a clueless one 12%, so knowledge pays.

### 3.1 Engine
**Files:** `src/engine/daily.ts`, new `tests/daily.test.ts`
**Produces:** `resolveSealedLot(limits: { playerId: string; limit: number }[]): { winnerId: string; price: number } | null`; `playDaily(seed: string, mode: GameMode, limits: number[]): DailyState` (replays from the start, no hidden state); `botLimit(persona: BotPersona, city: City, balance: number, openSlots: number, rng: () => number): number`
- [x] Tests: same seed and limits give the same result; ties go to the earlier seat; nobody can spend money needed for remaining slots at $10 each; every match fills all portfolios; over 500 days each bot wins 10 to 40% against an average bidder.
- [x] Replace the unused `computeRuleBasedBotBid`: with it, one bot wins 42% and the other two at most 12%.

### 3.2 Server
The client sends its limits, not a score. The server replays them.
**Files:** `server.ts`, `server/firebaseAdmin.ts`, `firestore.rules`, `firestore.indexes.json`, `tests/online.test.ts`, `tests/rules.test.ts`
**Produces:** `POST /api/daily/submit { dayKey, limits }` → `{ score, rank, streak }`; `GET /api/daily/leaderboard?day=` (cached 60 seconds, no user IDs)
- [x] Tests: server score equals local score; a second attempt gives 409; only today counts, plus yesterday for the first 10 minutes; malformed limits give 400; clients can no longer create `dailyEntries` directly.
- [x] Write with `create()` on `{dayKey}_{uid}`. Streak = yesterday's entry + 1, stored on the entry, so it cannot be forged.
- [x] Cost: about 2 reads and 1 write per play against Spark's 50,000 reads and 20,000 writes a day. Needs one new index and a rules deploy, with owner approval.

### 3.3 Screens
**Files:** new `src/components/DailyView.tsx`, `App.tsx`, `SetupView.tsx`, `CloudModal.tsx`, `src/services/cloudSync.ts`
- [x] A "Daily" tab beside Pass & Play and Online Room. It runs in the browser, so it works while Render wakes.
- [x] Guests can play and share; signing in adds the leaderboard and streak. Keep a finished result locally until it is submitted.
- [x] Practice: same screen, random seed, nothing saved.
- [x] Share text: date, one coloured square per pick, score, place. No lot names.
- [x] Streaks count Daily only (today Pass & Play advances them). Show a live streak; never announce a broken one, because research links highlighting a break to lower motivation.

## Phase 4: hidden information
The plan was to wait for playtests; the owner asked for it on 2026-12-22. Both are online options, off by default.
- [x] **Sealed-envelope lots:** one lot at a random place in every six, everyone sets a limit at once in 10 seconds. Reuses `resolveSealedLot` and `myLimit`.
- [x] **Field Notes:** each player privately sees one factor per lot, from Beauty, Safety, Culture, Tourism, Influence and Climate only. Economy, Infrastructure, Quality of life and Technology give too much away. Uses the per-viewer snapshot from 1.1. Classic only: where Beauty, Tourism or Safety counts in a commission, it explains 82 to 91% of the score, as much as Economy does in Classic.

## Review focus
- Reconnecting mid-lot with an active limit: the limit is still shown and can be cancelled (1.1).
- Everyone has a limit, so no human acts: the lot still ends, with a visible pace (1.1).
- A player leaves with a limit set: it is removed with them (1.1).
- Playing Daily across UTC midnight: the day is fixed at the start and still accepted for 10 minutes (3.2).
- A deploy mid-match: rooms are lost today. Merge when `/api/health` shows `rooms: 0`.

## Order and how to run it
Phase 0, then 1 → 2 → 3. Phases 1 and 2 both edit `AuctionStage.tsx` and `server.ts`, so do not run them in parallel. Start each phase in a new Claude Code session with:

> Read CLAUDE.md and docs/plans/2026-12-22-gameplay-plan.md. Implement phase N task by task, tests first. Check it in the browser in light and dark at phone and desktop width, then open a pull request, merge it when CI passes, and update STATUS.md.

After phase 1, play one real match with friends and note its length and where people got bored. That should decide phase 4.
