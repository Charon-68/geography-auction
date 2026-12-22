# Hot Potato: a mode where you pay to pass a place on

**Goal:** a second game for Pass & Play and online rooms. Instead of bidding to win a place, players pay to push it away. Whoever will not or cannot push it further receives it.

**Status:** built with this plan. See `STATUS.md` for what has been checked.

## What other games do

| Game | How it works | What we take from it |
| --- | --- | --- |
| High Society (Reiner Knizia; rules on gamecabinet.com) | On a bad card, players raise to avoid it. The first to pass takes the card and gets their bid back. Everyone else loses what they bid. | The whole auction: rising amounts, first to stop takes it, refund for the taker |
| No Thanks! (Thorsten Gimmler; rules on deckades.net) | Pay one chip onto the card to pass it on, or take the card with all chips on it. No chips left means you must take. | Running out of money is what gets you stuck |

The difference between them is where the money goes: to the bank, or to the player who takes the card.

## Rules

1. Everyone starts with the same cash and must end with the same number of places. The highest total score wins, as in the auction.
2. The deck is drawn from the weakest 40% of the pool, so most places are ones you would rather not have.
3. On your turn, **push** (name at least $10 more than the last push) or **take it**.
4. The first player to take it ends the round. They get the place and their own push money back. Everyone else pays their last push to the bank.
5. If you cannot afford the next push, you receive the place at once.
6. The next player round the table starts the next place. A player with a full collection sits out.
7. When one player is left with open slots, they fill up for free, as in the auction. Leftover cash is worth nothing.

### Why these rules (simulated, 3,000 matches for each setup)

- **Money goes to the bank.** In four-player games a bot with good judgement then wins 63 to 71% of matches and one that pushes everything equally wins 3 to 8%. If the taker got the money, those two would win about equally often (33 to 37% and 32 to 35%).
- **The start rotates.** If the taker started the next round, the first seat would win 30 to 35% of four-player games between equal bots. With rotation it wins 27 to 28% (25% would be perfectly fair).
- **A weak deck, not only the very worst.** Bots leave $417 to $522 of $1,000 unspent when the deck is the weakest 30%, and $339 to $367 at 60%. 40% keeps places weak while leaving a few worth taking.

These are simple bots, not people. Playtests decide whether it is fun.

### Strategy for players

- Taking a middling place is fine: everyone has to fill up. Save your cash for the terrible ones.
- The first turn is an advantage: you can take a decent place for nothing.
- Pushing is only free if you end up taking it. Every push you walk away from is paid.
- Watch who is short of cash. They will be stuck soon, so a small raise can be enough.

## Scope

- In: Pass & Play, online rooms, cities and countries, commissions, field notes, auto-push.
- Off in this mode: sealed lots (there are no turns to push on).
- Not ranked: the leaderboard compares auction scores, and a weak deck would always lose. Online matches are still signed and saved to history.
- Not built: a Daily version, bots for this mode.
- No change to `firestore.rules` or indexes. Pass & Play matches saved to an account do not say which mode was played (the same limit commissions have).

## Implementation

One boolean, `hotPotato`, on `RoomSettings` and `AuctionGameState`. The existing slots, free picks, reveal, results and receipts stay as they are.

- [x] **Engine** (`src/engine/hotPotato.ts`, tests in `tests/hotPotato.test.ts`)
  - `buildWeakDeck(playerCount, mode, picks, commission)` returns the same shape as `buildBalancedGameDeck`
  - `pushLot(state, amount)` and `takeLot(state)` return the next state; a finished round is `SOLD_BANNER` with `lastSold.price` 0
  - `lastPushes(bidHistory)` maps each player to the push they stand to pay
  - `nextOpenerId(state, players, wasUnsold)` is shared by both modes
  - `computeGameAnalytics` counts spending as starting cash minus balance, because in this mode no place has a price
- [x] **Server**: `performBidServer` and `performPassServer` hand over to the engine; settings switch sealed lots off; the receipt carries `hotPotato`; no leaderboard write
- [x] **Pass & Play**: the same two engine calls, with undo
- [x] **Screens**: mode picker on the start screen and in the lobby; desk wording (Push, Take it); who paid what after each round; results without prices and bargains; How to play and Rules
- [x] **Checks**: full online match through the API, refund and payment amounts, forced take, no leaderboard entry, browser check at desktop and phone width

## Review focus

- A player who cannot afford the next push must not stall the table.
- The taker's money must not change; everyone else pays exactly their last push, not the sum of their pushes.
- Total collections must still come out equal, including after free picks.
- Two-player games, where every push goes straight back.
- Receipts signed before this release must still verify.
