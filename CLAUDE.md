# Meridian

Geography auction game: React 19 + Vite client, one Express server (`server.ts`) that owns online rooms, Firebase Auth + Firestore for accounts and records. Live at https://meridian-auction.onrender.com (Render free plan). Current state: `STATUS.md`. Feature plans: `docs/plans/`. Threat model: `security_spec.md`. Deep background: `HANDOVER.md` (a snapshot from 2026-12-22; this file and `STATUS.md` win where they differ).

## Hard rules
- **Free only.** Firebase Spark and Render Free. Never enable billing, or add Cloud Functions, TTL policies, paid disks or paid APIs.
- **Merging to `main` deploys to production.** The owner gave standing permission on 2026-12-22 to push and merge without asking. Still use a branch and pull request for code, and merge only when CI passes. A deploy ends live games; the owner said open rooms do not block a merge. Never force-push.
- Never commit, print or ask in chat for credentials. The service account JSON lives only in Render.
- Keep the existing UI, atlas design (tokens in `src/index.css`) and game rules unless asked to change them.
- Do not touch the old AI Studio Firebase project (`curious-plateau-f4cnq`, in `firebase-applet-config.json`).

## Commands
Use npm (`package-lock.json` is the only lockfile). Node 22.9 or newer.
- `npm run dev`: http://localhost:3000. Reads an optional `.env`; without one it runs in guest mode with an in-memory ledger.
- `npm run lint`: type-check and Firestore rules lint.
- `npm test`: builds, then runs `tests/` against local Firebase emulators. Needs Java 21+ and Chrome (or `CHROME_PATH`). `tests/browser.test.ts` alone needs only a build. `tests/crew-browser.test.ts` is signed in: it builds a second client against the Auth emulator (`tests/signedInApp.ts`).
- `firebase deploy --only auth --project <id>`: switches on the sign-in providers listed in `firebase.json` (it never switches one off). Production change, needs approval.
- `firebase deploy --only firestore:rules,firestore:indexes --project <id>`: production change, needs approval. Never pass `--force` (it deletes indexes missing from the file).

## How it fits together
- `src/engine/turns.ts` holds every move (bid, pass, next lot, free picks), shared by Pass & Play (in `App.tsx`) and the server: change a rule there, once. Sounds and clocks belong to the callers. `src/engine/auction.ts` holds decks, checks and scoring. A commission (`src/engine/commissions.ts`) rescores the pool before the deck is dealt, so everything after reads `city.total`.
- Hot Potato (`hotPotato` on the settings and game state) uses the same slots, reveal and receipts. `src/engine/hotPotato.ts` holds its deck, `pushLot` and `takeLot`, used by `server.ts` and `App.tsx`. No place has a price there (`price` is always 0): read spending from balances, and hide prices and bargains.
- Scores are stored out of 500 a lot (50 a factor) in saved matches, receipts and Firestore rules, and shown out of 100. Convert only for display, with `formatPoints` / `toPoints`.
- Online: the client posts commands to `/api/rooms/action` and gets snapshots over SSE, with polling as fallback (`src/hooks/useMultiplayerRoom.ts`). `/ws` exists but the client does not use it.
- Everything in a room snapshot reaches every player, except what `privateView` adds per viewer (`myLimit`, `myNote`). Hide unrevealed data in `buildSnapshot` / `buildSanitizedGameState`.
- A sealed lot is `BIDDING` with `isSealedLot` set and an empty `activePlayerId`; players answer with `auction:setLimit`. Ties go to the first limit in, so `bidLimits` insertion order matters.
- At RESULTS the server signs one receipt. `/api/matches/submit` checks the ID token, signature, expiry and seat owner, then writes four documents in one transaction (`server/firebaseAdmin.ts`), so a replay returns 409. Only Classic auctions write the leaderboard one, never Hot Potato.
- Daily Meridian (`src/engine/daily.ts`) is a pure replay of a seed plus the player's limits. The browser plays it alone; `/api/daily/submit` takes the limits, replays them and stores the score, so never trust a score from the client.
- Computer players (`src/engine/bots.ts`) are Pass & Play only: a `bot` on the player, moved by a timer in `AuctionStage`. They reuse the Daily's `botLimit`, and changing that changes the Daily being played that day.
- A Pass & Play match is stored in the browser after every move (`src/utils/localMatch.ts`). A new required field on `AuctionGameState` must cope with a stored match that lacks it.
- The server cuts an absent player's turn to 3 seconds and stops the clock when nobody is connected. Call `presenceChanged` wherever `connected` changes.
- Firebase loads with `import()` after the first screen, Firestore only for a signed-in player. Put new sign-in calls in `lib/firebase.ts`. Import from `lib/firebaseConfig.ts` statically, never from `lib/firebase.ts` or `lib/firestore.ts`.
- `src/sw.js` keeps each build in the browser for offline play and slow server starts. The build fills in its file list (`vite.config.ts`). It never touches `/api`.
- A player's colour as text goes through `playerInk`.
- Mapple (`src/engine/mapple.ts`, `src/components/mapple/`, `server/mapple.ts`) is a separate quiz. A quiz is rebuilt from its board name plus a seed, and answers are country codes. `/api/mapple/start` signs a ticket and `/api/mapple/finish` replays the answers, so never trust a score from the client. Scores sit in `mappleBoards/{board}/scores/{uid}`, sorted by the single field `sort`, so no index or rules deploy is needed. Changing the question order in `buildDailyQuiz` changes the daily being played that day.
- Mapple's Learn page (`LearnView.tsx`, `src/engine/learn.ts`, `src/utils/mapLabels.ts`) and its quizzes share one pan and zoom map, `WorldMap.tsx`: a change there reaches both. The Learn map must show nothing but names and flags. Progress stays in the browser (`src/utils/mappleSave.ts`).
- Flags are the real designs in their real shapes (`src/assets/flags`, how to renew one is in its README). `CountryFlag` fits them into the box it is given, so never crop, stretch or put a border on that box.
- Crew (`src/engine/crew.ts`, `server/crew.ts`, `src/components/crew/`) is a board for outside daily games. `readShares` is the only place that knows other sites' share texts; every reader has a sample in `tests/crew.test.ts`, which says whether it is real, taken from the game's code or made up. Adding or removing a wildcard changes the turns of weeks already played: read the `shortcut:` note above `GAMES` first. Results live in `crews/{id}/weeks/{monday}`, written only by the server. Clients only ever get `crewView`, which leaves out a friend's sealed result: add nothing to it that gives one away. Days are the player's own calendar dates and close at 12:00 UTC the next day; our own dailies are UTC days and are recorded by the server (`recordOwn`). A result that arrives in the address (`/crew?text=`, from Android's Share menu) is only saved after the player says yes. A room opened from the Crew page carries `crewNight`; when its match ends (`reveal:finish`, `finishRace`) the server enters the scores of seated members itself. Records and friend pages come from `src/engine/crewHistory.ts` through `/api/crew/history`, which reads every week of the crew, so only call it when somebody opens them. Give `BOARD_KEY` in `src/utils/crewSave.ts` a new number whenever `CrewView` gains a required field: browsers keep the last board.
- A Mapple race is a room with `settings.quiz` set: it has `race` instead of `gameState` on the snapshot. Racers' answers go only to their owner (`myAnswers`).
- Clients never read or write `/leaderboard`, `/dailyEntries`, `/mappleBoards` or `/crews` directly. Pass & Play matches go to `/matches` and `/users` under `firestore.rules`.
- A new Firestore query with a filter plus a sort needs an entry in `firestore.indexes.json`. The emulator does not enforce indexes, so tests will not catch a missing one.
- `VITE_*` values are baked in at build time: changing one on Render needs a rebuild, not a restart.
- The build writes the client to `dist/client` (public) and the server to `dist/server.mjs` (not public). Keep them apart.
- Keyboard: a key works because a button carries it in `aria-keyshortcuts` (`src/utils/shortcuts.ts` clicks that button). Add keys that way, not with new listeners, and list them in `ShortcutsModal.tsx`. Dialogs use `Modal.tsx`, which gives them Esc and focus handling.
- Every screen is a real page in the browser history. `App.tsx` computes a `trail` of addresses and `src/hooks/usePages.ts` keeps the history in step with it (logic and tests: `src/utils/pages.ts`). Never call `history.*` yourself; a new screen gets an address in `trail`. One spare entry at the bottom makes the last Back ask before leaving.
- Sound is all code, no files. `src/utils/music.ts` writes the background waltz (one tune, one arrangement per `MusicScene`); `src/utils/sound.ts` holds effects, volumes and vibration. Everything is in D major: keep new effects on `SCALE`. iPhones cannot vibrate from a web page.
- `useAuth().user` is only ever an account with a confirmed email; one still waiting is `unconfirmed` and plays as a guest, because the rules and the server refuse to save for it.
- Read `FIREBASE_*` and `VITE_*` values through `envValue`: Render holds some of them with quotes around them.
- `README.md` is a pitch for players. Its art is drawn by `node docs/readme/build.mjs`; developer detail belongs here or in `STATUS.md`.
