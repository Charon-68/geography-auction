import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addFriend, bingoCard, bingoOf, callWinner, COUNTDOWN_MS, crownsOf, dayFor, dayIn, endRound, finishRound, hangoutView, markPlayed, newHangout, nextGames, readPaste, readResult, recapText, removeFriend,
  startRound, streakOf, tableOf, totalsOf, wantGame, type Change, type Hangout,
} from '../src/engine/hangout';
import { addDays } from '../src/engine/crew';
import { DEFAULT_TIERS, TIERS } from '../src/engine/tierList';

const NOW = Date.parse('2027-01-10T18:00:00Z');
const TODAY = '2027-01-10';
const friend = (id: string) => ({ id, name: id, keyHash: '', tiers: null });
const apply = (room: Hangout, ...changes: Change[]) => changes.reduce((r, change) => change(r) ?? r, room);
const trio = () => apply(newHangout('ABCDEF', 'Friday call', friend('ada'), NOW), addFriend(friend('bo')), addFriend(friend('cy')));
const view = (room: Hangout) => hangoutView(room, { here: new Set(['ada']), spin: null, rev: 1 }, NOW);

test('played and not played yet, for each friend on their own', () => {
  let room = apply(trio(), markPlayed('ada', 'wordle', TODAY, { at: 1 }));
  assert.deepEqual(dayIn(room.days, TODAY).played.wordle, { ada: { at: 1 } });
  assert.equal(markPlayed('ada', 'wordle', TODAY, { at: 2 })(room), null, 'twice changes nothing');
  room = apply(room, markPlayed('ada', 'wordle', TODAY, { at: 3, text: '4/6', value: 3 }));
  assert.equal(markPlayed('ada', 'wordle', TODAY, { at: 4 })(room), null, 'a plain mark keeps the result');
  assert.deepEqual(dayIn(room.days, TODAY).played.wordle, { ada: { at: 1, text: '4/6', value: 3 } });
  room = apply(room, markPlayed('ada', 'wordle', TODAY, null));
  assert.deepEqual(dayIn(room.days, TODAY).played, {});
  assert.equal(markPlayed('stranger', 'wordle', TODAY, { at: 1 })(room), null);
});

test('playing a game answers the wish for it', () => {
  const room = apply(trio(), wantGame('ada', 'framed', TODAY, true), wantGame('bo', 'framed', TODAY, true), markPlayed('ada', 'framed', TODAY, { at: 1 }));
  assert.deepEqual(dayIn(room.days, TODAY).wants.framed, ['bo']);
  assert.deepEqual(nextGames(DEFAULT_TIERS.S, dayIn(room.days, TODAY), ['ada', 'bo', 'cy'], 2), ['framed', 'filmlink']);
});

test('points: one for playing, more for beating friends; a crown needs two results', () => {
  const room = apply(
    trio(),
    markPlayed('ada', 'wordle', TODAY, { at: 1, text: '3/6', value: 4 }),
    markPlayed('bo', 'wordle', TODAY, { at: 1, text: '5/6', value: 2 }),
    markPlayed('cy', 'wordle', TODAY, { at: 1 }),
    markPlayed('cy', 'framed', TODAY, { at: 1, text: '1/6', value: -1 })
  );
  const rows = tableOf(['ada', 'bo', 'cy'], totalsOf([dayIn(room.days, TODAY)]));
  assert.deepEqual(rows.map((r) => [r.id, r.place, r.points, r.crowns, r.played]), [['ada', 1, 2, 1, 1], ['cy', 1, 2, 0, 2], ['bo', 3, 1, 0, 1]]);
  assert.deepEqual(crownsOf({ ada: { at: 1, value: null }, bo: { at: 1, value: null } }), []);
  assert.deepEqual(crownsOf({ ada: { at: 1, value: 2 }, bo: { at: 1, value: 2 } }), ['ada', 'bo']);
});

test('old days are added up, not lost', () => {
  let room = trio();
  for (let i = 0; i < 20; i++) for (const id of ['ada', 'bo']) room = apply(room, markPlayed(id, 'wordle', addDays(TODAY, i - 19), { at: 1, text: 'x', value: id === 'ada' ? 2 : 1 }));
  assert.equal(Object.keys(room.days).length, 8);
  const { ever, week, together } = view(room);
  assert.deepEqual(ever.ada, { played: 20, points: 40, crowns: 20 });
  assert.deepEqual(week.ada, { played: 7, points: 14, crowns: 7 });
  assert.equal(streakOf(together, TODAY), 20);
});

test('a streak waits for today and ends after a day without friends', () => {
  const days = [-4, -2, -1].map((n) => addDays(TODAY, n));
  assert.equal(streakOf(days, TODAY), 2);
  assert.equal(streakOf([...days, TODAY], TODAY), 3);
  assert.equal(streakOf(days, addDays(TODAY, 1)), 0);
  const room = apply(trio(), markPlayed('ada', 'wordle', TODAY, { at: 1 }));
  assert.deepEqual(room.together, [], 'one friend alone is no day together');
  const both = apply(room, markPlayed('bo', 'framed', TODAY, { at: 1 }));
  assert.deepEqual(both.together, [TODAY]);
  assert.deepEqual(apply(both, markPlayed('bo', 'framed', TODAY, null)).together, []);
});

test('a round: countdown, calls, the order of finishing, a point for the right call', () => {
  const go = NOW + COUNTDOWN_MS;
  let room = apply(trio(), startRound({ id: 'r1', game: 'framed', by: 'ada', dayKey: TODAY }, NOW));
  assert.equal(startRound({ id: 'r2', game: 'wordle', by: 'bo', dayKey: TODAY }, NOW + 1)(room), null, 'one round at a time');
  assert.equal(finishRound('ada', 'r1', [], NOW)(room), null, 'nobody finishes before it starts');
  room = apply(room, callWinner('ada', 'bo', 'r1', go), callWinner('bo', 'bo', 'r1', go), callWinner('cy', 'ada', 'r1', go));
  assert.equal(callWinner('cy', 'bo', 'r1', go + 60_000)(room), null, 'too late');
  const here = ['ada', 'bo'];
  room = apply(room, finishRound('bo', 'r1', here, go + 30_000));
  assert.equal(room.round?.over, false);
  assert.equal(callWinner('cy', 'bo', 'r1', go)(room), null, 'not once somebody is done');
  room = apply(room, finishRound('ada', 'r1', here, go + 40_000));
  assert.equal(room.round?.over, true);
  const day = dayIn(room.days, TODAY);
  assert.deepEqual(Object.keys(day.played.framed!), ['bo', 'ada']);
  assert.deepEqual(day.bonus, { ada: 1, bo: 1 });
  assert.equal(endRound('r1')(room), null, 'points are paid once');
  assert.ok(startRound({ id: 'r2', game: 'wordle', by: 'bo', dayKey: TODAY }, go + 50_000)(room));
});

test('a round alone pays nothing for a call', () => {
  const room = apply(trio(), startRound({ id: 'r', game: 'framed', by: 'ada', dayKey: TODAY }, NOW), callWinner('ada', 'ada', 'r', NOW), finishRound('ada', 'r', ['ada'], NOW + 9000));
  assert.equal(room.round?.over, true);
  assert.deepEqual(dayIn(room.days, TODAY).bonus, {});
});

test('whoever leaves takes everything along, and the next one runs the room', () => {
  const room = apply(
    trio(), markPlayed('ada', 'wordle', TODAY, { at: 1 }), wantGame('ada', 'framed', TODAY, true), startRound({ id: 'r', game: 'globle', by: 'bo', dayKey: TODAY }, NOW), callWinner('bo', 'ada', 'r', NOW),
    removeFriend('ada')
  );
  assert.ok(!JSON.stringify(room).includes('"ada"'));
  assert.equal(view(room).hostId, 'bo');
  assert.deepEqual(room.round?.calls, {});
  assert.equal(apply(room, addFriend(friend('di'))).friends.at(-1)!.color, 0, 'a colour is free again');
});

test('a room has twelve places', () => {
  let room = trio();
  for (let i = 0; i < 20; i++) room = apply(room, addFriend(friend(`f${i}`)));
  assert.equal(room.friends.length, 12);
  assert.equal(new Set(room.friends.map((f) => f.color)).size, 12);
});

test('bingo: the same nine for the room, others tomorrow, two friends to fill a square', () => {
  const card = bingoCard('ABCDEF', TODAY);
  assert.equal(new Set(card).size, 9);
  assert.deepEqual(card, bingoCard('ABCDEF', TODAY));
  assert.notDeepEqual(card, bingoCard('ABCDEF', addDays(TODAY, 1)));
  let room = trio();
  for (const game of card.slice(0, 3)) room = apply(room, markPlayed('ada', game, TODAY, { at: 1 }));
  assert.deepEqual(bingoOf(card, dayIn(room.days, TODAY), 3).lines, []);
  assert.deepEqual(bingoOf(card, dayIn(room.days, TODAY), 1).lines, [[0, 1, 2]]);
  for (const game of card.slice(0, 3)) room = apply(room, markPlayed('bo', game, TODAY, { at: 1 }));
  assert.deepEqual(bingoOf(card, dayIn(room.days, TODAY), 3).lines, [[0, 1, 2]]);
});

test('results: typed, pasted in the row of a game, and pasted anywhere', () => {
  assert.deepEqual(readResult('wordle', '4/6', NOW), { text: '4/6', value: 3 });
  assert.deepEqual(readResult('spotle', 'Spotle #812 3/10', NOW), { text: '3/10', value: -3 });
  assert.deepEqual(readResult('mathler', 'x/6', NOW), { text: 'X/6', value: null });
  assert.deepEqual(readResult('semantle', '87', NOW), { text: '87', value: -87 });
  assert.deepEqual(readResult('wordrush', '1200', NOW), { text: '1200', value: 1200 });
  for (const junk of ['', 'hello', '<b>1</b>', '01/10/2027', '12345678']) assert.equal(readResult('spotle', junk, NOW), null, junk);
  assert.deepEqual(readPaste('Mathler 1,234 4/6\n\u{1F7E9}\u{1F7E9}', TODAY, NOW), [{ game: 'mathler', dayKey: TODAY, text: '4/6', value: -4 }]);
  assert.deepEqual(readPaste('See you at 4/6 tonight', TODAY, NOW), []);
  assert.deepEqual(readPaste('Daily Squadle 4/6', TODAY, NOW), [], 'our own games are not typed in from a text');
});

test('a day is the player\u2019s own date, but not any date', () => {
  assert.equal(dayFor('2027-01-11', NOW), '2027-01-11');
  assert.equal(dayFor('2027-03-01', NOW), TODAY);
  assert.equal(dayFor({}, NOW), TODAY);
});

test('the view has no keys in it, and the recap cannot break out of its message', () => {
  const room = apply(
    newHangout('ABCDEF', 'A*B', { ...friend('ada'), name: '**Ada**', keyHash: 'secret', tiers: DEFAULT_TIERS }, NOW), addFriend(friend('bo')),
    markPlayed('ada', 'wordle', TODAY, { at: 1, text: '3/6', value: 4 }), markPlayed('bo', 'wordle', TODAY, { at: 1, text: '5/6', value: 2 })
  );
  const seen = view(room);
  assert.ok(!JSON.stringify(seen).includes('secret'));
  assert.ok(TIERS.every((tier) => seen.shared.tiers[tier].length > 0));
  const text = recapText(seen, dayIn(seen.days, TODAY), TODAY, 'https://x.y/h/ABCDEF');
  assert.match(text, /\u{1F947} \\\*\\\*Ada\\\*\\\*: 2 points, 1 played/u);
  assert.match(text, /\u{1F451} Wordle: .*Ada.* with 3\/6/u);
});
