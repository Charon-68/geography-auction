# Status and roadmap

Updated 2027-01-01.

## Names and addresses
- Since 2026-12-25 the site is **Huhdle** (https://huhdle.onrender.com), the auction game is **Auctionle** and its daily **Daily Auctionle**. All of it was called Meridian before. Stored things keep the old name on purpose: `meridian_*` keys in browsers, the game id `meridian` in crews, the seed of the Daily, the cache name in `src/sw.js` and the Firebase project.
- The first address, `meridian-auction.onrender.com`, was switched off on 2026-12-25 and is no longer an authorized domain in Firebase, because somebody else could take that name. The code that forwarded it is in the history (#35).
- For search engines: `public/robots.txt`, `/sitemap.xml` and a canonical link on every page, from the one list of pages in `server/address.ts`. The Search Console tag in `index.html` has to stay.

## Working (covered by `npm test` or checked by hand)
- Pass & Play, online rooms, server-side turn clock, sealed scores
- Verified match submission, leaderboard and match history, persistence across a restart, replay rejection (against Firebase emulators)
- Firestore rules
- Gameplay plan phase 1: private bid limits (now "Auto-bid for me"), stamps, QR invite, share result, cash per open slot, steadier fair value, one-line score insight
- Gameplay plan phase 2: commissions (Heritage, Escape, Refuge; Classic is the default), and a reveal that saves each player's best lot for last. Commission matches are saved but not ranked.
- Gameplay plan phase 3: Daily Auctionle (same lots for everyone each UTC day, against three bots) with its own leaderboard and streak, and practice with random lots. Streaks count Daily only; Pass & Play no longer advances them.
- Gameplay plan phase 4: two online options the host can switch on, both off by default. Sealed lots (one in every six, settled by secret maximums) and field notes (one private factor per lot, Classic only). Built before any playtests, so whether they are fun is still open.
- Scores shown out of 100 a place (stored out of 500 as before). Online, Bid and Pass stay in place and switch on for your turn, with the reason shown while you wait; Skip is Pass & Play only. Daily shows each sale and what everyone offered, then the reveal. The rules are the book in the menu bar everywhere: the short guide in Mapple and Crew, and the short guide followed by the full rules in the auction games.
- Hot Potato, a second game for Pass & Play and online rooms: pay to push weak places away, or get stuck with them. Saved to history, not ranked. Rules, sources and simulation are in [its plan](docs/plans/2026-12-22-hot-potato-plan.md). Balanced with simple bots only, so whether it is fun is still open.
- Squadle (`/football`), the auction with 293 football players: five, seven or eleven a side, modern players or legends, positions with the best formation found by itself, chemistry between footballers of one club or country, four briefs, Hot Potato, computer players, online rooms, TV mode, a cup between the squads after the results, and a Daily with a streak in the browser. Not ranked. Decisions and balance are in [its plan](docs/plans/2026-12-25-squadle-plan.md). Balanced with computer players only, so whether it is fun is still open.
- Your club in Squadle (`/football`): levels with crests, colours and pitches, three dailies a day (auction, mystery footballer, season), a career through six divisions with drafts, a captain, plans for big matches and a transfer window, Higher or Lower, an album of all footballers with sets, three missions a day and one a week, 30 trophies, a streak with a rest day, and seasons to send to a friend. Kept in the browser and with the account. What other games do, what was left out and why is in [its plan](docs/plans/2026-12-25-squadle-club-plan.md). Balanced by simulation: somebody who picks at random still goes up from the park most of the time, and somebody who knows football stays in the Top Flight. Whether people do come back is still open; `/notes` counts what gets played.
- Mapple, a map and flag quiz opened from the start screen, its eight games in one grid with Start on the first phone screen: five games (name them all, find it, name it, name the flag, pick the flag), the world or one continent, against the clock. Untimed practice of the ones you missed, a daily of ten questions, races of 2 to 8 players in a normal room, and a leaderboard per game and region. Rules and sources are in [its plan](docs/plans/2026-12-23-mapple-plan.md). Three quick games (Neighbours, Odd one out, Order it) ask ten questions about the whole world in two minutes and give a reason after every answer; [their plan](docs/plans/2026-12-24-quick-games-plan.md) has the fairness rules.
- Mapple Learn (`/mapple/learn`): a map to wander with only names or flags on it, search, country cards, a tour, and practice of places and flags that brings back what you know after 1 to 35 days. With an account, progress is the same on every device. Sources are in [its plan](docs/plans/2026-12-23-learn-map-plan.md).
- Crew (`/crew`): up to twelve friends play the same three outside daily games (a word game, a map game, a wildcard that changes each Monday), picked from a list of 40, paste their results and share one table. Everybody sees every score at once, and the week is a race that moves with each result. Weeks count the best five days, seasons last four weeks. Our own dailies enter themselves. Installed on Android, Huhdle appears in a game's Share menu (`share_target`); not yet tried on a real phone. Friends take turns to choose the wildcard, and the week or season can be shared as text. A game night is a normal room opened from the Crew page (auction, Hot Potato or Mapple race); the server records it, and the first one of the week counts double. Records keep the seasons, weeks and nights everybody has won and give last week's three titles, and a tap on a name shows how that friend plays. Rules, sources and the four phases are in [its plan](docs/plans/2026-12-24-crew-plan.md).
- Tier list (`/tiers`): all 70 daily games in tiers S to D on the start screen, in an order each player can change by dragging, tapping or with the keyboard, and copy as a picture. The order stays in the browser. The 30 games that came with it have drawn signs instead of their own logos.
- Hangout (`/hangout`): a room for friends on a voice call, without an account. Everybody marks games as played or not played yet and adds results; the room has races with one countdown and guesses on who finishes first, a wheel for games or friends, a daily bingo card, a table for today, the week and all time, reactions, a shared tier list with the biggest disagreement, and the day as a message for Discord. Tested with two and three browsers, not yet on a real call, so whether it is fun is still open.
- Ten additions, in [their plan](docs/plans/2026-12-24-ten-ideas-plan.md):
  - TV mode (`/tv`): a laptop on a TV shows the room, the map, the bids and the scores, and phones in front of it only bid. Tried with browsers at 1280 × 720 and 1920 × 1080, not yet on a real TV.
  - Challenge links: a finished Mapple game becomes a link with the same questions, one try each, one table, and the score to beat in the chat preview.
  - The Daily ends with a near-perfect game for that day and the bid that cost most.
  - Crew: stamps on friends' results, "This or that" that turns the crew's taste into a commission for game nights, and the season as a picture to share.
  - Games go on after a deploy or a restart. Learn progress is kept with the account. `/notes` shows the owner what gets played and what breaks.
- Start screen (`src/components/HomeView.tsx`): one panel with Auctionle, Squadle, Mapple, Crew and Hangout and the tier list of all daily games, each as a logo with its name, one tap each, for everybody and without an account. A crew's table still counts only its three of the week. The auction's setup has its own page, `/auction` (`SetupView.tsx`), and whoever arrives with a room code lands there on the join form. Behind the panel lies a table full of moving things (globe, gavel, country puzzles, hex island and more), drawn by our own code in `src/tabletop`. A round button at the bottom stops it for good, and it stands still for anyone whose device asks for less motion.
- Real flags everywhere, in their legal proportions, from public-domain drawings (`src/assets/flags`).
- Computer players in Pass & Play, for both games. With average knowledge a person wins about 25% of four-seat auctions and 21% of Hot Potato; with good knowledge about 35%; with none about 16% (simulated, not playtested).
- An unfinished Pass & Play match, a closed tab's online seat, player names and settings are remembered in the browser.
- Offline play and installing after one visit. Checked in Chrome only. Since 2027-01-01 a new version replaces a kept older one by itself on the start screen; before, browsers could stay on the old site for as long as the server was slow to wake.
- Browser tests: a whole match against the computer, keyboard, offline, rejoining, and WCAG AA checks of the main screens in both themes at phone width.
- Keyboard play everywhere: Esc closes or goes back, Enter presses the main button, `?` lists every key and can switch the letter keys off. The Mapple map works with the arrow keys. The browser's Back button asks before it leaves a game or the site.
- Every screen has its own address (`/mapple`, `/mapple/learn`, `/daily`, `/practice/cities`, `/play`, `/results`), so Back, Forward, reload and links behave as on any site.
- Background music written by the browser as you play, sounds in the same key, a short tune for every place, and vibration on Android. Sliders and switches sit behind the button next to the mute button.
- Sign-in with Google or with email (new account, confirmation link, forgotten password), tested against the Auth emulator.

## Bug hunt of 2026-12-25
Ten fixes, each with a test that failed before: the results page fits a phone; an auction ends when everybody who still needs places has gone; Pass & Play saves an account's own score; the map's zoom buttons cover no country; Botswana and Zambia are not asked as neighbours; every visitor has limits of their own; one visitor cannot use up the free database or all rooms (`/ws` is gone); one Daily per account on a shared browser; 20 places got the right photo (Saly has none on Wikipedia and shows Senegal).

Nine more: a room starts only with two players who are really there; whoever left a crew or was removed can still erase their results (`/api/crew/leave` with `eraseMine`); our own dailies cannot be typed into a crew; guessing Crew codes is limited; names must be readable; after ten lots in a row that nobody wanted, everybody's missing places are free (a new rule); the bids of a sold lot scroll with the keyboard; a whole crew can post in the same second; the Mapple daily and Learn are kept per account on a shared browser.

One change of the rules, chosen by the owner: free places in an auction come from the weaker half of what is left (`pickWeakerCities`), not from all of it. Saving up for a few stars and taking the rest for free won 80% of simulated four-player auctions and now wins 45%; never bidding won 20% and now wins none. Whoever is left over at the end wins less often for it: 34% before, 19% now, where 25% is even. Against the computer, passing on weak places and paying more for good ones still wins about 80%. Hot Potato and the Daily are as they were.

## Six improvements of 2026-12-25
- **A shorter clock for whoever stops playing.** Two turns in a row that ran out while a player was connected (`missedTurns`) cut their next ones to 4 seconds until they make any move. It only happens while somebody else still plays: when the whole table pauses, nobody is hurried. A sealed lot no longer waits for them.
- **Big groups are offered fewer places.** Above 30 lots the setup page and the lobby offer a number that makes about 24 (`ShorterGame`).
- **A seat follows the account.** Joining a room again with the account that has a seat in it moves the seat to the new device, also during a match. The old device is told and its token stops working.
- **A refresh in a room skips the opening picture.**
- **Crew results can be erased after leaving.** The Crew page lists crews a player has left that still have their results. Crew documents now carry `formerUids`; one saved before gets it when a friend opens the crew.
- **Computer players pace themselves** (`PACE` in `src/engine/bots.ts`). With many bidders they paid too much early, so whoever saved up bought the best places late at average prices. In simulated matches, by someone who judges a place almost exactly / as well as the computers do: saving up at eight players won 87% / 55% and now wins 45% / 17%, where 13% is even. In Hot Potato, saving everything for the worst places won 71% / 29% with four players and now wins 52% / 20%, where 25% is even. An average player keeps about even chances. The rules, the Daily and games between people are unchanged; among people, saving up is still a strong plan in a big group until others do it too.

## Before production is fully live
- [x] `VITE_FIREBASE_*` variables are in the live build, but with quotes around them, which broke Google sign-in until `envValue` removed them (found 2026-12-23)
- [x] Google provider enabled and `huhdle.onrender.com` authorized (added by the owner on 2026-12-24)
- [x] `firestore.rules` and `firestore.indexes.json` deployed to `meridian-production-12b4a` on 2026-12-22. Indexes are built; `/api/leaderboard` answers 200.
- [x] Phase 3 `firestore.rules` and `firestore.indexes.json` deployed on 2026-12-22. The index is built; `/api/daily/leaderboard` answers 200.
- [x] Email/Password provider enabled (2026-12-23, from `firebase.json` with `firebase deploy --only auth`; that command can only switch providers on)
- [ ] Set Render → Settings → Auto-Deploy to "After CI Checks Pass" (`render.yaml` only applies if the service is managed by a Blueprint)
- [ ] Set `OWNER_UID` in Render to open `/notes` (the page shows the value to whoever is signed in)
- [ ] Search Console: press Verify, submit `sitemap.xml`, ask for indexing of the main pages
- [ ] On production: Google sign-in on the new address, a two-account match, leaderboard after a restart, match history

## Known limits
- City and country scores ship in the browser bundle, so a determined player can look them up.
- Someone with two accounts can farm the leaderboard, or practise the Daily on one (or signed out) and score on the other.
- Changing city or country scores, or the bots, changes the Daily being played that day. Results already saved stay as they are.
- The live Daily streak is remembered per browser: on a new device it appears after that day's match is saved.
- Mapple answers can be looked up or scripted. The server only refuses runs faster than 0.4 seconds per right answer, and a guest can replay the Mapple daily in another browser before signing in to save one.
- Crew believes what is pasted or typed (typed results say so): it is for friends, not for strangers. The readers know the share text of nine outside games, and a site that changes its text needs a new reader (`GAMES` and `readShares` in `src/engine/crew.ts`); typing always works.
- A server that crashes loses the lot being played: the room comes back as it was when that lot began, or the one before if lots went by within seconds. Without Firestore (local development) a restart ends live games.
- Whoever has a room's code can watch it as a TV. They see what every player sees, and phones in the room turn into paddles until somebody presses "Show everything here".
- Render Free sleeps when idle, so the first visit can take up to a minute.
- The first download is 290 kB of script (gzipped) plus fonts. Flags, charts, Mapple's map and Google sign-in follow in the background.
- After a deploy, a returning visitor whose server is asleep sees the previous version until the next load.
- GitHub may not offer branch protection for a private repository on a free plan, so "no direct pushes to `main`" is a convention.

- Pass & Play matches of Squadle are not saved to an account: `firestore.rules` would have to allow the mode first.
- Pass & Play matches saved to an account do not say which commission or game was played: `firestore.rules` would have to allow the fields first.

## Roadmap (all free)
See [the gameplay plan](docs/plans/2026-12-22-gameplay-plan.md). In order:
1. Done: faster, livelier matches
2. Done: commissions, optional three-factor scoring
3. Done: Daily Auctionle and practice against bots
4. Done: hidden information, off by default

Next: play real matches with and without the phase 4 options, and of Hot Potato, before adding anything else.

Maintenance done on 2026-12-22: charts split from the first download, Express 5, lucide-react 1.x.
