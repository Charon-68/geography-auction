// The rules of Crew: reading shared results, days, points, tables, and what stays hidden. No server needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, crewView, dayClosesAt, GAME_IDS, gameInfo, gamesOf, GAMES, isCrewDayOpen, isOwnGame, nextChoiceWeek, openGames, pickerOf, points, readShares, seasonOf, seasonTable, typedResult, weekOf, weeksToLoad, weekTable, withNight, withoutResult, withResult, withStamp,
  type Crew, type CrewWeek, type GameId, type Result,
} from '../src/engine/crew';
import { allWeeks, crewHistory } from '../src/engine/crewHistory';

const at = (iso: string) => Date.parse(iso);
const NOON = at('2026-12-24T10:00Z');
const read = (text: string, now = NOON) => readShares(text, now).map(({ game, dayKey, value, text: shown }) => [game, dayKey, value, shown]);

/**
 * Real results of December 2026, except those marked. "Code" means put together from the code behind the game's own Share
 * button; "made up" means written from memory.
 */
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
  quordle: ['🙂 Daily Quordle 1795\n7️⃣8️⃣\n5️⃣9️⃣\nm-w.com/games/quordle/\n', '2026-12-24', -29, '29'],
  octordle: ['Daily Octordle #1795\n7️⃣8️⃣\n9️⃣🔟\n🕚🕛\n🕐🟥\nScore: 84', '2026-12-24', -84, '84'],
  contexto: ['I played contexto.me 12/24/2026 and got it in 45 guesses and 2 hints.\n\n🟩 5\n🟨 12\n🟥 28', '2026-12-24', -45, '45 guesses'], // giving up is real, this one is code
  factmap: ['FactMap · Dec 24, 2026 🌍\n\n🔴 1\n🟠 414\n🟢 939\n🔴 256\n🪩 1000\n\n2,610 / 5,000 · Wanderer\nhttps://www.factmap.world/s/abc', '2026-12-24', 2610, '2,610'],
  geonections: ['Geonections #472\nStreak: 21\n🟪🟪🟪🟪⭕️\n🟪🟪🟪🟪✅\n🟨🟨🟨🟨✅\n🟦🟦🟦🟦✅\n🟥🟥🟥🟥✅\nhttps://geonections.com', '2026-12-23', -1, '1 mistake'],
  songless: ["I couldn't find the Top Hits song 💀 [Songless #483]\n\n⬜⬜⬜⬜⬜\n\nPlay Today's Game: https://less.gg/songless", '2026-12-24', null, 'X/5'],
  moreless: ["More/Less #483 — 16/25\n\n🟩🟥🟩🟥🟩 Google Searches\n🟩🟩🟥🟩🟥 Spotify Streams\n\nPlay Today's Game: https://less.gg/moreless", '2026-12-24', 16, '16/25'],
  framed: ['Framed #1749\n🎥 🟥 🟥 🟩 ⬛ ⬛ ⬛\n\nhttps://framed.wtf', '2026-12-24', -3, '3/6'],
  guessthegame: ['#GuessTheGame #1685\n\n🎮 🟥 🟥 🟥 🟥 🟩 ⬜\n\n#RookieGuesser\nhttps://GuessThe.Game/p/1685', '2026-12-24', -5, '5/6'],
  angle: ['#Angle #1647 X/4\n⬆️ 🟧⬜⬜⬜⬜\n⬆️ 🟧⬜⬜⬜⬜\n⬆️ 🟧⬜⬜⬜⬜\n⬆️ 🟧⬜⬜⬜⬜\nhttps://www.angle.wtf', '2026-12-24', null, 'X/4'],
  enclose: ['https://enclose.horse Day 360\n🥇 Excellent! 🥇 98%', '2026-12-24', 98, '98%'],
  wikiparty: ['WikiParty Daily 2026-12-23\n🟩🟩🟩 2:22 · 10 clicks\nhttps://wikiparty.org/archive/en/2026-12-23?t=142&n=10&f=3', '2026-12-23', -142, '2:22'],
  // Code
  strands: ['Strands #1026\n“Deck the halls”\n💡🔵🔵🟡\n🔵🔵🔵', '2026-12-24', -1, '1 hint'],
  waffle: ['#waffle1798 3/5\n\n🟩🟩🟩🟩🟩\n🟩⭐🟩⭐🟩\n🟩🟩⭐🟩🟩\n🟩⬜🟩⬜🟩\n🟩🟩🟩🟩🟩\n\n🔥 streak: 4\nwafflegame.net', '2026-12-24', 3, '3/5'],
  betweenle: ['Betweenle 1379 - 3/5:\n\n🏆🏆🏆\n\n⬇️⬇️⬆️ - ⬇️⬆️🟩 - ⬜⬜⬜', '2026-12-24', 3, '3/5'],
  raddle: ['COLD → SNOW [86%]\nRaddle #668 • Dec 24, 2026\nhttps://raddle.quest/2026/12/24', '2026-12-24', 86, '86%'],
  alphaguess: ['🧩 Puzzle #1249\n🤔 12 guesses\n⏱️ 2m 3s\n🔗 alphaguess.com/1249', '2026-12-24', -12, '12 guesses'],
  worldle: ['#Worldle #1798 (24.12.2026) 4/6 (100%)\n🟩🟩🟩🟨⬛➡️\n🟩🟩🟩🟩🟩🎉\n🔥 3\nhttps://worldle.teuteuf.fr', '2026-12-24', -4, '4/6'],
  globle: ['🌎 Dec 24, 2026 🌍\n🔥 1 | Avg. Guesses: 8\n🟨🟧🟥🟩 = 4\n\nhttps://globle-game.com\n#globle', '2026-12-24', -4, '4 guesses'],
  globlecapitals: ['🌎 Dec 24, 2026 🌍\n🔥 1 | Avg. Guesses: 8\n🟨🟧🟥🟩 = 9\n\nhttps://globle-capitals.com\n#globle #capitals', '2026-12-24', -9, '9 guesses'],
  flagle: ['#Flagle #1767 (24.12.2026) X/6\n🟥🟩🟥\n🟥🟥🟥\nhttps://www.flagle.io', '2026-12-24', null, 'X/6'],
  tradle: ['#Tradle #1754 2/6\n🟩🟩🟩🟨⬜\n🟩🟩🟩🟩🟩\nhttps://games.oec.world/en/tradle', '2026-12-24', -2, '2/6'],
  whentaken: ['#WhenTaken #1031 (24.12.2026)\n\nI scored 865/1000 (💡x2) 🏆\n\n1️⃣📍3.8K km - 🗓️ 12 yrs - 🥉111/200', '2026-12-24', 865, '865'],
  bandle: ['Bandle #1590 3/6\n⬛🟥🟩⬜⬜⬜\nFound: 9/10 (90%)\n#Bandle #Heardle\nhttps://bandle.app/', '2026-12-24', -3, '3/6'],
  cluesbysam: ['I solved the daily #CluesBySam, Dec 24th 2026 (Easy), in 05:23!\n🟩🟩🟨🟩\nhttps://cluesbysam.com', '2026-12-24', -323, '5:23'],
  scrandle: ['🟥🟩🟥🟥🟩🟥🟥🟥🟥🟥 2/10 | 2026-12-24 | https://scrandle.com', '2026-12-24', 2, '2/10'],
  catfishing: ['catfishing.net\n#914 - 7.5/10\n🐈🐈🥚🐈🐟\n🐈🐈🐈🐟🐈', '2026-12-24', 7.5, '7.5/10'],
  chronophoto: ["I got a score of 4210 on today's Chronophoto: 24 Dec 2026\nRound 1: 1000✅\nRound 2: 0❌\nhttps://www.chronophoto.app/?mode=daily", '2026-12-24', 4210, '4,210'],
  // Made up
  nerdle: ['nerdlegame 1800 4/6\n\n⬛🟪⬛⬛⬛🟪⬛⬛\n🟩🟩🟩🟩🟩🟩🟩🟩', '2026-12-24', -4, '4/6'],
  wordle: ['Wordle 2,014 4/6*\n\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩', '2026-12-24', 3, '4/6'],
  connections: ['Connections\nPuzzle #1292\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪', '2026-12-24', 3, '1 mistake'],
};

test('reads every game from its shared text, alone or in one pile', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), GAME_IDS.filter((id) => !isOwnGame(id)).sort(), 'one sample a game');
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
  // Lost, given up, or not finished
  for (const [text, game] of [
    ['🙂 Daily Quordle 1795\n7️⃣8️⃣\n🟥🟥', 'quordle'], ['I played contexto.me 12/24/2026 but I gave up in 0 guesses.\n\n 0', 'contexto'],
    ['🧩 Puzzle #1249\n👎 Gave up after 3 guesses', 'alphaguess'], ['#waffle1798 X/5\n\n🟩⬛🟩', 'waffle'], ['#Worldle #1798 (24.12.2026) X/6 (92%)', 'worldle'],
    ['#Tradle #1754 X/6', 'tradle'], ['Bandle #1590 x/6\n⬛⬛⬛⬛⬛⬛', 'bandle'], ['Framed #1749\n🎥 🟥 🟥 🟥 🟥 🟥 🟥', 'framed'], ['nerdlegame 1800 X/6', 'nerdle'],
    ['Geonections #473\n🟪🟪🟪🟨\n🟪🟪🟪🟪✅\n🟨🟨🟨🟦', 'geonections'], ['WikiParty Daily 2026-12-24\n🟩🟩⬜ 9:59 · 40 clicks', 'wikiparty'],
  ]) assert.deepEqual(read(text).map(([id, day, value]) => [id, day, value]), [[game, '2026-12-24', null]], text);
  assert.deepEqual(read('I found the Top Hits song in 0.5 seconds 🥳 [Songless #483]')[0], ['songless', '2026-12-24', -2, '2/5']);
  assert.deepEqual(read('COLD → SNOW [💯]\nRaddle #668 • Dec 24, 2026')[0].slice(2), [100, '100%']);
  assert.deepEqual(read('Strands #1026\n“Deck the halls”\n🔵🔵🔵🟡')[0].slice(2), [0, '0 hints']);
  assert.deepEqual(read('#Angle #1647 1/4\n🎉 🟩🟩🟩🟩🟩')[0].slice(2), [-1, '1/4']);
  assert.deepEqual(read('#CluesBySam - Dec 24th 2026 (Hard)\nLess than 17 minutes\n🟩🟩🟩🟩')[0].slice(1), ['2026-12-24', -1020, '17:00']);
  // Other games of the same sites, and texts that would be read wrongly
  for (const text of [
    '😎 Daily Chill 1795\n7️⃣8️⃣\n5️⃣9️⃣', 'Daily Sequence Octordle #1795\nScore: 84', 'Framed - Titleshot #200\n🎥 🟩', '#WhenTaken 🎬 #90 (24.12.2026)\n\nI scored 865/1000 🎟️',
    '🧩 Hard #219\n🤔 12 guesses', 'mini nerdlegame 1800 4/6', '🟥🟩🟥🟥🟩🟥🟥🟥🟥🟥 2/10 | Practice | https://scrandle.com', 'I found the Rock song in 0.5 seconds 🥳 [Songless #483]',
    'Geonections Easy #473\n🟪🟪🟪🟪✅', 'Strands #1026\n“A special day”\n🎄🎄🎁⭐', 'I solved the daily #CluesBySam, Dec 24th 2026 (Easy)!\n🟩🟩',
  ]) assert.deepEqual(read(text), [], text);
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
    ['meridian', '214.6', 1073, '214.6'], ['mapple', '7', 7, '7/10'], ['framed', '3/6', -3, '3/6'], ['framed', 'X', null, 'X/6'], ['strands', '0', 0, '0 hints'],
    ['globle', '1', -1, '1 guess'], ['catfishing', '7,5', 7.5, '7.5/10'], ['catfishing', '10/10', 10, '10/10'], ['raddle', '86%', 86, '86%'], ['whentaken', '865/1000', 865, '865'],
    ['cluesbysam', '5:23', -323, '5:23'], ['wikiparty', '61:05', -3665, '61:05'], ['wikiparty', 'x', null, 'Failed'],
  ];
  for (const [game, raw, value, text] of typed) assert.deepEqual(typedResult(game, raw), { value, text }, `${game} ${raw}`);
  const bad: [GameId, string][] = [['wordle', '7'], ['wordle', '0'], ['connections', '4'], ['maptap', 'X'], ['maptap', '1001'], ['maptap', '-5'], ['maptap', ''], ['geoguessr', '1e4'], ['krillion', '9'.repeat(30)], ['cluesbysam', '5'], ['cluesbysam', '5:99'], ['cluesbysam', '0:00'], ['framed', '7'], ['quordle', '9']];
  for (const [game, raw] of bad) assert.equal(typedResult(game, raw), null, `${game} ${raw}`);
  for (const [id, game] of Object.entries(GAMES)) assert.ok(game.ask && game.about && game.url && ['3', '20', '40', '3:00'].some((raw) => typedResult(id as GameId, raw)), id);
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
  const all = GAME_IDS.filter((id) => GAMES[id].slot === 'wild');
  const wilds = all.map((_, i) => gamesOf(crew, addDays('2026-12-21', i * 7))[2]);
  assert.deepEqual([...wilds].sort(), [...all].sort(), 'no repeats until all of them were played');
  assert.equal(gamesOf(crewOf(['a'], { wild: { '2026-12-28': 'farflung' } }), '2026-12-28')[2], 'farflung');
  assert.equal(gameInfo('added-later' as GameId).name, 'A new game', 'an old page does not break on it');
  // Monday opens on Sunday at 10:00 UTC. From then on, that week's games stay as they are.
  assert.equal(nextChoiceWeek(at('2026-12-27T09:59Z')), '2026-12-28');
  assert.equal(nextChoiceWeek(at('2026-12-27T10:00Z')), '2027-01-04');
});

test('the best five days of a week count, and points are there as soon as a result is', () => {
  const crew = crewOf(['a', 'b']);
  const results = Object.fromEntries(DAYS.map((d, i) => [d, day(i < 6 ? { a: 5, b: 1 } : { a: 1, b: 5 })]));
  results[DAYS[5]] = day({ a: 5 }); // b takes a day off
  const [a, b] = weekTable(crew, '2026-12-21', { results, nights: [] });
  assert.deepEqual([a.name, a.place, a.points, a.days], ['A', 1, 30, [6, 6, 6, 6, 6, 3, 3]]);
  assert.deepEqual(a.counts, [true, true, true, true, true, false, false]);
  assert.deepEqual([b.place, b.points, b.days], [2, 18, [3, 3, 3, 3, 3, 0, 6]]);
  assert.deepEqual(b.counts, [true, true, true, true, false, false, true], 'the best five, whenever they were');

  const wednesday = { results: { '2026-12-23': day({ a: 5, b: 1 }), '2026-12-24': day({ a: 5, b: 1 }) }, nights: [] };
  wednesday.results['2026-12-24'].krillion = { a: result(5) };
  assert.deepEqual(weekTable(crew, '2026-12-21', wednesday).map((r) => r.points), [11, 5], 'b has one game to go');
  wednesday.results['2026-12-24'].krillion = { a: result(5), b: result(1) };
  assert.deepEqual(weekTable(crew, '2026-12-21', wednesday).map((r) => r.points), [12, 6], 'a late result takes nothing away');
  const gone = crewOf(['a', 'b', 'c']);
  gone.members[2].left = '2026-12-22';
  assert.deepEqual(weekTable(gone, '2026-12-21', wednesday).map((r) => [r.uid, r.points]), [['a', 12], ['b', 6]], 'whoever left without points is not listed');
  assert.deepEqual(weekTable(crew, '2026-12-21', { results: {}, nights: [] }).map((r) => [r.place, r.points]), [[1, 0], [1, 0]]);
});

test('a season is four weeks and the next one starts by itself', () => {
  const crew = crewOf(['a', 'b']);
  assert.deepEqual(seasonOf(crew, at('2027-01-17T23:59Z')), { number: 1, weeks: ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'] });
  assert.deepEqual(seasonOf(crew, at('2027-01-18T00:00Z')), { number: 2, weeks: ['2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08'] });
  const weeks: Record<string, CrewWeek> = { '2026-12-21': { results: { '2026-12-21': day({ a: 5, b: 1 }) }, nights: [] }, '2026-12-28': { results: {}, nights: [] } };
  const games = gamesOf(crew, '2026-12-28');
  weeks['2026-12-28'].results['2026-12-28'] = Object.fromEntries(games.map((g) => [g, { b: result(1) }]));
  const table = seasonTable(crew, seasonOf(crew, at('2026-12-30T12:00Z')).weeks, weeks);
  assert.deepEqual(table.map((r) => [r.uid, r.place, r.points, r.weeks]), [['a', 1, 6, [6, 0, 0, 0]], ['b', 1, 6, [3, 3, 0, 0]]]);
  // Four weeks, the week before a new season, and on a Sunday the Monday that has already started somewhere.
  assert.deepEqual(weeksToLoad(crew, NOON), ['2026-12-21']);
  assert.deepEqual(weeksToLoad(crew, at('2026-12-27T10:00Z')), ['2026-12-21', '2026-12-28']);
  assert.deepEqual(weeksToLoad(crew, at('2027-01-20T10:00Z')), ['2027-01-11', '2027-01-18']);
});

test('everybody sees every result at once, best first, played or not', () => {
  const crew = crewOf(['a', 'b', 'c']);
  const weeks = { '2026-12-21': { results: { '2026-12-22': day({ b: 3 }), '2026-12-24': { ...day({ b: 4, c: 2 }), wordle: { a: result(3), b: result(4) } } }, nights: [] } };
  const view = crewView(crew, weeks, 'a', NOON);
  assert.deepEqual(view.days.map((d) => d.dayKey), ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  const [closed, , today] = view.days;
  assert.deepEqual([closed.isClosed, today.isClosed, today.closesAt], [true, false, at('2026-12-25T12:00Z')]);
  assert.deepEqual(closed.games.map((g) => g.results.map((r) => r.value)), [[3], [3], [3]]);
  assert.deepEqual(today.games.map((g) => [g.game, g.slot, g.played, g.results.map((r) => [r.place, r.uid, r.text])]), [
    ['wordle', 'word', ['a', 'b'], [[1, 'b', 'secret-4'], [2, 'a', 'secret-3']]],
    ['maptap', 'map', ['b', 'c'], [[1, 'b', 'secret-4'], [2, 'c', 'secret-2']]],
    ['krillion', 'wild', ['b', 'c'], [[1, 'b', 'secret-4'], [2, 'c', 'secret-2']]],
  ]);
  assert.deepEqual([view.members.length, view.ownerUid, view.season.number, view.champions], [3, 'a', 1, []]);
  assert.deepEqual(crewView(crew, weeks, 'a', at('2026-12-29T12:00Z')).champions, ['b'], 'last week\u2019s winner');
});

test('a wrong paste can be undone for ten minutes, a recorded game never', () => {
  const crew = crewOf(['a']);
  const undo = (patch: Partial<Result>, now: number) =>
    crewView(crew, { '2026-12-21': { results: { '2026-12-24': { wordle: { a: result(3, patch) } } }, nights: [] } }, 'a', now).days.find((d) => d.dayKey === '2026-12-24')!.games[0].undoUntil;
  assert.equal(undo({}, NOON + 1), NOON + 600_000);
  assert.equal(undo({}, NOON + 600_001), undefined);
  assert.equal(undo({ how: 'auto' }, NOON + 1), undefined);
});

test('what is left to post: open days only, and never a game that records itself', () => {
  const crew = crewOf(['a', 'b'], { wild: { '2026-12-21': 'meridian' } });
  const weeks = { '2026-12-21': { results: { '2026-12-24': { wordle: { a: result(3) } } }, nights: [] } };
  const day = (now: number) => crewView(crew, weeks, 'a', now).days.find((d) => d.dayKey === '2026-12-24')!;
  assert.deepEqual(day(NOON).games.map((g) => g.game), ['wordle', 'maptap', 'meridian']);
  assert.deepEqual([openGames(day(NOON), 'a'), openGames(day(NOON), 'b')], [['maptap'], ['wordle', 'maptap']]);
  assert.deepEqual(openGames(day(at('2026-12-25T12:00Z')), 'a'), []);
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

test('friends stamp each other\u2019s results: one stamp each, changeable, never your own', () => {
  const of = (week: CrewWeek | null) => week!.results['2026-12-24'].maptap!;
  const week: CrewWeek = { results: { '2026-12-24': day({ a: 4, b: 2 }) }, nights: [] };
  const on = { game: 'maptap', dayKey: '2026-12-24', uid: 'a' } as const;
  const once = withStamp(week, 'b', { ...on, stamp: 'steal' });
  assert.deepEqual([of(once).a.stamps, of(once).b.stamps, of(week).a.stamps], [{ b: 'steal' }, undefined, undefined]);
  const both = withStamp(withStamp(once!, 'b', { ...on, stamp: 'bluff' })!, 'c', { ...on, stamp: 'bluff' });
  assert.deepEqual(of(both).a.stamps, { b: 'bluff', c: 'bluff' });
  assert.deepEqual(of(withStamp(both!, 'b', { ...on, stamp: null })).a.stamps, { c: 'bluff' });
  assert.equal(withStamp(week, 'a', { ...on, stamp: 'steal' }), null, 'your own');
  assert.equal(withStamp(week, 'b', { ...on, uid: 'c', stamp: 'steal' }), null, 'not played');
  assert.equal(withStamp(week, 'b', { ...on, dayKey: '2026-12-23', stamp: 'steal' }), null, 'no such day');
  const { games } = crewView(crewOf(['a', 'b', 'c']), { '2026-12-21': both! }, 'a', NOON).days.find((d) => d.dayKey === '2026-12-24')!;
  assert.deepEqual(games.find((g) => g.game === 'maptap')!.results.map((r) => r.stamps), [{ b: 'bluff', c: 'bluff' }, {}]);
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
  assert.deepEqual(weekTable(crew, '2026-12-21', both).map((r) => [r.uid, r.place, r.night, r.points]), [['a', 1, 6, 6], ['b', 2, 3, 3], ['c', 2, 3, 3]]);
  assert.deepEqual(crewView(crew, { '2026-12-21': both }, 'a', NOON).week.nights, [{ at: NOON, name: 'Auction', winners: ['a'] }, { at: NOON, name: 'Auction', winners: ['b'] }]);
  assert.deepEqual(seasonTable(crew, ['2026-12-21'], { '2026-12-21': both })[0].weeks, [6]);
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

test('a season is told in a few lines: best day, longest streak, closest rivals, most stamps', () => {
  const mondays = Array.from({ length: 5 }, (_, i) => addDays('2026-12-21', 7 * i));
  const crew = crewOf(['a', 'b', 'c'], { wild: Object.fromEntries(mondays.map((week) => [week, 'krillion'])) });
  const weeks: Record<string, CrewWeek> = Object.fromEntries(mondays.slice(0, 4).map((week) => [week, { results: {}, nights: [] }]));
  const play = (dayKey: string, scores: Record<string, number>) => (weeks[weekOf(dayKey)].results[dayKey] = day(scores));
  play('2026-12-22', { a: 9, b: 5 });
  play('2026-12-23', { a: 9, b: 5, c: 1 });
  // Nine days in a row for c, over the edge of a week. a and b each win some, c never beats a.
  for (let i = 0; i < 9; i++) play(addDays('2027-01-07', i), i % 2 ? { a: 4, b: 5, c: 1 } : { a: 5, b: 4, c: 1 });
  play('2027-01-17', { a: 1, b: 1 });
  weeks['2026-12-21'].results['2026-12-23'].maptap!.b.stamps = { a: 'steal', c: 'steal' };
  weeks['2026-12-21'].results['2026-12-22'].maptap!.a.stamps = { b: 'bluff' };

  const { seasons, running } = crewHistory(crew, weeks, 'a', '2027-01-18', at('2027-01-18T12:00Z'));
  const three = weekTable(crew, '2026-12-21', weeks['2026-12-21']).find((r) => r.uid === 'a')!.days[2];
  assert.deepEqual(seasons[0].recap, {
    bestDay: { uid: 'a', dayKey: '2026-12-23', points: three },
    streak: { uids: ['a', 'b', 'c'], days: 9 },
    rivals: [{ uid: 'a', won: 21 }, { uid: 'b', won: 12 }],
    stamps: { uids: ['b'], count: 2 },
  });
  assert.equal(running, undefined, 'only until the first season is over');
  assert.equal(crewHistory(crew, weeks, 'a', '2027-01-18', at('2027-01-18T11:59Z')).running!.weeks[0], mondays[0], 'its last day can still be entered on the next Monday');

  const early = crewHistory(crew, { [mondays[0]]: weeks[mondays[0]] }, 'a', '2026-12-24', NOON);
  assert.deepEqual([early.seasons, early.running!.number, early.running!.weeks[0], early.running!.recap.streak], [[], 1, mondays[0], { uids: ['a', 'b'], days: 2 }]);
  assert.equal(crewHistory(crew, {}, 'a', '2026-12-24', NOON).running, undefined, 'nothing to tell yet');
});

test('a friend\u2019s page has their streak, averages and the score between you', () => {
  const crew = crewOf(['a', 'b']);
  const results: CrewWeek['results'] = { '2026-12-21': day({ a: 5, b: 3 }), '2026-12-22': day({ a: 5, b: 5 }), '2026-12-23': { wordle: { a: result(1), b: result(null) } } };
  results['2026-12-24'] = { wordle: { b: result(6, { text: '1/6' }) }, maptap: { a: result(700), b: result(900, { text: '900' }) } };
  const friend = (viewer: string, uid: string) => crewHistory(crew, { '2026-12-21': { results, nights: [] } }, viewer, '2026-12-24', NOON).friends.find((f) => f.uid === uid)!;
  const b = friend('a', 'b');
  assert.deepEqual([b.recent.length, b.recent.slice(-5).map((d) => d.played), b.streak], [14, [0, 3, 3, 1, 2], 4]);
  assert.deepEqual(b.versus, { won: 4, lost: 1, tied: 3 }, 'only games you both played');
  assert.deepEqual(b.games[0], { game: 'wordle', played: 4, failed: 1, average: '2.3', best: '1/6' });
  assert.deepEqual(b.games[1], { game: 'maptap', played: 3, failed: 0, average: '303', best: '900' });
  const own = { a: { ...result(-300), text: '5:00' }, b: result(1) };
  const timed = crewHistory(crew, { '2026-12-21': { results: { '2026-12-21': { cluesbysam: own }, '2026-12-22': { cluesbysam: { a: result(-323) } }, '2026-12-23': { travle: { a: result(0) }, framed: { a: result(-4) } } }, nights: [] } }, 'a', '2026-12-24', NOON);
  assert.deepEqual(timed.friends.find((f) => f.uid === 'a')!.games.map((g) => [g.game, g.average]), [['cluesbysam', '5:12'], ['travle', '0'], ['framed', '4']]);
  assert.equal(friend('b', 'b').versus, undefined);
  assert.equal(friend('b', 'a').streak, 4);
  const travle: CrewWeek = { results: { '2026-12-21': { travle: { a: result(0, { text: '+0' }) } } }, nights: [] };
  assert.equal(crewHistory(crew, { '2026-12-21': travle }, 'a', '2026-12-24', NOON).friends[0].games[0].average, '0');
});
