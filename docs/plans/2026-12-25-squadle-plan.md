# Squadle: an auction of football players

The auction of Auctionle, with 293 footballers instead of places, on a page of its own (`/football`). Built on 2026-12-25.

## What it is
- **The same auction.** Pass & Play, computer players, online rooms, sealed lots, field notes, TV mode, Hot Potato, the reveal and the results all work as they do with cities. `footballers` is a third `GameMode`, and a footballer is a `City` with a position, clubs and an era.
- **Three squad sizes:** five, seven or eleven a side. **Three decks:** everybody, modern (made their name since about 2010) and legends.
- **Positions.** The best formation is found by itself (`squadReport`). Out of position a footballer keeps 85% one line away, 65% two lines away, and 35% in or out of goal. Some are at home in two positions.
- **Chemistry.** One point (of 100 a footballer) for each teammate from the same country or one of the same clubs, up to three for each footballer.
- **Four briefs:** Classic, Showtime, Silverware and Grafters, which count three factors as the commissions do.
- **A fair deck.** As many of each position as the squads need, one goalkeeper for each player, and a third each of the best, the middle and the rest. Replacements and free footballers go where a squad has gaps.
- **The Squadle Cup.** After the results the squads play a league and a final. It follows from the squads and a round number, so every screen in a room sees the same goals. It changes nothing about who won.
- **Daily Squadle.** Twelve footballers, the same for everybody, three to collect, on ratings alone. Kept in the browser with its streak; no leaderboard.

## Decisions
- **Ten factors that fit every position**, or no goalkeeper could match a forward: "end product" is a save for one and a goal for the other. The ratings are an opinion, as those of the cities are.
- **Clubs a player is known for, never "current club".** That would be wrong after every transfer window.
- **Positions never forbid a bid.** They only count in the score, so the rules of the auction in `turns.ts` stayed as they are.
- **No ranking.** Squadle results are not comparable with places, so they never write the leaderboard. Verified online matches go into the history.
- **A Pass & Play match stays in the browser**, also for a signed-in player: `firestore.rules` only allow `cities` and `countries`. To change that, allow `footballers` there, deploy the rules, and take out the check in `App.tsx`.
- **Photos** come from Wikipedia like those of the places. All 293 articles were checked on 2026-12-25; three have no photo and show their flag (Taibi, Djimi Traoré, Emmerich).
- England and Scotland have their own flags. Wales and Northern Ireland show the Union Flag.

## Balance
Simulated with computer players only: about 25 of 1,650 rating points are lost to positions in five-a-side, chemistry adds about 20, and the auction's champion wins the cup in about half of four-player games. Whether it is fun is still open.

## Open
- Playtests, above all of eleven a side: with four players that is 44 lots.
- The women's game deserves a deck of its own.
