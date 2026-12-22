// Pure rules and formatting; no server or emulator needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cashPerSlot, computeGameAnalytics, scoreInsight } from '../src/engine/auction';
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
  const [before, after] = [fairValues(match(160)), fairValues(match(210))];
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

test('scoreInsight names the highest and lowest factors, earlier one on a tie', () => {
  const c = { ...city('c', 300), scores: [30, 48, 30, 30, 19, 48, 30, 19, 30, 30] as City['scores'] };
  assert.equal(scoreInsight(c), 'Carried by Infrastructure 48, held back by Safety 19.');
});

test('the share receipt has the result and leaves out a bargain nobody made', () => {
  const url = 'https://example.test';
  const text = buildReceiptText(computeGameAnalytics(match(180), 3, 500), 'countries', url);
  for (const part of ['Countries', 'Champion: B', '1,010 / 1,500', 'Best bargain', url]) {
    assert.ok(text.includes(part), `${part}\n${text}`);
  }
  const free = [player('A', 500, [lot('f', 300, 0, true)])];
  assert.ok(!buildReceiptText(computeGameAnalytics(free, 1, 500), 'cities', url).includes('bargain'));
});
