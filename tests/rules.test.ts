// firestore.rules against the Firestore emulator. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { anonymousDb, signInTestUser } from './emulator';
import { getUtcDayKey } from '../src/engine/daily';

const open: Firestore[] = [];
after(() => Promise.all(open.map((db) => terminate(db))));

const denied = (p: Promise<unknown>) => assert.rejects(p, { code: 'permission-denied' });
const daysAgo = (n: number) => getUtcDayKey(new Date(Date.now() - n * 86_400_000));

async function newUser(name: string) {
  const user = await signInTestUser(name);
  open.push(user.db);
  return user;
}

const emptyProfile = (uid: string) => ({
  ownerId: uid, displayName: 'Player', gamesPlayed: 0, wins: 0, bestScore: 0, totalScore: 0,
  streakCurrent: 0, streakBest: 0, lastPlayedDay: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
});

const localMatch = (uid: string) => ({
  ownerId: uid, mode: 'cities', source: 'local', verified: false, championName: 'A', championScore: 900,
  playerScore: 900, maxScore: 1000, playerCount: 2, citiesPerPlayer: 2, mvpName: 'Rome', mvpScore: 450,
  won: true, dayKey: '', receiptSig: '', receiptId: '', playedAt: 'Dec 22', createdAt: serverTimestamp(),
});

test('owner can archive local matches and advance the streak once per day', async () => {
  const { uid, db } = await newUser('owner');
  const profile = doc(db, 'users', uid);
  await setDoc(profile, emptyProfile(uid));

  const record = (id: string, n: number, streak: number) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'matches', `${id}_${uid}`), localMatch(uid));
    batch.update(profile, {
      displayName: 'Player', gamesPlayed: n, wins: n, bestScore: 900, totalScore: 900 * n,
      streakCurrent: streak, streakBest: streak, lastPlayedDay: daysAgo(0), updatedAt: serverTimestamp(),
    });
    return batch.commit();
  };
  await denied(record('m0', 1, 2));
  await record('m1', 1, 1);
  await record('m2', 2, 1);
  await denied(record('m3', 3, 2));

  const mine = query(collection(db, 'matches'), where('ownerId', '==', uid), orderBy('createdAt', 'desc'));
  assert.equal((await getDocs(mine)).size, 2);
  await denied(deleteDoc(profile));
});

test('users cannot read or forge what is not theirs', async () => {
  const victim = await newUser('victim');
  const { uid, db } = await newUser('attacker');
  await setDoc(doc(victim.db, 'users', victim.uid), emptyProfile(victim.uid));
  await setDoc(doc(victim.db, 'matches', `v_${victim.uid}`), localMatch(victim.uid));

  await denied(getDoc(doc(db, 'users', victim.uid)));
  await denied(getDoc(doc(db, 'matches', `v_${victim.uid}`)));
  await denied(updateDoc(doc(db, 'users', victim.uid), { displayName: 'x', updatedAt: serverTimestamp() }));
  await denied(setDoc(doc(db, 'users', uid), { ...emptyProfile(uid), bestScore: 6000 }));
  await denied(setDoc(doc(db, 'matches', `f_${uid}`), { ...localMatch(uid), source: 'online', verified: true }));
  for (const name of ['leaderboard', 'verifiedMatches', 'usedReceipts', 'usedNonces']) {
    await denied(setDoc(doc(db, name, 'forged'), { ownerId: uid }));
  }
});

test('leaderboard and daily entries are closed to clients', async () => {
  const { uid, db } = await newUser('daily');
  const today = daysAgo(0);
  const entry = doc(db, 'dailyEntries', `${today}_${uid}`);
  await denied(setDoc(entry, {
    ownerId: uid, displayName: 'P', dayKey: today, mode: 'cities', score: 1500, rank: 1,
    verified: false, visibility: 'public', createdAt: serverTimestamp(),
  }));
  await denied(getDoc(entry));

  const anon = anonymousDb();
  open.push(anon);
  await denied(getDoc(doc(anon, 'dailyEntries', entry.id)));
  await denied(getDocs(query(collection(anon, 'dailyEntries'), where('visibility', '==', 'public'))));
  await denied(getDocs(query(collection(anon, 'leaderboard'), where('visibility', '==', 'public'))));
});

test('crews and their results are closed to clients, members included', async () => {
  const { uid, db } = await newUser('crew');
  const crew = doc(db, 'crews', 'c1');
  const week = doc(db, 'crews', 'c1', 'weeks', '2026-12-21');
  for (const ref of [crew, week]) {
    await denied(setDoc(ref, { memberUids: [uid], ownerUid: uid, results: {} }));
    await denied(getDoc(ref));
  }
  await denied(getDocs(query(collection(db, 'crews'), where('memberUids', 'array-contains', uid))));
});

test('hangouts are closed to clients: they hold the keys of the seats', async () => {
  const { db } = await newUser('hangout');
  const room = doc(db, 'hangouts', 'ABCDEF');
  await denied(getDoc(room));
  await denied(getDocs(collection(db, 'hangouts')));
  await denied(setDoc(room, { state: '{}', lastAt: 1 }));
});
