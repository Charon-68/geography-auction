// Daily Auctionle rules; no server or emulator needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSeededRng, dailyMode, dailySeed, dailyStandings, getUtcDayKey, isLimitList, isOpenDay, maxLimit, playDaily, playersAfterLot, resolveSealedLot,
  DAILY_LOTS, DAILY_PICKS, DAILY_RIVALS, type DailyState,
} from '../src/engine/daily';
import type { DailyEntry } from '../src/types/multiplayer';
import { liveDailyStreak, loadDaily, storeDaily } from '../src/utils/dailySave';
import { reviewDaily } from '../src/engine/bestDaily';
import { formatPoints } from '../src/engine/auction';
import { buildDailyShareText } from '../src/utils/share';

const day = (n: number) => getUtcDayKey(new Date(Date.UTC(2026, 0, 1 + n)));

/** Plays a whole day; `decide` sees what a player sees plus the sealed score. */
function playThrough(dayKey: string, decide: (state: DailyState, lot: number) => number) {
  const [seed, mode] = [dailySeed(dayKey), dailyMode(dayKey)];
  const limits: number[] = [];
  let state = playDaily(seed, mode, limits);
  while (state.current) {
    limits.push(decide(state, limits.length));
    state = playDaily(seed, mode, limits);
  }
  return { state, limits, seed, mode };
}

/** Judges a lot roughly right and spreads the money over the open slots. */
const averageBidder = (dayKey: string) => (state: DailyState, lot: number) => {
  const rng = createSeededRng(`human:${dayKey}:${lot}`);
  const me = state.players[0];
  const seen = state.current!.total + (rng() + rng() - 1) * 130;
  const perSlot = me.balance / (DAILY_PICKS - me.cities.length);
  return Math.min(maxLimit(me), Math.max(10, Math.round((perSlot * Math.max(0.05, (seen - 125) / 160)) / 10) * 10));
};

test('a sealed lot goes to the highest maximum at $10 over the next one', () => {
  const lot = (...limits: number[]) => resolveSealedLot(limits.map((limit, i) => ({ playerId: `p${i}`, limit })));
  assert.deepEqual(lot(100, 250, 180), { winnerId: 'p1', price: 190 });
  assert.deepEqual(lot(200, 200, 50), { winnerId: 'p0', price: 200 }, 'a tie goes to the earlier seat, never above its maximum');
  assert.deepEqual(lot(0, 90, 0), { winnerId: 'p1', price: 10 }, 'nobody else wants it');
  assert.equal(lot(0, 0), null);
});

test('the same day and limits always replay to the same match', () => {
  const { state, limits, seed, mode } = playThrough(day(3), averageBidder(day(3)));
  assert.deepEqual(playDaily(seed, mode, limits), state);
  assert.notDeepEqual(playDaily(dailySeed(day(5)), mode, []).current, playDaily(seed, mode, []).current);
  assert.notEqual(dailyMode(day(3)), dailyMode(day(4)));
});

test('every sale records what each player offered, and the table can be shown as it stood then', () => {
  const { state } = playThrough(day(2), averageBidder(day(2)));
  for (const [i, lot] of state.lots.entries()) {
    if (lot.price === 0) assert.deepEqual(lot.bids, []);
    else assert.deepEqual(resolveSealedLot(lot.bids), { winnerId: lot.winnerId, price: lot.price });
    const table = playersAfterLot(state, i + 1);
    assert.equal(table.reduce((n, p) => n + p.cities.length, 0), i + 1);
    assert.equal(table.reduce((n, p) => n + p.balance, 0), 4000 - state.lots.slice(0, i + 1).reduce((n, l) => n + l.price, 0));
  }
  assert.deepEqual(playersAfterLot(state, state.lots.length), state.players);
  assert.deepEqual(state.players.slice(1).map((p) => p.name), DAILY_RIVALS.map((r) => r.name));
});

test('every match fills all portfolios and nobody overspends, whatever the player does', () => {
  const styles: ((state: DailyState, lot: number) => number)[] = [() => 0, () => 1000, (_s, lot) => (lot % 2 ? 0 : 500)];
  for (let n = 0; n < 40; n++) {
    for (const style of styles) {
      const { state, limits } = playThrough(day(n), style);
      assert.ok(limits.length >= 3 && limits.length <= 12);
      const ids = state.players.flatMap((p) => p.cities.map((c) => c.city.id));
      assert.equal(new Set(ids).size, 4 * DAILY_PICKS);
      for (const p of state.players) {
        assert.equal(p.cities.length, DAILY_PICKS, p.name);
        assert.equal(p.balance, 1000 - p.cities.reduce((sum, c) => sum + c.price, 0));
        assert.ok(p.balance >= 0);
      }
    }
  }
});

test('money for the remaining slots is held back', () => {
  const start = playDaily(dailySeed(day(0)), dailyMode(day(0)), []);
  assert.equal(maxLimit(start.players[0]), 980);
  const { state } = playThrough(day(0), () => 1000);
  assert.ok(state.players[0].cities[0].price <= 980);
});

test('only whole $10 steps up to the starting cash count as limits', () => {
  assert.ok(isLimitList([]) && isLimitList([0, 10, 1000]));
  for (const bad of [null, 'x', { length: 1 }, [15], [-10], [1010], ['10'], [NaN], [null], Array(13).fill(0)]) {
    assert.ok(!isLimitList(bad), JSON.stringify(bad));
  }
});

test('the best game of a day is the same for everybody, really playable, and never below the player', () => {
  for (const dayKey of ['2026-12-24', '2026-12-25', '2026-12-26']) {
    const [seed, mode] = [dailySeed(dayKey), dailyMode(dayKey)];
    const scoreOf = (limits: number[]) => playDaily(seed, mode, limits).players[0].cities.reduce((sum, c) => sum + c.city.total, 0);
    const mine: number[] = Array(DAILY_LOTS).fill(340);
    const review = reviewDaily(seed, mode, mine);
    assert.ok(isLimitList(review.limits));
    assert.equal(scoreOf(review.limits), review.score);
    assert.equal(reviewDaily(seed, mode, Array(DAILY_LOTS).fill(0)).score, review.score, 'whatever the player did');
    for (const amount of [0, 200, 340, 600, 1000]) assert.ok(review.score >= scoreOf(Array(DAILY_LOTS).fill(amount)), `${dayKey} at $${amount}`);

    // The costliest bid: up to there the player could still have had more.
    const { costliest } = review;
    assert.ok(costliest && costliest.points > 0);
    assert.deepEqual(costliest.limits.slice(0, costliest.lot), mine.slice(0, costliest.lot));
    assert.notEqual(costliest.limits[costliest.lot], mine[costliest.lot]);
    assert.ok(scoreOf(costliest.limits) - scoreOf(mine) >= costliest.points);

    const perfect = reviewDaily(seed, mode, review.limits);
    assert.deepEqual([perfect.score, perfect.costliest], [review.score, null], 'nothing to say about a perfect game');
  }
});

test('yesterday stays open for ten minutes after UTC midnight', () => {
  const at = (time: string) => Date.parse(`2026-03-01T${time}Z`);
  assert.ok(isOpenDay('2026-03-01', at('00:05:00')));
  assert.ok(isOpenDay('2026-02-28', at('00:09:59')));
  assert.ok(!isOpenDay('2026-02-28', at('00:10:00')));
  assert.ok(!isOpenDay('2026-03-02', at('23:59:00')));
});

test('over 500 days each bot wins 10 to 40% against an average bidder', () => {
  const wins = [0, 0, 0, 0];
  for (let n = 0; n < 500; n++) {
    const { state } = playThrough(day(n), averageBidder(day(n)));
    wins[state.players.findIndex((p) => p.id === dailyStandings(state)[0].player.id)]++;
  }
  wins.forEach((w, seat) => assert.ok(w >= 50 && w <= 200, `seat ${seat} won ${w} of 500`));
});

test('the share text shows the result without naming a lot', () => {
  const { state } = playThrough(day(1), averageBidder(day(1)));
  const text = buildDailyShareText(state, day(1), 'https://example.test');
  const mine = dailyStandings(state).find((s) => s.player.id === state.players[0].id)!;
  assert.ok(text.includes(day(1)) && text.includes(`${formatPoints(mine.totalScore)} / 300`), text);
  assert.equal(text.match(/🟩|🟨|🟥/gu)?.length, DAILY_PICKS);
  for (const { city } of state.players.flatMap((p) => p.cities)) assert.ok(!text.includes(city.name), city.name);
});

test('a shared browser keeps one Daily for every account and one for guests', () => {
  const kept = new Map<string, string>();
  const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  Object.assign(globalThis, { window: { localStorage } });
  const dayKey = getUtcDayKey();
  const entry = { streak: 3 } as DailyEntry;

  storeDaily({ dayKey, limits: [100, 0], uid: 'ben', entry });
  assert.deepEqual([loadDaily(null).limits, loadDaily('ann').limits], [[], []], 'a guest and another account can play');
  storeDaily({ ...loadDaily('ann'), limits: [50] });
  assert.deepEqual([loadDaily('ben').entry, liveDailyStreak('ben')], [entry, 3], 'and take nothing from the first one');
  assert.deepEqual([loadDaily('ann').limits, loadDaily(null).limits], [[50], []]);
  assert.deepEqual(loadDaily().limits, [50], 'until sign-in has loaded, the last player is the likely one');

  storeDaily({ ...loadDaily(null), limits: [70] });
  assert.deepEqual(loadDaily('ann').limits, [50]);
  storeDaily(loadDaily('cleo'));
  assert.deepEqual([loadDaily('cleo').limits, loadDaily(null).limits, loadDaily('dan').limits], [[70], [], []], 'a guest who signs in takes the game along, once');

  // Stored by the version before this one: a single save, without a name until it was finished.
  kept.set('meridian_daily_v1', JSON.stringify({ dayKey, limits: [30, 40] }));
  assert.deepEqual([loadDaily('ann').limits, loadDaily(null).limits], [[30, 40], [30, 40]]);
  kept.set('meridian_daily_v1', JSON.stringify({ dayKey, limits: [30, 40], uid: 'ben', entry }));
  assert.deepEqual([loadDaily('ben').entry, loadDaily('ann').limits], [entry, []]);
});
