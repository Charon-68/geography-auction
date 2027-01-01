// End-to-end: the built server (dist/server.mjs) against the Auth and Firestore emulators. Run with `npm test`.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { after, before, test } from 'node:test';
import { PROJECT_ID, signInTestUser } from './emulator';
import { revealOrder } from '../src/engine/auction';
import { createSeededRng, dailyMode, dailySeed, dailyStandings, getUtcDayKey, playDaily } from '../src/engine/daily';
import { addDays, weekOf, withResult, type CrewView } from '../src/engine/crew';
import type { CrewHistory } from '../src/engine/crewHistory';
import { dailyBoard, quizForBoard, raceQuiz, type QuizPick } from '../src/engine/mapple';
import { CITIES } from '../src/data/cities';
import { FACTORS } from '../src/types/game';
import { CHALLENGE_CODE, type ChallengeRow } from '../src/engine/challenge';
import { newClub, type Club } from '../src/engine/club';
import type { LearnRecord } from '../src/engine/learn';
import { nextPair } from '../src/engine/taste';
import type { Notes } from '../src/types/notes';
import type { RoomSettings, RoomSnapshot, SignedMatchReceipt } from '../src/types/multiplayer';
import { FirestoreAdminLedger } from '../server/firebaseAdmin';
import { RoomStore } from '../server/roomStore';

const PORT = 3987;
/** Looks into the database the way the server does, past the rules. */
const db = getFirestore(initializeApp({ projectId: PROJECT_ID }, 'looking inside'));
const BASE = `http://127.0.0.1:${PORT}`;
const RECEIPT_SECRET = crypto.randomBytes(32).toString('hex');
// Throwaway key: the emulators need a well-formed service account but never check it.
const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

let server: ChildProcess;

async function spawnServer(port = PORT, extra: Record<string, string> = {}): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['dist/server.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      RECEIPT_SECRET,
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        project_id: PROJECT_ID,
        client_email: `test@${PROJECT_ID}.iam.gserviceaccount.com`,
        private_key: privateKey,
      }),
      ...extra,
    },
  });
  for (let i = 0; i < 400; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return child;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

async function startServer(): Promise<void> {
  server = await spawnServer();
}

async function stopServer(child = server): Promise<void> {
  if (child.exitCode !== null || child.signalCode) return; // already gone, so there is no exit to wait for
  const exited = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  await exited;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(path: string, body?: unknown, headers: Record<string, string> = {}, base = BASE): Promise<{ status: number; data: any }> {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

function sign(receipt: SignedMatchReceipt): SignedMatchReceipt {
  const { sig: _sig, ...r } = receipt;
  const sorted = (rec: object) => Object.fromEntries(Object.entries(rec).sort(([a], [b]) => (a < b ? -1 : 1)));
  const canonical = JSON.stringify({
    v: 3, receiptId: r.receiptId, nonce: r.nonce, roomCode: r.roomCode, mode: r.mode, commission: r.commission,
    ...(r.hotPotato && { hotPotato: true }),
    championName: r.championName, championScore: r.championScore, maxScore: r.maxScore,
    playerCount: r.playerCount, citiesPerPlayer: r.citiesPerPlayer, mvpName: r.mvpName, mvpScore: r.mvpScore,
    playerScores: sorted(r.playerScores), seatOwners: sorted(r.seatOwners), issuedAt: r.issuedAt, expiresAt: r.expiresAt,
  });
  return { ...r, sig: crypto.createHmac('sha256', RECEIPT_SECRET).update(canonical).digest('hex') };
}

before(startServer);
after(() => stopServer());

test('serves the app but not the server bundle', async () => {
  const index = await fetch(`${BASE}/`);
  assert.match(await index.text(), /<div id="root">/);
  const card = await fetch(`${BASE}/og.jpg`);
  assert.equal(card.headers.get('content-type'), 'image/jpeg');
  for (const path of ['/server.mjs', '/%73erver.mjs', '/../server.mjs', '/%2e%2e/server.mjs']) {
    const body = await (await fetch(BASE + path)).text();
    assert.ok(!body.includes('createHmac'), `${path} exposes the server bundle`);
  }
  const deep = await fetch(`${BASE}/any/deep/link`);
  assert.equal(deep.status, 200);
  assert.match(await deep.text(), /<div id="root">/);
  assert.equal((await fetch(`${BASE}/assets/index-gone.js`)).status, 404, 'a deleted build file is not the app');
  const broken = await fetch(`${BASE}/api/rooms/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.deepEqual([broken.status, (await broken.json()).code], [400, 'BAD_REQUEST']);
  for (const path of ['/api/rooms/join', '/api/daily/submit']) {
    const res = await fetch(BASE + path, { method: 'POST' });
    assert.ok(res.status >= 400 && res.status < 500, `${path} without a body: ${res.status}`);
  }
});

test('search engines find every page under one address', async () => {
  const text = async (path: string) => (await fetch(BASE + path)).text();
  assert.match(await text('/robots.txt'), /^User-agent: \*\nDisallow: \/api\/\n\nSitemap: https:\/\/huhdle\.onrender\.com\/sitemap\.xml\n$/);

  const sitemap = await fetch(`${BASE}/sitemap.xml`);
  assert.match(sitemap.headers.get('content-type')!, /xml/);
  const listed = [...(await sitemap.text()).matchAll(/<loc>(.+?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(listed, ['/', '/auction', '/daily', '/football', '/mapple', '/mapple/learn', '/crew', '/hangout', '/tiers'].map((p) => `https://huhdle.onrender.com${p}`));

  const canonical = async (path: string) => /<link rel="canonical" href="([^"]+)"/.exec(await text(path))?.[1];
  for (const url of listed) assert.equal(await canonical(new URL(url).pathname), url);
  // Room, invite and result pages count for the page they belong to.
  for (const [path, page] of [['/?room=ABCDE', '/'], ['/crew?join=ABCDEFGH', '/crew'], ['/mapple/play', '/mapple'], ['/mapple/', '/mapple'], ['/results', '/'], ['/c/AAAAAAA', '/'], ['/crews', '/'], ['/h/AAAAAA', '/']])
    assert.equal(await canonical(path), `https://huhdle.onrender.com${page}`, path);

  const home = await text('/');
  assert.ok(home.includes('<meta name="google-site-verification" content="b19rFHkgrZR-KhGNrxrTw3H3L-awP7AH6ud2Sx4Se8s" />'));
  assert.ok(!home.includes('meridian-auction'));
});

type TestUser = Awaited<ReturnType<typeof signInTestUser>>;
/** Two signed-in players bid through a whole match. */
async function playSignedMatch(
  names: [string, string],
  commission: RoomSettings['commission'],
  hotPotato = false,
  openNight?: (host: TestUser, guest: TestUser) => Promise<object>,
  midway?: () => Promise<void>
) {
  const [alice, bob] = [await signInTestUser(names[0]), await signInTestUser(names[1])];

  const created = await call(
    '/api/rooms/create',
    { playerName: 'Alice', settings: { mode: 'cities', citiesPerPlayer: 2, startingBudget: 100, commission, hotPotato }, night: await openNight?.(alice, bob) },
    { 'X-Firebase-Id-Token': alice.idToken }
  );
  assert.equal(created.status, 200);
  const roomCode: string = created.data.roomCode;
  const joined = await call('/api/rooms/join', { roomCode, playerName: 'Bob' }, { 'X-Firebase-Id-Token': bob.idToken });
  assert.equal(joined.status, 200);
  const seats = [created.data, joined.data] as { playerId: string; sessionToken: string }[];
  const [host, guest] = seats;

  const act = async (seat: typeof host, message: object): Promise<RoomSnapshot> => {
    const res = await call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken));
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return res.data.snapshot;
  };

  const kept = await act(host, { type: 'room:updateSettings', settings: { commission: 'constructor' } });
  assert.equal(kept.settings.commission, commission, 'an unknown commission keeps the current one');
  let snap = await act(host, { type: 'room:start' });
  let firstUp: string | null | undefined;
  let sawBidding = false;
  for (let step = 0; snap.gameState?.phase !== 'RESULTS'; step++) {
    assert.ok(step < 100, 'match did not finish');
    if (step === 5) await midway?.();
    await new Promise((r) => setTimeout(r, 30)); // stay under the per-IP rate limit
    const gs = snap.gameState!;
    if (gs.phase === 'REVEALING') snap = await act(host, { type: 'auction:revealComplete' });
    else if (gs.phase === 'BIDDING') {
      sawBidding = true;
      assert.equal(gs.currentCity!.total, 0, 'score must stay sealed while bidding');
      assert.ok(!('upcomingTeaserNames' in snap), 'upcoming lots must not reach clients');
      assert.deepEqual([gs.deck, gs.reserveDeck], [[], []]);
      const active = seats.find((s) => s.playerId === gs.activePlayerId)!;
      snap = await act(active, gs.currentBid === 0 ? { type: 'auction:bid', amount: 10 } : { type: 'auction:pass' });
    } else if (gs.phase === 'AUTO_AWARD') snap = await act(host, { type: 'auction:confirmAutoAward' });
    else if (gs.phase === 'REVEAL_CEREMONY') {
      firstUp = snap.revealSync!.nextRevealId;
      assert.ok(gs.players.every((p) => p.cities.every((c) => c.city.total === 0)), 'scores must stay sealed');
      snap = await act(host, { type: 'reveal:finish' });
    }
    else snap = await act(host, { type: 'auction:nextLot' });
  }
  assert.ok(sawBidding);
  assert.equal(firstUp, revealOrder(snap.gameState!.players, 2)[0], 'the server names the next lot to unseal');

  const receipt = snap.matchReceipt!;
  assert.deepEqual(receipt.seatOwners, { [host.playerId]: alice.uid, [guest.playerId]: bob.uid });

  const submit = (idToken: string, playerId: string, r: SignedMatchReceipt = receipt) =>
    call('/api/matches/submit', { playerId, receipt: r }, bearer(idToken));
  return { alice, bob, host, guest, snap, receipt, submit };
}

test('two signed-in players finish a match; results persist and cannot be replayed', async () => {
  const { alice, bob, host, guest, receipt, submit } = await playSignedMatch(['alice', 'bob'], 'classic');

  assert.equal((await call('/api/matches/submit', { playerId: host.playerId, receipt })).status, 401);
  assert.equal((await submit(alice.idToken, guest.playerId)).data.code, 'RECEIPT_OWNERSHIP_MISMATCH');
  const inflated = { ...receipt, playerScores: { ...receipt.playerScores, [host.playerId]: 1000 } };
  assert.equal((await submit(alice.idToken, host.playerId, inflated)).data.code, 'INVALID_SIGNATURE');
  const now = Date.now();
  const expired = sign({ ...receipt, issuedAt: now - 20 * 60_000, expiresAt: now - 1000 });
  assert.equal((await submit(alice.idToken, host.playerId, expired)).data.code, 'RECEIPT_EXPIRED');

  const first = await submit(alice.idToken, host.playerId);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.persistence, 'firestore');
  assert.equal((await submit(alice.idToken, host.playerId)).data.code, 'RECEIPT_REPLAYED');
  // Both players record their own seat; a concurrent double-submit stores one row.
  const race = await Promise.all([submit(bob.idToken, guest.playerId), submit(bob.idToken, guest.playerId)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);

  await stopServer();
  await startServer();

  const board = await call('/api/leaderboard?mode=cities');
  assert.equal(board.status, 200);
  const rows = board.data.items.filter((i: { receiptId: string }) => i.receiptId === receipt.receiptId);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r: object) => !('ownerId' in r)));
  assert.equal((await submit(alice.idToken, host.playerId)).data.code, 'RECEIPT_REPLAYED');

  const mine = await call('/api/matches/mine', undefined, bearer(alice.idToken));
  assert.deepEqual(mine.data.items.map((m: { receiptId: string }) => m.receiptId), [receipt.receiptId]);
  assert.equal(mine.data.items[0].playerScore, receipt.playerScores[host.playerId]);
});

test('a commission match is recorded once but stays off the leaderboard', async () => {
  const { alice, host, snap, receipt, submit } = await playSignedMatch(['carol', 'dave'], 'heritage');
  assert.equal(snap.gameState!.commission, 'heritage');
  for (const { city } of snap.gameState!.players.flatMap((p) => p.cities)) {
    const { 2: beauty, 5: culture, 7: tourism } = city.scores;
    assert.equal(city.total, Math.round(((beauty + culture + tourism) * 10) / 3), city.name);
  }

  const asClassic = await submit(alice.idToken, host.playerId, { ...receipt, commission: 'classic' });
  assert.equal(asClassic.data.code, 'INVALID_SIGNATURE');
  const saved = await submit(alice.idToken, host.playerId);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.leaderboardEntry, null);
  assert.equal((await submit(alice.idToken, host.playerId)).data.code, 'RECEIPT_REPLAYED');

  const mine = await call('/api/matches/mine', undefined, bearer(alice.idToken));
  assert.deepEqual(
    mine.data.items.map((m: { receiptId: string; commission: string }) => [m.receiptId, m.commission]),
    [[receipt.receiptId, 'heritage']]
  );
  const board = await call('/api/leaderboard?limit=50');
  assert.equal(board.status, 200);
  assert.ok(!board.data.items.some((i: { receiptId: string }) => i.receiptId === receipt.receiptId));
});

test('a Hot Potato match is recorded once, says so, and stays off the leaderboard', async () => {
  const { alice, host, snap, receipt, submit } = await playSignedMatch(['hana', 'ivan'], 'classic', true);
  assert.ok(snap.gameState!.hotPotato && receipt.hotPotato);
  assert.ok(snap.gameState!.players.every((p) => p.cities.length === 2 && p.cities.every((c) => c.price === 0)));

  const { hotPotato: _flag, ...asAuction } = receipt;
  assert.equal((await submit(alice.idToken, host.playerId, asAuction)).data.code, 'INVALID_SIGNATURE');
  const saved = await submit(alice.idToken, host.playerId);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.leaderboardEntry, null);
  assert.equal((await submit(alice.idToken, host.playerId)).data.code, 'RECEIPT_REPLAYED');

  const mine = await call('/api/matches/mine', undefined, bearer(alice.idToken));
  assert.deepEqual(mine.data.items.map((m: { hotPotato?: boolean }) => m.hotPotato), [true]);
  const board = await call('/api/leaderboard?limit=50');
  assert.ok(!board.data.items.some((i: { receiptId: string }) => i.receiptId === receipt.receiptId));
});

/** Limits for a whole day: $200 on every lot until the portfolio is full. */
function dailyLimits(dayKey: string) {
  const limits: number[] = [];
  let state = playDaily(dailySeed(dayKey), dailyMode(dayKey), limits);
  while (state.current) {
    limits.push(200);
    state = playDaily(dailySeed(dayKey), dailyMode(dayKey), limits);
  }
  const mine = dailyStandings(state).find((s) => s.player.id === state.players[0].id)!;
  return { limits, score: mine.totalScore, rank: mine.rank };
}

test('the server scores a daily from its limits, once per player per day', async () => {
  const [erin, frank] = [await signInTestUser('erin'), await signInTestUser('frank')];
  const ours = [erin, frank].map(({ uid }) => `Player ${uid.slice(-8)}`); // other tests save a daily at the same time
  const today = getUtcDayKey();
  const { limits, score, rank } = dailyLimits(today);
  const submit = (idToken: string, body: object) => call('/api/daily/submit', body, bearer(idToken));

  assert.equal((await call('/api/daily/submit', { dayKey: today, limits })).status, 401);
  const bad = [undefined, 'x', [15], [-10], [1010], ['200'], limits.slice(0, -1), [...limits, 200]];
  for (const l of bad) {
    const res = await submit(erin.idToken, { dayKey: today, limits: l });
    assert.deepEqual([res.status, res.data.code], [400, 'INVALID_LIMITS'], JSON.stringify(l));
  }
  for (const n of [-1, 2]) {
    const dayKey = getUtcDayKey(new Date(Date.now() - n * 86_400_000));
    assert.equal((await submit(erin.idToken, { dayKey, limits: dailyLimits(dayKey).limits })).data.code, 'DAY_CLOSED', dayKey);
  }

  const first = await submit(erin.idToken, { dayKey: today, limits, displayName: ours[0], score: 1500 });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.deepEqual(first.data.entry, { displayName: ours[0], score, rank, streak: 1 });
  const race = await Promise.all([1, 2].map(() => submit(frank.idToken, { dayKey: today, limits, displayName: ours[1] })));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);

  const again = await submit(erin.idToken, { dayKey: today, limits, displayName: 'Other' });
  assert.deepEqual([again.status, again.data.code], [409, 'DAILY_ALREADY_PLAYED']);
  assert.deepEqual(again.data.entry, first.data.entry, 'the first result stands');

  const board = await call(`/api/daily/leaderboard?day=${today}`);
  assert.equal(board.status, 200);
  assert.equal(board.data.items.filter((i: { displayName: string }) => ours.includes(i.displayName)).length, 2);
  assert.deepEqual(Object.keys(board.data.items[0]).sort(), ['displayName', 'rank', 'score', 'streak']);
  assert.ok(!JSON.stringify(board.data).includes(erin.uid));
  for (const day of ['', 'x', '2020-01-01']) assert.equal((await call(`/api/daily/leaderboard?day=${day}`)).status, 400, day);
});

test('the daily streak grows from yesterday\'s stored entry', async () => {
  const gina = await signInTestUser('gina');
  const today = getUtcDayKey();
  const yesterday = getUtcDayKey(new Date(Date.now() - 86_400_000));
  // Written straight to the emulator, as the server would have done yesterday.
  const url = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/dailyEntries?documentId=${yesterday}_${gina.uid}`;
  const seeded = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { streak: { integerValue: '4' } } }),
  });
  assert.equal(seeded.status, 200);
  const res = await call('/api/daily/submit', { dayKey: today, limits: dailyLimits(today).limits }, bearer(gina.idToken));
  assert.equal(res.data.entry.streak, 5, JSON.stringify(res.data));
});

type Seat = { playerId: string; sessionToken: string };

/** A guest room on its first lot, still in REVEALING, so limits can be set before the clock starts. */
async function startRoom(options: Partial<RoomSettings> = {}) {
  const created = await call('/api/rooms/create', {
    playerName: 'Host',
    settings: { mode: 'cities', citiesPerPlayer: 2, startingBudget: 100, ...options },
  });
  const roomCode: string = created.data.roomCode;
  const joined = await call('/api/rooms/join', { roomCode, playerName: 'Guest' });
  const [host, guest] = [created.data, joined.data] as Seat[];
  const send = (seat: Seat, message: object) =>
    call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken));
  const view = async (seat: Seat): Promise<RoomSnapshot> =>
    (await call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer(seat.sessionToken), 'X-Player-Id': seat.playerId })).data
      .snapshot;
  const until = async (phase: string): Promise<RoomSnapshot> => {
    for (let i = 0; i < 120; i++) {
      const snap = await view(host);
      if (snap.gameState?.phase === phase) return snap;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`never reached ${phase}`);
  };
  await send(host, { type: 'room:start' });
  return { roomCode, host, guest, send, view, until };
}

test('bid limits bid for the player, stay private and end with the lot', async () => {
  const { host, guest, send, view, until } = await startRoom();
  for (const limit of [110, -10, 15, '20']) {
    assert.equal((await send(host, { type: 'auction:setLimit', limit })).data.code, 'INVALID_LIMIT', String(limit));
  }
  assert.equal((await send(host, { type: 'auction:setLimit', limit: 40 })).data.snapshot.myLimit, 40);
  await send(guest, { type: 'auction:setLimit', limit: 20 });
  assert.equal((await view(host)).myLimit, 40);
  const guestView = await view(guest);
  assert.equal(guestView.myLimit, 20);
  const { myLimit: _own, serverTime: _now, ...rest } = guestView;
  const { myLimit: _theirs, serverTime: _then, ...hostRest } = await view(host);
  assert.deepEqual(rest, hostRest, 'apart from their own limit, both players see the same room');

  const opener = (await view(host)).gameState!.openingPlayerId;
  const sold = await until('SOLD_BANNER');
  assert.equal(sold.gameState!.lastSold!.playerId, host.playerId);
  assert.equal(sold.gameState!.lastSold!.price, opener === host.playerId ? 30 : 20);
  assert.equal(sold.myLimit, null);

  // $0 passes the lot in advance, without waiting for the 10-second clock.
  await send(host, { type: 'auction:nextLot' });
  await send(host, { type: 'auction:setLimit', limit: 0 });
  await send(guest, { type: 'auction:setLimit', limit: 0 });
  await until('UNSOLD_BANNER');
});

/** Passes every open lot until a sealed one is up for bids. */
async function playToSealedLot({ host, guest, send, view }: Awaited<ReturnType<typeof startRoom>>) {
  for (let step = 0; step < 80; step++) {
    await new Promise((r) => setTimeout(r, 50)); // stay under the per-IP rate limit
    const gs = (await view(host)).gameState!;
    if (gs.phase === 'REVEALING') await send(host, { type: 'auction:revealComplete' });
    else if (gs.phase !== 'BIDDING') await send(host, { type: 'auction:nextLot' });
    else if (gs.isSealedLot) return gs;
    else await send(gs.activePlayerId === host.playerId ? host : guest, { type: 'auction:pass' });
  }
  throw new Error('no sealed lot');
}

test('sealed lots take one secret envelope each, once in every six lots', async () => {
  const room = await startRoom({ sealedLots: true });
  const { host, guest, send, view, until } = room;
  const nextSealed = () => playToSealedLot(room);

  const first = await nextSealed();
  assert.ok(first.lotNumber <= 6, `lot ${first.lotNumber}`);
  assert.equal(first.activePlayerId, '', 'nobody is on the clock');
  const { turnDeadlineAt } = await view(host);
  for (const seat of [host, guest]) {
    assert.equal((await send(seat, { type: 'auction:bid', amount: 10 })).data.code, 'NOT_YOUR_TURN');
    assert.equal((await send(seat, { type: 'auction:pass' })).data.code, 'NOT_YOUR_TURN');
  }
  await send(host, { type: 'auction:setLimit', limit: 40 });
  await send(host, { type: 'auction:setLimit', limit: null });
  await send(host, { type: 'auction:setLimit', limit: 60 });
  await send(host, { type: 'auction:setLimit', limit: 50 });
  const other = await view(guest);
  assert.equal(other.myLimit, null);
  assert.equal(other.turnDeadlineAt, turnDeadlineAt, 'an envelope never moves the clock');
  await send(guest, { type: 'auction:setLimit', limit: 60 });
  await send(host, { type: 'auction:setLimit', limit: 60 }); // a changed envelope goes to the back
  const tie = (await until('SOLD_BANNER')).gameState!;
  assert.ok(Date.now() < turnDeadlineAt!, 'closes as soon as every envelope is in');
  assert.deepEqual([tie.lastSold!.playerId, tie.lastSold!.price], [guest.playerId, 60], 'the first $60 wins the tie');
  assert.deepEqual(tie.bidHistory.map((b) => [b.playerId, b.amount]), [[host.playerId, 60], [guest.playerId, 60]]);

  const second = await nextSealed();
  assert.ok(second.lotNumber > 6 && second.lotNumber <= 12, `lot ${second.lotNumber}`);
  await send(host, { type: 'auction:setLimit', limit: 90 });
  const sold = await until('SOLD_BANNER'); // the guest never answers, so this waits out the clock
  assert.deepEqual([sold.gameState!.lastSold!.playerId, sold.gameState!.lastSold!.price], [host.playerId, 10]);
  assert.deepEqual(sold.gameState!.bidHistory.map((b) => [b.type, b.amount]), [['pass', 0], ['bid', 10]], "the winner's real maximum stays private");
});

test('a sealed lot nobody wants goes unsold', async () => {
  const room = await startRoom({ sealedLots: true });
  const { host, guest, send, until } = room;
  const { lotNumber } = await playToSealedLot(room);
  for (const seat of [host, guest]) await send(seat, { type: 'auction:setLimit', limit: 0 });
  const gs = (await until('UNSOLD_BANNER')).gameState!;
  assert.equal(gs.unsoldHistory.at(-1)!.lotNumber, lotNumber);
});

test('field notes are true, private and only for Classic', async () => {
  const { host, guest, send, view } = await startRoom({ fieldNotes: true });
  const [mine, theirs] = [await view(host), await view(guest)];
  const lot = CITIES.find((c) => c.id === mine.gameState!.currentCity!.id)!;
  for (const { myNote } of [mine, theirs]) {
    assert.equal(myNote!.score, lot.scores[FACTORS.find((f) => f.key === myNote!.factor)!.index]);
  }
  assert.notEqual(mine.myNote!.factor, theirs.myNote!.factor);
  const { myNote: _mine, serverTime: _now, ...rest } = mine;
  const { myNote: _theirs, serverTime: _then, ...guestRest } = theirs;
  assert.deepEqual(rest, guestRest, 'nothing else in the snapshot hints at a note');
  assert.equal(mine.gameState!.currentCity!.total, 0);

  await send(host, { type: 'room:backToLobby' });
  const set = async (settings: object) => (await send(host, { type: 'room:updateSettings', settings })).data.snapshot.settings;
  assert.equal((await set({ fieldNotes: 'no', sealedLots: 1 })).fieldNotes, true, 'only true and false count');
  assert.equal((await set({})).sealedLots, false);
  assert.equal((await set({ commission: 'heritage' })).fieldNotes, false);
  assert.equal((await set({ fieldNotes: true })).fieldNotes, false);
  await send(host, { type: 'room:start' });
  assert.equal((await view(host)).myNote, null);
});

test('a limit never extends the clock, and a manual move or leaving clears it', async () => {
  const { roomCode, host, guest, send, view, until } = await startRoom();
  await send(host, { type: 'auction:revealComplete' });
  const live = await until('BIDDING');
  const [active, waiting] = live.gameState!.activePlayerId === host.playerId ? [host, guest] : [guest, host];
  await new Promise((r) => setTimeout(r, 300));
  const cancelled = await send(active, { type: 'auction:setLimit', limit: null });
  assert.equal(cancelled.data.snapshot.turnDeadlineAt, live.turnDeadlineAt);

  await send(waiting, { type: 'auction:setLimit', limit: 50 });
  await send(active, { type: 'auction:setLimit', limit: 50 });
  assert.equal((await send(active, { type: 'auction:bid', amount: 10 })).data.snapshot.myLimit, null);

  await send(waiting, { type: 'room:leave' });
  const back = await call('/api/rooms/rejoin', { roomCode, ...waiting });
  assert.equal(back.data.snapshot.myLimit, null);
  assert.equal((await view(waiting)).myLimit, null);
  // The limit's turn was already under way when they left; it must not bid for them.
  assert.equal((await until('SOLD_BANNER')).gameState!.lastSold!.price, 10);
});

test('every visitor has limits of their own, also behind the addresses that Render adds', async () => {
  // What Render sends: the visitor, then Cloudflare and Render itself. Anything before that the visitor made up.
  const join = async (roomCode: string, ip: string, madeUp = '192.0.2.1') =>
    (await call('/api/rooms/join', { roomCode, playerName: 'Guest' }, { 'X-Forwarded-For': `${madeUp}, ${ip}, 162.158.79.68, 10.226.0.196` })).status;
  const tried: number[] = [];
  for (let i = 0; i < 21; i++) tried.push(await join(`ZZ${String.fromCharCode(65 + i)}Z`, '198.51.100.7', `192.0.2.${i}`));
  assert.deepEqual([tried[0], tried.at(-1)], [404, 503], 'guessing codes is limited, whatever the visitor says');
  assert.equal(await join('ZZZZ', '203.0.113.9'), 404, 'somebody else may still mistype one');
});

test('one visitor keeps twenty rooms open at most, and others can still open theirs', async () => {
  const open = (ip: string) => call('/api/rooms/create', { playerName: 'Host' }, { 'X-Forwarded-For': `${ip}, 162.158.79.68, 10.226.0.196` });
  const [mine, theirs] = ['198.51.100.20', '203.0.113.20'];
  const made = [];
  for (let i = 0; i < 20; i++) made.push(await open(mine));
  assert.deepEqual([...new Set(made.map((r) => r.status))], [200]);
  const refused = await open(mine);
  assert.deepEqual([refused.status, refused.data.code], [503, 'TOO_MANY_ROOMS']);
  assert.equal((await open(theirs)).status, 200);
  const [{ data }] = made;
  await call('/api/rooms/action', { roomCode: data.roomCode, playerId: data.playerId, message: { type: 'room:leave' } }, bearer(data.sessionToken));
  assert.equal((await open(mine)).status, 200, 'a closed room makes space');
});

test('rooms have one way in, the one with limits', async () => {
  const answer = await new Promise((resolve) => {
    const socket = new WebSocket(`${BASE.replace('http', 'ws')}/ws`);
    socket.onopen = () => (socket.close(), resolve('open'));
    socket.onerror = () => resolve('closed');
  });
  assert.equal(answer, 'closed');
});

test('a player who left gets a short clock, and a full one on returning', async () => {
  const { roomCode, host, guest, send, view, until } = await startRoom();
  await send(host, { type: 'auction:revealComplete' });
  const live = await until('BIDDING');
  const [active, waiting] = live.gameState!.activePlayerId === host.playerId ? [host, guest] : [guest, host];
  await send(active, { type: 'room:leave' });
  const away = await view(waiting);
  assert.ok(away.turnDeadlineAt! - away.serverTime <= 3000, 'nobody waits ten seconds for an empty chair');
  await call('/api/rooms/rejoin', { roomCode, ...active });
  assert.equal((await view(waiting)).turnDeadlineAt, live.turnDeadlineAt, 'coming back restores the clock but adds nothing');
});

test('whoever misses two turns in a row gets a short clock, until they make a move', async () => {
  const { host, guest, send, view } = await startRoom();
  const clock = (snap: RoomSnapshot) => snap.turnDeadlineAt! - snap.serverTime;
  /** The host passes everything until the guest is up. */
  const untilUp = async (): Promise<RoomSnapshot> => {
    for (let step = 0; step < 40; step++) {
      await new Promise((r) => setTimeout(r, 50)); // stay under the per-IP rate limit
      const snap = await view(host);
      const gs = snap.gameState!;
      if (gs.phase === 'REVEALING') await send(host, { type: 'auction:revealComplete' });
      else if (gs.phase !== 'BIDDING') await send(host, { type: 'auction:nextLot' });
      else if (gs.activePlayerId === guest.playerId) return snap;
      else await send(host, { type: 'auction:pass' });
    }
    throw new Error('never their turn');
  };
  const dozing = (snap: RoomSnapshot) => snap.members.filter((m) => m.isDozing).map((m) => m.id);

  for (let missed = 0; missed < 2; missed++) {
    const up = await untilUp();
    assert.ok(clock(up) > 9000, `turn ${missed + 1} has the full clock`);
    assert.deepEqual(dozing(up), []);
    await new Promise((r) => setTimeout(r, clock(up) + 100));
  }
  const short = await untilUp();
  assert.ok(clock(short) <= 4000, `nobody waits ten seconds a third time: ${clock(short)}`);
  assert.deepEqual(dozing(short), [guest.playerId]);
  await send(guest, { type: 'auction:pass' });
  const awake = await untilUp();
  assert.ok(clock(awake) > 9000, 'one move brings the full clock back');
  assert.deepEqual(dozing(awake), []);
});

/** One browser's line to its room. `heard` is everything that arrived, `ended` tells when the server hangs up. */
async function listen(roomCode: string, seat: Seat) {
  const line = new AbortController();
  const res = await fetch(`${BASE}/api/rooms/${roomCode}/stream`, { headers: { ...bearer(seat.sessionToken), 'X-Player-Id': seat.playerId }, signal: line.signal });
  const got = { heard: '', close: () => line.abort(), ended: Promise.resolve() };
  got.ended = (async () => {
    for await (const chunk of res.body!) got.heard += Buffer.from(chunk).toString();
  })().catch(() => {});
  return got;
}

test('a signed-in player takes their seat back from another device, also in the middle of a match', async () => {
  const [ann, bea, cat] = await Promise.all(['ann.seat', 'bea.seat', 'cat.seat'].map((name) => signInTestUser(name)));
  const as = (user: TestUser) => ({ 'X-Firebase-Id-Token': user.idToken });
  const { data: host } = await call('/api/rooms/create', { playerName: 'Ann', settings: { mode: 'cities', citiesPerPlayer: 2 } }, as(ann));
  const roomCode: string = host.roomCode;
  const join = (user?: TestUser) => call('/api/rooms/join', { roomCode, playerName: 'Bea' }, user && as(user));
  const state = (seat: Seat) => call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer(seat.sessionToken), 'X-Player-Id': seat.playerId });
  const { data: phone } = await join(bea);
  const { data: tablet } = await join(bea);
  assert.equal(tablet.playerId, phone.playerId, 'the same seat, before the match has started');
  assert.equal(tablet.snapshot.members.length, 2);

  const line = await listen(roomCode, tablet);
  await call('/api/rooms/action', { roomCode, playerId: host.playerId, message: { type: 'room:start' } }, bearer(host.sessionToken));
  const laptop = await join(bea);
  assert.equal(laptop.status, 200, JSON.stringify(laptop.data));
  assert.equal(laptop.data.playerId, phone.playerId);
  assert.equal(laptop.data.snapshot.status, 'PLAYING');
  await line.ended;
  assert.match(line.heard, /"type":"room:left","reason":"You are playing on another device now\."/);
  assert.deepEqual([(await state(phone)).status, (await state(tablet)).status, (await state(laptop.data)).status], [401, 401, 200]);

  for (const stranger of [await join(), await join(cat)]) assert.deepEqual([stranger.status, stranger.data.code], [409, 'GAME_IN_PROGRESS']);
  assert.equal((await state(laptop.data)).status, 200, 'and nobody else gets it');
});

test('a player who left, came back and dropped out again counts as away', async () => {
  const { roomCode, host, guest, send, view } = await startRoom();
  const before = await listen(roomCode, guest);
  await send(guest, { type: 'room:leave' });
  await before.ended;
  await call('/api/rooms/rejoin', { roomCode, ...guest });
  const after = await listen(roomCode, guest);
  after.close();
  const isHere = async () => (await view(host)).members.find((m) => m.id === guest.playerId)!.connected;
  assert.equal(await isHere(), true, 'they are back');
  for (let i = 0; i < 60 && (await isHere()); i++) await new Promise((r) => setTimeout(r, 250));
  assert.equal(await isHere(), false);
});

test('an empty table stops, and carries on when somebody returns', async () => {
  const { roomCode, host, guest, send } = await startRoom();
  await send(host, { type: 'auction:revealComplete' });
  await send(host, { type: 'room:leave' });
  await send(guest, { type: 'room:leave' });
  await new Promise((r) => setTimeout(r, 3500)); // longer than an absent player's turn
  const back = await call('/api/rooms/rejoin', { roomCode, ...guest });
  const { gameState } = back.data.snapshot as RoomSnapshot;
  assert.deepEqual([gameState!.phase, gameState!.lotNumber, gameState!.bidHistory.length], ['BIDDING', 1, 0]);
});

test('everybody in a room or a crew has a name that can be read', async () => {
  const { data: host } = await call('/api/rooms/create', { playerName: '\u200B\u200B\u202E' });
  const nameOf = async (playerName: string) => {
    const { data } = await call('/api/rooms/join', { roomCode: host.roomCode, playerName });
    const { members } = data.snapshot as RoomSnapshot;
    return members[members.length - 1].name;
  };
  assert.equal((host.snapshot as RoomSnapshot).members[0].name, 'Host');
  assert.equal(await nameOf('\u3164 \u2800\u200D'), 'Player 2', 'blank letters and lonely joiners');
  assert.equal(await nameOf('Ann\u202E \u2066\n Lee\u00AD\uFEFF'), 'Ann Lee');
  assert.equal(await nameOf('مریم\u200Cها 👩🏽\u200D🚀 ❤️'), 'مریم\u200Cها 👩🏽\u200D🚀 ❤️', 'joiners that a language or an emoji needs stay');

  const asIda = crewCaller(await signInTestUser('ida'), '\u2063\u2063');
  assert.equal((await asIda('', { name: '\u200B\u3164' })).data.code, 'INVALID_NAME');
  const crew = (await asIda('', { name: 'Clear\u202E Names' })).data.crews[0] as CrewView;
  assert.deepEqual([crew.name, crew.members[0].name], ['Clear Names', 'ida'], 'the name of the account instead');
});

test('a match starts only when two players are really there', async () => {
  const { data: host } = await call('/api/rooms/create', { playerName: 'Host' });
  const { roomCode } = host;
  const { data: guest } = await call('/api/rooms/join', { roomCode, playerName: 'Guest' });
  const send = (message: object) => call('/api/rooms/action', { roomCode, playerId: host.playerId, message }, bearer(host.sessionToken));
  const view = async (): Promise<RoomSnapshot> =>
    (await call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer(host.sessionToken), 'X-Player-Id': host.playerId })).data.snapshot;
  const listen = async () => {
    const line = new AbortController();
    await fetch(`${BASE}/api/rooms/${roomCode}/stream`, { headers: { ...bearer(guest.sessionToken), 'X-Player-Id': guest.playerId }, signal: line.signal });
    return line;
  };
  (await listen()).abort(); // the phone of the guest is locked
  for (let i = 0; i < 80 && (await view()).members[1].connected; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await view()).members[1].connected, false);
  assert.equal((await send({ type: 'room:start' })).data.code, 'NEED_PLAYERS');
  assert.equal((await view()).status, 'LOBBY');

  const line = await listen();
  await send({ type: 'room:start' });
  assert.equal((await view()).status, 'PLAYING');
  line.abort();
});

test('a match ends when everyone who still needs places has gone', async () => {
  const { data: host } = await call('/api/rooms/create', { playerName: 'Host', settings: { mode: 'cities', citiesPerPlayer: 2, startingBudget: 100 } });
  const { roomCode } = host;
  const guests: Seat[] = [];
  for (const playerName of ['Ann', 'Ben']) guests.push((await call('/api/rooms/join', { roomCode, playerName })).data);
  const send = async (seat: Seat, message: object): Promise<RoomSnapshot> =>
    (await call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken))).data.snapshot;
  const view = async (): Promise<RoomSnapshot> =>
    (await call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer(host.sessionToken), 'X-Player-Id': host.playerId })).data.snapshot;
  await send(host, { type: 'room:start' });

  const isFull = ({ gameState }: RoomSnapshot) => gameState!.players.find((p) => p.id === host.playerId)!.cities.length === 2;
  let snap = await view();
  for (let i = 0; i < 300 && !isFull(snap); i++) {
    const { phase, activePlayerId } = snap.gameState!;
    if (phase === 'REVEALING') await send(host, { type: 'auction:revealComplete' });
    else if (phase !== 'BIDDING') await send(host, { type: 'auction:nextLot' });
    else if (activePlayerId === host.playerId) await send(host, { type: 'auction:bid', amount: 10 });
    else await send(guests.find((g) => g.playerId === activePlayerId)!, { type: 'auction:pass' });
    await new Promise((r) => setTimeout(r, 50));
    snap = await view();
  }
  assert.ok(isFull(snap));
  for (const guest of guests) await send(guest, { type: 'room:leave' });

  const { lotNumber } = snap.gameState!;
  for (let i = 0; i < 200 && snap.gameState!.phase !== 'AUTO_AWARD' && snap.gameState!.lotNumber < lotNumber + 2; i++) {
    await new Promise((r) => setTimeout(r, 100));
    snap = await view();
  }
  const { phase, autoAwardQueue } = snap.gameState!;
  assert.equal(phase, 'AUTO_AWARD');
  assert.ok(guests.some((g) => g.playerId === autoAwardQueue!.playerId));
});

test('a match goes on after the server was restarted', async () => {
  const { roomCode, host, guest, send, view, until } = await startRoom();
  await until('BIDDING');
  const buyer = (await view(host)).gameState!.activePlayerId === host.playerId ? host : guest;
  await send(buyer, { type: 'auction:bid', amount: 30 });
  await send(buyer === host ? guest : host, { type: 'auction:pass' });
  await send(host, { type: 'auction:nextLot' });
  await until('BIDDING');
  await send(guest, { type: 'auction:setLimit', limit: 20 });
  const before = await view(host);

  await stopServer();
  await startServer();
  const [after, again] = await Promise.all([view(host), view(host)]); // both ask at once, and the room comes back once
  assert.ok(after.rev! > before.rev!, 'browsers ignore a snapshot that looks older than theirs');
  assert.equal(after.gameState!.lotNumber, 2);
  assert.equal(after.gameState!.currentCity!.id, before.gameState!.currentCity!.id);
  assert.deepEqual(after.gameState!.players, before.gameState!.players);
  assert.deepEqual(after.members, before.members);
  assert.equal(again.gameState!.lotNumber, 2);
  assert.equal((await view(guest)).myLimit, 20, 'a private limit is still there');
  assert.equal(after.myLimit, null, 'and still private');

  const done = await until('SOLD_BANNER');
  assert.equal(done.gameState!.lotNumber, 2, 'the clock runs again');
  const stranger = await call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer('x'.repeat(48)), 'X-Player-Id': host.playerId });
  assert.equal(stranger.status, 401, 'a seat still needs its own key');
  assert.equal((await call('/api/rooms/join', { roomCode: 'ZZZZ', playerName: 'X' })).status, 404);
});

test('a room whose host is gone gets another one, also after a restart', async () => {
  const match = await startRoom();
  const lobby = (await call('/api/rooms/create', { playerName: 'Ada', settings: {} })).data;
  const waiting: string = lobby.roomCode;
  await stopServer();
  // As if both hosts had lost their connection a minute before the restart.
  const saved = db.collection('savedRooms');
  for (const code of [match.roomCode, waiting]) {
    const doc = saved.doc(code);
    const room = JSON.parse(gunzipSync((await doc.get()).get('state') as Buffer).toString());
    Object.assign(room.members[0], { connected: false, disconnectedAt: Date.now() - 60_000 });
    await doc.update({ state: gzipSync(JSON.stringify(room)) });
  }
  await startServer();
  const hostIs = async (seat: Seat, room: string) => {
    for (let i = 0; i < 30; i++) {
      const { hostId } = (await call(`/api/rooms/${room}/state`, undefined, { ...bearer(seat.sessionToken), 'X-Player-Id': seat.playerId })).data.snapshot as RoomSnapshot;
      if (hostId === seat.playerId) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  };
  assert.ok(await hostIs(match.guest, match.roomCode), 'the one who is still there runs the match');
  // A stranger's request brings the lobby back, so it stands empty for a while before Ben comes.
  assert.equal((await call(`/api/rooms/${waiting}/state`, undefined, { ...bearer('x'.repeat(48)), 'X-Player-Id': 'nobody' })).status, 401);
  await new Promise((r) => setTimeout(r, 100));
  const ben = (await call('/api/rooms/join', { roomCode: waiting, playerName: 'Ben' })).data as Seat;
  assert.ok(await hostIs(ben, waiting), 'and whoever comes to a lobby without its host can start it');
});

test('the leaderboard is read once, however long a list is asked for', async () => {
  const names = async (limit: number) => (await call(`/api/leaderboard?mode=countries&limit=${limit}`)).data.items.map((r: { displayName: string }) => r.displayName);
  const rows = db.collection('leaderboard');
  const add = (displayName: string, normalizedPct: number) =>
    rows.doc(`test-${displayName}`).set({ visibility: 'public', serverVerified: true, mode: 'countries', displayName, normalizedPct, createdAtMs: 1 });
  try {
    await Promise.all([add('First', 99), add('Second', 98), add('Third', 97)]);
    assert.deepEqual(await names(2), ['First', 'Second']);
    await add('Later', 100);
    assert.deepEqual(await names(3), ['First', 'Second', 'Third'], 'another length is not another read');
  } finally {
    await Promise.all(['First', 'Second', 'Third', 'Later'].map((name) => rows.doc(`test-${name}`).delete()));
  }
});

test('a room is saved every few seconds at most, and what is newer comes along later', async () => {
  const { roomCode, host, send } = await startRoom();
  const doc = db.collection('savedRooms').doc(roomCode);
  const saves: string[] = [];
  const stop = doc.onSnapshot((snap) => void saves.push(snap.exists ? JSON.parse(gunzipSync(snap.get('state') as Buffer).toString()).status : 'none'));
  try {
    for (let i = 0; i < 10; i++) {
      await send(host, { type: 'room:backToLobby' });
      await send(host, { type: 'room:start' });
    }
    await new Promise((r) => setTimeout(r, 500));
    assert.ok(saves.length <= 3, `${saves.length} saves in a second`);
    await new Promise((r) => setTimeout(r, 5000));
    await send(host, { type: 'room:backToLobby' });
    for (let i = 0; i < 20 && saves.at(-1) !== 'LOBBY'; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(saves.at(-1), 'LOBBY');
  } finally {
    stop();
  }
});

test('saving rooms has a budget, but the last save always goes through', async () => {
  const store = new RoomStore(db, 2);
  const code = `T${crypto.randomUUID()}`;
  const kept = async () => JSON.parse(gunzipSync((await db.collection('savedRooms').doc(code).get()).get('state') as Buffer).toString()).lot;
  for (const lot of [1, 2, 3, 4]) assert.equal(await store.save(code, { lot }, false), true, 'the room goes on either way');
  assert.equal(await kept(), 2);
  await store.save(code, { lot: 5 }, true);
  assert.equal(await kept(), 5);
  await store.forget(code);
});

test('during an update the new server takes a running room over from the old one', async () => {
  const { roomCode, host, guest, view, until } = await startRoom({ citiesPerPlayer: 3 });
  await until('BIDDING');
  const active = (await view(host)).gameState!.activePlayerId === host.playerId ? host : guest;
  const other = active === host ? guest : host;
  const next = await spawnServer(PORT + 7);
  const newBase = `http://127.0.0.1:${PORT + 7}`;
  const act = (seat: Seat, message: object) => call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken), newBase);
  try {
    // Not saved yet, so only the old server knows about this bid.
    await call('/api/rooms/action', { roomCode, playerId: active.playerId, message: { type: 'auction:bid', amount: 40 } }, bearer(active.sessionToken));
    const stream = await fetch(`${BASE}/api/rooms/${roomCode}/stream`, { headers: { ...bearer(other.sessionToken), 'X-Player-Id': other.playerId } });
    const closed = stream.text();
    const taken = await act(other, { type: 'auction:pass' });
    assert.equal(taken.status, 200, JSON.stringify(taken.data));
    const { lastSold } = (taken.data.snapshot as RoomSnapshot).gameState!;
    assert.deepEqual([lastSold?.playerId, lastSold?.price], [active.playerId, 40], 'the bid came along');
    await closed; // the old server hangs up, so that the browser asks the new one
  } finally {
    await stopServer(next);
  }
  assert.equal((await view(host)).gameState!.soldCount, 1, 'and the old address finds it again');
});

test('plays are counted and crashes noted, for the owner only', async () => {
  const [owner, other] = [await signInTestUser('owner'), await signInTestUser('other')];
  const port = PORT + 7;
  const base = `http://127.0.0.1:${port}`;
  const own = () => spawnServer(port, { OWNER_UID: owner.uid });
  let desk = await own();
  try {
    const count = (body: unknown) => call('/api/notes/count', body, {}, base);
    for (const step of ['start', 'start', 'finish']) assert.equal((await count({ game: 'localPotato', step })).status, 200);
    for (const odd of [{}, { game: 'constructor', step: 'start' }, { game: 'localPotato', step: '__proto__' }]) assert.equal((await count(odd)).status, 400, JSON.stringify(odd));
    const crash = (message: string, at = '/c/ABCDEF?room=AB4K') => call('/api/notes/crash', { message, stack: `Error: ${message}\n    at Lot (/assets/index-x.js:1:2)`, at }, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' }, base);
    await crash('Cannot read lot 7');
    await crash('Cannot read lot 12');

    const read = (user: TestUser) => call('/api/notes', undefined, bearer(user.idToken), base);
    assert.equal((await call('/api/notes', undefined, {}, base)).status, 401);
    assert.equal((await read(other)).data.code, 'NOT_THE_OWNER');
    assert.equal((await call('/api/notes', undefined, bearer(owner.idToken))).data.code, 'NOT_THE_OWNER', 'a server without an owner opens it to nobody');

    // A restart in between: what was counted in memory is written first, and then added to.
    await stopServer(desk);
    desk = await own();
    await count({ game: 'localPotato', step: 'start' });
    const notes = (await read(owner)).data as Notes;
    assert.equal(notes.days.length, 14);
    const { dayKey, counts } = notes.days.at(-1)!;
    assert.deepEqual([dayKey, counts['localPotato.start'], counts['localPotato.finish']], [getUtcDayKey(), 3, 1]);
    assert.equal(notes.crashes.length, 1, 'the same crash with another number is one note');
    const [note] = notes.crashes;
    assert.deepEqual([note.times, note.message, note.page, note.browser], [2, 'Cannot read lot 12', '/c', 'Chrome 143, Android']);

    assert.equal((await call('/api/notes/forget', { id: note.id }, bearer(other.idToken), base)).status, 403);
    assert.deepEqual((await call('/api/notes/forget', { id: note.id }, bearer(owner.idToken), base)).data.crashes, []);
  } finally {
    await stopServer(desk);
  }
});

test('a challenge: the same questions for a friend, one go each, and no place on the leaderboards', async () => {
  const [ada, ben] = [await signInTestUser('ada'), await signInTestUser('ben')];
  const board = 'border_world';
  const as = (user?: TestUser) => (user ? bearer(user.idToken) : {});
  /** Plays what `start` opens with the first `right` answers correct. */
  const play = async (start: object, right: number, user?: TestUser, displayName?: string) => {
    const opened = (await call('/api/mapple/start', start)).data;
    const answers = quizForBoard(opened.board ?? board, opened.seed)!.questions!.map((q, i) => (i < right ? (q.answer ?? q.code) : ''));
    await new Promise((r) => setTimeout(r, right * 400 + 60));
    const sent = { ticket: opened.ticket, answers, timeMs: right * 400 + 60, displayName };
    return { opened, sent, ...(await call('/api/mapple/finish', sent, as(user))) };
  };

  const mine = await play({ board }, 2, ada, 'Ada');
  assert.equal(mine.data.entry.score, 2);
  const code: string = mine.data.challenge;
  assert.match(code, CHALLENGE_CODE);
  assert.equal((await call(`/api/mapple/challenge/${code}`)).status, 404, 'nothing is kept until it is sent');
  const make = () => call('/api/mapple/challenge', { signed: mine.data.signed, displayName: 'Ada <b>' }, as(ada));
  const made = await make();
  assert.equal(made.data.code, code);
  assert.deepEqual((await make()).data, made.data, 'sending it twice changes nothing');
  assert.equal((await call('/api/mapple/challenge', { signed: `${mine.data.signed}x` })).data.code, 'INVALID_RESULT');

  const seen = (await call(`/api/mapple/challenge/${code}`)).data;
  assert.deepEqual([seen.board, seen.rows.length, seen.rows[0].score, seen.rows[0].total], [board, 1, 2, 10]);
  assert.ok(!JSON.stringify(seen).includes(mine.opened.seed), 'the questions stay secret until the clock runs');
  assert.ok(!JSON.stringify(seen).includes(ada.uid));

  const theirs = await play({ challenge: code }, 3, undefined, 'Cleo');
  assert.equal(theirs.opened.seed, mine.opened.seed);
  assert.deepEqual(theirs.data.rows.map((r: ChallengeRow) => [r.displayName, r.score, r.id === theirs.data.rowId]), [['Cleo', 3, true], ['Ada <b>', 2, false]]);
  assert.equal(theirs.data.challenge, undefined);
  const again = await call('/api/mapple/finish', theirs.sent);
  assert.equal(again.data.rows.length, 2, 'a repeated answer from the same go is one row');

  // The first go of an account stands, and nobody gets on a leaderboard with questions they may have seen.
  await play({ challenge: code }, 1, ben, 'Ben');
  const better = await play({ challenge: code }, 2, ben, 'Ben');
  assert.deepEqual(better.data.rows.map((r: ChallengeRow) => [r.displayName, r.score]), [['Cleo', 3], ['Ada <b>', 2], ['Ben', 1]]);
  const names = (await call(`/api/mapple/leaderboard?board=${board}`)).data.items.map((i: { displayName: string }) => i.displayName);
  assert.deepEqual(names, ['Ada']);
  assert.equal((await call('/api/mapple/start', { challenge: 'AAAAAAA' })).data.code, 'CHALLENGE_NOT_FOUND');
  // Every made-up code costs a read, and the free database has only so many.
  const tries: number[] = [];
  for (let i = 0; i < 24; i++) tries.push((await call(`/api/mapple/challenge/AAAAA${'ABCDEFGHJKMNPQRSTUVWXYZ23'[i]}A`)).status);
  assert.deepEqual([tries[0], tries.at(-1)], [404, 503], 'one address may only guess so often');
  await new Promise((r) => setTimeout(r, 1000)); // that burst also used up this second's requests, which the next test needs

  // What a chat app shows of the link.
  const page = async (at: string) => (await fetch(`${BASE}/c/${at}`)).text();
  const preview = await page(code);
  assert.ok(preview.includes(`content="https://huhdle.onrender.com/c/${code}"`));
  assert.ok(preview.includes('content="Cleo got 3 of 10. Beat that."'), preview.slice(0, 1500));
  assert.ok(!preview.includes('<b>'));
  assert.ok((await page('AAAAAAA')).includes('content="Huhdle: geography games to play with friends"'));

  const daily = await call('/api/mapple/start', { board: dailyBoard() });
  assert.equal((await call('/api/mapple/finish', { ticket: daily.data.ticket, answers: [], timeMs: 0 })).data.challenge, undefined, 'the daily has no link: it would give the answers away');
});

test('what somebody has learned is kept with the account, and two devices add up', async () => {
  const [lena, other] = [await signInTestUser('lena'), await signInTestUser('other')];
  const now = Date.now();
  const learn = async (user: TestUser, record: unknown) => (await call('/api/mapple/learn', { record }, bearer(user.idToken))).data.record as LearnRecord;
  const card = { step: 1, due: now + 86_400_000 };
  assert.equal((await call('/api/mapple/learn', { record: { place: { FR: card }, flag: {} } })).status, 401);
  assert.deepEqual(await learn(lena, { place: { FR: card }, flag: {} }), { place: { FR: card }, flag: {} });
  assert.deepEqual(await learn(lena, { place: {}, flag: { DE: card } }), { place: { FR: card }, flag: { DE: card } });
  assert.deepEqual(await learn(other, null), { place: {}, flag: {} }, 'nobody sees another one\u2019s');
  // Rubbish is left out, and so is a date from a clock that is years ahead.
  const odd = { place: { XX: card, IT: { step: 9, due: now }, ES: { step: 1, due: now * 2 }, PT: card }, flag: 7 };
  assert.deepEqual(await learn(other, odd), { place: { PT: card }, flag: {} });
  assert.deepEqual(await learn(lena, 'x'), { place: { FR: card }, flag: { DE: card } });
});

test('a Squadle club is kept with the account, two devices add up, and rubbish is left out', async () => {
  const [mia, other] = [await signInTestUser('mia'), await signInTestUser('other club')];
  const send = async (user: TestUser, club: unknown) => (await call('/api/football/club', { club }, bearer(user.idToken))).data.club as Club;
  assert.equal((await call('/api/football/club', { club: {} })).status, 401);
  const day = new Date().toISOString().slice(0, 10);
  const phone = { ...newClub(), cards: { 'fb-pele': day }, counts: { wins: 3 }, look: { ...newClub().look, name: 'Mia Rovers' }, lookAt: 1 };
  assert.deepEqual(await send(mia, phone), phone);
  const both = await send(mia, { ...newClub(), cards: { 'fb-xavi': day, nobody: day }, counts: { wins: 1, duelBest: 9 }, days: { '2099-01-01': { xp: 9999, plays: 1 } } });
  assert.deepEqual(both, { ...phone, cards: { 'fb-pele': day, 'fb-xavi': day }, counts: { wins: 3, duelBest: 9 } });
  assert.deepEqual(await send(other, 'x'), newClub(), 'nobody sees another one\u2019s');
  assert.deepEqual(await send(mia, null), both);
});

test('a rematch leaves out players who are gone', async () => {
  const created = await call('/api/rooms/create', { playerName: 'Host', settings: { citiesPerPlayer: 2, startingBudget: 100 } });
  const roomCode: string = created.data.roomCode;
  const [b, c] = [
    await call('/api/rooms/join', { roomCode, playerName: 'Bea' }),
    await call('/api/rooms/join', { roomCode, playerName: 'Cal' }),
  ];
  const [host, bea, cal] = [created.data, b.data, c.data] as Seat[];
  const send = (seat: Seat, message: object) =>
    call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken));
  let snap: RoomSnapshot = (await send(host, { type: 'room:start' })).data.snapshot;
  assert.equal((await send(host, { type: 'room:playAgain' })).data.snapshot.gameState.lotNumber, 1);
  for (let step = 0; snap.gameState?.phase !== 'RESULTS'; step++) {
    assert.ok(step < 100, 'match did not finish');
    await new Promise((r) => setTimeout(r, 30));
    const gs = snap.gameState!;
    const active = [host, bea, cal].find((s) => s.playerId === gs.activePlayerId) ?? host;
    const [seat, type] = ({
      REVEALING: [host, 'auction:revealComplete'],
      BIDDING: [active, gs.currentBid === 0 ? 'auction:bid' : 'auction:pass'],
      AUTO_AWARD: [host, 'auction:confirmAutoAward'],
      REVEAL_CEREMONY: [host, 'reveal:finish'],
    } as Record<string, [Seat, string]>)[gs.phase] ?? [host, 'auction:nextLot'];
    snap = (await send(seat, { type, amount: 10 })).data.snapshot;
  }
  const tv = await watchRoom(roomCode);
  assert.equal((await tv.until((s) => s.gameState?.phase === 'RESULTS')).matchReceipt, null, 'a receipt names the accounts, so only players get it');
  tv.hangUp();
  assert.ok(snap.matchReceipt);
  await send(cal, { type: 'room:leave' });
  snap = (await send(host, { type: 'room:rematchShuffled' })).data.snapshot;
  assert.deepEqual(snap.gameState!.players.map((p) => p.name).sort(), ['Bea', 'Host']);
  assert.equal(snap.members.length, 2);
});

/** A TV on a room: keeps the newest snapshot it was sent. */
async function watchRoom(roomCode: string) {
  const line = new AbortController();
  const res = await fetch(`${BASE}/api/rooms/${roomCode}/watch`, { signal: line.signal });
  let shown: RoomSnapshot | undefined;
  let isOver = false;
  if (res.ok) {
    void (async () => {
      let text = '';
      for await (const part of res.body!.pipeThrough(new TextDecoderStream())) {
        const blocks = (text + part).split('\n\n');
        text = blocks.pop()!;
        for (const block of blocks) if (block.startsWith('data:')) shown = JSON.parse(block.slice(5)).snapshot;
      }
    })().catch(() => {}).finally(() => (isOver = true));
  }
  const until = async (isRight: (snapshot: RoomSnapshot) => unknown) => {
    for (let i = 0; i < 100; i++) {
      if (shown && isRight(shown)) return shown;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`the TV never showed it: ${JSON.stringify(shown)?.slice(0, 400)}`);
  };
  return { status: res.status, until, isOver: () => isOver, hangUp: () => line.abort() };
}

test('a TV opens a room, shows it without a seat, and is told nothing private', async () => {
  const opened = await call('/api/rooms/create', { screen: true, settings: { mode: 'cities', citiesPerPlayer: 2, startingBudget: 100 } });
  assert.deepEqual([opened.status, Object.keys(opened.data).sort()], [200, ['ok', 'roomCode']], 'a screen gets no seat and no key');
  const { roomCode } = opened.data;
  const tv = await watchRoom(roomCode);
  assert.deepEqual((await tv.until((s) => s.hasTv)).members, [], 'and does not count as a player');

  // The last one out leaves the room to the TV, and the next one in runs it.
  const tryOut = (await call('/api/rooms/join', { roomCode, playerName: 'Ana' })).data as Seat;
  await call('/api/rooms/action', { roomCode, playerId: tryOut.playerId, message: { type: 'room:leave' } }, bearer(tryOut.sessionToken));
  await tv.until((s) => s.members.length === 0 && !s.hostId);
  const [host, guest] = [
    (await call('/api/rooms/join', { roomCode, playerName: 'Ana' })).data as Seat & { snapshot: RoomSnapshot },
    (await call('/api/rooms/join', { roomCode, playerName: 'Ben' })).data as Seat,
  ];
  assert.deepEqual([host.snapshot.hostId, host.snapshot.hasTv], [host.playerId, true], 'phones know that a TV is on');

  const send = (seat: Seat, message: object) => call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken));
  await send(host, { type: 'room:start' });
  const { players, activePlayerId } = (await tv.until((s) => s.gameState?.phase === 'BIDDING')).gameState!;
  assert.equal(players.length, 2);
  const [active, waiting] = activePlayerId === host.playerId ? [host, guest] : [guest, host];
  await send(waiting, { type: 'auction:setLimit', limit: 20 });
  await send(active, { type: 'auction:bid', amount: 30 });
  const seen = await tv.until((s) => s.gameState?.currentBid === 30);
  assert.deepEqual([seen.myLimit, seen.myNote, seen.myAnswers], [null, null, null]);
  assert.ok(!/"total":[1-9]/.test(JSON.stringify(seen)), 'nor what a place is worth');

  const crowd = await Promise.all([1, 2, 3, 4].map(() => watchRoom(roomCode)));
  assert.deepEqual(crowd.map((one) => one.status).sort(), [200, 200, 200, 409], 'four screens are enough for one room');
  for (const one of crowd) one.hangUp();
  tv.hangUp();
  const alone = await (async () => {
    for (let i = 0; ; i++) {
      const state = (await call(`/api/rooms/${roomCode}/state`, undefined, { ...bearer(host.sessionToken), 'X-Player-Id': host.playerId })).data.snapshot as RoomSnapshot;
      if (!state.hasTv || i > 40) return state;
      await new Promise((r) => setTimeout(r, 100));
    }
  })();
  assert.equal(alone.hasTv, false, 'phones hear it when the TV is off');
  assert.equal((await watchRoom('ZZZZ')).status, 404);
});

test('stamps reach the table, are throttled and leave the clock alone', async () => {
  const { host, guest, send, view, until } = await startRoom();
  await send(host, { type: 'auction:revealComplete' });
  const before = await until('BIDDING');
  assert.equal((await send(guest, { type: 'room:stamp', stamp: 'rude words' })).data.code, 'INVALID_STAMP');
  assert.equal((await send(guest, { type: 'room:stamp', stamp: 'constructor' })).data.code, 'INVALID_STAMP');
  await send(guest, { type: 'room:stamp', stamp: 'bluff' });
  const seen = await view(host);
  assert.equal(seen.stamp?.playerId, guest.playerId);
  assert.equal(seen.stamp?.stamp, 'bluff');
  assert.equal(seen.turnDeadlineAt, before.turnDeadlineAt);
  await send(guest, { type: 'room:stamp', stamp: 'trap' });
  assert.equal((await view(host)).stamp?.stamp, 'bluff', 'second stamp within 1.5s is ignored');
});

test('Hot Potato online: the taker pays nothing, the other pays the last push, then the start moves on', async () => {
  const { host, guest, send, view, until } = await startRoom({ hotPotato: true, sealedLots: true });
  assert.equal((await view(host)).settings.sealedLots, false, 'Hot Potato has no sealed lots');
  let gs = (await until('BIDDING')).gameState!;
  const [first, second] = gs.activePlayerId === host.playerId ? [host, guest] : [guest, host];
  const cash = (seat: Seat) => gs.players.find((p) => p.id === seat.playerId)!.balance;
  const push = async (seat: Seat, amount: number) => {
    await send(seat, { type: 'auction:bid', amount }); // a refused push answers with an error, not a snapshot
    gs = (await view(seat)).gameState!;
  };

  await push(second, 10);
  assert.equal(gs.currentBid, 0, 'only the player on the clock may push');
  await push(first, 10);
  await push(second, 15);
  assert.equal(gs.currentBid, 10, 'a push must beat the last by $10');
  await push(second, 30);
  await push(first, 40);
  assert.deepEqual([cash(first), cash(second)], [100, 100]);
  gs = (await send(second, { type: 'auction:pass' })).data.snapshot.gameState;
  assert.deepEqual([gs.phase, gs.lastSold!.playerId, cash(first), cash(second)], ['SOLD_BANNER', second.playerId, 60, 100]);

  gs = (await until('BIDDING')).gameState!; // moves on by itself
  assert.equal(gs.openingPlayerId, second.playerId, 'the start moves to the next player');
  await push(second, 60);
  assert.deepEqual([gs.phase, gs.lastSold!.playerId, cash(first), cash(second)], ['SOLD_BANNER', first.playerId, 60, 40],
    'a player who cannot top the push receives the place at once');
});

test('Hot Potato online: auto-push pushes up to its limit, then takes the place', async () => {
  const { host, guest, send, view, until } = await startRoom({ hotPotato: true });
  await send(host, { type: 'auction:setLimit', limit: 40 });
  await send(guest, { type: 'auction:setLimit', limit: 20 });
  const gs = (await until('SOLD_BANNER')).gameState!;
  assert.equal(gs.lastSold!.playerId, guest.playerId, 'the lower limit gets stuck');
  const [hostCash, guestCash] = [host, guest].map((s) => gs.players.find((p) => p.id === s.playerId)!.balance);
  assert.equal(guestCash, 100);
  assert.ok([70, 80].includes(hostCash), `host paid ${100 - hostCash}`); // depends on who starts
  assert.deepEqual([(await view(host)).myLimit, (await view(guest)).myLimit], [null, null]);
});

test('Mapple scores a run itself and ranks only the best one per player', async () => {
  const [hana, ivan] = [await signInTestUser('hana'), await signInTestUser('ivan')];
  const board = 'pick_oceania';
  /** Plays with the first `right` answers correct, after waiting `waitMs`. */
  const run = async (right: number, waitMs: number, on = board) => {
    const { ticket, seed } = (await call('/api/mapple/start', { board: on })).data;
    const answers = quizForBoard(on, seed)!.questions!.map((q, i) => (i < right ? (q.answer ?? q.code) : ''));
    await new Promise((r) => setTimeout(r, waitMs));
    return { ticket, answers, timeMs: waitMs };
  };
  const finish = (body: object, idToken?: string) => call('/api/mapple/finish', body, idToken ? bearer(idToken) : {});

  for (const bad of [undefined, 'pick_mars', 'order_africa', 'daily_2020-01-01', '../x', ['pick_world']]) {
    assert.equal((await call('/api/mapple/start', { board: bad })).data.code, 'BOARD_CLOSED', String(bad));
  }
  assert.equal((await call('/api/mapple/leaderboard?board=pick_mars')).status, 400);

  const two = await run(2, 900);
  const [body, sig] = two.ticket.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), startedAt: 1 })).toString('base64url');
  const refused: [string, object][] = [
    ['a changed ticket', { ...two, ticket: `${forged}.${sig}` }],
    ['no ticket', { ...two, ticket: undefined }],
    ['a score instead of answers', { ...two, answers: 14 }],
    ['too many answers', { ...two, answers: Array(15).fill('FJ') }],
    ['no time', { ...two, timeMs: null }],
    ['a ticket passed off as a result', { signed: two.ticket }],
    ['answers faster than anyone can read', await run(14, 0)],
  ];
  for (const [what, sent] of refused) assert.equal((await finish(sent, hana.idToken)).data.code, 'INVALID_RESULT', what);
  assert.equal((await finish(two, 'nonsense')).status, 401);

  const first = await finish({ ...two, displayName: 'Hana', score: 14 }, hana.idToken);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.deepEqual([first.data.entry.displayName, first.data.entry.score, first.data.entry.total], ['Hana', 2, 14]);
  assert.ok(first.data.entry.timeMs >= 900);

  const worse = await finish({ ...(await run(1, 500)), displayName: 'Hana' }, hana.idToken);
  assert.equal(worse.data.entry.score, 2, 'a worse run changes nothing');

  // A guest gets a signed result and can save it after signing in.
  const guest = await finish(await run(3, 1300));
  assert.deepEqual([guest.status, guest.data.entry], [200, undefined]);
  assert.equal((await finish({ signed: `${guest.data.signed}x` }, ivan.idToken)).data.code, 'INVALID_RESULT');
  assert.equal((await finish({ signed: guest.data.signed, displayName: 'Ivan' }, ivan.idToken)).data.entry.score, 3);

  const items = (await call(`/api/mapple/leaderboard?board=${board}`)).data.items;
  assert.deepEqual(items.map((i: { displayName: string; score: number }) => [i.displayName, i.score]), [['Ivan', 3], ['Hana', 2]]);
  assert.deepEqual(Object.keys(items[0]).sort(), ['displayName', 'score', 'timeMs', 'total']);

  // In Order it an answer is a gap, not the country asked about.
  const ordered = await finish({ ...(await run(10, 4200, 'order_world')), displayName: 'Hana' }, hana.idToken);
  assert.deepEqual([ordered.data.entry.score, ordered.data.entry.total], [10, 10]);

  const today = dailyBoard();
  assert.equal((await finish(await run(1, 500, today), hana.idToken)).data.entry.score, 1);
  assert.equal((await finish(await run(2, 900, today), hana.idToken)).data.entry.score, 1, 'the first daily run stands');
});

test('a Mapple race counts down, keeps answers private and final, and ends when everyone is done', async () => {
  const quiz: QuizPick = { mode: 'find', region: 'africa' };
  const { roomCode, host, guest, send, view } = await startRoom({ quiz });
  const answer = (seat: Seat, answers: string[], done = false) => send(seat, { type: 'race:answer', answers, done });
  const mine = async (seat: Seat) => (await view(seat)).race!.racers.find((r) => r.id === seat.playerId);

  let snap = await view(host);
  assert.deepEqual([snap.status, snap.gameState, snap.settings.quiz], ['PLAYING', null, quiz]);
  assert.equal((await call('/api/rooms/join', { roomCode, playerName: 'Late' })).data.code, 'GAME_IN_PROGRESS');
  const codes = raceQuiz(quiz, snap.race!.seed).questions!.map((q) => q.code);
  assert.equal(codes.length, 20);

  await answer(host, codes.slice(0, 1));
  assert.deepEqual((await view(host)).myAnswers, [], 'nothing counts before the start');
  await new Promise((r) => setTimeout(r, snap.race!.startsAt - snap.serverTime + 50));

  await answer(host, codes.slice(0, 3));
  await answer(host, [codes[0], 'XX', codes[2], codes[3]]);
  await answer(host, codes.slice(0, 2));
  await answer(host, Array(21).fill(''));
  assert.deepEqual((await view(host)).myAnswers, codes.slice(0, 3), 'an answer once given stands');
  snap = await view(guest);
  assert.deepEqual([snap.myAnswers, snap.race!.racers[0].id, snap.race!.racers[0].score], [[], host.playerId, 3]);

  await send(host, { type: 'room:playAgain' });
  assert.equal((await view(host)).race!.seed, snap.race!.seed, 'a running race cannot be restarted');
  await answer(host, codes.slice(0, 3), true);
  await answer(host, codes);
  assert.deepEqual([(await mine(host))!.score, (await view(host)).race!.over], [3, false], 'done means done');

  await answer(guest, codes); // the last question ends it without "done"
  snap = await view(host);
  assert.deepEqual([snap.race!.over, snap.race!.racers.map((r) => [r.id, r.score])], [true, [[guest.playerId, 20], [host.playerId, 3]]]);

  await send(host, { type: 'room:playAgain' });
  const again = await view(host);
  assert.notEqual(again.race!.seed, snap.race!.seed);
  assert.deepEqual([again.race!.over, again.myAnswers], [false, []]);
  await send(host, { type: 'room:backToLobby' });
  snap = await view(host);
  assert.deepEqual([snap.status, snap.race, snap.settings.quiz], ['LOBBY', null, quiz]);
});

/** Calls /api/crew as one player, slowly enough for its limit. */
function crewCaller(user: { idToken: string }, displayName: string) {
  return async (path: string, body?: object) => {
    await new Promise((r) => setTimeout(r, 60));
    return call(`/api/crew${path}`, body && { displayName, ...body }, bearer(user.idToken));
  };
}
const mapTapOf = (dayKey: string, score: number) =>
  `www.maptap.gg ${new Date(dayKey).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}\nFinal score: ${score}`;
const wordleOf = (dayKey: string, guesses: string) =>
  `Wordle ${Math.round((Date.parse(dayKey) - Date.parse('2021-06-19')) / 86_400_000).toLocaleString('en-US')} ${guesses}/6\n\n⬛🟨⬛⬛⬛`;
const dayIn = (view: CrewView, dayKey: string) => view.days.find((d) => d.dayKey === dayKey)!;

test('two friends share a crew and its results, and strangers see nothing', async () => {
  const [ada, ben, eve] = [await signInTestUser('ada'), await signInTestUser('ben'), await signInTestUser('eve')];
  const [asAda, asBen, asEve] = [crewCaller(ada, 'Ada'), crewCaller(ben, 'Ben'), crewCaller(eve, 'Eve')];
  const today = getUtcDayKey();

  assert.equal((await call('/api/crew')).status, 401);
  assert.deepEqual((await asAda('')).data, { ok: true, crews: [], left: [] });
  assert.equal((await asAda('', { name: '  ' })).data.code, 'INVALID_NAME');
  assert.equal((await asAda('/result', { text: wordleOf(today, '4') })).data.code, 'NO_CREW');
  const [mine] = (await asAda('', { name: ' The  Atlas Club ' })).data.crews as CrewView[];
  assert.deepEqual([mine.name, mine.members, mine.ownerUid], ['The Atlas Club', [{ uid: ada.uid, name: 'Ada' }], ada.uid]);
  assert.match(mine.code, /^[A-Z2-9]{8}$/);

  assert.equal((await asBen('/join', { code: 'NOPE2345' })).data.code, 'CREW_NOT_FOUND');
  for (const code of [undefined, 7, ['x']]) assert.equal((await asBen('/join', { code })).data.code, 'CREW_NOT_FOUND');
  const joined = await asBen('/join', { code: ` ${mine.code.toLowerCase()} ` });
  assert.deepEqual(joined.data.crews[0].members.map((m: { name: string }) => m.name), ['Ada', 'Ben']);
  assert.equal((await asBen('/join', { code: mine.code })).data.crews[0].members.length, 2, 'joining twice changes nothing');

  // Two pastes at once: one is saved, and it stands.
  const twice = await Promise.all(['3', '5'].map((g) => asAda('/result', { text: wordleOf(today, g) })));
  assert.deepEqual(twice.map((r) => r.data.results[0].outcome).sort(), ['already', 'saved']);
  const kept = twice.find((r) => r.data.results[0].outcome === 'saved')!.data.results[0].text;

  const seen = dayIn((await asBen('')).data.crews[0], today).games[0];
  assert.deepEqual([seen.game, seen.results.map((r) => [r.uid, r.text])], ['wordle', [[ada.uid, kept]]], 'Ben sees it before he has played');
  const posted = await asBen('/result', { text: `${wordleOf(today, '4')}\n${wordleOf(addDays(today, -9), '2')}\nTimeGuessr #99999 — 1/50,000` });
  assert.deepEqual(posted.data.results.map((r: { game: string; outcome: string }) => [r.game, r.outcome]), [['wordle', 'saved'], ['wordle', 'closed'], ['timeguessr', 'closed']]);
  assert.deepEqual(dayIn(posted.data.crews[0], today).games[0].results.map((r) => r.uid).sort(), [ada.uid, ben.uid].sort());

  // Stamps on a friend's result. Undoing a result takes its stamps along.
  const onAda = { crewId: mine.id, game: 'wordle', dayKey: today, uid: ada.uid };
  const stampsOf = (res: Awaited<ReturnType<typeof asBen>>, uid: string) => dayIn(res.data.crews[0], today).games[0].results.find((r) => r.uid === uid)?.stamps;
  assert.deepEqual(stampsOf(await asBen('/stamp', { ...onAda, stamp: 'steal' }), ada.uid), { [ben.uid]: 'steal' });
  assert.deepEqual(stampsOf(await asBen('/stamp', { ...onAda, stamp: null }), ada.uid), {});
  await asBen('/stamp', { ...onAda, stamp: 'hot' });
  await asAda('/stamp', { ...onAda, uid: ben.uid, stamp: 'trap' });
  assert.deepEqual(stampsOf(await asAda('/stamp', { ...onAda, stamp: 'trap' }), ada.uid), { [ben.uid]: 'hot' }, 'nobody stamps their own');
  for (const bad of [{ stamp: 'boo' }, { stamp: 7 }, { stamp: 'toString' }, { game: 'chess' }, { dayKey: addDays(today, -9) }, { uid: '__proto__' }, { uid: 5 }]) {
    assert.equal((await asBen('/stamp', { ...onAda, stamp: 'hot', ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await asEve('/stamp', { ...onAda, stamp: 'hot' })).data.code, 'CREW_NOT_FOUND');

  const undone = await asBen('/undo', { game: 'wordle', dayKey: today });
  assert.equal(dayIn(undone.data.crews[0], today).games[0].results.length, 1, 'only his own is gone');
  assert.equal((await asBen('/undo', { game: 'wordle', dayKey: today })).data.code, 'TOO_LATE');
  const typed = await asBen('/result', { game: 'wordle', dayKey: today, score: 'x' });
  assert.deepEqual([typed.data.results[0].text, typed.data.results[0].outcome, stampsOf(typed, ben.uid)], ['X/6', 'saved', {}]);

  for (const bad of [{ text: 'nice weather' }, { text: 5 }, {}, { game: 'chess', dayKey: today, score: '1' }, { game: 'wordle', dayKey: today, score: '9' }, { game: 'wordle', dayKey: today, score: 4 }]) {
    const res = await asBen('/result', bad);
    assert.deepEqual([res.status, res.data.code], [422, 'UNREADABLE'], JSON.stringify(bad));
  }
  assert.equal((await asBen('/result', { game: 'wordle', dayKey: '2020-01-01', score: '4' })).data.results[0].outcome, 'closed');
  assert.equal((await asBen('/undo', { game: 'wordle', dayKey: 'x' })).data.code, 'TOO_LATE');

  assert.deepEqual((await asEve('')).data.crews, []);
  for (const [path, body] of [['/settings', { name: 'Mine' }], ['/leave', {}]] as const) {
    assert.equal((await asEve(path, { crewId: mine.id, ...body })).data.code, 'CREW_NOT_FOUND', path);
  }
  assert.equal((await asEve('/settings', { crewId: '../x' })).data.code, 'CREW_NOT_FOUND');

  await stopServer();
  await startServer();
  assert.equal(dayIn((await asBen('')).data.crews[0], today).games[0].results.length, 2, 'results survive a restart');
});

test('the owner runs the crew, and leaving hands it on', async () => {
  const [finn, gus] = [await signInTestUser('finn'), await signInTestUser('gus')];
  const [asFinn, asGus] = [crewCaller(finn, 'Finn'), crewCaller(gus, 'Gus')];
  const today = getUtcDayKey();
  const crew = (await asFinn('', { name: 'Night Shift' })).data.crews[0] as CrewView;
  const set = { crewId: crew.id };
  await asGus('/join', { code: crew.code });
  assert.equal((await asGus('/settings', { ...set, name: 'Mine' })).data.code, 'NOT_ALLOWED');

  const changed = (await asFinn('/settings', { ...set, name: 'Day Shift', word: 'connections', map: 'mapple' })).data.crews[0] as CrewView;
  assert.deepEqual([changed.name, changed.next.games.slice(0, 2)], ['Day Shift', ['connections', 'mapple']]);
  assert.deepEqual(dayIn(changed, today).games.map((g) => g.game), ['wordle', 'maptap', 'krillion'], 'this week keeps its games');
  for (const bad of [{ word: 'maptap' }, { map: 'chess' }, { name: '' }]) assert.equal((await asFinn('/settings', { ...set, ...bad })).status, 400, JSON.stringify(bad));

  // The second to join chooses the wildcard of the second week.
  assert.equal(changed.next.pickerUid, gus.uid);
  assert.equal((await asFinn('/settings', { ...set, wild: 'farflung' })).data.code, 'NOT_YOUR_TURN');
  for (const wild of ['wordle', 'chess', 3, null]) assert.equal((await asGus('/settings', { ...set, wild })).status, 400, String(wild));
  assert.equal((await asGus('/settings', { ...set, wild: 'farflung', name: 'Mine' })).data.code, 'NOT_ALLOWED');
  const chosen = (await asGus('/settings', { ...set, wild: 'farflung' })).data.crews[0] as CrewView;
  assert.deepEqual(chosen.next.games, ['connections', 'mapple', 'farflung']);

  const renewed = (await asFinn('/settings', { ...set, remove: gus.uid })).data.crews[0] as CrewView;
  assert.notEqual(renewed.code, crew.code, 'the old link stops working for whoever was removed');
  assert.deepEqual((await asGus('')).data.crews, []);
  assert.equal((await asGus('/join', { code: crew.code })).data.code, 'CREW_NOT_FOUND');
  assert.equal((await asFinn('/settings', { ...set, remove: finn.uid })).status, 400, 'the owner leaves instead');
  assert.equal((await asGus('/join', { code: renewed.code })).data.crews[0].members.length, 2, 'back in the same seat');

  await asFinn('/result', { text: wordleOf(today, '3') });
  await asGus('/result', { text: mapTapOf(today, 700) });
  await asFinn('/stamp', { ...set, game: 'maptap', dayKey: today, uid: gus.uid, stamp: 'hot' });
  assert.deepEqual((await asFinn('/leave', { ...set, eraseMine: true })).data.crews, []);
  const left = (await asGus('')).data.crews[0] as CrewView;
  assert.deepEqual([left.ownerUid, left.members.map((m) => m.uid), dayIn(left, today).games[0].played], [gus.uid, [gus.uid], []]);
  assert.deepEqual(dayIn(left, today).games[1].results.map((r) => r.stamps), [{}], 'the stamps go with the player');
  assert.deepEqual((await asGus('/leave', set)).data.crews, []);
  assert.equal((await asFinn('/join', { code: renewed.code })).data.code, 'CREW_NOT_FOUND', 'an empty crew is gone');

  for (const name of ['One', 'Two', 'Three']) assert.equal((await asFinn('', { name })).status, 200);
  assert.equal((await asFinn('', { name: 'Four' })).data.code, 'TOO_MANY_CREWS');
});

test("a crew holds twelve, and our own dailies record themselves", async () => {
  const [hugo, ...friends] = await Promise.all(Array.from({ length: 13 }, (_, i) => signInTestUser(`crew${i}`)));
  const asHugo = crewCaller(hugo, 'Hugo');
  const today = getUtcDayKey();
  const crew = (await asHugo('', { name: 'Full House' })).data.crews[0] as CrewView;
  for (const [i, friend] of friends.entries()) {
    const res = await crewCaller(friend, `F${i}`)('/join', { code: crew.code });
    assert.equal(res.data.code, i < 11 ? undefined : 'CREW_FULL', `friend ${i}`);
  }

  // Written straight to the emulator: this crew plays both of our own games this week.
  const url = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/crews/${crew.id}?updateMask.fieldPaths=lineup&updateMask.fieldPaths=wild`;
  const text = (stringValue: string) => ({ stringValue });
  const map = (fields: object) => ({ mapValue: { fields } });
  const patched = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { lineup: map({ [weekOf(today)]: map({ word: text('wordle'), map: text('mapple') }) }), wild: map({ [weekOf(today)]: text('meridian') }) } }),
  });
  assert.equal(patched.status, 200, await patched.text());
  await stopServer(); // it keeps crews in memory for a minute
  await startServer();
  assert.deepEqual(dayIn((await asHugo('')).data.crews[0], today).games.map((g) => g.game), ['wordle', 'mapple', 'meridian']);

  const { ticket, seed } = (await call('/api/mapple/start', { board: dailyBoard(today) })).data;
  const answers = quizForBoard(dailyBoard(today), seed)!.questions!.map((q, i) => (i < 2 ? q.code : ''));
  await new Promise((r) => setTimeout(r, 900));
  assert.equal((await call('/api/mapple/finish', { ticket, answers, timeMs: 900, displayName: 'Hugo' }, bearer(hugo.idToken))).status, 200);
  const { limits, score } = dailyLimits(today);
  assert.equal((await call('/api/daily/submit', { dayKey: today, limits, displayName: 'Hugo' }, bearer(hugo.idToken))).status, 200);
  const [, quiz, auction] = dayIn((await asHugo('')).data.crews[0], today).games;
  assert.deepEqual([quiz.results[0].text, quiz.results[0].how, quiz.undoUntil], ['2/10', 'auto', undefined]);
  assert.deepEqual([auction.results[0].value, auction.results[0].how], [score, 'auto']);
  const asFirst = crewCaller(friends[0], 'F0');
  for (const game of ['mapple', 'meridian']) {
    assert.equal((await asFirst('/result', { game, dayKey: today, score: '10' })).data.code, 'RECORDS_ITSELF', `nobody types in ${game}`);
  }
  assert.equal((await asHugo('/undo', { game: 'mapple', dayKey: today })).data.code, 'TOO_LATE');
});

test('wrong invite codes are limited, for the one who guesses', async () => {
  const [nosy, invited] = [await signInTestUser('nosy'), await signInTestUser('invited')];
  const crew = (await crewCaller(await signInTestUser('hostess'), 'Hostess')('', { name: 'Quiet Ones' })).data.crews[0] as CrewView;
  const from = (ip: string) => ({ 'X-Forwarded-For': `${ip}, 162.158.79.68, 10.226.0.196` });
  const join = (user: { idToken: string }, code: string, ip: string) => call('/api/crew/join', { code }, { ...bearer(user.idToken), ...from(ip) });
  const seen: number[] = [];
  for (let i = 0; i < 25; i++) {
    seen.push((await join(nosy, `WRNG${'ABCDEFGHJKMNPQRSTUVWXYZ23456'[i]}${'ABC'[i % 3]}22`, '198.51.100.30')).status);
    await new Promise((r) => setTimeout(r, 60)); // slower than the limit for any request
  }
  assert.deepEqual([new Set(seen.slice(0, 20)), new Set(seen.slice(21))], [new Set([404]), new Set([429])], String(seen));
  assert.equal((await join(invited, crew.code, '203.0.113.30')).data.crews[0].members.length, 2);
});

test('whoever left a crew or was removed can still erase their results there', async () => {
  const [ada, gone, removed, stranger] = await Promise.all(['ada-erases', 'gone', 'removed', 'stranger'].map((name) => signInTestUser(name)));
  const [asAda, asGone, asRemoved, asStranger] = [crewCaller(ada, 'Ada'), crewCaller(gone, 'Gone'), crewCaller(removed, 'Removed'), crewCaller(stranger, 'Stranger')];
  const today = getUtcDayKey();
  const [crew] = (await asAda('', { name: 'Leavers' })).data.crews as CrewView[];
  const [mine, erase] = [{ crewId: crew.id }, { crewId: crew.id, eraseMine: true }];
  for (const join of [asGone, asRemoved]) {
    await join('/join', { code: crew.code });
    await join('/result', { text: wordleOf(today, '4') });
  }
  await asAda('/result', { text: wordleOf(today, '3') });
  const played = async () => dayIn((await asAda('')).data.crews[0], today).games[0].played;
  assert.equal((await played()).length, 3);

  await asGone('/leave', mine);
  await asAda('/settings', { ...mine, remove: removed.uid });
  assert.equal((await played()).length, 3, 'leaving keeps the results');
  for (const crewId of [crew.id, 'no-such-crew', 'a/b', 7]) assert.equal((await asStranger('/leave', { crewId, eraseMine: true })).status, 404, String(crewId));
  for (const theirs of [asGone, asRemoved]) assert.deepEqual((await theirs('')).data.left, [{ id: crew.id, name: 'Leavers' }], 'they are told where');
  for (const other of [asAda, asStranger]) assert.deepEqual((await other('')).data.left, []);
  for (const theirs of [asGone, asRemoved]) {
    const { crews, left } = (await theirs('/leave', erase)).data;
    assert.deepEqual([crews, left], [[], []]);
  }
  assert.deepEqual(await played(), [ada.uid]);
  const inside = JSON.stringify([(await db.doc(`crews/${crew.id}`).get()).data(), (await db.collection(`crews/${crew.id}/weeks`).get()).docs.map((d) => d.data())]);
  assert.ok(inside.includes(ada.uid) && !inside.includes(gone.uid) && !inside.includes(removed.uid), 'nothing of them is left');
});

test('somebody who left before the server kept a list of them is found once a friend opens the crew', async () => {
  const [stays, went] = await Promise.all(['stays', 'went'].map((name) => signInTestUser(name)));
  const [asStays, asWent] = [crewCaller(stays, 'Stays'), crewCaller(went, 'Went')];
  const [today, startedWeek] = [getUtcDayKey(), weekOf(getUtcDayKey())];
  const members = [{ uid: stays.uid, name: 'Stays', joined: today }, { uid: went.uid, name: 'Went', joined: today, left: today }];
  const crew = { id: crypto.randomUUID(), code: 'ABCDEFGH', name: 'Old Friends', ownerUid: stays.uid, members, lineup: { [startedWeek]: { word: 'wordle', map: 'maptap' } }, wild: {}, startedWeek };
  await db.doc(`crews/${crew.id}`).set({ ...crew, memberUids: [stays.uid] });
  assert.equal((await asStays('')).data.crews[0].name, 'Old Friends');
  for (let i = 0; i < 40 && !(await db.doc(`crews/${crew.id}`).get()).get('formerUids'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual((await asWent('')).data.left, [{ id: crew.id, name: 'Old Friends' }]);
});

test('a whole crew can post in the same second', async () => {
  const ledger = new FirestoreAdminLedger(db);
  const crewId = crypto.randomUUID();
  const post = (uid: string) =>
    ledger.updateWeek(crewId, '2026-12-21', (week) => withResult(week, uid, { game: 'wordle', dayKey: '2026-12-24', value: 3, text: '4/6', grid: '' }, 'paste', 1));
  const uids = Array.from({ length: 80 }, (_, i) => `friend-${i}`);
  const saved = await Promise.allSettled(uids.map(post));
  assert.equal(saved.filter((s) => s.status === 'rejected').length, 0);
  const { '2026-12-21': week } = await new FirestoreAdminLedger(db).loadWeeks(crewId, ['2026-12-21']);
  assert.equal(Object.keys(week.results['2026-12-24'].wordle!).length, 80, 'and nobody overwrites a friend');
});

/** A crew of two, with the calls of both. */
async function crewOfTwo(ada: TestUser, ben: TestUser) {
  const [asAda, asBen] = [crewCaller(ada, 'Ada'), crewCaller(ben, 'Ben')];
  const [crew] = (await asAda('', { name: 'Night Owls' })).data.crews as CrewView[];
  await asBen('/join', { code: crew.code });
  const week = async () => ((await asBen('')).data.crews as CrewView[])[0].week;
  return { crew, asAda, asBen, week };
}

test('a game night is recorded by the server, once, for the crew it was opened for', async () => {
  let two!: Awaited<ReturnType<typeof crewOfTwo>>;
  const { alice, bob, host, guest, snap } = await playSignedMatch(['nina', 'omar'], 'classic', true, async (nina, omar) => {
    two = await crewOfTwo(nina, omar);
    return { crewId: two.crew.id, today: getUtcDayKey() };
  }, async () => {
    await stopServer(); // an update in the middle of the evening
    await startServer();
  });
  assert.equal(snap.crewName, 'Night Owls');
  await new Promise((r) => setTimeout(r, 300));
  const { nights, rows } = await two.week();
  const [mine, theirs] = [snap.matchReceipt!.playerScores[host.playerId], snap.matchReceipt!.playerScores[guest.playerId]];
  assert.deepEqual(nights.map((n) => [n.name, n.winners]), [['Hot Potato', mine === theirs ? [alice.uid, bob.uid] : [mine > theirs ? alice.uid : bob.uid]]]);
  assert.equal(rows.reduce((sum, r) => sum + r.night, 0), 6, 'three points between two friends, doubled');

  // A room opened the usual way leaves no trace in the crew.
  await playSignedMatch(['nina', 'omar'], 'classic');
  assert.equal((await two.week()).nights.length, 1);
});

test('a crew taps its own taste, and an auction is scored by it', async () => {
  const [ada, ben, eve] = [await signInTestUser('ada2'), await signInTestUser('ben2'), await signInTestUser('eve2')];
  const { crew, asAda, asBen } = await crewOfTwo(ada, ben);
  const rng = createSeededRng('online');
  const taps = (n: number) => Array.from({ length: n }, (_, i) => nextPair(i, rng).map((c) => c.id));
  const tasteOf = (res: Awaited<ReturnType<typeof asAda>>) => (res.data.crews as CrewView[])[0].taste;
  const open = async (user: TestUser, settings: object = { commission: 'crew' }) =>
    (await call('/api/rooms/create', { playerName: 'Host', settings, night: { crewId: crew.id, today: getUtcDayKey() } }, { 'X-Firebase-Id-Token': user.idToken })).data as Seat & { code?: string; roomCode: string; snapshot: RoomSnapshot };

  assert.deepEqual(tasteOf(await asAda('/taste', { crewId: crew.id, taps: taps(12) })), { taps: 12, mine: 12, factors: [] });
  assert.deepEqual(tasteOf(await asBen('')), { taps: 12, mine: 0, factors: [] });
  for (const bad of [undefined, [['x', 'y']], 'x']) assert.equal((await asBen('/taste', { crewId: crew.id, taps: bad })).status, 400);
  assert.equal((await crewCaller(eve, 'Eve')('/taste', { crewId: crew.id, taps: taps(1) })).data.code, 'CREW_NOT_FOUND');
  assert.equal((await open(ada)).code, 'NO_TASTE_YET');

  const enough = tasteOf(await asBen('/taste', { crewId: crew.id, taps: taps(20) }));
  assert.deepEqual([enough.taps, enough.mine, enough.factors.length], [32, 20, 3]);
  const { snapshot, roomCode, ...host } = await open(ada);
  assert.deepEqual([snapshot.settings.commission, snapshot.settings.taste, snapshot.crewName], ['crew', enough.factors, 'Night Owls']);
  const act = async (message: object) => (await call('/api/rooms/action', { roomCode, playerId: host.playerId, message }, bearer(host.sessionToken))).data.snapshot as RoomSnapshot;
  assert.equal((await act({ type: 'room:updateSettings', settings: { commission: 'refuge', taste: ['tech'] } })).settings.commission, 'refuge');
  const back = await act({ type: 'room:updateSettings', settings: { commission: 'crew' } });
  assert.deepEqual([back.settings.commission, back.settings.taste], ['crew', enough.factors], 'nobody else decides what the taste is');
  await call('/api/rooms/join', { roomCode, playerName: 'Ben' });
  const started = await act({ type: 'room:start' });
  assert.deepEqual([started.gameState!.commission, started.gameState!.taste], ['crew', enough.factors]);
  assert.ok(!JSON.stringify(started).includes('favour'), 'what the taps add stays sealed with the score');

  // Elsewhere there is no such commission.
  const plain = (await call('/api/rooms/create', { playerName: 'Host', settings: { commission: 'crew', taste: ['tech'] } })).data;
  assert.deepEqual([plain.snapshot.settings.commission, plain.snapshot.settings.taste], ['classic', undefined]);

  await asBen('/leave', { crewId: crew.id, eraseMine: true });
  assert.deepEqual(tasteOf(await asAda('')), { taps: 12, mine: 12, factors: [] });
});

test('a quick game can be raced: ten questions, the whole world only', async () => {
  const { host, send, view } = await startRoom({ quiz: { mode: 'order', region: 'world' } });
  const { race, settings, serverTime } = await view(host);
  assert.deepEqual(settings.quiz, { mode: 'order', region: 'world' });
  const answers = raceQuiz(settings.quiz!, race!.seed).questions!.map((q) => q.answer ?? q.code);
  assert.equal(answers.length, 10);
  await new Promise((r) => setTimeout(r, race!.startsAt - serverTime + 50));
  await send(host, { type: 'race:answer', answers, done: true });
  const after = await view(host);
  assert.equal(after.race!.racers.find((r) => r.id === host.playerId)!.score, 10);

  const made = (await call('/api/rooms/create', { playerName: 'Host', settings: { quiz: { mode: 'border', region: 'asia' } } })).data;
  assert.equal(made.snapshot?.settings.quiz ?? null, null, 'refused, so the room is an ordinary one');
});

test('a race counts for a crew: only its members score, and strangers cannot open one', async () => {
  const [ada, ben, eve] = [await signInTestUser('ada'), await signInTestUser('ben'), await signInTestUser('eve')];
  const { crew, week } = await crewOfTwo(ada, ben);
  const quiz: QuizPick = { mode: 'find', region: 'africa' };
  const create = (night: unknown, idToken?: string) =>
    call('/api/rooms/create', { playerName: 'Host', settings: { quiz }, night }, idToken ? { 'X-Firebase-Id-Token': idToken } : {});
  const night = { crewId: crew.id, today: getUtcDayKey() };
  assert.equal((await create(night)).data.code, 'AUTH_REQUIRED');
  assert.equal((await create(night, eve.idToken)).data.code, 'CREW_NOT_FOUND');
  for (const odd of ['x', 7, { crewId: 7 }, []]) assert.equal((await create(odd, ada.idToken)).status, 404, JSON.stringify(odd));

  const created = await create(night, ada.idToken);
  const roomCode: string = created.data.roomCode;
  const join = async (user: TestUser, playerName: string) => (await call('/api/rooms/join', { roomCode, playerName }, { 'X-Firebase-Id-Token': user.idToken })).data as Seat;
  const seats = [created.data as Seat, await join(ben, 'Ben'), await join(eve, 'Eve')];
  const send = async (seat: Seat, message: object) => (await call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, bearer(seat.sessionToken))).data.snapshot as RoomSnapshot;
  const { race, serverTime } = await send(seats[0], { type: 'room:start' });
  const codes = raceQuiz(quiz, race!.seed).questions!.map((q) => q.code);
  await new Promise((r) => setTimeout(r, race!.startsAt - serverTime + 50));
  for (const [i, right] of [5, 5, 20].entries()) {
    await send(seats[i], { type: 'race:answer', answers: codes.slice(0, right), done: true });
    await new Promise((r) => setTimeout(r, 30));
  }
  await new Promise((r) => setTimeout(r, 300));
  const { nights, rows } = await week();
  assert.deepEqual(nights.map((n) => [n.name, n.winners]), [['Mapple race', [ada.uid]]], 'as many right, but sooner');
  assert.deepEqual(rows.map((r) => [r.uid, r.night, r.points]), [[ada.uid, 4, 4], [ben.uid, 2, 2]]);
});

test('the history of a crew is for its members', async () => {
  const [ada, ben, eve] = [await signInTestUser('ada'), await signInTestUser('ben'), await signInTestUser('eve')];
  const { crew, asAda, asBen } = await crewOfTwo(ada, ben);
  const today = getUtcDayKey();
  await asBen('/result', { text: wordleOf(today, '2') });
  const ask = async (as: typeof asAda) => (await as('/history', { crewId: crew.id, today })).data;
  assert.equal((await ask(crewCaller(eve, 'Eve'))).code, 'CREW_NOT_FOUND');
  assert.equal((await call('/api/crew/history', { crewId: crew.id })).status, 401);

  const before = await ask(asAda);
  const bens = (answer: { history: CrewHistory }) => answer.history.friends.find((f) => f.uid === ben.uid)!;
  assert.deepEqual([bens(before).streak, bens(before).games[0].best, bens(before).versus], [1, '2/6', { won: 0, lost: 0, tied: 0 }]);
  await asAda('/result', { text: wordleOf(today, '5') });
  const open = await ask(asAda);
  assert.deepEqual([bens(open).games, bens(open).versus], [[{ game: 'wordle', played: 1, failed: 0, average: '2', best: '2/6' }], { won: 0, lost: 1, tied: 0 }]);
  assert.deepEqual(open.history.records.map((r: { name: string }) => r.name), ['Ada', 'Ben']);
});
