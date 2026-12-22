// Pure rules and formatting; no server or emulator needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cashPerSlot, computeGameAnalytics, createNewGameState, formatPoints, revealOrder, scoreInsight } from '../src/engine/auction';
import { applyCommission } from '../src/engine/commissions';
import { dealFieldNotes } from '../src/engine/hidden';
import { CITIES } from '../src/data/cities';
import { COUNTRIES } from '../src/data/countries';
import type { AcquiredCity, City, Player } from '../src/types/game';
import { buildReceiptText } from '../src/utils/share';

const city = (id: string, total: number): City => ({
  id, name: id, country: 'X', region: 'X', tier: 'medium', total,
  scores: Array(10).fill(total / 10) as City['scores'],
});
const lot = (id: string, total: number, price: number, isFreeAutoAward = false): AcquiredCity => ({
  city: city(id, total), price, isFreeAutoAward, lotNumber: 1, bidCount: 1,
});
const player = (name: string, balance: number, cities: AcquiredCity[]): Player => ({
  id: name, name, balance, cities, color: '#000',
});

test('cashPerSlot divides the purse over open slots', () => {
  const cities = [1, 2, 3, 4].map((n) => lot(String(n), 300, 100));
  assert.equal(cashPerSlot(player('A', 600, cities), 6), 300);
  assert.equal(cashPerSlot(player('A', 500, cities.slice(0, 3)), 6), 166);
  assert.equal(cashPerSlot(player('A', 600, cities), 4), null);
});

const match = (lowest: number) => [
  player('A', 0, [lot('a1', 420, 300), lot('a2', 310, 160), lot('a3', lowest, 20)]),
  player('B', 0, [lot('b1', 390, 280), lot('b2', 340, 200), lot('b3', 280, 0, true)]),
];
const fairValues = (players: Player[]) =>
  Object.fromEntries(computeGameAnalytics(players, 3, 500).allValuations.map((v) => [v.city.id, v.fairValue]));

test('one weak lot barely moves the fair value of the others', () => {
  const [before, after] = [fairValues(match(160)), fairValues(match(205))];
  for (const id of ['a1', 'a2', 'b1', 'b2']) {
    assert.ok(Math.abs(after[id] - before[id]) / before[id] < 0.05, `${id}: ${before[id]} -> ${after[id]}`);
  }
});

test('fair values of paid lots add up to the money spent; free lots take no share', () => {
  const values = fairValues(match(180));
  const paid = values.a1 + values.a2 + values.a3 + values.b1 + values.b2;
  assert.ok(Math.abs(paid - 960) <= 5, String(paid));
  const withoutFree = match(180);
  withoutFree[1].cities.pop();
  assert.equal(fairValues(withoutFree).a1, values.a1);
  // Nothing bought: still a finite estimate from the starting budgets.
  assert.ok(fairValues([player('A', 500, [lot('f', 300, 0, true)])]).f > 0);
});

test('points are the stored score over five, so lots visibly add up to their total', () => {
  assert.deepEqual([500, 337, 338, 3000].map(formatPoints), ['100', '67.4', '67.6', '600']);
  assert.equal(formatPoints(337 + 338), '135');
  assert.equal(formatPoints(6000), '1,200');
});

test('scoreInsight names the highest and lowest factors, earlier one on a tie', () => {
  const c = { ...city('c', 300), scores: [30, 48, 30, 30, 19, 48, 30, 19, 30, 30] as City['scores'] };
  assert.equal(scoreInsight(c), 'Carried by Infrastructure 9.6, held back by Safety 3.8.');
});

test('the share receipt has the result and leaves out a bargain nobody made', () => {
  const url = 'https://example.test';
  const text = buildReceiptText(computeGameAnalytics(match(180), 3, 500), { mode: 'countries', commission: 'heritage', hotPotato: false }, url);
  for (const part of ['Countries · Heritage', 'Champion: B', '202 / 300', 'Best bargain', url]) {
    assert.ok(text.includes(part), `${part}\n${text}`);
  }
  const free = [player('A', 500, [lot('f', 300, 0, true)])];
  assert.ok(!buildReceiptText(computeGameAnalytics(free, 1, 500), { mode: 'cities', commission: 'classic', hotPotato: false }, url).includes('bargain'));
});

const CLIENTS = ['heritage', 'escape', 'refuge'] as const;

test('classic leaves the pool alone; a commission scores its three factors out of 500', () => {
  assert.equal(applyCommission(CITIES, 'classic'), CITIES);
  const c = { ...city('c', 300), scores: [1, 1, 50, 1, 1, 50, 1, 50, 1, 40] as City['scores'] };
  assert.equal(applyCommission([c], 'heritage')[0].total, 500);
  assert.equal(applyCommission([c], 'escape')[0].total, 467); // 140 * 10 / 3
  assert.equal(applyCommission([c], 'refuge')[0].total, 140);
  assert.equal(c.total, 300, 'the shared pool must not be changed');
});

test('each commission re-tiers the pool and moves the top of the table', () => {
  for (const pool of [CITIES, COUNTRIES]) {
    const top = (cities: City[]) =>
      [...cities].sort((a, b) => b.total - a.total).slice(0, Math.round(cities.length * 0.1)).map((c) => c.id);
    const classicTop = new Set(top(pool));
    for (const id of CLIENTS) {
      const scored = applyCommission(pool, id);
      const share = (tier: City['tier']) => scored.filter((c) => c.tier === tier).length / scored.length;
      for (const [tier, want] of [['high', 0.25], ['medium', 0.45], ['low', 0.3]] as const) {
        assert.ok(Math.abs(share(tier) - want) < 0.05, `${id} ${tier}: ${share(tier)}`);
      }
      const kept = top(scored).filter((c) => classicTop.has(c)).length / classicTop.size;
      assert.ok(kept <= 0.65, `${id} keeps ${kept} of the Classic top 10%`);
    }
  }
});

test('a new game deals lots scored for its commission, Classic by default', () => {
  const classic = createNewGameState(['A', 'B']);
  assert.equal(classic.commission, 'classic');
  const game = createNewGameState(['A', 'B'], 'countries', true, true, 1000, 2, 'refuge');
  assert.equal(game.commission, 'refuge');
  const expected = new Map(applyCommission(COUNTRIES, 'refuge').map((c) => [c.id, c.total]));
  const dealt = [game.currentCity!, ...game.deck, ...game.reserveDeck];
  assert.equal(dealt.length, COUNTRIES.length);
  assert.ok(dealt.every((c) => c.total === expected.get(c.id)));
});

test('scoreInsight ignores factors the client does not count', () => {
  const c = { ...city('c', 300), scores: [50, 1, 30, 30, 30, 44, 30, 20, 30, 30] as City['scores'] };
  assert.equal(scoreInsight(c, 'heritage'), 'Carried by Culture 8.8, held back by Tourism 4.');
});

test('the reveal alternates players and saves each best lot for last', () => {
  const a = player('A', 0, [lot('a1', 420, 1), lot('a2', 310, 1), lot('a3', 180, 1)]);
  const b = player('B', 0, [lot('b1', 280, 1), lot('b2', 390, 1), lot('b3', 340, 1)]);
  assert.deepEqual(revealOrder([a, b], 3), ['a3', 'b1', 'a2', 'b3', 'a1', 'b2']);
  assert.equal(a.cities[0].city.id, 'a1', 'the portfolio order must not be changed');
  // A short portfolio is skipped, not repeated.
  assert.deepEqual(revealOrder([a, player('C', 0, [lot('c1', 300, 1)])], 3), ['a3', 'c1', 'a2', 'a1']);
});

test('field notes show one weak factor each, all different at a table of six', () => {
  const lot = CITIES[0];
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const notes = [...dealFieldNotes(lot, ['a', 'b', 'c', 'd', 'e', 'f']).values()];
    assert.equal(new Set(notes.map((n) => n.factor)).size, 6);
    notes.forEach((n) => seen.add(n.factor));
  }
  assert.deepEqual([...seen].sort(), ['beauty', 'climate', 'culture', 'influence', 'safety', 'tourism']);
  assert.equal(dealFieldNotes(lot, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']).size, 8);
});
