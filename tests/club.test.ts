// The Squadle club, its season, the mystery and Higher or Lower. No server or emulator needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOTBALLERS } from '../src/data/footballers';
import {
  credit, HAT_TRICK_XP, levelOf, mergeClub, MISSION_XP, missionsOf, newClub, nextUnlock, parseClub, rankOf, SETS, streakOf, TROPHIES, UNLOCKS, weeklyOf, xpFor, xpOf,
  type Club, type ClubEvent,
} from '../src/engine/club';
import { addDays } from '../src/engine/crew';
import { firstCard, gapFor, isRightCall, nextRival } from '../src/engine/duel';
import { compare, continentOf, findFootballers, GUESSES, mysteryOf, mysteryShareText, statusOf } from '../src/engine/mystery';
import {
  beats, BIG_MATCHES, challengeCode, dailyRun, finalSquadOf, isRun, MATCHDAYS, newRun, offersIn, outcomeOf, PLANS, playSeason, readChallengeCode, roundsOf, ROUNDS, SEASON_FORMATIONS,
  squadOf, summaryOf, windowOffers, YOU, type SeasonRun,
} from '../src/engine/season';

const byName = (name: string) => FOOTBALLERS.find((f) => f.name === name)!;
const TODAY = '2026-12-25';
const duel = (streak: number): ClubEvent => ({ type: 'duel', streak, signed: [] });
const mystery: ClubEvent = { type: 'mystery', isDaily: true, found: true, tries: 3, signed: [byName('Xavi').id] };
const season = (more: Partial<Extract<ClubEvent, { type: 'season' }>> = {}): ClubEvent => ({
  type: 'season', kind: 'career', division: 5, nextDivision: 4, place: 1, won: 10, drawn: 2, lost: 2, scored: 25, signed: [], ...more,
});
const playedOn = (...days: string[]): Club => ({ ...newClub(), days: Object.fromEntries(days.map((d) => [d, { xp: 10, plays: 1 }])) });

/** A whole season with the first offer every time. */
function playThrough(run: SeasonRun, plan = 0): SeasonRun {
  const whole: SeasonRun = { ...run, picks: Array(ROUNDS).fill(plan % 3), captain: 0, deal: false };
  return { ...whole, plans: BIG_MATCHES.map((_, i) => PLANS[(plan + i) % 3]) };
}

test('a season deals eleven rounds of three, nobody twice, and one list can be sent back', () => {
  for (let s = 0; s < 30; s++) {
    const run = newRun(`seed${s}`, s % 6, s % SEASON_FORMATIONS.length);
    const rounds = roundsOf(run);
    assert.equal(rounds.length, 11);
    const seen = rounds.flatMap((position, round) => {
      const offers = offersIn(run, round);
      assert.ok(offers.length === 3 && offers.every((o) => o.position === position));
      return offers.map((o) => o.id);
    });
    const again = offersIn({ ...run, redrawn: 4 }, 4).map((o) => o.id);
    const window = windowOffers(run).map((o) => o.id);
    assert.equal(new Set([...seen, ...again, ...window]).size, 33 + 3 + 3);
  }
});

test('a season stops where the player has to decide, and plays out the same way every time', () => {
  let run = newRun('abcdef', 5, 0);
  assert.equal(playSeason(run).stage, 'draft');
  run = { ...run, picks: Array(ROUNDS).fill(1) };
  assert.equal(playSeason(run).stage, 'captain');
  run = { ...run, captain: 2 };
  assert.deepEqual([playSeason(run).stage, playSeason(run).played.length], ['plan', BIG_MATCHES[0]]);
  run = { ...run, plans: ['attack'] };
  assert.deepEqual([playSeason(run).stage, playSeason(run).played.length], ['window', 7]);
  const early = playSeason(run).played;
  run = { ...run, deal: { offer: 0, out: roundsOf(run).indexOf('DEF') } };
  assert.deepEqual(playSeason(run).played.slice(0, 7), early, 'a transfer does not change what was played');
  assert.ok(finalSquadOf(run).includes(windowOffers(run)[0]) && !squadOf(run).includes(windowOffers(run)[0]));
  run = { ...run, plans: ['attack', 'control', 'counter'] };
  const done = playSeason(run);
  assert.equal(done.stage, 'done');
  assert.deepEqual(playSeason(run), done);
  assert.equal(done.played.length, MATCHDAYS);
  assert.ok(done.table.every((r) => r.played === MATCHDAYS));
  assert.equal(done.table.reduce((sum, r) => sum + r.scored - r.conceded, 0), 0);
  const { row, place, scorers } = summaryOf(run, done)!;
  assert.equal(done.table[place - 1].playerId, YOU);
  assert.deepEqual([row.won, row.drawn, row.lost], ['W', 'D', 'L'].map((o) => done.played.filter((p) => outcomeOf(p.match) === o).length));
  assert.equal(scorers.reduce((sum, s) => sum + s.goals, 0), row.scored);
});

test('the right plan helps, and each plan beats exactly one other', () => {
  assert.equal(new Set(PLANS.map(beats)).size, 3);
  assert.ok(PLANS.every((p) => beats(p) !== p && beats(beats(p)) !== p));
  let [good, bad] = [0, 0];
  for (let s = 0; s < 120; s++) {
    const run = playThrough(newRun(`plan${s}`, 3, 0), s);
    const { rivals, played } = playSeason({ ...run, plans: run.plans });
    const habits = BIG_MATCHES.map((day) => rivals.find((r) => r.id === played[day].rival.id)!.habit);
    const points = (plans: SeasonRun['plans']) => BIG_MATCHES.reduce((sum, day) => sum + { W: 3, D: 1, L: 0 }[outcomeOf(playSeason({ ...run, plans }).played[day].match)], 0);
    good += points(habits.map((h) => PLANS.find((p) => beats(p) === h)!));
    bad += points(habits.map(beats));
  }
  assert.ok(good > bad * 1.25, `${good} points with the right plans, ${bad} with the wrong ones`);
});

test('three go up, two go down, and nobody falls out of the park', () => {
  const places = new Map<number, number>();
  for (let s = 0; s < 60; s++) {
    for (const division of [0, 3, 5]) {
      const { place, nextDivision } = summaryOf(playThrough(newRun(`table${s}`, division, 1), s))!;
      const wanted = place <= 3 ? Math.max(0, division - 1) : place >= 7 ? Math.min(5, division + 1) : division;
      assert.equal(nextDivision, wanted);
      places.set(place, 1);
    }
  }
  assert.ok(places.size >= 7, 'all kinds of seasons happen');
});

test('the Daily Season is one for everybody, and a link carries a season with its target', () => {
  assert.deepEqual(dailyRun(TODAY), dailyRun(TODAY));
  assert.notDeepEqual(offersIn(dailyRun(TODAY), 0), offersIn(dailyRun(addDays(TODAY, 1)), 0));
  const run = newRun('k3x9qa', 2, 4);
  const copy = readChallengeCode(challengeCode(run, 31))!;
  assert.equal(copy.target, 31);
  assert.deepEqual(offersIn(copy, 6), offersIn(run, 6));
  for (const bad of ['', 'k3x9qa-2-4', 'k3x9qa-9-4-31', 'k3x9qa-2-4-99', '<b>-1-1-1', 'k3x9qa-2-4-31-x']) assert.equal(readChallengeCode(bad), null, bad);
  assert.ok(isRun(JSON.parse(JSON.stringify(playThrough(run)))));
  for (const bad of [null, {}, { ...run, picks: [3] }, { ...run, plans: ['pray'] }, { ...run, deal: true }, { ...run, division: 6 }]) assert.equal(isRun(bad), false);
});

test('the mystery compares what people know, and comes round to everybody', () => {
  const clues = compare(byName('Xavi'), byName('Lionel Messi'));
  assert.deepEqual([clues.country, clues.position, clues.club, clues.era, clues.rating], ['no', 'near', 'yes', 'no', 'up']);
  assert.equal(compare(byName('Neymar'), byName('Lionel Messi')).country, 'near', 'the same continent');
  assert.ok(Object.values(compare(byName('Xavi'), byName('Xavi'))).every((v) => v === 'yes'));
  assert.ok(FOOTBALLERS.every((f) => continentOf(f.country)), 'every country has a continent');
  const days = Array.from({ length: 150 }, (_, i) => mysteryOf(addDays(TODAY, i)).id);
  assert.equal(new Set(days).size, 150);
  assert.ok(days.every((id) => FOOTBALLERS.find((f) => f.id === id)!.tier !== 'low'));
});

test('the search finds footballers without their accents, and leaves out those already tried', () => {
  assert.equal(findFootballers('ozil')[0].name, 'Mesut Özil');
  assert.equal(findFootballers('van d')[0].name, 'Virgil van Dijk');
  assert.equal(findFootballers('kjaer').length + findFootballers('kjær').length > 0, true);
  assert.equal(findFootballers('eto')[0].name, "Samuel Eto'o");
  assert.deepEqual(findFootballers('  '), []);
  const messi = byName('Lionel Messi').id;
  assert.ok(!findFootballers('messi', [messi]).some((f) => f.id === messi));
});

test('the mystery is over when found or after eight, and the share text names nobody', () => {
  const answer = byName('Lionel Messi');
  const others = FOOTBALLERS.filter((f) => f !== answer).slice(0, GUESSES).map((f) => f.id);
  assert.equal(statusOf(others.slice(0, 7), answer), 'open');
  assert.equal(statusOf(others, answer), 'lost');
  assert.equal(statusOf([...others.slice(0, 7), answer.id], answer), 'found');
  const text = mysteryShareText([others[0], answer.id], answer, TODAY, 'https://example.test');
  assert.match(text, /2\/8\n.{5,}\n🟩🟩🟩🟩🟩\nhttps/u);
  assert.ok(!text.includes('Messi'));
});

test('Higher or Lower asks fair questions, closer and closer, and never two alike in a row', () => {
  assert.ok(gapFor(0)[0] > gapFor(5)[0] && gapFor(5)[0] > gapFor(40)[0]);
  for (let game = 0; game < 40; game++) {
    let known = firstCard();
    const seen = [known.id];
    for (let streak = 0; streak < 40; streak++) {
      const rival = nextRival(known, seen, streak);
      assert.ok(rival && !seen.slice(-40).includes(rival.id));
      assert.ok(Math.abs(rival.total - known.total) >= 12, 'never a tie');
      assert.notEqual(isRightCall(known, rival, 'higher'), isRightCall(known, rival, 'lower'));
      seen.push(rival.id);
      known = rival;
    }
  }
});

test('levels take longer and longer, and there is always something ahead', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, of: xpFor(2) });
  assert.equal(levelOf(xpFor(7)).level, 7);
  assert.equal(levelOf(xpFor(7) - 1).level, 6);
  assert.ok(Array.from({ length: 40 }, (_, i) => xpFor(i + 2) - xpFor(i + 1)).every((step, i, all) => i === 0 || step > all[i - 1]));
  assert.equal(rankOf(1), 'Ball Kid');
  assert.equal(rankOf(99), 'Living Legend');
  assert.equal(nextUnlock(1)!.level, 2);
  assert.equal(nextUnlock(25), null);
  assert.equal(new Set(UNLOCKS.map((u) => u.id)).size, UNLOCKS.length);
});

test('a day of all three dailies is a hat-trick, once', () => {
  let club = newClub();
  let reward;
  ({ club, reward } = credit(club, mystery, TODAY));
  assert.deepEqual(reward.newCards, [byName('Xavi').id]);
  ({ club, reward } = credit(club, { type: 'dailyAuction', rank: 1, signed: [] }, TODAY));
  assert.equal(reward.isHatTrick, false);
  ({ club, reward } = credit(club, season({ kind: 'daily', division: 2 }), TODAY));
  assert.ok(reward.isHatTrick && reward.lines.some((l) => l.xp === HAT_TRICK_XP));
  assert.deepEqual(club.career, { division: 5, season: 1 }, 'the Daily Season is no part of the career');
  assert.ok(club.trophies.hat1);
  ({ club, reward } = credit(club, mystery, TODAY));
  assert.equal(reward.isHatTrick, false);
  assert.deepEqual(reward.newCards, [], 'everybody joins the album once');
  assert.equal(club.counts.hatTricks, 1);
});

test('missions are the same for everybody, fit a day, and pay once', () => {
  for (let i = 0; i < 60; i++) {
    const day = addDays(TODAY, i);
    assert.equal(missionsOf(day).length, 3);
    assert.equal(missionsOf(day)[0], missionsOf(day)[0]);
    assert.ok(weeklyOf(day).target > 0);
  }
  const day = Array.from({ length: 10 }, (_, i) => addDays(TODAY, i)).find((d) => missionsOf(d)[0].text.includes('5 right'))!;
  let { club, reward } = credit(newClub(), duel(4), day);
  assert.ok(!reward.lines.some((l) => l.text.startsWith('Mission:')));
  ({ club, reward } = credit(club, duel(3), day));
  assert.equal(club.days[day].missions![0], 4, 'the best run counts, not the sum');
  ({ club, reward } = credit(club, duel(6), day));
  assert.ok(reward.lines.some((l) => l.text.startsWith('Mission:') && l.xp === MISSION_XP));
  ({ club, reward } = credit(club, duel(9), day));
  assert.ok(!reward.lines.some((l) => l.text.startsWith('Mission: Get 5')));
});

test('a minute of Higher or Lower cannot be repeated for levels all day', () => {
  let club = newClub();
  for (let i = 0; i < 30; i++) ({ club } = credit(club, duel(7), TODAY));
  assert.equal(club.days[TODAY].duelXp, 80);
});

test('the streak forgives one missed day in seven, and today is not missed before it is over', () => {
  const back = (...n: number[]) => n.map((i) => addDays(TODAY, -i));
  assert.equal(streakOf(newClub(), TODAY), 0);
  assert.equal(streakOf(playedOn(...back(1, 2, 3)), TODAY), 3);
  assert.equal(streakOf(playedOn(...back(0, 1, 2)), TODAY), 3);
  assert.equal(streakOf(playedOn(...back(0, 2, 3)), TODAY), 3, 'yesterday was a rest day');
  assert.equal(streakOf(playedOn(...back(2, 3)), TODAY), 2, 'so it can still go on today');
  assert.equal(streakOf(playedOn(...back(0, 3, 4)), TODAY), 1, 'two days are too many');
  assert.equal(streakOf(playedOn(...back(0, 2, 4, 5)), TODAY), 2, 'and so are two in the same week');
  assert.equal(streakOf(playedOn(...back(0, 2, 3, 4, 5, 6, 7, 9)), TODAY), 8, 'a week later there is another one');
});

test('the career moves with its seasons, and feats become trophies', () => {
  let club = newClub();
  let reward;
  ({ club, reward } = credit(club, season(), TODAY));
  assert.deepEqual(club.career, { division: 4, season: 2 });
  assert.deepEqual(reward.trophies.map((t) => t.id).sort(), ['title', 'up']);
  ({ club, reward } = credit(club, season({ won: 14, drawn: 0, lost: 0, division: 1, nextDivision: 0 }), TODAY));
  assert.deepEqual(reward.trophies.map((t) => t.id).sort(), ['perfect', 'top', 'unbeaten']);
  ({ club, reward } = credit(club, season({ division: 0, nextDivision: 0 }), TODAY));
  assert.deepEqual(reward.trophies.map((t) => t.id), ['topTitle']);
  assert.equal(new Set(TROPHIES.map((t) => t.id)).size, TROPHIES.length);
  assert.ok(TROPHIES.every((t) => t.progress || t.isWon));
});

test('a set is complete with its last footballer', () => {
  const [set] = SETS;
  const all = credit(newClub(), { ...mystery, signed: set.ids.slice(1) } as ClubEvent, TODAY).club;
  assert.equal(all.sets[set.name], undefined);
  const { reward } = credit(all, { ...mystery, signed: [set.ids[0]] } as ClubEvent, TODAY);
  assert.ok(reward.sets.includes(set.name) && reward.trophies.some((t) => t.id === 'set'));
});

test('two devices make one club, in any order, as often as they like', () => {
  let a = credit(credit(newClub(), mystery, addDays(TODAY, -1)).club, season(), TODAY).club;
  let b = credit(credit(newClub(), duel(12), TODAY).club, { ...mystery, signed: [byName('Pelé').id] } as ClubEvent, TODAY).club;
  a = { ...a, look: { ...a.look, name: 'Old' }, lookAt: 1 };
  b = { ...b, look: { ...b.look, name: 'New', badge: 'star' }, lookAt: 2 };
  const both = mergeClub(a, b);
  assert.deepEqual(mergeClub(b, a), both);
  assert.deepEqual(mergeClub(both, a), both);
  assert.equal(both.look.name, 'New');
  assert.equal(Object.keys(both.cards).length, 2);
  assert.deepEqual([both.career.division, both.counts.duelBest], [4, 12]);
  assert.ok(xpOf(both) >= Math.max(xpOf(a), xpOf(b)));
});

test('what is stored is read part by part, stays small, and loses no level over the years', () => {
  assert.deepEqual(parseClub(null), newClub());
  assert.deepEqual(parseClub({ cards: { nobody: TODAY, [byName('Pelé').id]: 'soon' }, days: { yesterday: {} }, look: { badge: 'skull', name: ' FC\u202e  Test ' }, counts: { wins: -4 }, career: { division: 77 } }), {
    ...newClub(), look: { ...newClub().look, name: 'FC Test' },
  });
  assert.deepEqual(parseClub({ days: { '2030-01-01': { xp: 5, plays: 1 } } }, TODAY).days, {}, 'nothing from the future');
  let club = newClub();
  let sum = 0;
  for (let i = 0; i < 900; i++) {
    const { club: next, reward } = credit(club, { ...mystery, signed: [FOOTBALLERS[i % FOOTBALLERS.length].id] } as ClubEvent, addDays('2027-01-01', i));
    club = parseClub(JSON.parse(JSON.stringify(next)));
    sum += reward.xp;
  }
  assert.equal(xpOf(club), sum);
  assert.ok(JSON.stringify({ club }).length < 32_000, `${JSON.stringify({ club }).length} characters are too many for one request`);
  assert.deepEqual(mergeClub(club, club), club);
});
