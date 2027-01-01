// Hangouts in the real database, through two servers at once as during an update. Run with `npm test`.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { addFriend, dayIn, markPlayed, newHangout, removeFriend } from '../src/engine/hangout';
import { HangoutStore } from '../server/hangoutStore';
import { PROJECT_ID } from './emulator';

const app = initializeApp({ projectId: PROJECT_ID }, 'hangout-store');
const db = getFirestore(app);
after(() => deleteApp(app));

const NOW = Date.now();
const TODAY = new Date(NOW).toISOString().slice(0, 10);
const friend = (id: string) => ({ id, name: id, keyHash: '', tiers: null });
const newCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();

test('two servers add to the same hangout without undoing each other', async () => {
  const code = newCode();
  const [old, fresh] = [new HangoutStore(db), new HangoutStore(db)];
  assert.equal(await old.create(newHangout(code, 'Friday call', friend('ada'), NOW)), true);
  assert.equal(await fresh.create(newHangout(code, 'Taken', friend('eve'), NOW)), false);
  await fresh.load(code);
  old.change(code, addFriend(friend('bo')), NOW + 1);
  old.change(code, markPlayed('ada', 'wordle', TODAY, { at: 1 }), NOW + 2);
  fresh.change(code, markPlayed('ada', 'filmlink', TODAY, { at: 3 }), NOW + 3);
  await Promise.all([old.flush(), fresh.flush()]);

  const room = (await new HangoutStore(db).load(code))!;
  assert.deepEqual(room.friends.map((f) => f.id), ['ada', 'bo']);
  assert.deepEqual(dayIn(room.days, TODAY).played, { wordle: { ada: { at: 1 } }, filmlink: { ada: { at: 3 } } });
  assert.deepEqual((await old.load(code, true))!.days, room.days, 'a server asks again when it should');
});

test('changes wait when the writes of the day are used up, and an empty or forgotten hangout goes', async () => {
  const code = newCode();
  const store = new HangoutStore(db, 1);
  await store.create(newHangout(code, 'Friday call', friend('ada'), NOW));
  store.change(code, markPlayed('ada', 'wordle', TODAY, { at: 1 }), NOW);
  assert.ok(dayIn((await store.load(code))!.days, TODAY).played.wordle, 'friends see it at once');
  await store.flush(); // a server that stops writes everything
  assert.ok(dayIn((await new HangoutStore(db).load(code))!.days, TODAY).played.wordle);

  store.change(code, removeFriend('ada'), NOW);
  await store.flush();
  assert.equal(await new HangoutStore(db).load(code), null);

  const old = newCode();
  await db.collection('hangouts').doc(old).set({ state: '{}', lastAt: NOW - 91 * 86_400_000 });
  await store.sweep();
  assert.equal((await db.collection('hangouts').doc(old).get()).exists, false);
});
