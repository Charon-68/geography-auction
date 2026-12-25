import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeGameAnalytics, createNewGameState, getMinRequiredBid } from '../src/engine/auction';
import { botMove, seatBots } from '../src/engine/bots';
import { createSeededRng } from '../src/engine/daily';
import { canUndo, grantFreePicks, nextLot, passTurn, placeBid, undoTurn, withUndo } from '../src/engine/turns';
import type { AuctionGameState, Player } from '../src/types/game';
import { ownStanding, parseLocalMatch } from '../src/utils/localMatch';
import { parseSettings } from '../src/utils/settings';

function table(balances: number[], options: { picks?: number; hotPotato?: boolean; bots?: boolean[] } = {}): AuctionGameState {
  const { picks = 2, hotPotato = false, bots = [] } = options;
  const state = createNewGameState(balances.map((_, i) => `P${i + 1}`), 'cities', false, false, 1000, picks, 'classic', hotPotato);
  return {
    ...state,
    phase: 'BIDDING',
    botSeed: 'test',
    openingPlayerId: 'player-1',
    activePlayerId: 'player-1',
    players: seatBots(state.players.map((p, i) => ({ ...p, balance: balances[i] })), bots),
  };
}

test('a bid moves the turn on, and players who cannot top it pass at once', () => {
  const open = table([500, 40, 500]);
  const bid = placeBid(open, 50);
  assert.deepEqual([bid.currentBid, bid.highestBidderId, bid.activePlayerId], [50, 'player-1', 'player-3']);
  assert.deepEqual(bid.passedPlayerIds, ['player-2']);
  assert.deepEqual(bid.bidHistory.map((b) => [b.playerId, b.type]), [['player-1', 'bid'], ['player-2', 'pass']]);

  const sold = passTurn(bid);
  assert.equal(sold.phase, 'SOLD_BANNER');
  assert.deepEqual([sold.players[0].balance, sold.players[0].cities.length, sold.lastSold?.price], [450, 1, 50]);
});

test('a bid nobody can top sells the lot', () => {
  const sold = placeBid(table([500, 40, 55]), 50);
  assert.deepEqual([sold.phase, sold.lastSold?.playerId, sold.bidHistory.length], ['SOLD_BANNER', 'player-1', 3]);
});

test('moves that are not allowed change nothing', () => {
  const open = table([100, 100]);
  for (const amount of [0, 5, 110, 10.5, NaN]) assert.equal(placeBid(open, amount), open, String(amount));
  const raised = placeBid(open, 50);
  assert.equal(placeBid(raised, 55), raised, 'a raise is at least $10');
  assert.equal(passTurn({ ...open, phase: 'SOLD_BANNER' }).phase, 'SOLD_BANNER');
  assert.equal(grantFreePicks(open), open);
});

test('a lot nobody wants is replaced, and the same player opens again', () => {
  const unsold = passTurn(passTurn(table([100, 100])));
  assert.deepEqual([unsold.phase, unsold.unsoldHistory.length, unsold.soldCount], ['UNSOLD_BANNER', 1, 0]);
  const next = nextLot(unsold);
  assert.deepEqual([next.phase, next.lotNumber, next.isReplacementLot, next.openingPlayerId], ['REVEALING', 2, true, 'player-1']);
});

test('the last player fills up for free, then the reveal opens', () => {
  let state = table([100, 100]);
  for (let i = 0; i < 2; i++) state = { ...nextLot(passTurn(placeBid({ ...state, activePlayerId: 'player-1' }, 10))), phase: 'BIDDING' };
  const free = nextLot({ ...state, phase: 'SOLD_BANNER', currentCity: null, autoAwardQueue: null });
  assert.deepEqual([free.phase, free.autoAwardQueue?.playerId, free.autoAwardQueue?.cities.length], ['AUTO_AWARD', 'player-2', 2]);
  const done = nextLot(grantFreePicks(free));
  assert.equal(done.phase, 'REVEAL_CEREMONY');
  assert.ok(done.players.every((p) => p.cities.length === 2));
});

test('with nobody able to open, free picks go to the shortest portfolio one at a time', () => {
  const free = nextLot({ ...table([5, 0]), phase: 'SOLD_BANNER' });
  assert.deepEqual([free.phase, free.autoAwardQueue?.reason, free.autoAwardQueue?.cities.length], ['AUTO_AWARD', 'no_funds', 1]);
});

test('players who have gone get their places free once nobody else needs any', () => {
  const full = table([100, 500, 500, 500]);
  full.players[0].cities = full.deck.slice(0, 2).map((city, i) => ({ city, price: 10, lotNumber: i + 1, isFreeAutoAward: false, bidCount: 1 }));
  const gone = ['player-2', 'player-3', 'player-4'];
  assert.equal(nextLot({ ...full, phase: 'SOLD_BANNER' }, gone).phase, 'REVEALING', 'they have one more lot to come back');

  const unsold: AuctionGameState = { ...full, phase: 'UNSOLD_BANNER' };
  assert.equal(nextLot(unsold, ['player-2', 'player-3']).phase, 'REVEALING', 'player 4 can still bid');
  let state = nextLot(unsold, gone);
  for (const taker of gone) {
    assert.deepEqual([state.phase, state.autoAwardQueue?.playerId, state.autoAwardQueue?.cities.length], ['AUTO_AWARD', taker, 2]);
    state = nextLot(grantFreePicks(state), gone);
  }
  assert.equal(state.phase, 'REVEAL_CEREMONY');
  assert.ok(state.players.every((p) => p.cities.length === 2));
});

test('after ten lots in a row that nobody wanted, the missing places are free', () => {
  /** The next lot, and nobody bids on it. */
  const unwanted = (state: AuctionGameState): AuctionGameState => {
    let lot: AuctionGameState = { ...nextLot(state), phase: 'BIDDING' };
    while (lot.phase === 'BIDDING') lot = passTurn(lot);
    return lot;
  };
  let state = passTurn(passTurn(table([500, 500], { picks: 3 })));
  for (let i = 0; i < 8; i++) state = unwanted(state);
  assert.equal(state.unsoldHistory.length, 9);
  const bought = passTurn(placeBid({ ...nextLot(state), phase: 'BIDDING' }, 10));
  assert.equal(bought.phase, 'SOLD_BANNER');

  state = bought;
  for (let i = 0; i < 9; i++) state = unwanted(state);
  assert.equal(nextLot(state).phase, 'REVEALING', 'a sale starts the count again');
  state = nextLot(unwanted(state));
  const buyer = bought.lastSold!.playerId;
  const other = bought.players.find((p) => p.id !== buyer)!.id;
  for (const [playerId, count] of [[other, 3], [buyer, 2]] as const) {
    assert.deepEqual([state.phase, state.autoAwardQueue?.playerId, state.autoAwardQueue?.cities.length], ['AUTO_AWARD', playerId, count]);
    state = nextLot(grantFreePicks(state));
  }
  assert.equal(state.phase, 'REVEAL_CEREMONY');
  assert.deepEqual(state.players.map((p) => [p.cities.length, p.balance]), bought.players.map((p) => [3, p.balance]));
});

test('free places come from the weaker half of what is left, and each only once', () => {
  const seen = new Set<string>();
  const deal = (start: AuctionGameState, count: number) => {
    const left = [...start.deck, ...start.reserveDeck].sort((a, b) => a.total - b.total);
    const next = nextLot(start);
    const free = next.autoAwardQueue!.cities;
    assert.equal(free.length, count);
    const best = left[Math.ceil(left.length / 2) - 1].total;
    assert.ok(free.every((c) => c.total <= best), `${free.map((c) => c.total)} is above ${best}`);
    const after = [...next.deck, ...next.reserveDeck].map((c) => c.id);
    assert.deepEqual([...after, ...free.map((c) => c.id)].sort(), left.map((c) => c.id).sort());
    free.forEach((c) => seen.add(c.id));
  };
  for (let i = 0; i < 20; i++) {
    const last = table([500, 500], { picks: 3 });
    last.players[0].cities = last.deck.splice(0, 3).map((city, n) => ({ city, price: 10, lotNumber: n + 1, isFreeAutoAward: false, bidCount: 1 }));
    deal({ ...last, phase: 'SOLD_BANNER' }, 3);
    deal({ ...table([5, 0]), phase: 'SOLD_BANNER' }, 1);
  }
  assert.ok(seen.size > 30, 'not always the same few');
});

test('undo takes back the last human move, along with what the computer did since', () => {
  const start = table([500, 500, 500], { bots: [false, true, true] });
  assert.equal(canUndo(start), false);
  let state = withUndo(start, placeBid(start, 10));
  state = withUndo(state, placeBid(state, 20));
  state = withUndo(state, placeBid(state, 30));
  assert.equal(state.lotUndoStack.length, 3);
  const back = undoTurn(state);
  assert.deepEqual([back.activePlayerId, back.currentBid, back.bidHistory.length, canUndo(back)], ['player-1', 0, 0, false]);
});

/** The most a person pays for a place with that total. */
type Plan = (me: Player, total: number) => number;

function playOut(state: AuctionGameState, plan?: Plan): { turns: number; state: AuctionGameState } {
  for (let turns = 0; turns < 20_000; turns++) {
    if (state.phase === 'REVEAL_CEREMONY') return { turns, state };
    if (state.phase === 'REVEALING') state = { ...state, phase: 'BIDDING' };
    else if (state.phase === 'AUTO_AWARD') state = nextLot(grantFreePicks(state));
    else if (state.phase !== 'BIDDING') state = nextLot(state);
    else {
      const me = state.players.find((p) => p.id === state.activePlayerId)!;
      const least = getMinRequiredBid(state.currentBid);
      const amount = me.bot || !plan ? botMove(state) : least <= Math.min(me.balance, plan(me, state.currentCity!.total)) ? least : null;
      const next = amount === null ? passTurn(state) : placeBid(state, amount);
      assert.notEqual(next, state, `a computer player tried ${amount}, which is not allowed`);
      state = next;
    }
  }
  throw new Error('the match never ended');
}

test('computer players only make legal moves and always finish with full portfolios', () => {
  for (const hotPotato of [false, true]) {
    for (let i = 0; i < 40; i++) {
      const seats = 2 + (i % 7);
      const { state } = playOut({
        ...table(Array(seats).fill(1000), { picks: 6, hotPotato, bots: Array(seats).fill(true) }),
        botSeed: `game ${i}`,
      });
      assert.ok(state.players.every((p) => p.cities.length === 6 && p.balance >= 0));
    }
  }
});

test('one simple plan does not beat the computer players most of the time', (t) => {
  t.mock.method(Math, 'random', createSeededRng('the same games every time'));
  const winsOf = (plan: Plan, seats: number, picks: number, hotPotato: boolean, games: number) => {
    let wins = 0;
    for (let i = 0; i < games; i++) {
      const me = i % seats;
      const { state } = playOut({ ...table(Array(seats).fill(1000), { picks, hotPotato, bots: Array.from({ length: seats }, (_, s) => s !== me) }), botSeed: `game ${i}` }, plan);
      if (computeGameAnalytics(state.players, picks, 1000).standings[0].player.id === state.players[me].id) wins++;
    }
    return wins / games;
  };
  // Both players know every score, which nobody does.
  const savesForTheBest: Plan = (me, total) => (total >= 380 ? me.balance * 0.55 : total >= 300 ? 10 : 0);
  const savesForTheWorst: Plan = (me, total) => (total < 245 ? me.balance * 0.6 : 0);
  const [best, worst] = [winsOf(savesForTheBest, 8, 3, false, 100), winsOf(savesForTheWorst, 4, 6, true, 300)];
  assert.ok(best < 0.5, `saving up for the best places won ${best}`);
  assert.ok(worst < 0.62, `saving up against the worst places won ${worst}`);
});

test('a computer player keeps its mind made up, and sits out for people', () => {
  const state = table([1000, 1000], { bots: [true, false] });
  assert.equal(botMove(state), botMove(structuredClone(state)));
  assert.equal(botMove({ ...state, activePlayerId: 'player-2' }), null);
});

test('an unfinished match survives storage; damaged, old or finished ones are ignored', () => {
  const state = placeBid(table([500, 500]), 20);
  const now = Date.now();
  const raw = JSON.stringify({ savedAt: now, state });
  assert.deepEqual(parseLocalMatch(raw, now), JSON.parse(JSON.stringify(state)));
  assert.equal(parseLocalMatch(raw, now + 8 * 86_400_000), null);
  assert.equal(parseLocalMatch(JSON.stringify({ savedAt: now, state: { ...state, phase: 'RESULTS' } }), now), null);
  assert.equal(parseLocalMatch(JSON.stringify({ savedAt: now, state: { ...state, players: [{}] } }), now), null);
  for (const junk of [null, '', '{', 'null', '[]', '{"savedAt":1}']) assert.equal(parseLocalMatch(junk, now), null);
});

test('stored settings fall back one by one', () => {
  const defaults = parseSettings(null);
  assert.deepEqual([defaults.names.length, defaults.budget, defaults.picks, defaults.soundEnabled], [4, 1000, 6, true]);
  const mixed = parseSettings(JSON.stringify({ names: ['Ana', 'Bo'], bots: [false, true], budget: -5, picks: 99, mode: 'countries', commission: 'constructor', soundEnabled: false, musicVolume: 7, effects: 0 }));
  assert.deepEqual(
    [mixed.names, mixed.bots, mixed.budget, mixed.picks, mixed.mode, mixed.commission, mixed.soundEnabled, mixed.musicVolume, mixed.effects],
    [['Ana', 'Bo'], [false, true], 1000, 6, 'countries', 'classic', false, 0.1, 0]
  );
  const musicFrom = (stored: object) => parseSettings(JSON.stringify(stored)).musicVolume;
  assert.deepEqual([musicFrom({ music: 0.5 }), musicFrom({ music: 0 }), musicFrom({ musicVolume: 0.5 })], [0.1, 0, 0.5], 'only the old default moves');
  assert.deepEqual(parseSettings(JSON.stringify({ names: ['Ana', 'Bo'], bots: [true, true] })).bots, [false, false], 'somebody has to play');
  for (const junk of ['{', 'null', '[]', '7']) assert.deepEqual(parseSettings(junk), defaults);
});

test('an account gets the score of its own seat, also when a friend on the same device wins', () => {
  const own = (bots: boolean[]) => {
    const { deck, players } = table([100, 100, 100], { bots });
    const [worst, middle, best] = [...deck].sort((a, b) => a.total - b.total);
    const seats = players.map((p, i) => ({ ...p, cities: [{ city: [worst, best, middle][i], price: 10, lotNumber: i + 1, isFreeAutoAward: false, bidCount: 1 }] }));
    const { standings } = computeGameAnalytics(seats, 1, 100);
    assert.equal(standings[0].player.id, 'player-2');
    return ownStanding(seats, standings).player.id;
  };
  assert.equal(own([false, false, false]), 'player-1');
  assert.equal(own([true, false, false]), 'player-2', 'a computer in the first seat is nobody');
  assert.equal(own([false, true, true]), 'player-1');
});
