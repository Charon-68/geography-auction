// What a crew's taps on "This or that" say about its taste, and how an auction uses it. No server needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNewGameState, scoreInsight } from '../src/engine/auction';
import { applyCommission, commissionOf } from '../src/engine/commissions';
import { createSeededRng } from '../src/engine/daily';
import { favoursOf, nextPair, TASTE_PLACES, withTaps, type Taste } from '../src/engine/taste';
import { CITIES } from '../src/data/cities';
import { COUNTRIES } from '../src/data/countries';
import { FACTORS, type City, type FactorKey } from '../src/types/game';

const NONE: Taste = { taps: {}, factors: [] };
const indexOf = (key: FactorKey) => FACTORS.find((f) => f.key === key)!.index;

test('the pairs are two different places of the same kind and a similar level', () => {
  const rng = createSeededRng('pairs');
  for (let n = 0; n < 200; n++) {
    const [a, b] = nextPair(n, rng);
    assert.notEqual(a.id, b.id);
    assert.equal(a.kind ?? 'city', n % 2 ? 'country' : 'city');
    assert.equal(a.kind, b.kind);
    assert.ok(Math.abs(a.total - b.total) <= 40);
    assert.ok(TASTE_PLACES.has(a.id) && TASTE_PLACES.has(b.id));
  }
});

test('three friends who agree are read correctly, whatever they care about', () => {
  for (const wanted of [['beauty', 'culture', 'tourism'], ['safety', 'climate', 'qol'], ['tech', 'economy', 'influence']] as FactorKey[][]) {
    const rng = createSeededRng(wanted.join());
    const worth = (c: City) => wanted.reduce((sum, key) => sum + c.scores[indexOf(key)], 0);
    let taste = NONE;
    for (const uid of ['a', 'b', 'c']) {
      const taps = Array.from({ length: 40 }, (_, n) => {
        const [x, y] = nextPair(n, rng);
        return worth(x) >= worth(y) ? [x.id, y.id] : [y.id, x.id];
      });
      taste = withTaps(taste, uid, taps)!;
    }
    assert.equal(taste.factors.length, 3);
    const found = taste.factors.filter((key) => wanted.includes(key)).length;
    assert.ok(found >= 2, `${wanted} was read as ${taste.factors}`);
  }
});

test('taps are checked, the newest forty of each friend count, and they leave with the friend', () => {
  const rng = createSeededRng('taps');
  const ids = Array.from({ length: 50 }, (_, n) => nextPair(n, rng).map((c) => c.id));
  assert.equal(withTaps(NONE, 'a', ids)!.taps.a.length, 40);
  assert.equal(withTaps(withTaps(NONE, 'a', ids.slice(0, 5))!, 'a', ids.slice(5, 8))!.taps.a.length, 8);
  const [x, y] = ids[0];
  const country = [...TASTE_PLACES.keys()].find((id) => id.startsWith('country-'))!;
  for (const bad of [undefined, 'x', [], [[x]], [[x, x]], [[x, 'atlantis']], [[x, country]], [[x, y, y]], [[x, 7]], Array(51).fill([x, y])]) assert.equal(withTaps(NONE, 'a', bad), null, JSON.stringify(bad)?.slice(0, 60));
  const both = withTaps(withTaps(NONE, 'a', ids.slice(0, 5))!, 'b', ids.slice(5, 9))!;
  assert.deepEqual(Object.keys(withTaps(both, 'a', null)!.taps), ['b']);
});

test('only the three things count, and places that won their duels get a little more', () => {
  const [x, y] = nextPair(0, createSeededRng('favours'));
  const taste = withTaps(withTaps(NONE, 'a', [[x.id, y.id]])!, 'b', [[x.id, y.id]])!;
  const rules = { factors: ['beauty', 'culture', 'climate'] as FactorKey[], favours: favoursOf(taste) };
  assert.ok(rules.favours[x.id] > 0 && rules.favours[x.id] <= 50);
  assert.equal(rules.favours[y.id], -rules.favours[x.id]);

  const scored = new Map(applyCommission(CITIES, 'crew', rules).map((c) => [c.id, c]));
  const plain = (c: City) => Math.round((rules.factors.reduce((sum, key) => sum + c.scores[indexOf(key)], 0) * 10) / 3);
  const other = CITIES.find((c) => !(c.id in rules.favours))!;
  assert.equal(scored.get(other.id)!.total, plain(other));
  assert.equal(scored.get(other.id)!.favour, undefined);
  assert.equal(scored.get(x.id)!.total, Math.min(500, plain(x) + rules.favours[x.id]));
  assert.ok([...scored.values()].every((c) => c.total >= 0 && c.total <= 500 && Number.isInteger(c.total)));
  assert.deepEqual(commissionOf('crew', rules.factors).factors.map((f) => f.key), ['beauty', 'culture', 'climate']);
  assert.match(scoreInsight({ ...scored.get(x.id)!, favour: 25 }, 'crew', rules.factors), /^Carried by \S+ [\d.]+, held back by .* Your crew's taps: \+5\.$/);

  const game = createNewGameState(['A', 'B'], 'countries', true, true, 100, 2, 'crew', false, rules);
  assert.deepEqual([game.commission, game.taste], ['crew', rules.factors]);
  const expected = new Map(applyCommission(COUNTRIES, 'crew', rules).map((c) => [c.id, c.total]));
  assert.ok([game.currentCity!, ...game.deck].every((c) => c.total === expected.get(c.id)));
});
