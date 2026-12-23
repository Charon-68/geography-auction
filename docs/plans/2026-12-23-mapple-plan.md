# Mapple: map and flag quiz

**Goal:** a separate quiz game inside Meridian, opened from the home screen, with the same look, sounds and motion. Solo, daily, online races and leaderboards in the first version (owner's choice, 2026-12-23). Name chosen by the owner: **Mapple**.

## What existing games do, and what we take

| Source | What works there | In Mapple |
|---|---|---|
| [JetPunk, Countries of the World](https://www.jetpunk.com/quizzes/how-many-countries-can-you-name) | Type names, the map fills in, answers accepted without Enter, answers listed by continent, missed ones shown at the end | "Name them all" |
| [JetPunk accepted names](https://www.jetpunk.com/user-quizzes/263651/type-ins-for-jet-punk-countries-of-the-world-quiz) | UK, DRC, Burma, Holland and so on; accents, "the", "and" and spaces do not matter | `src/engine/countryNames.ts`, plus small typos on Enter |
| [Sporcle, Countries of the World](https://www.sporcle.com/games/g/world) | 15-minute countdown, n/197 counter, one quiz per continent | Same world limit; 7 regions |
| [Sporcle, What is a country?](https://www.sporcle.com/blog/2013/01/what-is-a-country/) | 197 = 193 UN members + Vatican City, Kosovo, Taiwan, Palestine | The same 197, already in `src/data/countries.ts` |
| [Seterra](https://www.geoguessr.com/quiz/seterra) | Click the named place, a miss shows the right one, accuracy and time, best score per quiz | "Find it", "Name it", best per game and region |
| [Mappr flags](https://www.mappr.co/quiz/flags-of-the-world-quiz/) and [map](https://www.mappr.co/quiz/countries-of-the-world-quiz/) | Flag to name, name to flag, streaks, 10 a day for everyone with a 🟩🟥 grid | "Name the flag", "Pick the flag", streak, Daily |
| [JetPunk Learning Mode](https://jetpunk.miraheze.org/wiki/Learning_Mode) | Day-long lockouts; removed in 2025 | The opposite: replay the ones you missed at once, untimed |

Left out: capitals, currencies and outlines (other quizzes), minefield, hints, user-made quizzes.

## Rules
- Five games: `all` (name them all), `find`, `name`, `flag`, `pick`. Seven regions: world and six continents.
- `all`: any order. The others: every country of the region once, shuffled, one answer each. A wrong tap or a skip is a miss and shows the right answer. A wrong typed name costs nothing.
- Countdown: 15 minutes for `all` of the world; otherwise 7 seconds a country, rounded up to a minute.
- Best result: most right, then least time.
- Chad and Romania, and Indonesia and Monaco, have the same flag but for a shade or its proportions. Either name counts, and they never appear as choices together.
- Daily: ten mixed questions, two minutes, first result stands. Same UTC day rules as Daily Meridian.
- Race: 2 to 8 players in a normal room get the same questions at the same time: 20 questions, or the whole region for `all`.

## How it is built
- `src/engine/mapple.ts` is pure and shared: a quiz is rebuilt from board + seed, answers are country codes, and `scoreQuiz` replays them. `src/engine/countryNames.ts` matches typed names.
- **Scores cannot be claimed.** `/api/mapple/start` returns a signed ticket (board, seed, start time). `/api/mapple/finish` replays the answers and takes the time from its own clock (up to 3 seconds of network delay is forgiven). A guest gets the scored result back signed, so it can still be saved after signing in.
- **No Firestore deploy.** Scores live in `mappleBoards/{board}/scores/{uid}`, one per player and board, sorted by one field, which Firestore indexes by itself. The default-deny rule already keeps clients out.
- Races reuse rooms (codes, invites, host, reconnect) with `settings.quiz` set and a `race` on the snapshot.
- The map uses `world-atlas/countries-50m.json` (110m lacks 29 of the 197), loaded only with Mapple. Tuvalu is missing there and gets a fixed point. Small countries get a dot with a finger-sized target. Names never show on hover before they are answered.

## Tasks
1. Engine and names, with `tests/mapple.test.ts`: every region's size, unique names, aliases, typos, question sets, twins, scoring, limits, daily.
2. `QuizMap`, `QuizPlay`, `QuizResult`, `MappleView` (home), local bests, home button, how-to-play guide.
3. Server: tickets, finish, leaderboard, ledger methods; `tests/online.test.ts`: honest run, forged ticket, too fast, too late, best kept, daily first result kept, guest then sign-in.
4. Daily: resume after a reload, share grid, leaderboard.
5. Races: `race:answer`, live standings, early end when everyone is done, play again; lobby settings; tests with two players.
6. Browser check (desktop, phone, light, dark), docs, pull request, merge, live check.
