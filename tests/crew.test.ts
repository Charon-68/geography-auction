// The rules of Crew: reading shared results, days, points, tables, and what stays hidden. No server needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, crewView, dayClosesAt, gamesOf, GAMES, isCrewDayOpen, nextChoiceWeek, pickerOf, points, readShares, seasonOf, seasonTable, typedResult, weekOf, weeksToLoad, weekTable, withNight, withoutResult, withResult,
  type Crew, type CrewWeek, type GameId, type Result,
} from '../src/engine/crew';
import { allWeeks, crewHistory } from '../src/engine/crewHistory';

const at = (iso: string) => Date.parse(iso);
const NOON = at('2026-12-24T10:00Z');
const read = (text: string, now = NOON) => readShares(text, now).map(({ game, dayKey, value, text: shown }) => [game, dayKey, value, shown]);

/** Copied from results players shared publicly in December 2026, except Wordle's and Connections', which are made up. */
const SAMPLES: Record<string, [text: string, day: string, value: number | null, shown: string]> = {
  krillion: ['Krillion #162 🦐\n410\n\n🏮🐟🐟🦑🏮🦑🦑', '2026-12-24', 410, '410'],
  travle: ['#travle #1470 +0 (Perfect)\n✅✅✅\nhttps://travle.earth', '2026-12-23', 0, '+0'],
  timeguessr: ['TimeGuessr #1302 — 34,602/50,000\n\n1️⃣ 🏆9.000 · 📅 6y · 🌍 15m\n2️⃣ 🏆9.937 · 📅 1y · 🌍 1.5km', '2026-12-23', 34602, '34,602'],
  farflung: ['Farflung #81 · 380/500 km\nElusive · Common · Farflung · Elusive · Rare', '2026-12-24', 380, '380'],
  maptap: ['www.maptap.gg December 24\n100🎯 96🔥 98🔥 86🎓 93🏆\nFinal score: 929', '2026-12-24', 929, '929'],
  geoguessr: ['GeoGuessr Daily · 23/12/2026 · 19.434 🥈\n🟨🟨🟨🟨🟨🟨🟨🟨🟨⬛\n🟪🟪🟪🟪🟪⬛⬛⬛⬛⬛', '2026-12-23', 19434, '19,434'],
  foodguessr: [
    "I got 12,619 on the FoodGuessr Daily!\n\nThat's 4,377 points above today's average! 🎉\n\n🌕🌕🌕🌕🌗 4,461 (Round 1)\n\nThursday, Dec 24, 2026",
    '2026-12-24', 12619, '12,619',
  ],
  wordle: ['Wordle 2,014 4/6*\n\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩', '2026-12-24', 3, '4/6'],
  connections: ['Connections\nPuzzle #1292\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪', '2026-12-24', 3, '1 mistake'],
};

test('reads every game from a real shared text, alone or in one pile', () => {
  for (const [game, [text, ...expected]] of Object.entries(SAMPLES)) assert.deepEqual(read(text), [[game, ...expected]], game);
  const pile = read(Object.values(SAMPLES).map(([text]) => text).join('\n\n'));
  assert.deepEqual(pile.map(([game]) => game).sort(), Object.keys(SAMPLES).sort());
  assert.deepEqual(read('Wordle 2,013 3/6\n\nWordle 2,014 5/6').map(([, day]) => day), ['2026-12-23', '2026-12-24'], 'two days of one game');
  for (const text of ['', 'hello', 'Wordle is fun', 'Krillion #162', '#travle_usa #12 +1', 'www.maptap.gg Smarch 4\nFinal score: 3']) assert.deepEqual(read(text), [], text);
});

test('reads other ways to write the same result', () => {
  assert.equal(read('GeoGuessr Daily · 24/12/2026 · 24,609 🥇')[0][2], 24609);
  assert.equal(read('GeoGuessr Daily · 24/12/2026 · 24 609 🥇')[0][2], 24609);
  assert.deepEqual(read('Wordle 2.014 X/6')[0], ['wordle', '2026-12-24', null, 'X/6']);
  assert.deepEqual(read('wordle 2014 x/6')[0], ['wordle', '2026-12-24', null, 'X/6']);
  assert.equal(read('Wordle 2 014 4/6')[0][1], '2026-12-24');
  assert.ok((read('#travle #1471 +0')[0][2] as number) > (read('#travle #1471 +1')[0][2] as number));
  assert.deepEqual(read('Connections\r\nPuzzle #1292\r\n🟨🟨🟨🟩\r\n🟨🟨🟨🟩\r\n🟨🟨🟨🟪\r\n🟨🟨🟨🟦')[0], ['connections', '2026-12-24', null, 'Failed']);
  // New Year, and a date that can be read both ways
  assert.equal(read('www.maptap.gg December 31\nFinal score: 900', at('2027-01-01T05:00Z'))[0][1], '2026-12-31');
  assert.equal(read('GeoGuessr Daily · 01/12/2027 · 9 🥉', at('2027-01-12T05:00Z'))[0][1], '2027-01-12');
  assert.equal(read('GeoGuessr Daily · 11/01/2027 · 9 🥉', at('2027-01-12T05:00Z'))[0][1], '2027-01-11');
});

test('keeps the emoji rows and nothing else a friend might write', () => {
  const [share] = readShares('My go at Wordle 2,014 2/6\n<b>so easy</b>\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩\ncall me on 555', NOON);
  assert.equal(share.grid, '⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩');
  const [huge] = readShares(`Wordle 2,014 2/6\n${`${'🟩'.repeat(60)}\n`.repeat(20)}`, NOON);
  assert.deepEqual([huge.grid.split('\n').length, [...huge.grid.split('\n')[0]].length], [8, 40]);
  const [first, second] = readShares(`${SAMPLES.wordle[0]}\n\n${SAMPLES.krillion[0]}`, NOON);
  assert.deepEqual([first.grid, second.grid], ['⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩', '🏮🐟🐟🦑🏮🦑🦑']);
});

test('a score can be typed for every game', () => {
  const typed: [GameId, string, number | null, string][] = [
    ['wordle', '4', 3, '4/6'], ['wordle', ' x/6', null, 'X/6'], ['wordle', '3/6', 4, '3/6'], ['connections', '0', 4, 'Perfect'],
    ['connections', '2', 2, '2 mistakes'], ['connections', 'X', null, 'Failed'], ['travle', '+2', -2, '+2'], ['travle', '0', 0, '+0'],
    ['geoguessr', '24.609', 24609, '24,609'], ['maptap', '929', 929, '929'], ['meridian', '214', 1070, '214'],
    ['meridian', '214.6', 1073, '214.6'], ['mapple', '7', 7, '7/10'],
  ];
  for (const [game, raw, value, text] of typed) assert.deepEqual(typedResult(game, raw), { value, text }, `${game} ${raw}`);
  const bad: [GameId, string][] = [['wordle', '7'], ['wordle', '0'], ['connections', '4'], ['maptap', 'X'], ['maptap', '1001'], ['maptap', '-5'], ['maptap', ''], ['geoguessr', '1e4'], ['krillion', '9'.repeat(30)]];
  for (const [game, raw] of bad) assert.equal(typedResult(game, raw), null, `${game} ${raw}`);
  for (const [id, game] of Object.entries(GAMES)) assert.ok(game.ask && game.url && typedResult(id as GameId, '3'), id);
});

test('a day opens when it starts somewhere on Earth and closes when it has ended everywhere', () => {
  assert.equal(dayClosesAt('2026-12-23'), at('2026-12-24T12:00Z'));
  assert.ok(isCrewDayOpen('2026-12-23', at('2026-12-24T11:59Z')));
  assert.ok(!isCrewDayOpen('2026-12-23', at('2026-12-24T12:00Z')));
  assert.ok(!isCrewDayOpen('2026-12-25', at('2026-12-24T09:59Z')));
  assert.ok(isCrewDayOpen('2026-12-25', at('2026-12-24T10:00Z')));
  for (const bad of ['2026-02-31', 'x', '', null, 20261224, '2026-12-24T00:00Z']) assert.ok(!isCrewDayOpen(bad, NOON), String(bad));
  assert.deepEqual(['2026-12-21', '2026-12-24', '2026-12-27', '2026-12-28'].map(weekOf), ['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28']);
});

test('one point for playing, one for each friend beaten, half for a tie', () => {
  assert.deepEqual(points({ a: 5, b: 3, c: 3, d: null }), { a: 4, b: 2.5, c: 2.5, d: 1 });
  assert.deepEqual(points({ a: null, b: null }), { a: 1.5, b: 1.5 });
  assert.deepEqual(points({ a: 0 }), { a: 1 });
  assert.deepEqual(points({}), {});
});

const crewOf = (names: string[], patch: Partial<Crew> = {}): Crew => ({
  id: 'c1', code: 'ABCDEFGH', name: 'Atlas Club', ownerUid: names[0], startedWeek: '2026-12-21',
  members: names.map((name) => ({ uid: name, name: name.toUpperCase(), joined: '2026-12-21' })),
  lineup: { '2026-12-21': { word: 'wordle', map: 'maptap' } }, wild: {}, ...patch,
});
const result = (value: number | null, patch: Partial<Result> = {}): Result => ({ value, text: `secret-${value}`, grid: '🟩', at: NOON, how: 'paste', ...patch });
const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
const GAMES3: GameId[] = ['wordle', 'maptap', 'krillion'];
/** Everybody's value for all three games of a day. */
const day = (scores: Record<string, number | null>) =>
  Object.fromEntries(GAMES3.map((g) => [g, Object.fromEntries(Object.entries(scores).map(([uid, v]) => [uid, result(v)]))]));

test('the games of a week follow the line-up, and the wildcard changes every Monday', () => {
  const crew = crewOf(['a'], { lineup: { '2026-12-21': { word: 'wordle', map: 'maptap' }, '2027-01-04': { word: 'connections', map: 'travle' } } });
  assert.deepEqual(gamesOf(crew, '2026-12-21'), GAMES3, 'the first wildcard is Krillion');
  assert.deepEqual(gamesOf(crew, '2026-12-28').slice(0, 2), ['wordle', 'maptap']);
  assert.deepEqual(gamesOf(crew, '2027-01-04').slice(0, 2), ['connections', 'travle']);
  const wilds = [0, 7, 14, 21, 28].map((n) => gamesOf(crew, new Date(at('2026-12-21') + n * 864e5).toISOString().slice(0, 10))[2]);
  assert.equal(new Set(wilds).size, 5, `no repeats until all five were played: ${wilds}`);
  assert.equal(gamesOf(crewOf(['a'], { wild: { '2026-12-28': 'farflung' } }), '2026-12-28')[2], 'farflung');
  // Monday opens on Sunday at 10:00 UTC. From then on, that week's games stay as they are.
  assert.equal(nextChoiceWeek(at('2026-12-27T09:59Z')), '2026-12-28');
  assert.equal(nextChoiceWeek(at('2026-12-27T10:00Z')), '2027-01-04');
});

test('the best five days of a week count, and an open day waits until everybody has played', () => {
  const crew = crewOf(['a', 'b']);
  const results = Object.fromEntries(DAYS.map((d, i) => [d, day(i < 6 ? { a: 5, b: 1 } : { a: 1, b: 5 })]));
  results[DAYS[5]] = day({ a: 5 }); // b takes a day off
  const after = at('2026-12-28T12:00Z');
  const [a, b] = weekTable(crew, '2026-12-21', { results, nights: [] }, after);
  assert.deepEqual([a.name, a.place, a.points, a.days], ['A', 1, 30, [6, 6, 6, 6, 6, 3, 3]]);
  assert.deepEqual(a.counts, [true, true, true, true, true, false, false]);
  assert.deepEqual([b.place, b.points, b.days], [2, 18, [3, 3, 3, 3, 3, 0, 6]]);
  assert.deepEqual(b.counts, [true, true, true, true, false, false, true], 'the best five, whenever they were');

  const wednesday = { results: { '2026-12-23': day({ a: 5, b: 1 }), '2026-12-24': day({ a: 5, b: 1 }) }, nights: [] };
  wednesday.results['2026-12-24'].krillion = { a: result(5) };
  assert.deepEqual(weekTable(crew, '2026-12-21', wednesday, NOON).map((r) => r.points), [6, 3], 'the 24th still waits for b');
  wednesday.results['2026-12-24'].krillion = { a: result(5), b: result(1) };
  assert.deepEqual(weekTable(crew, '2026-12-21', wednesday, NOON).map((r) => r.points), [12, 6]);
  const gone = crewOf(['a', 'b', 'c']);
  gone.members[2].left = '2026-12-22';
  assert.deepEqual(weekTable(gone, '2026-12-21', wednesday, NOON).map((r) => [r.uid, r.points]), [['a', 12], ['b', 6]], 'nobody waits for someone who left');
  assert.deepEqual(weekTable(crew, '2026-12-21', { results: {}, nights: [] }, NOON).map((r) => [r.place, r.points]), [[1, 0], [1, 0]]);
});

test('a season is four weeks and the next one starts by itself', () => {
  const crew = crewOf(['a', 'b']);
  assert.deepEqual(seasonOf(crew, at('2027-01-17T23:59Z')), { number: 1, weeks: ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'] });
  assert.deepEqual(seasonOf(crew, at('2027-01-18T00:00Z')), { number: 2, weeks: ['2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08'] });
  const weeks: Record<string, CrewWeek> = { '2026-12-21': { results: { '2026-12-21': day({ a: 5, b: 1 }) }, nights: [] }, '2026-12-28': { results: {}, nights: [] } };
  const games = gamesOf(crew, '2026-12-28');
  weeks['2026-12-28'].results['2026-12-28'] = Object.fromEntries(games.map((g) => [g, { b: result(1) }]));
  const table = seasonTable(crew, seasonOf(crew, at('2026-12-30T12:00Z')).weeks, weeks, at('2026-12-30T12:00Z'));
  assert.deepEqual(table.map((r) => [r.uid, r.place, r.points, r.weeks]), [['a', 1, 6, [6, 0, 0, 0]], ['b', 1, 6, [3, 3, 0, 0]]]);
  // Four weeks, the week before a new season, and on a Sunday the Monday that has already started somewhere.
  assert.deepEqual(weeksToLoad(crew, NOON), ['2026-12-21']);
  assert.deepEqual(weeksToLoad(crew, at('2026-12-27T10:00Z')), ['2026-12-21', '2026-12-28']);
  assert.deepEqual(weeksToLoad(crew, at('2027-01-20T10:00Z')), ['2027-01-11', '2027-01-18']);
});

test('a friend\'s result stays sealed until you have posted yours or the day has closed', () => {
  const crew = crewOf(['a', 'b', 'c']);
  const weeks = { '2026-12-21': { results: { '2026-12-22': day({ b: 3 }), '2026-12-24': { ...day({ b: 4, c: 2 }), wordle: { a: result(3), b: result(4) } } }, nights: [] } };
  const view = crewView(crew, weeks, 'a', NOON);
  assert.deepEqual(view.days.map((d) => d.dayKey), ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  const [closed, , today] = view.days;
  assert.deepEqual([closed.isClosed, today.isClosed, today.closesAt], [true, false, at('2026-12-25T12:00Z')]);
  assert.deepEqual(closed.games.map((g) => g.results?.map((r) => r.value)), [[3], [3], [3]], 'a closed day is open to read');
  assert.deepEqual(today.games.map((g) => [g.game, g.slot, g.played, g.results?.map((r) => [r.place, r.uid, r.text])]), [
    ['wordle', 'word', ['a', 'b'], [[1, 'b', 'secret-4'], [2, 'a', 'secret-3']]],
    ['maptap', 'map', ['b', 'c'], undefined],
    ['krillion', 'wild', ['b', 'c'], undefined],
  ]);
  const stranger = crewView(crew, weeks, 'c', NOON).days[2];
  const json = JSON.stringify(stranger.games[0]);
  assert.ok(!/secret|🟩|value|"grid"/.test(json), `a sealed game leaks: ${json}`);
  assert.deepEqual([view.members.length, view.ownerUid, view.season.number], [3, 'a', 1]);
});

test('a wrong paste can be undone for ten minutes, a recorded game never', () => {
  const crew = crewOf(['a']);
  const undo = (patch: Partial<Result>, now: number) =>
    crewView(crew, { '2026-12-21': { results: { '2026-12-24': { wordle: { a: result(3, patch) } } }, nights: [] } }, 'a', now).days.find((d) => d.dayKey === '2026-12-24')!.games[0].undoUntil;
  assert.equal(undo({}, NOON + 1), NOON + 600_000);
  assert.equal(undo({}, NOON + 600_001), undefined);
  assert.equal(undo({ how: 'auto' }, NOON + 1), undefined);
});

test('the first result stands, and undo removes only your own, in time', () => {
  const [share] = readShares('Wordle 2,014 4/6', NOON);
  const week = withResult({ results: {}, nights: [] }, 'a', share, 'paste', NOON)!;
  assert.deepEqual(week.results['2026-12-24'].wordle!.a, { value: 3, text: '4/6', grid: '', at: NOON, how: 'paste' });
  assert.equal(withResult(week, 'a', { ...share, value: 6 }, 'paste', NOON), null);
  const both = withResult(week, 'b', share, 'typed', NOON)!;
  assert.deepEqual(Object.keys(both.results['2026-12-24'].wordle!), ['a', 'b']);
  assert.deepEqual(Object.keys(week.results['2026-12-24'].wordle!), ['a'], 'the old version is not changed');
  assert.deepEqual(Object.keys(withoutResult(both, 'a', 'wordle', '2026-12-24', NOON + 600_000)!.results['2026-12-24'].wordle!), ['b']);
  assert.equal(withoutResult(both, 'a', 'wordle', '2026-12-24', NOON + 600_001), null);
  assert.equal(withoutResult(both, 'c', 'wordle', '2026-12-24', NOON), null);
  assert.equal(withoutResult(withResult(week, 'c', share, 'auto', NOON)!, 'c', 'wordle', '2026-12-24', NOON), null);
});

test('the wildcard is chosen by one friend at a time, in joining order', () => {
  const crew = crewOf(['a', 'b', 'c']);
  const weeks = Array.from({ length: 4 }, (_, i) => addDays('2026-12-21', 7 * i));
  assert.deepEqual(weeks.map((week) => pickerOf(crew, week)), ['a', 'b', 'c', 'a']);
  const without = { ...crew, members: crew.members.map((m) => (m.uid === 'b' ? { ...m, left: '2026-12-22' } : m)) };
  assert.deepEqual(weeks.map((week) => pickerOf(without, week)), ['a', 'c', 'a', 'c'], 'whoever left is passed over');
  assert.equal(crewView(crew, {}, 'a', NOON).next.pickerUid, 'b');
});

test('the first game night of a week counts double, later ones only for fun', () => {
  const crew = crewOf(['a', 'b', 'c']);
  const night = (scores: Record<string, number>) => ({ at: NOON, name: 'Auction', scores });
  const empty: CrewWeek = { results: {}, nights: [] };
  assert.equal(withNight(empty, night({ a: 900 })), null, 'one friend is not a game night');
  const first = withNight(empty, night({ a: 900, b: 700, c: 700 }))!;
  const both = withNight(first, night({ b: 10, c: 5 }))!;
  assert.equal(both.nights.length, 2);
  assert.deepEqual(weekTable(crew, '2026-12-21', both, NOON).map((r) => [r.uid, r.place, r.night, r.points]), [['a', 1, 6, 6], ['b', 2, 3, 3], ['c', 2, 3, 3]]);
  assert.deepEqual(crewView(crew, { '2026-12-21': both }, 'a', NOON).week.nights, [{ at: NOON, name: 'Auction', winners: ['a'] }, { at: NOON, name: 'Auction', winners: ['b'] }]);
  assert.deepEqual(seasonTable(crew, ['2026-12-21'], { '2026-12-21': both }, NOON)[0].weeks, [6]);
  const full = Array.from({ length: 50 }).reduce<CrewWeek>((week) => withNight(week, night({ a: 1, b: 2 })) ?? week, empty);
  assert.equal(full.nights.length, 20, 'a week cannot be filled up without end');
});

/** A whole week in which everybody has the same value in every game, every day. */
const wholeWeek = (monday: string, scores: Record<string, number>, days = 7): CrewWeek => ({
  results: Object.fromEntries(Array.from({ length: days }, (_, i) => [addDays(monday, i), day(scores)])), nights: [],
});

test('records count finished seasons and weeks, and titles go to last week', () => {
  // The wildcard stays Krillion, so that `day` fits every week.
  const mondays = Array.from({ length: 5 }, (_, i) => addDays('2026-12-21', 7 * i));
  const crew = crewOf(['a', 'b', 'c'], { wild: Object.fromEntries(mondays.map((week) => [week, 'krillion'])) });
  const now = at('2027-01-18T12:00Z'); // the moment the fourth week closes
  assert.deepEqual(allWeeks(crew, now), mondays);
  const weeks: Record<string, CrewWeek> = Object.fromEntries(mondays.slice(0, 4).map((week, i) => [week, wholeWeek(week, i === 3 ? { a: 1, b: 9 } : { a: 9, b: 1 })]));
  weeks[mondays[1]].nights = [{ at: NOON, name: 'Auction', scores: { a: 1, c: 1 } }, { at: NOON, name: 'Auction', scores: { b: 1, c: 2 } }];
  const history = crewHistory(crew, weeks, 'a', '2027-01-18', now);
  assert.deepEqual(history.records.map((r) => [r.uid, r.seasons, r.weeks, r.nights]), [['a', 1, 3, 1], ['b', 0, 1, 0], ['c', 0, 0, 2]]);
  assert.deepEqual(history.seasons.map((s) => [s.number, s.weeks[0], s.rows.map((r) => [r.uid, r.points])]), [[1, '2026-12-21', [['a', 108], ['b', 75], ['c', 3]]]]);
  assert.deepEqual(history.titles, { monday: mondays[3], crown: ['b'], points: 30, everyPort: ['b', 'a'], climber: ['b'], climb: 15 });

  const before = crewHistory(crew, weeks, 'a', '2027-01-18', now - 1);
  assert.deepEqual([before.seasons, before.titles!.monday, before.titles!.climber], [[], mondays[2], []], 'nothing is won before the week has closed');
  assert.equal(crewHistory(crew, {}, 'a', '2026-12-24', NOON).titles, undefined);
});

test('a friend\u2019s page has their streak, averages and the score between you, without breaking a seal', () => {
  const crew = crewOf(['a', 'b']);
  const results: CrewWeek['results'] = { '2026-12-21': day({ a: 5, b: 3 }), '2026-12-22': day({ a: 5, b: 5 }), '2026-12-23': { wordle: { a: result(1), b: result(null) } } };
  results['2026-12-24'] = { wordle: { b: result(6, { text: '1/6' }) }, maptap: { a: result(700), b: result(900, { text: '900' }) } };
  const friend = (viewer: string, uid: string) => crewHistory(crew, { '2026-12-21': { results, nights: [] } }, viewer, '2026-12-24', NOON).friends.find((f) => f.uid === uid)!;
  const b = friend('a', 'b');
  assert.deepEqual([b.recent.length, b.recent.slice(-5).map((d) => d.played), b.streak], [14, [0, 3, 3, 1, 2], 4]);
  assert.deepEqual(b.versus, { won: 4, lost: 1, tied: 3 }, 'a sealed game is left out');
  assert.deepEqual(b.games[0], { game: 'wordle', played: 3, failed: 1, average: '3', best: 'secret-5' });
  assert.deepEqual(b.games[1], { game: 'maptap', played: 3, failed: 0, average: '303', best: '900' });
  assert.equal(friend('b', 'b').games[0].best, '1/6');
  assert.equal(friend('b', 'b').versus, undefined);
  assert.equal(friend('b', 'a').streak, 4);
  assert.ok(!JSON.stringify(b).includes('1/6'), 'sealed');
  const travle: CrewWeek = { results: { '2026-12-21': { travle: { a: result(0, { text: '+0' }) } } }, nights: [] };
  assert.equal(crewHistory(crew, { '2026-12-21': travle }, 'a', '2026-12-24', NOON).friends[0].games[0].average, '0');
});
