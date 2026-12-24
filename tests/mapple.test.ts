// Mapple rules; no server or emulator needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { neighbors } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { CITIES } from '../src/data/cities';
import { COUNTRY_FACTS } from '../src/data/countryFacts';
import { resolveFeatureIso2 } from '../src/data/isoNumeric';
import {
  boardOf, buildQuiz, countryName, dailyBoard, DAILY_QUESTIONS, isAnswerList, isComplete, isOpenBoard, isQuizPick, isRight, missedCodes, practiceQuiz,
  QUICK_MODES, QUIZ_MODES, QUIZ_REGIONS, quizForBoard, quizTotal, RACE_QUESTIONS, raceQuiz, regionCodes, scoreQuiz, titleOf, TWIN_FLAGS,
  type Question, type QuickMode,
} from '../src/engine/mapple';
import { figureOf, MIN_RATIO, NOT_ASKED, promptOf, reasonOf } from '../src/engine/quickGames';
import { continuesName, exactCountry, guessCountry } from '../src/engine/countryNames';
import { loadDailyRun, storeDailyRun, type MappleRun } from '../src/utils/mappleSave';
import { buildMappleShareText } from '../src/utils/share';

test('a shared browser keeps one Mapple daily for every account and one for guests', () => {
  const kept = new Map<string, string>();
  const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  Object.assign(globalThis, { window: { localStorage } });
  const started = (startedAt: number, extra: Partial<MappleRun> = {}): MappleRun => ({ board: dailyBoard(), seed: '', ticket: 't', startedAt, answers: [], timeMs: null, ...extra });
  const entry = { score: 9, timeMs: 60_000 } as MappleRun['entry'];
  const seen = (player?: string | null) => loadDailyRun(player)?.startedAt;

  storeDailyRun(started(1, { timeMs: 60_000, uid: 'ben', entry }));
  assert.deepEqual([seen(null), seen('ann')], [undefined, undefined], 'a guest and another account can play');
  storeDailyRun(started(2, { uid: 'ann' }));
  assert.deepEqual([loadDailyRun('ben')?.entry, seen('ann'), seen(null)], [entry, 2, undefined], 'and take nothing from the first one');
  assert.equal(seen(), 2, 'until sign-in has loaded, the last player is the likely one');

  storeDailyRun(started(3, { timeMs: 50_000 }));
  assert.deepEqual([seen(null), seen('ann')], [3, 2], 'an account has its own go already');
  const cleos = loadDailyRun('cleo')!;
  assert.deepEqual([cleos.startedAt, cleos.uid], [3, 'cleo'], 'a guest who signs in takes the game along');
  storeDailyRun(cleos);
  assert.deepEqual([seen(null), seen('cleo'), seen('ben')], [undefined, 3, 1]);

  kept.set('meridian_mapple_daily_v1', JSON.stringify(started(4))); // as it was stored until 2026-12-25
  assert.deepEqual([seen(null), seen('ann')], [4, 4]);
  kept.set('meridian_mapple_daily_v1', '{');
  assert.equal(seen(null), undefined);
});

test('the regions add up to the 197 countries of the world', () => {
  const sizes = Object.fromEntries(QUIZ_REGIONS.map((r) => [r, regionCodes(r).length]));
  assert.deepEqual(sizes, { world: 197, africa: 54, asia: 48, europe: 46, 'north-america': 23, 'south-america': 12, oceania: 14 });
  assert.equal(new Set(regionCodes('world')).size, 197);
});

test('the facts table agrees with the map', () => {
  const codes = regionCodes('world');
  assert.deepEqual(Object.keys(COUNTRY_FACTS).sort(), [...codes].sort());
  const lands = world.objects.countries.geometries as (Parameters<typeof resolveFeatureIso2>[0] & { id?: string })[];
  const codeAt = lands.map((land) => (land.id === '732' ? '' : resolveFeatureIso2(land))); // Western Sahara is nobody's
  const onMap = new Map(codes.map((code) => [code, new Set<string>()]));
  neighbors(world.objects.countries.geometries as never).forEach((others, i) => {
    for (const j of others) if (codeAt[j] !== codeAt[i] && codes.includes(codeAt[j])) onMap.get(codeAt[i])?.add(codeAt[j]);
  });
  for (const code of codes) {
    const { size, people, neighbours } = COUNTRY_FACTS[code];
    assert.ok(size > 0 && people > 0, code);
    assert.deepEqual([...neighbours].sort(), [...onMap.get(code)!].sort(), code);
  }
  const landlocked = codes.filter((code) => COUNTRY_FACTS[code].landlocked);
  assert.equal(landlocked.length, 45);
  for (const code of ['AZ', 'KZ', 'TM', 'LI', 'LA', 'BO']) assert.ok(landlocked.includes(code), code);
});

test('every country is accepted under the name the game shows', () => {
  for (const code of regionCodes('world')) assert.equal(exactCountry(countryName(code)), code, countryName(code));
});

test('common names, accents, "the", "and", "Saint" and spacing do not matter', () => {
  const accepted: Record<string, string> = {
    'usa': 'US', 'U.S.A.': 'US', 'America': 'US', 'uk': 'GB', 'Great Britain': 'GB', 'UAE': 'AE', 'DRC': 'CD', 'DR Congo': 'CD', 'Congo': 'CG',
    'Czech Republic': 'CZ', 'Macedonia': 'MK', 'Burma': 'MM', 'Swaziland': 'SZ', "Côte d'Ivoire": 'CI', 'cote divoire': 'CI', 'Cape Verde': 'CV',
    'East Timor': 'TL', 'timor leste': 'TL', 'Vatican': 'VA', 'Holy See': 'VA', 'Holland': 'NL', 'Türkiye': 'TR', 'the gambia': 'GM', 'thebahamas': 'BS',
    'Trinidad & Tobago': 'TT', 'trinidad tobago': 'TT', 'trinidadandtobago': 'TT', 'Bosnia': 'BA', 'St. Lucia': 'LC', 'saintlucia': 'LC', 'st kitts': 'KN',
    'St Vincent': 'VC', 'sao tome': 'ST', 'Guinea Bissau': 'GW', 'PNG': 'PG', 'nz': 'NZ', '  KENYA ': 'KE', 'dprk': 'KP', 'republic of congo': 'CG',
    'democratic republic of congo': 'CD', 'Antigua': 'AG',
  };
  for (const [text, code] of Object.entries(accepted)) assert.equal(exactCountry(text), code, text);
  for (const text of ['', '  ', 'the', 'atlantis', 'korea', '123']) assert.equal(exactCountry(text), null, text);
});

test('a small typo is understood, but never turns one country into another', () => {
  assert.equal(guessCountry('Kyrgystan'), 'KG');
  assert.equal(guessCountry('Azerbajan'), 'AZ');
  assert.equal(guessCountry('Phillipines'), 'PH');
  assert.equal(guessCountry('Liechtenstien'), 'LI');
  assert.equal(guessCountry('Zambia'), 'ZM');
  assert.equal(guessCountry('Gambia'), 'GM');
  assert.equal(guessCountry('Austria'), 'AT');
  assert.equal(guessCountry('Irak'), null, 'too short to guess: it is one letter from Iran too');
  assert.equal(guessCountry('Atlantis'), null);
});

test('an initial stands for its word, so "S. Sudan" is not a typo in Sudan', () => {
  const short: Record<string, string> = {
    'S. Sudan': 'SS', 's sudan': 'SS', 'S.Korea': 'KR', 'N Korea': 'KP', 'S. Africa': 'ZA', 'N. Macedonia': 'MK', 'E. Timor': 'TL', 'E. Guinea': 'GQ',
    'D. Republic of the Congo': 'CD', 'N. Sudan': 'SD', 'North Sudan': 'SD',
  };
  for (const [text, code] of Object.entries(short)) assert.equal(exactCountry(text), code, text);
  assert.equal(guessCountry('S. Lucia'), 'LC', 'an initial of another word still finds its country');
  assert.equal(guessCountry('Ssudan'), 'SD', 'without the space it is a typo after all');
});

test('typing can go on after a name that starts a longer one', () => {
  assert.ok(continuesName('nigeri') && continuesName('guinea-b') && continuesName('Dominican'));
  assert.ok(!continuesName('nigerp') && !continuesName(''));
});

test('every game asks each country of its region once, in an order set by the seed', () => {
  for (const mode of QUIZ_MODES) {
    for (const region of QUIZ_REGIONS) {
      const quiz = buildQuiz(mode, region, 's1');
      assert.deepEqual(buildQuiz(mode, region, 's1'), quiz, 'same seed, same quiz');
      assert.equal(quizTotal(quiz), regionCodes(region).length);
      assert.ok(quiz.limitMs! >= 120_000 && quiz.limitMs! % 60_000 === 0);
      if (mode === 'all') {
        assert.equal(quiz.questions, null);
        continue;
      }
      assert.deepEqual(quiz.questions!.map((q) => q.code).sort(), [...regionCodes(region)].sort());
      assert.notDeepEqual(buildQuiz(mode, region, 's2').questions!.map((q) => q.code), quiz.questions!.map((q) => q.code));
    }
  }
  assert.equal(buildQuiz('all', 'world', 'x').limitMs, 15 * 60_000);
});

test('four different flags, the right one among them, and never two that look the same', () => {
  for (const seed of ['a', 'b', 'c']) {
    for (const q of buildQuiz('pick', 'world', seed).questions!) {
      assert.equal(new Set(q.options).size, 4);
      assert.ok(q.options!.includes(q.code));
      assert.ok(!q.options!.some((code) => q.options!.includes(TWIN_FLAGS[code])), q.options!.join());
    }
  }
  assert.ok(buildQuiz('pick', 'south-america', 'a').questions!.every((q) => q.options!.every((c) => regionCodes('south-america').includes(c))));
});

test('answers are scored in order, and a skip or a wrong pick is a miss', () => {
  const quiz = buildQuiz('find', 'south-america', 's');
  const codes = quiz.questions!.map((q) => q.code);
  assert.equal(scoreQuiz(quiz, codes), 12);
  assert.ok(isComplete(quiz, codes) && !isComplete(quiz, codes.slice(1)));
  const mixed = [codes[0], codes[0], '', ...codes.slice(3)];
  assert.equal(scoreQuiz(quiz, mixed), 10);
  assert.deepEqual(missedCodes(quiz, mixed), [codes[1], codes[2]]);
  assert.deepEqual(missedCodes(quiz, []), codes, 'whatever was never reached counts as missed');
});

test('naming them all counts each country once, in any order', () => {
  const quiz = buildQuiz('all', 'oceania', 's');
  assert.equal(scoreQuiz(quiz, ['FJ', 'AU', 'FJ', 'FR', '']), 2, 'France is not in Oceania');
  assert.ok(isComplete(quiz, [...quiz.codes].reverse()));
  assert.equal(missedCodes(quiz, ['FJ', 'AU']).length, 12);
});

test('flags that look the same count for either country, but only when naming the flag', () => {
  const ask = (kind: 'flag' | 'name') => scoreQuiz(practiceQuiz([{ kind, code: 'RO' }]), ['TD']);
  assert.equal(ask('flag'), 1);
  assert.equal(ask('name'), 0);
});

test('only well-formed answers are accepted', () => {
  const quiz = buildQuiz('find', 'oceania', 's');
  assert.ok(isAnswerList([], quiz) && isAnswerList(['AU', '', 'FJ'], quiz));
  for (const bad of [null, 'AU', {}, ['au'], ['AUS'], [1], [null], Array(15).fill('')]) assert.ok(!isAnswerList(bad, quiz), JSON.stringify(bad));
});

test('a board name decides the quiz, and unknown boards are refused', () => {
  assert.deepEqual(quizForBoard(boardOf({ mode: 'flag', region: 'africa' }), 's'), buildQuiz('flag', 'africa', 's'));
  const board = dailyBoard('2026-12-23');
  assert.deepEqual(quizForBoard(board, 'a'), quizForBoard(board, 'b'), 'the day alone decides the daily quiz');
  for (const bad of [null, '', 'flag', 'flag_mars', 'x_world', 'daily_', 'daily_2026-13-45', 'daily_today', '__proto__', 'all_world_x']) {
    assert.equal(quizForBoard(bad, 's'), null, String(bad));
  }
  const noon = Date.parse('2026-12-23T12:00:00Z');
  assert.ok(isOpenBoard(board, noon) && isOpenBoard('all_world', noon));
  assert.ok(!isOpenBoard(dailyBoard('2026-12-22'), noon) && !isOpenBoard('nope', noon));
  assert.ok(isQuizPick({ mode: 'all', region: 'world' }) && !isQuizPick({ mode: 'all' }) && !isQuizPick(null));
});

test('the daily has ten different countries, every kind of question, and changes each day', () => {
  const days = Array.from({ length: 30 }, (_, i) => quizForBoard(dailyBoard(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)), '')!);
  for (const { questions, limitMs } of days) {
    assert.equal(new Set(questions!.map((q) => q.code)).size, DAILY_QUESTIONS);
    assert.equal(new Set(questions!.map((q) => q.kind)).size, 4);
    assert.equal(limitMs, 120_000);
  }
  assert.equal(new Set(days.map((d) => d.questions!.map((q) => q.code).join())).size, 30);
});

test('a race is short, unless the game is to name them all', () => {
  assert.equal(quizTotal(raceQuiz({ mode: 'pick', region: 'world' }, 's')), RACE_QUESTIONS);
  assert.equal(quizTotal(raceQuiz({ mode: 'pick', region: 'south-america' }, 's')), 12);
  assert.equal(quizTotal(raceQuiz({ mode: 'all', region: 'africa' }, 's')), 54);
});

test('a shared daily shows right and wrong without naming a country', () => {
  const quiz = quizForBoard(dailyBoard('2026-12-23'), '')!;
  const answers = quiz.questions!.map((q, i) => (i === 3 ? '' : q.code));
  const text = buildMappleShareText('Daily · 2026-12-23', quiz, answers, 61_400, 'https://example.test');
  assert.ok(text.includes('🟩🟩🟩🟥🟩🟩🟩🟩🟩🟩') && text.includes('9 / 10') && text.includes('1:01'), text);
  for (const q of quiz.questions!) assert.ok(!text.includes(countryName(q.code)));
  const long = buildMappleShareText('Name them all · Africa', buildQuiz('all', 'africa', 's'), ['KE'], 5_000, 'https://example.test');
  assert.ok(long.includes('1 / 54') && !long.includes('🟥'), long);
});

test('every country in the game has a real flag file', () => {
  const files = new Set(fs.readdirSync(new URL('../src/assets/flags', import.meta.url)));
  const codes = new Set([...regionCodes('world'), ...CITIES.map((c) => c.isoCode)]);
  assert.deepEqual([...codes].filter((code) => !files.has(`${code}.svg`)), []);
});

const SEEDS = Array.from({ length: 300 }, (_, i) => `s${i}`);
const questionsOf = (mode: QuickMode): Question[] => SEEDS.flatMap((seed) => buildQuiz(mode, 'world', seed).questions!);
const touches = (a: string, b: string) => COUNTRY_FACTS[a].neighbours.includes(b);
const isUnclear = (a: string, b: string) => NOT_ASKED.has([a, b].sort().join('-'));

test('quick games ask ten questions, never two with the same answer', () => {
  for (const mode of QUICK_MODES) {
    for (const seed of SEEDS) {
      const quiz = buildQuiz(mode, 'world', seed);
      assert.equal(new Set(quiz.questions!.map((q) => q.code)).size, 10, `${mode} ${seed}`);
      assert.equal(quiz.limitMs, 120_000);
      assert.equal(scoreQuiz(quiz, quiz.questions!.map((q) => q.answer ?? q.code)), 10);
      assert.ok(isAnswerList(quiz.questions!.map((q) => q.answer ?? q.code), quiz));
    }
    assert.deepEqual(buildQuiz(mode, 'world', 'a'), buildQuiz(mode, 'world', 'a'), 'same seed, same quiz');
    assert.notDeepEqual(buildQuiz(mode, 'world', 'a'), buildQuiz(mode, 'world', 'b'));
    assert.deepEqual(raceQuiz({ mode, region: 'world' }, 'a'), buildQuiz(mode, 'world', 'a'), 'a race is the same length');
  }
});

test('Neighbours: exactly one choice touches the country', () => {
  for (const q of questionsOf('border')) {
    assert.equal(new Set([q.of, ...q.options!]).size, 5, JSON.stringify(q));
    assert.deepEqual(q.options!.filter((code) => touches(q.of!, code)), [q.code], JSON.stringify(q));
    assert.ok(!q.options!.some((code) => isUnclear(q.of!, code)), JSON.stringify(q));
  }
});

test('Botswana and Zambia, which meet at one river crossing, are never asked about together', () => {
  const both = [...questionsOf('border'), ...questionsOf('odd').filter((q) => q.rule === 'touch')].filter(
    (q) => (q.of === 'BW' && q.options!.includes('ZM')) || (q.of === 'ZM' && q.options!.includes('BW'))
  );
  assert.deepEqual(both, []);
});

test('Odd one out: the rule holds for three and not for the fourth', () => {
  const regionOf = (code: string) => QUIZ_REGIONS.find((r) => r !== 'world' && regionCodes(r).includes(code))!;
  const fits: Record<NonNullable<Question['rule']>, (code: string, of: string) => boolean> = {
    landlocked: (code) => COUNTRY_FACTS[code].landlocked,
    coast: (code) => !COUNTRY_FACTS[code].landlocked,
    alone: (code) => COUNTRY_FACTS[code].neighbours.length === 0,
    continent: (code, of) => regionOf(code) === of.toLowerCase().replace(' ', '-'),
    touch: (code, of) => touches(of, code),
  };
  const unclear: Partial<Record<NonNullable<Question['rule']>, string>> = {
    landlocked: 'AZ KZ TM', coast: 'AZ KZ TM', alone: 'CU CY', continent: 'RU TR EG KZ CY GE AM AZ ID TL',
  };
  const rules = new Map<string, number>();
  for (const q of questionsOf('odd')) {
    const rule = q.rule!;
    rules.set(rule, (rules.get(rule) ?? 0) + 1);
    assert.equal(new Set(q.options).size, 4);
    assert.deepEqual(q.options!.filter((code) => !fits[rule](code, q.of ?? '')), [q.code], JSON.stringify(q));
    assert.ok(!q.options!.some((code) => unclear[rule]?.split(' ').includes(code) || (rule === 'touch' && isUnclear(q.of!, code))), JSON.stringify(q));
  }
  assert.deepEqual(Object.fromEntries(rules), { landlocked: 600, coast: 300, alone: 600, continent: 900, touch: 600 });
});

test('Order it: the right gap keeps the list in order, and only that gap counts', () => {
  for (const q of questionsOf('order')) {
    const of = (code: string) => COUNTRY_FACTS[code][q.by!];
    const at = q.answer === q.code ? q.placed!.length : q.placed!.indexOf(q.answer!);
    const list = [...q.placed!.slice(0, at), q.code, ...q.placed!.slice(at)];
    list.slice(1).forEach((code, i) => assert.ok(of(list[i]) >= of(code) * MIN_RATIO, `${q.by} ${list.join(' ')}`));
    assert.equal([...q.placed!, q.code].filter((gap) => isRight(q, gap)).length, 1);
  }
  const { questions } = buildQuiz('order', 'world', 'a');
  assert.deepEqual(questions!.map((q) => `${q.by} ${q.placed!.length}`), [1, 2, 3, 4, 5].flatMap((n) => `size ${n}`).concat([1, 2, 3, 4, 5].map((n) => `people ${n}`)));
});

test('quick games cover the world only', () => {
  assert.ok(isQuizPick({ mode: 'border', region: 'world' }) && !isQuizPick({ mode: 'border', region: 'asia' }));
  assert.ok(isOpenBoard('order_world') && !isOpenBoard('order_africa'));
  assert.equal(quizForBoard('order_africa', 's'), null);
  assert.equal(titleOf({ mode: 'order', region: 'world' }), 'Order it');
  assert.equal(titleOf({ mode: 'find', region: 'africa' }), 'Find it · Africa');
});

test('quick games say what they ask, and why an answer is right', () => {
  const said = (q: Omit<Question, 'kind'>, kind: QuickMode) => [promptOf({ kind, ...q }), reasonOf({ kind, ...q })];
  assert.deepEqual(said({ code: 'NL', of: 'DE' }, 'border'), ['Which of these touches Germany?', 'Netherlands touches Germany.']);
  assert.deepEqual(said({ code: 'KH', rule: 'landlocked' }, 'odd'), ['Three of these have no coast. Which one does?', 'Cambodia has a coast.']);
  assert.deepEqual(said({ code: 'MD', rule: 'coast' }, 'odd'), ['Three of these have a coast. Which one does not?', 'Moldova has no coast.']);
  assert.deepEqual(said({ code: 'TN', rule: 'alone' }, 'odd'), ['Three of these have no land border. Which one does?', 'Tunisia touches Algeria and Libya.']);
  assert.equal(reasonOf({ kind: 'odd', code: 'PT', rule: 'alone' }), 'Portugal touches Spain.');
  assert.equal(reasonOf({ kind: 'odd', code: 'RO', rule: 'alone' }), 'Romania touches Bulgaria, Hungary and 3 more.');
  assert.deepEqual(said({ code: 'ES', rule: 'continent', of: 'Africa' }, 'odd'), ['Three of these are in Africa. Which one is not?', 'Spain is in Europe.']);
  assert.deepEqual(said({ code: 'PA', rule: 'touch', of: 'BR' }, 'odd'), ['Three of these touch Brazil. Which one does not?', 'Panama does not touch Brazil.']);
  assert.deepEqual(said({ code: 'KE', by: 'size', placed: ['ES'], answer: 'ES' }, 'order'), ['Where does Kenya go?', 'Kenya: 583,000 km².']);
  assert.deepEqual(['CN', 'KE', 'VA', 'AD'].map((code) => figureOf(code, 'people')), ['1.41 billion people', '57.5 million people', '921 people', '82,900 people']);
  assert.equal(figureOf('VA', 'size'), '0.44 km²');
});
