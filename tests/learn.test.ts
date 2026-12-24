// The Learn page's rules; no browser needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  afterAnswer, dealRound, GAP_DAYS, gradeCard, lookAlikes, mergeLearn, pairLookAlikes, parseLearnRecord, ROUND_SIZE, statusOf, tourOrder, type Cards,
} from '../src/engine/learn';
import { regionCodes } from '../src/engine/mapple';
import { searchCountries } from '../src/engine/countryNames';
import { labelSpecs, placeLabels, wrapName } from '../src/utils/mapLabels';

const DAY = 86_400_000;
const NOW = 1_000 * DAY;

test('a known country comes back after ever longer gaps, a missed one starts again', () => {
  let cards: Cards = {};
  let now = NOW;
  for (const gap of [...GAP_DAYS, GAP_DAYS.at(-1)!]) {
    cards = gradeCard(cards, 'FR', true, now);
    assert.equal(cards.FR.due - now, gap * DAY);
    now = cards.FR.due;
  }
  assert.equal(statusOf(cards, 'FR'), 'known');
  cards = gradeCard(cards, 'FR', false, now);
  assert.equal(statusOf(cards, 'FR'), 'learning');
  cards = gradeCard(cards, 'FR', true, now);
  assert.deepEqual(cards.FR, { step: 1, due: now + DAY });
  assert.equal(gradeCard(cards, 'FR', true, now + 1000), cards, 'knowing it again a second later proves nothing');
  assert.equal(statusOf(cards, 'DE'), 'new');
});

test('a round asks missed ones first, then due ones, then new ones, and early repeats last', () => {
  const cards: Cards = { A: { step: 1, due: NOW + DAY }, B: { step: 2, due: NOW - 1 }, C: { step: 0, due: NOW - DAY }, D: { step: 3, due: NOW - DAY } };
  assert.deepEqual(dealRound(cards, ['A', 'B', 'X', 'C', 'D', 'Y'], NOW), ['C', 'D', 'B', 'X', 'Y', 'A']);
  assert.equal(dealRound({}, regionCodes('world'), NOW).length, ROUND_SIZE);
});

test('a missed card returns after three others, and a round always ends', () => {
  assert.deepEqual(afterAnswer(['A', 'B', 'C', 'D', 'E'], false), ['B', 'C', 'D', 'A', 'E']);
  assert.deepEqual(afterAnswer(['A'], false), ['A']);
  assert.deepEqual(afterAnswer(['A'], true), []);
});

test('two devices become one memory, whichever of them asks', () => {
  const phone = { place: {} as Cards, flag: gradeCard({}, 'FR', true, NOW) };
  let laptop = { place: gradeCard({}, 'DE', true, NOW), flag: {} as Cards };
  const both = { place: laptop.place, flag: phone.flag };
  assert.deepEqual(mergeLearn(phone, laptop), both);
  assert.deepEqual(mergeLearn(laptop, phone), both);
  assert.deepEqual(mergeLearn(both, both), both);

  // Known for weeks on the phone, met for the first time on the laptop today: still known for weeks.
  phone.place = { DE: { step: 3, due: NOW - DAY + 7 * DAY } };
  assert.deepEqual([mergeLearn(phone, laptop), mergeLearn(laptop, phone)].map((r) => r.place.DE.step), [3, 3]);
  // Forgotten since: it has to be learned again, everywhere.
  laptop = { ...laptop, place: gradeCard({}, 'DE', false, NOW) };
  assert.deepEqual([mergeLearn(phone, laptop), mergeLearn(laptop, phone)].map((r) => r.place.DE.step), [0, 0]);
  // And learned again after that.
  phone.place = gradeCard(laptop.place, 'DE', true, NOW + 1000);
  assert.deepEqual([mergeLearn(phone, laptop), mergeLearn(laptop, phone)].map((r) => r.place.DE.step), [1, 1]);
});

test('look-alike flags are real countries, listed once, and learned together', () => {
  const world = regionCodes('world');
  const grouped = world.flatMap((code) => lookAlikes(code));
  for (const code of grouped) assert.ok(world.includes(code), code);
  for (const code of world) {
    assert.ok(!lookAlikes(code).includes(code));
    for (const other of lookAlikes(code)) assert.ok(lookAlikes(other).includes(code), `${code} and ${other}`);
  }
  assert.deepEqual(pairLookAlikes(['AU', 'FR', 'NZ', 'TD']), ['AU', 'NZ', 'FR', 'TD']);
  assert.deepEqual([...pairLookAlikes(world)].sort(), [...world].sort());
});

test('the tour visits every country once and keeps its steps short', () => {
  const spots = [{ code: 'far', x: 90, y: 90 }, { code: 'a', x: 0, y: 0 }, { code: 'c', x: 20, y: 0 }, { code: 'b', x: 10, y: 0 }];
  assert.deepEqual(tourOrder(spots), ['a', 'b', 'c', 'far']);
});

test('stored cards survive damage and unknown codes', () => {
  const good = { step: 2, due: NOW };
  assert.deepEqual(parseLearnRecord({ place: { FR: good, DE: { step: 'x', due: 1 }, IT: null, ZZ: good, ES: { step: 99, due: 1 } } }, regionCodes('world')), {
    place: { FR: good },
    flag: {},
  });
  assert.deepEqual(parseLearnRecord(null, []), { place: {}, flag: {} });
});

test('the search finds beginnings first, other names, parts and typos', () => {
  assert.equal(searchCountries('ind')[0], 'IN');
  assert.ok(searchCountries('ind').includes('ID'));
  assert.deepEqual(searchCountries('holland'), ['NL']);
  assert.ok(searchCountries('korea').length === 2);
  assert.deepEqual(searchCountries('grmany'), ['DE']);
  assert.deepEqual(searchCountries('s. sudan'), ['SS']);
  assert.deepEqual(searchCountries('  '), []);
  assert.deepEqual(searchCountries('qqqq'), []);
});

test('labels never overlap, appear as you zoom in, and the chosen one always shows', () => {
  // A row of small countries next to a big one.
  const spots = [
    { code: 'BIG', name: 'Bigland', x: 200, y: 200, area: 40_000 },
    ...Array.from({ length: 10 }, (_, i) => ({ code: `S${i}`, name: `Smallia ${i}`, x: 400 + i * 12, y: 200, area: 60 })),
  ];
  const specs = labelSpecs(spots);
  const size = { w: 1000, h: 600 };
  const at = (k: number) => ({ k, x: -400 * (k - 1), y: -200 * (k - 1) });
  const codes = (k: number, chosen?: string, look: 'names' | 'none' = 'names') => placeLabels(specs, { look, view: at(k), size, chosen }).map((l) => l.spec.code);
  assert.deepEqual(codes(1), ['BIG']);
  assert.ok(codes(8).filter((c) => c !== 'BIG').length >= 5, 'zooming in makes room');
  assert.deepEqual(codes(1, 'S4').slice(0, 1), ['S4']);
  assert.deepEqual(codes(1, 'S4', 'none'), ['S4']);
  assert.deepEqual(codes(1, undefined, 'none'), []);
  for (const k of [1, 2, 3, 5, 8, 13]) {
    const labels = placeLabels(specs, { look: 'both', view: at(k), size });
    for (const a of labels) for (const b of labels) if (a !== b) assert.ok(Math.abs(a.x - b.x) > 40 || Math.abs(a.y - b.y) > 20, `${a.spec.code} ${b.spec.code}`);
  }
});

test('long names are broken into short lines', () => {
  assert.deepEqual(wrapName('Chad'), ['Chad']);
  assert.deepEqual(wrapName('Central African Republic'), ['Central', 'African', 'Republic']);
  assert.deepEqual(wrapName('South Sudan'), ['South Sudan']);
});
