# Ten ideas: plan

**Goal:** ten additions that feel like they were always there: games that survive an update, error notes, play counts, Learn on every device, the perfect Daily, challenge links, reactions, a crew's own scores, a season picture and TV mode.

**How:** no new library and no paid service. Every new rule is a pure function in `src/engine`, tested without a browser. New data lives in server-only Firestore collections (closed by default, so no rules deploy). Texts stay short, and things sit on the page instead of behind buttons.

**Tech:** React 19, Express 5, firebase-admin, canvas, Web Share, Screen Wake Lock.

## Limits that hold for every task

- Firebase Spark: 50,000 reads and 20,000 writes a day. Render Free: one server, asleep after 15 minutes, no disk.
- Never trust a score from the browser. Nothing private in a room snapshot except through `privateView`.
- The daily of the day must not change: leave `buildDailyQuiz`, `botLimit` and the city scores alone.
- Works at 320 px, in light and dark, by keyboard, and with reduced motion.

## Tasks

| # | What | Where | Proven by |
|---|------|-------|-----------|
| 1 | **Games survive an update.** A room is saved at the start of every lot, and once more when its server stops or another server asks for it. A server that meets an unknown code looks for a saved room first. | `server/roomStore.ts`, `server.ts` | `online.test.ts`: a match goes on after a restart; a second server takes over a room in the middle of a lot |
| 2 | **Error notes and play counts.** `/api/notes`: counts per day and per game, added up in memory and written every few minutes; crashes merged by their text. Private page `/notes` for the account in `OWNER_UID`. | `server/notes.ts`, `src/utils/notes.ts`, `NotesView.tsx` | online: counts add up, only the owner reads them; browser: a crash is reported once |
| 3 | **Learn on every device.** The later answer for a card wins; when a card was answered follows from its step and due date. | `learn.ts` (`mergeLearn`), `server/mapple.ts` | engine: merge in both directions; online: two devices |
| 4 | **The perfect Daily.** Tries every "all in on these three" and climbs from there, same answer for everybody. Names the one bid that cost most. | `src/engine/bestDaily.ts`, `DailyView.tsx` | engine: never below the player, always playable, same twice |
| 5 | **Challenge links.** `/c/CODE` keeps board, seed and scores on the server. The chat preview names the score to beat. Not for the daily: it would give away the answers. | `server/mapple.ts`, `ChallengeView.tsx` | online: same questions, one row per ticket, preview text; browser: from result to friend |
| 6 | **Reactions.** The five auction stamps on a friend's result, one per friend, changeable. | `crew.ts` (`withStamp`), `CrewToday.tsx` | crew: own result refused, erased with the player |
| 7 | **A crew's own scores.** "Which would you rather visit?" moves a place up or down from its normal score. A game night can use it as its commission. | `src/engine/taste.ts`, `CrewTaste.tsx` | engine: a place that wins rises; the deck prefers places the crew has judged |
| 8 | **Season picture.** Place, best day, longest streak, closest rival, favourite game, drawn on a canvas in our style. | `crewHistory.ts` (`recap`), `seasonPicture.ts` | history: numbers from a made-up season; browser: a PNG comes out |
| 9 | **TV mode.** `/tv` opens a room without a seat or shows one that exists: code and QR, map, bids, sales, scores. Phones become paddles and stay quiet. | `server.ts` (`watch`), `src/components/tv/` | online: a watcher sees nothing private and takes no seat; browser: a whole lot from TV and two phones |
| 10 | Docs, full checks, review, one pull request, merge, look at it live. | `CLAUDE.md`, `STATUS.md`, `security_spec.md` | everything green |

## Decisions

- **One owner per saved room.** During a deploy Render runs the old and the new server side by side for a minute. The room's document names its holder. The new server writes "wanted by me", the old one hears it (one listener for all its rooms), saves the room as it is, lets go and closes its streams; the browsers reconnect to the new one. If the old one does not answer in 3 seconds, the last saved lot counts.
- **Revision numbers jump** when a room comes back, because browsers ignore a snapshot older than the one they have.
- **"Left" is started minus finished.** No message is needed when a tab closes, and such messages get lost.
- **Challenges are stored, not packed into the link:** the link stays short, and every friend's score lands in one table.
- **TV is a viewer, not a player:** it holds no secret, so it needs none.

## Look at these again before the merge

1. A room that is asked for by two requests at once is taken only once.
2. Made-up room codes must not spend the free reads.
3. A crash inside the crash reporter must not loop.
4. A challenge opened by somebody who already played it shows the table, not the quiz.
5. A TV that loses its connection comes back by itself.
