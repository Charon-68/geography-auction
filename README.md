<div align="center">

<a href="https://huhdle.onrender.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg" />
    <img src="docs/readme/hero-light.svg" width="100%" alt="Huhdle: everyone bids, nobody knows the score. Three cities are auctioned on a world map, then their hidden scores are revealed." />
  </picture>
</a>

<br /><br />

**Geography games to play with friends, and one where the whole world is for sale.**<br />
You get $1000. Tokyo is up. Your friend just bid $400. Are they a genius or a fool?

<a href="https://huhdle.onrender.com"><img src="docs/readme/play.svg" width="230" alt="Play now" /></a>

<sub>Free · no sign-up · no download · 1–8 players · first visit can take a minute while the server wakes up</sub>

</div>

## Warm-up round

Every place has a hidden score out of 100. Pick the higher one, then tap to check.

<details>
<summary><b>Round 1</b> &nbsp; Las Vegas or Cape Town?</summary>
<br />

> **Cape Town, 76.8.** Las Vegas gets 70.8. What happens in Vegas scores in Vegas.

</details>

<details>
<summary><b>Round 2</b> &nbsp; Monaco or Istanbul?</summary>
<br />

> **Monaco, 84.8.** Istanbul gets 81. Close enough that the cheaper one is the better buy.

</details>

<details>
<summary><b>Boss round</b> &nbsp; Paris, New York City or Singapore?</summary>
<br />

> **Singapore, 90.8.** Paris gets 89.6 and New York City 89. Only one city in the game beats it, and it was up for sale at the top of this page.

</details>

**3 of 3?** You are ready to lose money to your friends. **0 of 3?** You are ready to bluff.

## Choose your game

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/readme/auction.webp" alt="An auction in progress: a city, the highest bid, a clock and bid buttons" />
<h3>🔨 Auctionle</h3>
<b>Outbid them. Regret it later.</b><br />
Ten seconds a turn. Scores stay sealed until the last lot is sold.
</td>
<td width="50%" valign="top">
<img src="docs/readme/hot-potato.webp" alt="Hot Potato in progress: push the place on or take it" />
<h3>🥔 Hot Potato</h3>
<b>Nobody wants this city.</b><br />
Pay to push it to the next player, or take it and live with it.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/readme/daily.webp" alt="The Daily: choose your secret maximum for a place" />
<h3>📅 Daily Auctionle</h3>
<b>Same 12 places. Whole world. One try.</b><br />
Set your secret maximum, beat the rivals, share your squares.
</td>
<td width="50%" valign="top">
<img src="docs/readme/mapple.webp" alt="Mapple: a world map filling in as countries are named" />
<h3>🗺️ Mapple</h3>
<b>Name all 197 countries. Go.</b><br />
Five map and flag quizzes and three quick games. Play alone or race your friends.<br />
New to the map? <b>Learn</b> lets you wander it first.
</td>
</tr>
<tr>
<td colspan="2" valign="top">
<img src="docs/readme/squadle.webp" alt="Squadle results: a squad on the pitch with its ratings, gold lines between footballers who share a club or a country" />
<h3>⚽ Squadle</h3>
<b>Same auction, but Pelé is up.</b><br />
Bid for 293 footballers, modern stars and legends. You need a goalkeeper, a shape and some chemistry, and then your squads play for the cup.<br />
Then build <b>your club</b>: draft a new eleven each season, climb six divisions, find the mystery footballer of the day and fill the album.
</td>
</tr>
</table>

**On a call right now?** Open a <b>Hangout</b>: see who has played what today, race each other through the same game, and let the wheel decide the next one.<br />
**Got a group chat?** Start a <b>Crew</b>: three daily games, Wordle and MapTap among them, and one table that remembers who won.<br />
**Nobody around?** Give the other seats to the computer. It guesses scores as badly as people do, and never peeks.<br />
**No signal?** After one visit, everything but online rooms and leaderboards works offline.<br />
**Closed the tab?** Your match is waiting where you left it.

## Your controller

| Key | Move |
| :-- | :-- |
| <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> | Bid, instantly |
| <kbd>P</kbd> | Pass, and pretend you never wanted it |
| <kbd>Space</kbd> | Reveal the next score |
| <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> | Travel the Mapple map |
| <kbd>Esc</kbd> | Back out of anything |
| <kbd>?</kbd> | See every key |

## The world in numbers

| 778 cities | 197 countries | 293 footballers | 10 hidden factors | 10 seconds a turn | $0 to play |
| :-: | :-: | :-: | :-: | :-: | :-: |

## Host your own table

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. No keys or accounts needed.

<details>
<summary><b>Behind the curtain</b> (for developers)</summary>
<br />

React 19 and Vite in the browser, one Express server that owns every online room, and Firebase for sign-in and records. The server checks every ranked score itself, so nobody can invent one.

| | |
| :-- | :-- |
| Check | `npm run lint` and `npm test` (tests need Java 21+ and Chrome) |
| Accounts | Copy `.env.example` to `.env` and fill it in |
| Deploy | [`render.yaml`](render.yaml) runs it on Render's free plan. Merging to `main` goes live. |
| Status | [`STATUS.md`](STATUS.md) |
| Security | [`security_spec.md`](security_spec.md) |
| Redraw the art | `node docs/readme/build.mjs` |

</details>

<div align="center">
<br />

**Going once. Going twice.**

<a href="https://huhdle.onrender.com"><b>Take a seat →</b></a>

</div>
