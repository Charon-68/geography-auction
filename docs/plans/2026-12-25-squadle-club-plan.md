# Your club: why people come back to Squadle

Squadle was a good evening's game. After the results nothing was left of it. This plan gives every player a club that grows with everything they play, three short games a day, and a season that always wants one more go.

## What other football games do
Looked at on 2026-12-25, from their own pages, guides and reviews.

| Game | What brings people back | In Squadle |
| :-- | :-- | :-- |
| [EA FC Ultimate Team](https://help.ea.com/en/articles/ea-sports-fc/ultimate-team-objectives/) | Daily, weekly and season objectives; levels with rewards; cards to collect | Missions, manager levels, an album |
| [Fantasy Premier League](https://www.premierleague.com/en/news/4362027) | A captain, chips to time well, a transfer window, leagues of friends | Captain, one new scouting list, a transfer window, big-match plans |
| [38-0](https://38-0-game.com/) | Draft an all-time eleven, simulate the season, chase the perfect one; the same draft for everybody once a day | Season, Daily Season, a perfect 14-0 |
| [Who Are Ya?](https://www.renderfoot.com/games/who-are-ya), [Footle](https://alternativeto.net/software/footle/about/) | One mystery footballer a day, clues by country, club and position, a grid to share | Daily Mystery |
| [Sofascore Games](https://www.sofascore.com/news/sofascore-games-daily-football-puzzles-are-here), [playfootball.games](https://playfootball.games/guides/how-to-play-missing-11) | Several short puzzles in one place, new every day | Today's hat-trick: three dailies on one page |
| [Top Eleven](https://apps.apple.com/app/id459035295) | A club of your own that climbs; auctions with others | Your club, six divisions |
| [Duolingo](https://blog.duolingo.com/improving-the-streak) (not football) | A streak, which works better with some slack | A streak with a rest day each week |

## Features
1. **Your club**: a name, a crest and a pitch, with more to choose from as the manager's level rises.
2. **Today's hat-trick**: Daily Auction, Daily Mystery and Daily Season. All three score a bonus.
3. **Season**: choose a formation, draft an eleven from lists of three with the ratings hidden, name a captain, then play 14 matches. Three big matches ask for a plan against a rival with habits, and a transfer window opens halfway.
4. **Career**: six divisions from the Park League to the Top Flight, with promotion and relegation.
5. **Mystery**: eight guesses, five clues each, a hint after the fifth, a grid to share. Practice without end.
6. **Higher or Lower**: two footballers, one hidden rating, until the first mistake. The steps get smaller.
7. **Album**: everybody you sign stays, with their rating. Clubs and countries are sets to complete.
8. **Missions**: three a day, one of them quick, and one for the week.
9. **Trophies** for the feats people talk about.
10. **A streak that forgives** one missed day in any seven.
11. **Rewards on every result**, in Pass & Play and online too: what was earned, who is new in the album.
12. **Challenge links**: a friend gets the same season and the points to beat.
13. **The club travels with the account**, and works without one.

## Left out on purpose
- **Packs, wheels, coins, anything to buy or gamble with.** Cards come from playing, and it always says for what.
- **Guilt**: no "you will lose your streak", no notifications, no timer that needs a visit at a certain hour.
- **Pay or wait**: every game can be played as often as somebody likes.
- **A 3x3 club grid.** Our lists hold the clubs a footballer is known for, not all of them, so right answers would be refused.
- **Matches on real fixtures**: that needs a paid data feed.

## Decisions
- `src/engine/club.ts` turns an event ("this auction was won with these five") into the next club and what it earned. Games only report events.
- A club is made of things that can be merged in any order: first days, daily logs, highest counts. That is why there is no money in it. Two devices on the same day keep the higher log of the two.
- A season is a pure replay of its seed and the player's choices, like the Daily.
- Nothing here is ranked against others, so the server trusts the browser, and only checks the shape.
