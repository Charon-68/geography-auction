import crypto from 'node:crypto';
import type { Express, Request } from 'express';
import {
  crewView, daysToShow, FIRST_GAMES, GAMES, gamesOf, isCrewDayOpen, isGameOf, isOwnGame, MAX_CREWS, MAX_MEMBERS, membersHere, nextChoiceWeek, pickerOf, readShares, typedResult, weekOf, weeksToLoad,
  withNight, withoutResult, withResult, withStamp, addDays,
  type Crew, type CrewWeek, type CrewView, type GameId, type LeftCrew, type Outcome, type Result, type SavedShare, type Share,
} from '../src/engine/crew';
import { STAMPS, type StampKind } from '../src/types/multiplayer';
import { allWeeks, crewHistory } from '../src/engine/crewHistory';
import { getUtcDayKey } from '../src/engine/daily';
import { favoursOf, tasteView, withTaps, type TasteRules } from '../src/engine/taste';
import type { DurableMatchLedger, VerifiedFirebaseUser } from './firebaseAdmin';
import { cleanName } from './names';

/** No letters or digits that look alike. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const MAX_NAME = 30;
const MAX_TEXT = 10_000;
const UUID = /^[0-9a-f-]{36}$/;

/** Something the player asked for that cannot be done, in words meant for them. */
export class Refusal extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
const notFound = () => new Refusal(404, 'CREW_NOT_FOUND', 'That crew was not found. Ask a friend for a new link.');

/** A room that plays for a crew. */
export interface CrewNight {
  crewId: string;
  crewName: string;
  /** The day it was opened on, as the browser named it. */
  today: unknown;
  /** Enters a finished match, with what each player is ranked by, by uid. Only the crew's members count. */
  record: (game: string, scores: Record<string, number>) => Promise<void>;
}

interface CrewDeps {
  ledger: DurableMatchLedger;
  /** The signed-in player, null for a guest, or 'invalid' for a token that does not check out. */
  whoIs: (req: Request) => Promise<VerifiedFirebaseUser | null | 'invalid'>;
  submittedName: (raw: unknown, accountName: string) => string;
  isTooMany: (req: Request, what: string, max: number, windowMs: number, by?: number) => boolean;
}
interface Call {
  req: Request;
  user: VerifiedFirebaseUser;
  body: Record<string, unknown>;
  now: number;
}

/** The date on the player's own calendar, which can be a day away from UTC. */
const dayOf = ({ body, now }: Pick<Call, 'body' | 'now'>) => (isCrewDayOpen(body.today, now) ? body.today : getUtcDayKey(new Date(now)));
const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]).join('');
const isHere = (crew: Crew, uid: string) => membersHere(crew).some((m) => m.uid === uid);
const withoutMember = (crew: Crew, uid: string, today: string): Crew => ({ ...crew, members: crew.members.map((m) => (m.uid === uid ? { ...m, left: today } : m)) });

function crewName(raw: unknown): string {
  const name = cleanName(raw, MAX_NAME);
  if (!name) throw new Refusal(400, 'INVALID_NAME', 'Give your crew a name.');
  return name;
}

export function crewNight(ledger: DurableMatchLedger, { crewId, crewName, today }: Pick<CrewNight, 'crewId' | 'crewName' | 'today'>): CrewNight {
  return {
    crewId,
    crewName,
    today,
    record: async (game, scores) => {
      try {
        const now = Date.now();
        const crew = await ledger.updateCrew(crewId, () => null);
        if (!crew) return; // everybody has left, and the crew is gone
        const theirs = Object.fromEntries(membersHere(crew).flatMap((m) => (Object.hasOwn(scores, m.uid) ? [[m.uid, scores[m.uid]]] : [])));
        // A night belongs to the evening it began on, also when it ends after midnight.
        const week = [weekOf(dayOf({ body: { today }, now })), crew.startedWeek].sort()[1];
        await ledger.updateWeek(crewId, week, (stored) => withNight(stored, { at: now, name: game, scores: theirs }));
      } catch (err) {
        console.error('Crew could not record a game night:', err instanceof Error ? err.message : 'unknown error');
      }
    },
  };
}

/** Friends' daily games on one board. Every route answers with the player's crews as they are allowed to see them. */
export function mountCrew(app: Express, { ledger, whoIs, submittedName, isTooMany }: CrewDeps) {
  const crewsOf = (uid: string) => ledger.crewsWhere('memberUids', uid);

  const viewsFor = async (uid: string, now: number): Promise<CrewView[]> => {
    const crews = await crewsOf(uid);
    const joined = (crew: Crew) => crew.members.find((m) => m.uid === uid)!.joined;
    return Promise.all(
      [...crews]
        .sort((a, b) => joined(a).localeCompare(joined(b)) || a.name.localeCompare(b.name))
        .map(async (crew) => crewView(crew, await ledger.loadWeeks(crew.id, weeksToLoad(crew, now)), uid, now))
    );
  };

  /** Crews they have left that still list them. */
  const leftBy = async (uid: string): Promise<LeftCrew[]> => (await ledger.crewsWhere('formerUids', uid)).map(({ id, name }) => ({ id, name }));

  const route = (method: 'get' | 'post', path: string, act: (call: Call) => Promise<object | void>) =>
    app[method](`/api/crew${path}`, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const user = await whoIs(req);
        if (!user || user === 'invalid') throw new Refusal(401, 'AUTH_REQUIRED', 'Sign in to open your crew.');
        const now = Date.now();
        const answer = await act({ req, user, now, body: req.body && typeof req.body === 'object' ? req.body : {} });
        res.json({ ok: true, ...answer, crews: await viewsFor(user.uid, now), left: await leftBy(user.uid) });
      } catch (err) {
        if (err instanceof Refusal) {
          res.status(err.status).json({ ok: false, code: err.code, message: err.message });
          return;
        }
        console.error('Crew request failed:', err instanceof Error ? err.message : 'unknown error');
        res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not reach your crew right now. Try again in a moment.' });
      }
    });

  /** Changes one crew of the player's. `change` may refuse. */
  const update = async (crewId: unknown, uid: string, change: (crew: Crew) => Crew | null): Promise<Crew> => {
    const mine = (await crewsOf(uid)).find((crew) => crew.id === crewId);
    if (!mine) throw notFound();
    const updated = await ledger.updateCrew(mine.id, (crew) => {
      if (!crew || !isHere(crew, uid)) throw notFound();
      return change(crew);
    });
    return updated!;
  };

  const refuseTooMany = async (uid: string) => {
    if ((await crewsOf(uid)).length >= MAX_CREWS) throw new Refusal(409, 'TOO_MANY_CREWS', `You can be in ${MAX_CREWS} crews at a time.`);
  };

  /** Saves results into every crew of the player's that plays those games. */
  const save = async (uid: string, shares: Share[], how: Result['how'], now: number): Promise<SavedShare[]> => {
    const outcomes: Outcome[] = shares.map((share) => (isCrewDayOpen(share.dayKey, now) ? 'other' : 'closed'));
    await Promise.all(
      (await crewsOf(uid)).flatMap((crew) => {
        const wanted = shares
          .map((share, i) => ({ share, i, week: outcomes[i] === 'closed' ? '' : weekOf(share.dayKey) }))
          .filter(({ share, week }) => week >= crew.startedWeek && gamesOf(crew, week).includes(share.game));
        return [...new Set(wanted.map(({ week }) => week))].map(async (monday) => {
          let added: number[] = [];
          await ledger.updateWeek(crew.id, monday, (stored) => {
            added = []; // a transaction may run more than once
            let next = stored;
            for (const { share, i, week } of wanted) {
              const changed = week === monday && withResult(next, uid, share, how, now);
              if (!changed) continue;
              next = changed;
              added.push(i);
            }
            return added.length > 0 ? next : null;
          });
          for (const { i, week } of wanted) {
            if (week === monday && outcomes[i] !== 'saved') outcomes[i] = added.includes(i) ? 'saved' : 'already';
          }
        });
      })
    );
    return shares.map(({ game, dayKey, text }, i) => ({ game, dayKey, text, outcome: outcomes[i] }));
  };

  route('get', '', async () => {});

  route('post', '', async ({ user, body, now }) => {
    const name = crewName(body.name);
    await refuseTooMany(user.uid);
    const today = dayOf({ body, now });
    const startedWeek = weekOf(today);
    const crew: Crew = {
      id: crypto.randomUUID(),
      code: newCode(),
      name,
      ownerUid: user.uid,
      members: [{ uid: user.uid, name: submittedName(body.displayName, user.displayName), joined: today }],
      lineup: { [startedWeek]: { word: FIRST_GAMES.word, map: FIRST_GAMES.map } },
      wild: {},
      startedWeek,
    };
    await ledger.updateCrew(crew.id, () => crew);
  });

  /** Throws for an address that keeps guessing: a crew that is not there costs a read each time. */
  const find = async <T>(req: Request, read: () => Promise<T | null | undefined>): Promise<T> => {
    if (isTooMany(req, 'wrong crew', 20, 60_000, 0)) throw new Refusal(429, 'RATE_LIMIT', 'Too many wrong codes. Wait a minute, then try again.');
    const found = await read();
    if (found) return found;
    isTooMany(req, 'wrong crew', 20, 60_000);
    throw notFound();
  };

  route('post', '/join', async ({ req, user, body, now }) => {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`).test(code)) throw notFound();
    const invited = await find(req, async () => (await ledger.crewsWhere('code', code))[0]);
    if (isHere(invited, user.uid)) return;
    await refuseTooMany(user.uid);
    await ledger.updateCrew(invited.id, (crew) => {
      if (!crew || crew.code !== code || membersHere(crew).length === 0) throw notFound();
      if (isHere(crew, user.uid)) return null;
      if (membersHere(crew).length >= MAX_MEMBERS) throw new Refusal(409, 'CREW_FULL', `This crew is full. ${MAX_MEMBERS} is the most it can hold.`);
      const me = { uid: user.uid, name: submittedName(body.displayName, user.displayName), joined: dayOf({ body, now }) };
      const wasHere = crew.members.some((m) => m.uid === user.uid);
      return { ...crew, members: wasHere ? crew.members.map((m) => (m.uid === user.uid ? me : m)) : [...crew.members, me] };
    });
  });

  route('post', '/result', async ({ user, body, now }) => {
    const { game, dayKey, score, text } = body;
    let shares: Share[] = [];
    if (typeof text === 'string') shares = readShares(text.slice(0, MAX_TEXT), now);
    else if (typeof game === 'string' && Object.hasOwn(GAMES, game) && typeof dayKey === 'string' && typeof score === 'string') {
      if (isOwnGame(game as GameId)) throw new Refusal(422, 'RECORDS_ITSELF', `${GAMES[game as GameId].name} enters your score by itself when you finish it.`);
      const typed = typedResult(game as GameId, score);
      if (typed) shares = [{ game: game as GameId, dayKey, ...typed, grid: '' }];
    }
    if (shares.length === 0) throw new Refusal(422, 'UNREADABLE', 'I can\u2019t read this one yet.');
    const crews = await crewsOf(user.uid);
    if (crews.length === 0) throw new Refusal(409, 'NO_CREW', 'Start or join a crew first.');
    // The name a friend sees follows the one in the player's account. A page that does not know it yet sends none.
    const name = submittedName(body.displayName, user.displayName);
    for (const crew of crews) {
      if (typeof body.displayName === 'string' && crew.members.some((m) => m.uid === user.uid && m.name !== name)) {
        await update(crew.id, user.uid, (c) => ({ ...c, members: c.members.map((m) => (m.uid === user.uid ? { ...m, name } : m)) }));
      }
    }
    return { results: await save(user.uid, shares, typeof text === 'string' ? 'paste' : 'typed', now) };
  });

  route('post', '/undo', async ({ user, body, now }) => {
    const { game, dayKey } = body;
    let isUndone = false;
    if (typeof game === 'string' && Object.hasOwn(GAMES, game) && isCrewDayOpen(dayKey, now)) {
      for (const crew of await crewsOf(user.uid)) {
        await ledger.updateWeek(crew.id, weekOf(dayKey), (week) => {
          const without = withoutResult(week, user.uid, game as GameId, dayKey, now);
          isUndone ||= without !== null;
          return without;
        });
      }
    }
    if (!isUndone) throw new Refusal(409, 'TOO_LATE', 'This result can no longer be taken back.');
  });

  route('post', '/stamp', async ({ user, body, now }) => {
    const { crewId, game, dayKey, uid, stamp } = body;
    const crew = (await crewsOf(user.uid)).find((c) => c.id === crewId);
    if (!crew) throw notFound();
    const isStamp = stamp === null || (typeof stamp === 'string' && Object.hasOwn(STAMPS, stamp));
    const isGame = typeof game === 'string' && Object.hasOwn(GAMES, game);
    if (!isStamp || !isGame || !daysToShow(now).includes(dayKey as string) || !crew.members.some((m) => m.uid === uid)) {
      throw new Refusal(400, 'INVALID_STAMP', 'That result cannot be stamped.');
    }
    const on = { game: game as GameId, dayKey: dayKey as string, uid: uid as string, stamp: stamp as StampKind | null };
    await ledger.updateWeek(crew.id, weekOf(on.dayKey), (week) => withStamp(week, user.uid, on));
  });

  route('post', '/taste', async ({ user, body }) => {
    await update(body.crewId, user.uid, (crew) => {
      const taste = Array.isArray(body.taps) && withTaps(crew.taste, user.uid, body.taps);
      if (!taste) throw new Refusal(400, 'INVALID_TAPS', 'Those places cannot be compared.');
      return { ...crew, taste };
    });
  });

  route('post', '/settings', async ({ user, body, now }) => {
    const { crewId, name, word, map, wild, remove, newLink } = body;
    await update(crewId, user.uid, (crew) => {
      let next = crew;
      if (wild !== undefined) {
        const week = nextChoiceWeek(now);
        if (pickerOf(crew, week) !== user.uid) throw new Refusal(403, 'NOT_YOUR_TURN', 'The wildcard is somebody else\u2019s choice this week.');
        if (!isGameOf('wild', wild)) throw new Refusal(400, 'INVALID_GAME', 'That game cannot go there.');
        next = { ...next, wild: { ...next.wild, [week]: wild } };
      }
      const isOwnersChange = [name, word, map, remove, newLink].some((change) => change !== undefined);
      if (isOwnersChange && crew.ownerUid !== user.uid) throw new Refusal(403, 'NOT_ALLOWED', 'Only the owner can change that.');
      if (name !== undefined) next = { ...next, name: crewName(name) };
      if (word !== undefined || map !== undefined) {
        const week = nextChoiceWeek(now);
        const [oldWord, oldMap] = gamesOf(crew, week);
        const lineup = { word: word ?? oldWord, map: map ?? oldMap };
        if (!isGameOf('word', lineup.word) || !isGameOf('map', lineup.map)) throw new Refusal(400, 'INVALID_GAME', 'That game cannot go there.');
        next = { ...next, lineup: { ...next.lineup, [week]: { word: lineup.word, map: lineup.map } } };
      }
      if (remove !== undefined) {
        if (typeof remove !== 'string' || remove === user.uid || !isHere(crew, remove)) throw new Refusal(400, 'INVALID_MEMBER', 'That friend is not in the crew.');
        next = withoutMember(next, remove, getUtcDayKey(new Date(now)));
      }
      // Whoever was removed still has the old link.
      return newLink === true || remove !== undefined ? { ...next, code: newCode() } : next;
    });
  });

  route('post', '/history', async ({ user, body, now }) => {
    const crew = (await crewsOf(user.uid)).find((c) => c.id === body.crewId);
    if (!crew) throw notFound();
    // shortcut: reads every week since the crew began, about 50 a year; store a summary per season when crews are years old
    const weeks = await ledger.loadWeeks(crew.id, allWeeks(crew, now));
    return { history: crewHistory(crew, weeks, user.uid, dayOf({ body, now }), now) };
  });

  /** A crew that somebody left or was removed from, for as long as it still has their results. */
  const formerCrew = (req: Request, uid: string, crewId: unknown): Promise<Crew> =>
    find(req, async () => {
      const crew = typeof crewId === 'string' && UUID.test(crewId) ? await ledger.updateCrew(crewId, () => null) : null;
      return crew?.members.some((m) => m.uid === uid) ? crew : null;
    });

  route('post', '/leave', async ({ req, user, body, now }) => {
    const { crewId, eraseMine } = body;
    const isMember = (await crewsOf(user.uid)).some((crew) => crew.id === crewId);
    const erase = (crew: Crew): Crew => ({ ...crew, members: crew.members.filter((m) => m.uid !== user.uid), ...(crew.taste && { taste: withTaps(crew.taste, user.uid, null)! }) });
    if (eraseMine === true) {
      const crew = isMember ? await update(crewId, user.uid, () => null) : await formerCrew(req, user.uid, crewId);
      // Results first: if this stops halfway, the player is still on the list and can try again.
      const weeks: string[] = [];
      for (let week = crew.startedWeek; week <= nextChoiceWeek(now); week = addDays(week, 7)) weeks.push(week);
      await Promise.all(weeks.map((week) => ledger.updateWeek(crew.id, week, (stored) => withoutPlayer(stored, user.uid))));
      if (!isMember) {
        await ledger.updateCrew(crew.id, (stored) => stored && erase(stored));
        return;
      }
    }
    const left = await update(crewId, user.uid, (crew) => {
      const rest: Crew = eraseMine === true ? erase(crew) : withoutMember(crew, user.uid, getUtcDayKey(new Date(now)));
      return { ...rest, ownerUid: crew.ownerUid === user.uid ? (membersHere(rest)[0]?.uid ?? '') : crew.ownerUid };
    });
    if (membersHere(left).length === 0) await ledger.deleteCrew(left.id);
  });

  return {
    /** For a new room. Refuses anyone who is not in that crew. */
    async openNight(uid: string | undefined, request: unknown, settings: unknown): Promise<{ night: CrewNight; taste?: TasteRules }> {
      if (!uid) throw new Refusal(401, 'AUTH_REQUIRED', 'Sign in to start a game night.');
      const { crewId, today } = (request ?? {}) as Record<string, unknown>;
      const crew = (await crewsOf(uid)).find((c) => c.id === crewId);
      if (!crew) throw notFound();
      const { factors } = tasteView(crew.taste, uid);
      const { commission } = (settings ?? {}) as Record<string, unknown>;
      if (commission === 'crew' && factors.length === 0) throw new Refusal(409, 'NO_TASTE_YET', 'Your crew needs a few more taps first.');
      return { night: crewNight(ledger, { crewId: crew.id, crewName: crew.name, today }), taste: factors.length > 0 ? { factors, favours: favoursOf(crew.taste!) } : undefined };
    },

    /** Enters a daily of our own that this server has just scored. A failure here must not touch the daily itself. */
    async recordOwn(uid: string, share: Omit<Share, 'grid'>): Promise<void> {
      try {
        await save(uid, [{ ...share, grid: '' }], 'auto', Date.now());
      } catch (err) {
        console.error('Crew could not record a daily:', err instanceof Error ? err.message : 'unknown error');
      }
    },
  };
}

/** A week without any trace of one player, or null if there is none. */
function withoutPlayer(week: CrewWeek, uid: string): CrewWeek | null {
  const drop = <T>(byUid: Record<string, T>) => Object.fromEntries(Object.entries(byUid).filter(([key]) => key !== uid));
  const unstamped = (all: Record<string, Result>) =>
    Object.fromEntries(Object.entries(all).map(([key, result]) => [key, result.stamps ? { ...result, stamps: drop(result.stamps) } : result]));
  const results = Object.fromEntries(
    Object.entries(week.results).map(([day, games]) => [day, Object.fromEntries(Object.entries(games).map(([game, all]) => [game, unstamped(drop(all))]))])
  );
  const nights = week.nights.map((night) => ({ ...night, scores: drop(night.scores) }));
  return JSON.stringify({ results, nights }) === JSON.stringify({ results: week.results, nights: week.nights }) ? null : { results, nights };
}
