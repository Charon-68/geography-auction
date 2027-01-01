// Hangouts through the real server, without a database, and their store against a stand-in for Firestore.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import type { Firestore } from 'firebase-admin/firestore';
import { addFriend, markPlayed, newHangout, type HangoutMessage, type HangoutPeek, type HangoutView } from '../src/engine/hangout';
import { DEFAULT_TIERS, moveGame } from '../src/engine/tierList';
import { HangoutStore } from '../server/hangoutStore';

const PORT = process.env.HANGOUT_TEST_PORT ?? '3975';
const BASE = `http://127.0.0.1:${PORT}`;
const TODAY = new Date().toISOString().slice(0, 10);
let server: ChildProcess;

before(async () => {
  server = spawn(process.execPath, ['dist/server.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NODE_ENV: 'production', PORT, FIREBASE_SERVICE_ACCOUNT_JSON: '', RECEIPT_SECRET: 'x'.repeat(32) },
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
after(() => server.kill('SIGTERM'));

interface Seat { code: string; id: string; key: string }
interface Answer { ok: boolean; code?: string; message?: string; seat: Seat; view: HangoutView; peek?: HangoutPeek; note?: string; lists?: unknown[] }
let calls = 0;
/** Another address each time, as behind the host's proxies, or these quick calls meet the limits. */
const call = async (method: string, path: string, { seat, body, from = `10.0.0.${++calls}` }: { seat?: Seat; body?: object; from?: string } = {}) => {
  const res = await fetch(`${BASE}/api/hangouts${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `${from}, 1.1.1.1, 2.2.2.2`, ...(seat ? { 'X-Hangout-Key': `${seat.id}.${seat.key}` } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, ...((await res.json()) as Answer) };
};
const act = (seat: Seat, body: object) => call('POST', `/${seat.code}/do`, { seat, body: { dayKey: TODAY, ...body } });
const open = async (from: string) => (await call('POST', '', { body: { name: 'Friday call', playerName: 'Ada' }, from })).seat;
const join = async (code: string, playerName: string) => (await call('POST', `/${code}/join`, { body: { playerName } })).seat;

/** Listens like a browser, and hands out messages one by one. */
async function listen(seat: Seat) {
  const line = new AbortController();
  const res = await fetch(`${BASE}/api/hangouts/${seat.code}/stream`, { headers: { 'X-Hangout-Key': `${seat.id}.${seat.key}` }, signal: line.signal });
  const got: HangoutMessage[] = [];
  void (async () => {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of res.body!) {
      buffer += decoder.decode(chunk as Uint8Array, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop()!;
      for (const block of blocks) if (block.startsWith('data:')) got.push(JSON.parse(block.slice(5)) as HangoutMessage);
    }
  })().catch(() => {});
  const until = async (is: (m: HangoutMessage) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const found = got.find(is);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(`never came: ${JSON.stringify(got.at(-1))?.slice(0, 300)}`);
  };
  return { status: res.status, until, close: () => line.abort() };
}
const isRoom = (is: (view: HangoutView) => boolean) => (m: HangoutMessage) => m.type === 'room' && is(m.view);

test('a friend marks a game as played, and the others see it at once', async () => {
  const ada = await open('10.1.0.1');
  assert.match(ada.code, /^[A-Z2-9]{6}$/);
  const peek = await call('GET', `/${ada.code.toLowerCase()}`);
  assert.deepEqual(peek.peek, { name: 'Friday call', friends: ['Ada'], isFull: false });
  const bo = await join(ada.code, 'Bo');
  const line = await listen(bo);
  await line.until(isRoom((v) => v.friends.find((f) => f.id === bo.id)?.isHere === true));

  await act(ada, { action: 'play', game: 'wordle' });
  await line.until(isRoom((v) => Boolean(v.days[TODAY]?.played.wordle?.[ada.id])));
  const scored = await act(ada, { action: 'paste', text: 'Mathler 12 4/6' });
  assert.equal(scored.note, 'Mathler 4/6 is in.');
  await act(ada, { action: 'play', game: 'wordle', on: false });
  await line.until(isRoom((v) => !v.days[TODAY]?.played.wordle && v.days[TODAY]?.played.mathler?.[ada.id]?.text === '4/6'));
  await act(ada, { action: 'react', reaction: '\u{1F525}' });
  await line.until((m) => m.type === 'reaction' && m.from === ada.id);
  line.close();
  const other = await listen(ada);
  await other.until(isRoom((v) => v.friends.find((f) => f.id === bo.id)?.isHere === false));
  other.close();
});

test('the wheel and the rounds are decided by the server', async () => {
  const ada = await open('10.1.0.2');
  const bo = await join(ada.code, 'Bo');
  const { view } = await act(ada, { action: 'spin', kind: 'game', options: ['wordle', 'framed', 'nonsense', 'wordle'] });
  assert.deepEqual(view.spin?.options, ['wordle', 'framed']);
  assert.ok(view.spin!.pick >= 0 && view.spin!.pick < 2);
  assert.equal((await act(ada, { action: 'spin', kind: 'friend', options: [ada.id, 'x'] })).code, 'EMPTY_WHEEL');

  const round = (await act(bo, { action: 'round', game: 'framed' })).view.round!;
  assert.equal(round.by, bo.id);
  assert.equal((await act(ada, { action: 'round', game: 'wordle' })).code, 'ROUND_OPEN');
  assert.equal((await act(ada, { action: 'call', friend: bo.id, round: round.id })).view.round!.calls[ada.id], bo.id);
  assert.deepEqual((await act(ada, { action: 'done', round: round.id })).view.round!.done, {}, 'not before it starts');
  assert.equal((await act(ada, { action: 'end', round: round.id })).view.round!.over, true);
});

test('only friends with their key get in, and only the first one removes people', async () => {
  const ada = await open('10.1.0.3');
  const bo = await join(ada.code, 'Bo');
  assert.equal((await call('POST', `/${ada.code}/join`, { body: { playerName: ' bo ' } })).code, 'NAME_TAKEN');
  assert.equal((await call('POST', `/${ada.code}/join`, { body: { playerName: '\u200B' } })).code, 'INVALID_NAME');
  for (const seat of [{ ...bo, key: ada.key }, { ...bo, key: '' }, { ...bo, id: 'x' }]) {
    assert.equal((await act(seat, { action: 'play', game: 'wordle' })).status, 401);
    assert.equal((await listen(seat)).status, 401);
  }
  assert.equal((await call('GET', `/${ada.code}/tiers`)).status, 401);
  assert.equal((await act(bo, { action: 'remove', friend: ada.id })).code, 'NOT_HOST');
  assert.equal((await act(bo, { action: 'play', game: '__proto__' })).code, 'UNKNOWN_GAME');
  const line = await listen(bo);
  await act(ada, { action: 'remove', friend: bo.id });
  await line.until((m) => m.type === 'gone');
  assert.equal((await act(bo, { action: 'play', game: 'wordle' })).status, 401);
  assert.deepEqual((await act(ada, { action: 'leave' })) as unknown as object, { status: 200, ok: true, left: true });
  assert.equal((await call('GET', `/${ada.code}`)).status, 404, 'an empty hangout is gone');
});

test('tier lists are shared with the room', async () => {
  const ada = await open('10.1.0.4');
  const bo = await join(ada.code, 'Bo');
  await act(ada, { action: 'tiers', tiers: DEFAULT_TIERS });
  const { view } = await act(bo, { action: 'tiers', tiers: moveGame(DEFAULT_TIERS, 'wordle', 'D', 0) });
  assert.equal(view.shared.argument?.game, 'wordle');
  assert.equal((await call('GET', `/${ada.code}/tiers`, { seat: bo })).lists?.length, 2);
});

test('guessing codes is limited, and a link has its own preview', async () => {
  const ada = await open('10.1.0.5');
  const page = await fetch(`${BASE}/h/${ada.code}`).then((r) => r.text());
  assert.match(page, /og:title"\s+content="Join Friday call on Huhdle"/);
  let last = 0;
  for (let i = 0; i < 22; i++) last = (await call('GET', `/${ada.code.slice(0, 4)}${'ABCDEFGHJKMNPQRSTUVWXYZ'[i]}2`, { from: '10.9.9.9' })).status;
  assert.equal(last, 429);
  assert.equal((await call('GET', `/${ada.code}`, { from: '10.9.9.9' })).status, 429);
  assert.equal((await call('GET', `/${ada.code}`)).status, 200, 'for everybody else it goes on');
});

/** Just enough of Firestore: documents, one transaction at a time. */
function fakeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  let writes = 0;
  const snap = (id: string) => ({ exists: docs.has(id), get: (field: string) => docs.get(id)?.[field] });
  const db = {
    collection: () => ({
      doc: (id: string) => ({
        id,
        get: async () => snap(id),
        create: async (data: Record<string, unknown>) => {
          if (docs.has(id)) throw Object.assign(new Error('exists'), { code: 6 });
          docs.set(id, data);
        },
      }),
    }),
    runTransaction: async <T>(run: (tx: object) => Promise<T>) =>
      run({
        get: async (ref: { id: string }) => snap(ref.id),
        set: (ref: { id: string }, data: Record<string, unknown>) => {
          writes++;
          docs.set(ref.id, data);
        },
        delete: (ref: { id: string }) => docs.delete(ref.id),
      }),
  };
  return { db: db as unknown as Firestore, docs, writes: () => writes };
}
const friend = (id: string) => ({ id, name: id, keyHash: '', tiers: null });
const room = () => newHangout('ABCDEF', 'x', friend('ada'), 1);

test('two servers during an update do not lose each other\u2019s changes', async () => {
  const { db, writes } = fakeDb();
  const old = new HangoutStore(db);
  const young = new HangoutStore(db);
  assert.equal(await old.create(room()), true);
  assert.equal(await young.create(room()), false, 'the code is taken');
  await young.load('ABCDEF');
  old.change('ABCDEF', addFriend(friend('bo')), 2);
  old.change('ABCDEF', markPlayed('bo', 'wordle', '2027-01-01', { at: 2 }), 2);
  young.change('ABCDEF', markPlayed('ada', 'wordle', '2027-01-01', { at: 3 }), 3);
  await Promise.all([young.flush(), old.flush()]);
  assert.equal(writes(), 2, 'changes that come together are one write');
  const seen = await new HangoutStore(db).load('ABCDEF');
  assert.deepEqual(Object.keys(seen!.days['2027-01-01'].played.wordle!).sort(), ['ada', 'bo']);
  assert.deepEqual(Object.keys((await young.load('ABCDEF', true))!.days['2027-01-01'].played.wordle!).sort(), ['ada', 'bo']);
});

test('without writes left a hangout goes on in memory, and the last save still counts', async () => {
  const { db, writes } = fakeDb();
  const store = new HangoutStore(db, 1);
  await store.create(room());
  store.change('ABCDEF', markPlayed('ada', 'wordle', '2027-01-01', { at: 3 }), 3);
  assert.ok((await store.load('ABCDEF'))!.days['2027-01-01'].played.wordle);
  assert.equal(writes(), 0);
  await assert.rejects(store.create({ ...room(), code: 'BBBBBB' }));
  await store.flush();
  assert.equal(writes(), 1);
});
