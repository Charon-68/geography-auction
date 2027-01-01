import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  addFriend, callWinner, dayFor, endRound, finishRound, hangoutView, isRoundOpen, markPlayed, MAX_FRIEND_NAME, MAX_FRIENDS, MAX_ROOM_NAME, MAX_WHEEL, newHangout, REACTIONS, readPaste, readResult, removeFriend,
  renameRoom, setTiers, startRound, wantGame,
  type Change, type Hangout, type HangoutMessage, type HangoutPeek, type HangoutView, type Reaction, type Spin,
} from '../src/engine/hangout';
import { isListed, listedGame, parseTiers, type ListedId } from '../src/engine/tierList';
import { Refusal } from './crew';
import type { HangoutStore } from './hangoutStore';
import { cleanName } from './names';

/** No letters or digits that look alike. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = /^[A-HJKMNP-Z2-9]{6}$/;
const MAX_LINES_EACH = 4;
const MAX_TEXT = 6000;
/** After a start another server may still be writing, so lines read the room again. */
const YOUNG_MS = 3 * 60_000;
const EMPTY_MS = 10 * 60_000;

const random = (length: number) => Array.from({ length }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
const hash = (key: string) => crypto.createHash('sha256').update(key).digest('hex');
const notFound = () => new Refusal(404, 'HANGOUT_NOT_FOUND', 'That hangout was not found. Ask a friend for the link again.');
const notIn = () => new Refusal(401, 'NOT_IN_HANGOUT', 'You are not in this hangout any more. Join it again.');

interface Line {
  friendId: string;
  res: Response;
}
/** What only matters while people are there. */
interface Live {
  lines: Set<Line>;
  spin: Spin | null;
  rev: number;
  emptySince: number;
}

interface HangoutDeps {
  store: HangoutStore;
  isTooMany: (req: Request, what: string, max: number, windowMs: number, by?: number) => boolean;
  onCount: (step: 'start' | 'finish') => void;
}

export function mountHangouts(app: Express, { store, isTooMany, onCount }: HangoutDeps) {
  const lives = new Map<string, Live>();
  const startedAt = Date.now();

  const liveOf = (code: string): Live => {
    let live = lives.get(code);
    if (!live) lives.set(code, (live = { lines: new Set(), spin: null, rev: Date.now(), emptySince: Date.now() })); // later than any number of a server before this one
    return live;
  };
  const here = (live: Live) => new Set([...live.lines].map((line) => line.friendId));
  const viewOf = (room: Hangout): HangoutView => {
    const live = liveOf(room.code);
    return hangoutView(room, { here: here(live), spin: live.spin, rev: live.rev }, Date.now());
  };
  const send = ({ res }: Line, message: HangoutMessage) => {
    try {
      res.write(`data: ${JSON.stringify(message)}\n\n`);
    } catch {
      // the line is closing
    }
  };
  const tellAll = (code: string, message: HangoutMessage) => {
    for (const line of lives.get(code)?.lines ?? []) send(line, message);
  };
  const broadcast = (room: Hangout): HangoutView => {
    liveOf(room.code).rev++;
    const view = viewOf(room);
    tellAll(room.code, { type: 'room', view });
    return view;
  };
  const hangUp = (code: string, friendId: string, reason: string) => {
    const lines = lives.get(code)?.lines ?? new Set<Line>();
    for (const line of [...lines]) {
      if (line.friendId !== friendId) continue;
      send(line, { type: 'gone', reason });
      lines.delete(line);
      line.res.end();
    }
  };

  /** The room behind a code somebody typed or followed. Guessing codes is limited, or it uses up the free reads. */
  const find = async (req: Request, isFresh = false): Promise<Hangout> => {
    const code = String(req.params.code ?? '').toUpperCase();
    if (!CODE.test(code)) throw notFound();
    if (isTooMany(req, 'wrong hangout', 20, 60_000, 0)) throw new Refusal(429, 'RATE_LIMIT', 'Too many wrong codes. Wait a minute.');
    const room = await store.load(code, isFresh);
    if (!room || room.friends.length === 0) {
      isTooMany(req, 'wrong hangout', 20, 60_000);
      throw notFound();
    }
    return room;
  };
  /** The friend whose key came along, or null. */
  const whoIn = (req: Request, room: Hangout): string | null => {
    const [id, key] = String(req.headers['x-hangout-key'] ?? '').split('.');
    const friend = room.friends.find((f) => f.id === id);
    return friend && key && crypto.timingSafeEqual(Buffer.from(friend.keyHash, 'hex'), Buffer.from(hash(key), 'hex')) ? friend.id : null;
  };

  const route = (handler: (req: Request, res: Response) => Promise<object | void>) => async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const answer = await handler(req, res);
      if (answer) res.json({ ok: true, ...answer });
    } catch (err) {
      if (err instanceof Refusal) {
        res.status(err.status).json({ ok: false, code: err.code, message: err.message });
        return;
      }
      console.error('Hangout request failed:', err instanceof Error ? err.message : err);
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'That did not get through. Try again in a moment.' });
    }
  };
  const bodyOf = (req: Request) => (typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
  const textOf = (raw: unknown) => (typeof raw === 'string' ? raw.slice(0, MAX_TEXT) : '');

  const newFriend = (body: Record<string, unknown>, taken: string[]) => {
    const name = cleanName(body.playerName, MAX_FRIEND_NAME);
    if (!name) throw new Refusal(400, 'INVALID_NAME', 'Type your name first.');
    if (taken.some((other) => other.toLowerCase() === name.toLowerCase())) throw new Refusal(409, 'NAME_TAKEN', `Somebody here is already called ${name}. Add a letter.`);
    const id = random(8);
    const key = crypto.randomBytes(24).toString('base64url');
    return { friend: { id, name, keyHash: hash(key), tiers: body.tiers ? parseTiers(body.tiers) : null }, seat: { id, key } };
  };

  app.post('/api/hangouts', route(async (req) => {
    if (isTooMany(req, 'new hangout', 6, 60_000)) throw new Refusal(429, 'RATE_LIMIT', 'That is a lot of hangouts. Wait a minute.');
    const body = bodyOf(req);
    const { friend, seat } = newFriend(body, []);
    const name = cleanName(body.name, MAX_ROOM_NAME) || `${friend.name}\u2019s hangout`.slice(0, MAX_ROOM_NAME);
    for (let i = 0; i < 5; i++) {
      const room = newHangout(random(6), name, friend, Date.now());
      if (!(await store.create(room))) continue;
      onCount('start');
      return { seat: { code: room.code, ...seat }, view: viewOf(room) };
    }
    throw new Error('No free code');
  }));

  app.post('/api/hangouts/:code/join', route(async (req) => {
    const room = await find(req, true);
    if (isTooMany(req, 'join hangout', 20, 60_000)) throw new Refusal(429, 'RATE_LIMIT', 'Too many tries. Wait a minute.');
    if (room.friends.length >= MAX_FRIENDS) throw new Refusal(409, 'HANGOUT_FULL', `This hangout is full: it has ${MAX_FRIENDS} places.`);
    const { friend, seat } = newFriend(bodyOf(req), room.friends.map((f) => f.name));
    const next = store.change(room.code, addFriend(friend), Date.now());
    if (!next) throw notFound();
    await store.write(room.code); // their key must not get lost
    return { seat: { code: room.code, ...seat }, view: broadcast(next) };
  }));

  app.get('/api/hangouts/:code', route(async (req) => {
    const room = await find(req);
    return whoIn(req, room) ? { view: viewOf(room) } : { peek: peekOf(room) };
  }));

  /** Everybody's tier lists, for comparing them. */
  app.get('/api/hangouts/:code/tiers', route(async (req) => {
    const room = await find(req);
    if (!whoIn(req, room)) throw notIn();
    return { lists: room.friends.flatMap(({ id, tiers }) => (tiers ? [{ id, tiers }] : [])) };
  }));

  app.get('/api/hangouts/:code/stream', route(async (req, res) => {
    const room = await find(req, Date.now() - startedAt < YOUNG_MS);
    const friendId = whoIn(req, room);
    if (!friendId) throw notIn();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const live = liveOf(room.code);
    const mine = [...live.lines].filter((line) => line.friendId === friendId);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_LINES_EACH + 1))) {
      live.lines.delete(old);
      old.res.end();
    }
    const line: Line = { friendId, res };
    live.lines.add(line);
    const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
    res.on('close', () => {
      clearInterval(ping);
      if (!live.lines.delete(line)) return; // we ended it ourselves
      if (live.lines.size === 0) live.emptySince = Date.now();
      void store.load(room.code).then((now) => now && live.lines.size > 0 && broadcast(now), () => {});
    });
    const now = (await store.load(room.code)) ?? room;
    if (mine.length > 0) send(line, { type: 'room', view: viewOf(now) });
    else broadcast(now);
  }));

  app.post('/api/hangouts/:code/do', route(async (req) => {
    const room = await find(req);
    const me = whoIn(req, room);
    if (!me) throw notIn();
    const body = bodyOf(req);
    const now = Date.now();
    const live = liveOf(room.code);
    const dayKey = dayFor(body.dayKey, now);
    const game = (): ListedId => {
      if (!isListed(body.game)) throw new Refusal(400, 'UNKNOWN_GAME', 'That game is not on the list. Reload the page.');
      return body.game;
    };
    const make = (...changes: Change[]) => {
      let changed = false;
      for (const change of changes) changed = store.change(room.code, change, now) !== null || changed;
      return changed;
    };
    const needsHost = () => {
      if (room.friends[0].id !== me) throw new Refusal(403, 'NOT_HOST', 'Only the friend who has been here longest can do that.');
    };
    let note: string | undefined;
    let changed = false;

    switch (body.action) {
      case 'play':
        changed = make(markPlayed(me, game(), dayKey, body.on === false ? null : { at: now }));
        break;
      case 'result': {
        const result = readResult(game(), textOf(body.text), now);
        if (!result) throw new Refusal(400, 'UNREADABLE', 'I can\u2019t read that. Type it like 4/6, X/6 or 1200.');
        changed = make(markPlayed(me, game(), dayKey, { at: now, ...result }));
        break;
      }
      case 'paste': {
        const found = readPaste(textOf(body.text), dayKey, now);
        if (found.length === 0) throw new Refusal(400, 'UNREADABLE', 'I can\u2019t read that one. Open the game below and type your result.');
        changed = make(...found.map(({ game: id, dayKey: day, text, value }) => markPlayed(me, id, day, { at: now, text, value })));
        note = `${found.map((f) => `${listedGame(f.game).name} ${f.text}`).join(', ')} is in.`;
        break;
      }
      case 'want':
        changed = make(wantGame(me, game(), dayKey, body.on !== false));
        break;
      case 'round': {
        if (isRoundOpen(room.round, now)) throw new Refusal(409, 'ROUND_OPEN', `${listedGame(room.round.game).name} is still running. End it first.`);
        changed = make(startRound({ id: random(8), game: game(), by: me, dayKey }, now));
        live.spin = null;
        break;
      }
      case 'done':
        changed = make(finishRound(me, String(body.round), [...here(live)], now));
        break;
      case 'call':
        changed = make(callWinner(me, String(body.friend), String(body.round), now));
        if (!changed) throw new Refusal(409, 'CALLS_CLOSED', 'Too late to call this one.');
        break;
      case 'end':
        changed = make(endRound(String(body.round)));
        break;
      case 'spin': {
        const isGame = body.kind !== 'friend';
        const asked = Array.isArray(body.options) ? body.options : [];
        const options = [...new Set(isGame ? asked.filter(isListed) : room.friends.map((f) => f.id).filter((id) => asked.includes(id)))].slice(0, MAX_WHEEL);
        if (options.length < 2) throw new Refusal(400, 'EMPTY_WHEEL', 'The wheel needs at least two.');
        live.spin = { id: random(8), kind: isGame ? 'game' : 'friend', by: me, options, pick: crypto.randomInt(options.length), at: now };
        changed = true;
        break;
      }
      case 'react': {
        if (!REACTIONS.includes(body.reaction as Reaction)) throw new Refusal(400, 'UNKNOWN_REACTION', 'Choose one of the reactions.');
        if (!isTooMany(req, 'react', 40, 10_000)) tellAll(room.code, { type: 'reaction', from: me, reaction: body.reaction as Reaction });
        return {};
      }
      case 'tiers':
        changed = make(setTiers(me, parseTiers(body.tiers)));
        break;
      case 'rename': {
        needsHost();
        const name = cleanName(body.name, MAX_ROOM_NAME);
        if (!name) throw new Refusal(400, 'INVALID_NAME', 'Give the hangout a name.');
        changed = make(renameRoom(name));
        break;
      }
      case 'remove': {
        needsHost();
        const id = String(body.friend);
        if (id === me) throw new Refusal(400, 'NOT_YOURSELF', 'To go yourself, leave the hangout.');
        changed = make(removeFriend(id));
        hangUp(room.code, id, 'You were removed from this hangout.');
        break;
      }
      case 'leave': {
        make(removeFriend(me));
        hangUp(room.code, me, 'You left the hangout.');
        await store.write(room.code);
        const left = await store.load(room.code);
        if (left && left.friends.length > 0) broadcast(left);
        else await store.close(room.code);
        return { left: true };
      }
      default:
        throw new Refusal(400, 'UNKNOWN_ACTION', 'This page is out of date. Reload it.');
    }
    const next = (await store.load(room.code)) ?? room;
    return { view: changed ? broadcast(next) : viewOf(next), note };
  }));

  return {
    /** For the picture of a link in a chat. Null if there is no such room. */
    describe: async (req: Request): Promise<{ title: string; description: string } | null> => {
      const { name, friends } = peekOf(await find(req));
      return {
        title: `Join ${name} on Huhdle`,
        description: `${friends.length === 1 ? `${friends[0]} is` : `${friends.length} friends are`} playing today\u2019s games together. See who has played what, race each other and fill the bingo card.`,
      };
    },
    sweep: () => {
      for (const [code, live] of lives) {
        if (live.lines.size > 0 || Date.now() - live.emptySince < EMPTY_MS) continue;
        lives.delete(code);
        void store.close(code).catch(() => {});
      }
    },
    /** Lets every browser look for the next server at once. */
    stop: async () => {
      await store.flush().catch(() => {});
      for (const live of lives.values()) for (const { res } of live.lines) res.end();
    },
  };
}

const peekOf = (room: Hangout): HangoutPeek => ({ name: room.name, friends: room.friends.map((f) => f.name), isFull: room.friends.length >= MAX_FRIENDS });
