import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  collectCitiesForAutoAward, computeGameAnalytics, createNewGameState, drawNextCity, getEligiblePlayers, getPoolForMode,
} from '../src/engine/auction';
import { buildWeakDeck, lastPushes, nextOpenerId, pushLot, takeLot } from '../src/engine/hotPotato';
import type { AuctionGameState } from '../src/types/game';

const NAMES = ['Ana', 'Ben', 'Cy'];

function start(names = NAMES, budget = 100, picks = 2): AuctionGameState {
  const game = createNewGameState(names, 'countries', true, true, budget, picks, 'classic', true);
  return { ...game, phase: 'BIDDING', openingPlayerId: 'player-1', activePlayerId: 'player-1' };
}

const cash = (s: AuctionGameState) => s.players.map((p) => p.balance);
const counts = (s: AuctionGameState) => s.players.map((p) => p.cities.length);

test('the first to stop pushing takes the place, keeps their money, and everyone else pays their last push', () => {
  let s = start();
  for (const amount of [10, 20, 30, 40]) s = pushLot(s, amount);
  assert.equal(s.activePlayerId, 'player-2');
  assert.deepEqual(cash(s), [100, 100, 100], 'nobody pays before the round ends');
  const place = s.currentCity;
  s = takeLot(s);
  assert.equal(s.phase, 'SOLD_BANNER');
  assert.deepEqual(cash(s), [60, 100, 70]);
  assert.deepEqual(counts(s), [0, 1, 0]);
  assert.equal(s.players[1].cities[0].city, place);
  assert.deepEqual([s.lastSold?.playerId, s.lastSold?.price], ['player-2', 0]);
  assert.deepEqual([...lastPushes(s.bidHistory)], [['player-1', 40], ['player-2', 20], ['player-3', 30]]);
  assert.equal(computeGameAnalytics(s.players, 2, 100).standings.find((x) => x.player.id === 'player-1')?.totalSpent, 40);
});

test('the opener may keep a place without anyone paying', () => {
  const s = takeLot(start());
  assert.deepEqual([cash(s), counts(s)], [[100, 100, 100], [1, 0, 0]]);
});

test('a player who cannot afford the next push receives the place at once', () => {
  let s = start();
  s = { ...s, players: s.players.map((p) => (p.id === 'player-2' ? { ...p, balance: 25 } : p)) };
  s = pushLot(s, 20);
  assert.equal(s.phase, 'SOLD_BANNER');
  assert.equal(s.lastSold?.playerId, 'player-2');
  assert.deepEqual(cash(s), [80, 25, 100]);
});

test('invalid pushes change nothing', () => {
  const s = pushLot(start(), 30);
  for (const amount of [30, 35, 110, NaN, 40.5]) assert.equal(pushLot(s, amount), s, String(amount));
  assert.equal(pushLot({ ...s, phase: 'REVEALING' }, 40).currentBid, 30);
  assert.equal(takeLot({ ...s, phase: 'SOLD_BANNER' }).soldCount, 0);
});

test('two players push straight back and forth', () => {
  let s = start(['Ana', 'Ben']);
  s = pushLot(pushLot(pushLot(s, 10), 20), 30);
  assert.equal(s.activePlayerId, 'player-2');
  assert.deepEqual(cash(takeLot(s)), [70, 100]);
});

test('the start moves round the table, past full players', () => {
  const s = takeLot(start());
  assert.equal(nextOpenerId(s, s.players, false), 'player-2');
  const full = s.players.map((p) => (p.id === 'player-2' ? { ...p, cities: [s.players[0].cities[0], s.players[0].cities[0]] } : p));
  assert.equal(nextOpenerId(s, full, false), 'player-3');
  assert.equal(nextOpenerId({ ...s, hotPotato: false, previousWinnerId: 'player-3' }, s.players, false), 'player-3');
});

test('the deck is weak, unique and big enough', () => {
  for (const mode of ['cities', 'countries'] as const) {
    for (const [players, picks] of [[2, 2], [4, 6], [8, 12]]) {
      const { deck, reserveDeck } = buildWeakDeck(players, mode, picks, 'classic');
      assert.equal(deck.length, players * picks);
      assert.equal(new Set([...deck, ...reserveDeck].map((c) => c.id)).size, deck.length + reserveDeck.length);
      const size = Math.max(players * picks, Math.ceil(getPoolForMode(mode).length * 0.4));
      const cutoff = getPoolForMode(mode).map((c) => c.total).sort((a, b) => a - b)[size - 1];
      assert.ok([...deck, ...reserveDeck].every((c) => c.total <= cutoff));
    }
  }
});

test('whole matches end with equal collections and nobody overdrawn', () => {
  for (let match = 0; match < 200; match++) {
    let s = start(['A', 'B', 'C', 'D'].slice(0, 2 + (match % 3)), 200, 3);
    for (let step = 0; getEligiblePlayers(s.players, 3).length > 1; step++) {
      assert.ok(step < 1000);
      if (s.phase === 'BIDDING') {
        const pushed = Math.random() < 0.7 ? pushLot(s, s.currentBid + 10) : s;
        s = pushed === s ? takeLot(s) : pushed;
        continue;
      }
      const drawn = drawNextCity(s.deck, s.reserveDeck);
      const opener = nextOpenerId(s, s.players, false);
      s = {
        ...s, ...drawn, currentCity: drawn.city, phase: 'BIDDING', currentBid: 0, highestBidderId: null, bidHistory: [],
        openingPlayerId: opener, activePlayerId: opener,
      };
    }
    const last = getEligiblePlayers(s.players, 3)[0];
    const need = last ? 3 - last.cities.length : 0;
    assert.equal(collectCitiesForAutoAward(need, null, s.deck, s.reserveDeck).awarded.length, need);
    assert.ok(cash(s).every((c) => c >= 0));
    assert.ok(counts(s).every((c) => c <= 3));
  }
});
