# Huhdle Security Specification (Zero-Cost Firebase Spark + Authoritative Render Backend)

## 1. Trust Boundary Architecture
1. **Authoritative Render Backend (`server.ts` + `server/firebaseAdmin.ts`)**:
   - Owns live multiplayer state, seat assignments, scores, timers, receipt minting, receipt verification, atomic replay protection, and the durable global online leaderboard (`GET /api/leaderboard`, `GET /api/matches/mine`, `POST /api/matches/submit`).
   - Initializes `firebase-admin` from `FIREBASE_SERVICE_ACCOUNT_JSON` (or `GOOGLE_APPLICATION_CREDENTIALS`) against the standard `(default)` Cloud Firestore database on the user's **free Spark plan** (zero billing required). Falls back cleanly to bounded in-memory mode only when Admin credentials are unset (e.g., local dev).
   - Verifies Firebase Auth ID tokens (Google or email accounts) via `getAuth().verifyIdToken()` when `firebase-admin` is active (with native Node.js `crypto` RS256 verification against Google's rotating x509 public certificates as fallback when running without Admin credentials), enforcing `email_verified === true`, `aud`, `iss`, `exp`, `iat`, `auth_time`, and valid `sub` UID.
   - Binds authenticated Firebase UIDs to room seats (`seatOwners`) **prior to `RESULTS`** via `Authorization: Bearer <roomSessionToken>` + `X-Firebase-Id-Token: <idToken>` (or optional `X-Firebase-Id-Token` on `create`/`join`). One UID may bind at most one seat per room (`409 UID_ALREADY_BOUND_IN_ROOM`), and a bound seat cannot be reassigned (`409 SEAT_ALREADY_BOUND`).
   - Mints **one immutable v3 HMAC-SHA256 receipt** per finished match (`room.currentMatchReceipt`) with CSPRNG `receiptId`, 128-bit `nonce`, `seatOwners`, `playerScores`, `issuedAt`, and 15-minute `expiresAt`.
   - Persists verified match submissions using a single **atomic Firestore transaction** (`db.runTransaction`) that reads `/usedReceipts/{receiptKey}`, `/usedNonces/{nonceKey}`, and `/verifiedMatches/{entryId}` before atomically creating all four documents (`/usedReceipts`, `/usedNonces`, `/verifiedMatches`, `/leaderboard`). The signed `commission` and `hotPotato` decide ranking: only a `classic` auction writes `/leaderboard`, because commission scores run higher and Hot Potato scores lower. Replays fail atomically with `409 RECEIPT_REPLAYED`. Persistence outages return `503 PERSISTENCE_UNAVAILABLE` rather than falsely claiming success.
   - Caches public leaderboard reads per mode for 60 seconds in server memory (invalidated on every verified write) to minimize Spark daily Firestore reads.
2. **Firebase Firestore Spark Free Plan (`firestore.rules` + `firestore.indexes.json`)**:
   - **`/leaderboard/{entryId}`**: **Completely closed (`read, write: if false`)** — written and read only by `firebase-admin`. Clients use `GET /api/leaderboard`, which omits owner UIDs and is cached, so visitors cannot collect UIDs or spend the free read quota.
   - **`/verifiedMatches/{matchId}`**: **Write-locked (`create, update, delete: if false`)** — clients can never forge verified online match records. Owner-scoped reads only.
   - **`/usedReceipts/{receiptKey}` & `/usedNonces/{nonceKey}`**: **Completely closed (`read, write: if false`)** — Admin SDK only for permanent replay protection.
   - **`/matches/{matchId}`**: Strictly owner-scoped **personal local Pass & Play archive only** (`source == 'local'`, `verified == false`, `receiptSig == ''`, `receiptId == ''`, `dayKey == ''`, `won == (playerScore == championScore)`).
   - **`/users/{userId}`**: Strictly owner-only (`list: if false`), zero PII, **zero-initialized on create**, bounded `+1` increment updates, **non-deletable** (`delete: if false`) to prevent stat-reset abuse.
   - **`/dailyEntries/{entryId}`**: **Completely closed (`read, write: if false`)**. `POST /api/daily/submit` takes the player's limits, replays the day to compute the score, and writes `{dayKey}_{uid}` with `create()`, so the first result stands. The streak is yesterday's stored entry plus one. `GET /api/daily/leaderboard` serves only open days, without UIDs, cached for 60 seconds.
   - **`/mappleBoards/{board}/scores/{uid}`**: **Completely closed (no rule, so the default deny applies)**. `POST /api/mapple/start` returns an HMAC-signed ticket with the board, seed and start time. `POST /api/mapple/finish` rebuilds the quiz from the ticket, replays the answers and takes the time from the server clock. Each player keeps one score per board: the best, or the first on a daily board. `GET /api/mapple/leaderboard` serves only real boards, without UIDs, cached for an hour and cleared by each new score.
   - **`/crews/{id}` and `/crews/{id}/weeks/{monday}`**: **Completely closed (no rule, so the default deny applies)**. Only `/api/crew` reads and writes them, for members, found by the verified UID. Members see each other's results at once, by the owner's choice. The invite code (8 random characters) is the only way in, and it changes when somebody is removed. Pasted text is cut to 10,000 characters, and only the recognised score and emoji grid are kept. A game night's scores come from the server's own room, only for seats bound to a verified UID that is in the crew, and only a member can open such a room. `/api/crew/history` answers members only.
   - **`/savedRooms/{code}`**: **Completely closed (default deny)**. Running rooms with their session tokens and secret limits, so that a new server can carry on. One server holds a room at a time, taken over in a transaction. Deleted when the room ends, swept after three hours.
   - **`/challenges/{code}`**: **Completely closed (default deny)**. Made only from a result this server signed, never from a daily. The code (7 characters) is an HMAC of the result, so the same game always gives the same link. The seed is handed out only with a ticket. Rows carry an HMAC of the player's UID, never the UID.
   - **`/learnRecords/{uid}`**: **Completely closed (default deny)**. Read and written only for the verified UID. What a browser sends is checked card by card (`parseLearnRecord`).
   - **`/playCounts/{day}` and `/crashNotes/{id}`**: **Completely closed (default deny)**. `/api/notes` answers only the UID in `OWNER_UID`. Anybody can send a count or a crash note, so counts are written every five minutes at most, crash texts are cut, and at most ten crash writes happen between two flushes. No names, no addresses and no full user agent are kept.

3. **Room codes are the key to a room.** Whoever has one can join it, or watch it without a seat (`GET /api/rooms/:code/watch`, for TVs, four per room). A watcher gets what every player sees and nothing from `privateView`: no limits, field notes, tokens or sealed scores. Looking up unknown room or challenge codes is limited to 20 a minute per address, because each one costs a read. One address keeps 20 rooms open at most (`MAX_ROOMS_EACH`); the address is never stored.

## 2. Adversarial Scenarios Blocked
1. Direct client write to `/leaderboard/*` with fake `100.0%` score -> `PERMISSION_DENIED`.
2. Direct client write to `/verifiedMatches/*` -> `PERMISSION_DENIED`.
3. Direct client read or write to `/usedReceipts/*` or `/usedNonces/*` -> `PERMISSION_DENIED`.
4. Direct client write to `/matches/*` with `source: 'online'`, `verified: true`, or fake 64-hex `receiptSig` -> `PERMISSION_DENIED`.
5. Pre-seeded `/users/{uid}` create with `bestScore: 6000` or `streakBest: 36500` -> `PERMISSION_DENIED`.
6. Profile delete-and-recreate reset attack -> `PERMISSION_DENIED`.
7. Daily backdating or future-date claiming -> `400 DAY_CLOSED` (yesterday is accepted for 10 minutes after UTC midnight). Direct client write to `/dailyEntries/*` -> `PERMISSION_DENIED`. Impossible limits -> `400 INVALID_LIMITS`. A second attempt -> `409 DAILY_ALREADY_PLAYED`.
8. Submitting another player's match receipt / claiming Seat A's winning score as Seat B -> `403 RECEIPT_OWNERSHIP_MISMATCH`.
9. Submitting the same online match receipt or nonce twice (including concurrent double-submit) -> `409 RECEIPT_REPLAYED` via atomic Firestore transaction.
10. Submitting an expired receipt (`now > expiresAt`) -> `400 RECEIPT_EXPIRED`.
11. Binding one Firebase UID to multiple seats in the same room -> `409 UID_ALREADY_BOUND_IN_ROOM`.
12. Submitting forged/modified scores or forged HMAC signatures to `/api/matches/submit` or `/api/receipts/verify` -> `400 INVALID_SIGNATURE` / `valid: false`.
13. Displaying a green "Verified" badge in UI based solely on a non-empty `receiptSig` string -> Fixed (`serverVerified === true` required from authoritative Render backend).
14. Mapple score forging: a changed ticket or signed result, more answers than questions, answers faster than 0.4 s each, or a result more than 20 s after the time limit -> `400 INVALID_RESULT`. A made-up board or a closed day -> `400 BOARD_CLOSED`.

## 3. Zero-Cost Infrastructure Constraints
- **Standard Firebase Spark plan**: 1 GiB storage, 50k reads/day, 20k writes/day, 20k deletes/day, 10 GiB/month egress — zero billing method, hard stop at free limits.
- **No paid services**: Zero Cloud Functions, zero Blaze-only TTL/PITR features, zero persistent Render disks (`LEDGER_FILE_PATH` removed).
- **Secrets hygiene**: `.gitignore` blocks `*serviceAccount*.json`, `*service-account*.json`, `firebase-sa*.json`, and `*-firebase-adminsdk-*.json`.
