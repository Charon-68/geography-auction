import { addDays, isCrewDayOpen, points, readShares, typedResult } from './crew';
import { createSeededRng, seededShuffle } from './daily';
import { DEFAULT_TIERS, isCrewGame, isFewerBetter, LISTED_IDS, listedGame, shareTiers, type ListedId, type SharedTiers, type Tiers } from './tierList';

/*
 * Hangout: a room that friends keep for their calls. Everybody marks what they have played today, and the room turns
 * that into a table, a bingo card and rounds played at the same time. All of it is pure: the server holds the rooms, and
 * the browser works out today's numbers from the same functions. A day is a date on the player's own calendar.
 */

export const MAX_FRIENDS = 12;
export const MAX_ROOM_NAME = 30;
export const MAX_FRIEND_NAME = 20;
/** Days whose marks are kept one by one. Older ones are added up in `past`. */
const DAYS_KEPT = 8;
const MAX_TOGETHER = 400;
/** Between "Start" and "Go", so that everybody can get the game's page ready. */
export const COUNTDOWN_MS = 6000;
/** A call on who wins counts only if it came early. */
export const CALLS_CLOSE_MS = 20_000;
/** A round nobody ended is over after this. */
const ROUND_MAX_MS = 60 * 60_000;

export interface Mark {
  at: number;
  /** As friends see it, like "4/6". Without one they only know that it was played. */
  text?: string;
  /** Higher is better, null is a lost puzzle. */
  value?: number | null;
}
export interface Day {
  played: Partial<Record<ListedId, Record<string, Mark>>>;
  /** Who would like to play what. */
  wants: Partial<Record<ListedId, string[]>>;
  /** Points from rounds: one for each winner called. */
  bonus: Record<string, number>;
}
export interface Friend {
  id: string;
  name: string;
  /** Of the key that only this friend's browser has. */
  keyHash: string;
  /** Place in the list of colours, for as long as they stay. */
  color: number;
  tiers: Tiers | null;
}
export interface Round {
  id: string;
  game: ListedId;
  by: string;
  startsAt: number;
  dayKey: string;
  /** When each one was done. */
  done: Record<string, number>;
  /** Who each one thinks will be first. */
  calls: Record<string, string>;
  over: boolean;
}
export interface Totals {
  played: number;
  points: number;
  crowns: number;
}
export interface Hangout {
  code: string;
  name: string;
  /** The one who has been there longest runs the room. */
  friends: Friend[];
  days: Record<string, Day>;
  /** What the days before `days` came to, for each friend. */
  past: Record<string, Totals>;
  /** Days on which at least two friends played, oldest first. */
  together: string[];
  round: Round | null;
  lastAt: number;
}

export const newHangout = (code: string, name: string, friend: Omit<Friend, 'color'>, now: number): Hangout => ({
  code, name, friends: [{ ...friend, color: 0 }], days: {}, past: {}, together: [], round: null, lastAt: now,
});

const NO_DAY: Day = { played: {}, wants: {}, bonus: {} };
export const dayIn = (days: Record<string, Day>, dayKey: string): Day => days[dayKey] ?? NO_DAY;
/** The day a friend means: the date on their own calendar, if it can be true. */
export const dayFor = (raw: unknown, now: number): string => (isCrewDayOpen(raw, now) ? raw : new Date(now).toISOString().slice(0, 10));

// ---- Changes. Each answers null when there is nothing to do. ----

export type Change = (room: Hangout) => Hangout | null;

/** Takes another look at the day that changed, and adds up what is too old to keep. */
function withDay(room: Hangout, dayKey: string, day: Day): Hangout {
  const days = { ...room.days, [dayKey]: day };
  const newest = Object.keys(days).sort().at(-1)!;
  const past = { ...room.past };
  const oldest = addDays(newest, 1 - DAYS_KEPT);
  for (const key of Object.keys(days)) {
    if (key >= oldest) continue;
    for (const [id, sum] of Object.entries(totalsOf([days[key]]))) past[id] = add(past[id], sum);
    delete days[key];
  }
  const isShared = new Set(Object.values(day.played).flatMap((marks) => Object.keys(marks))).size >= 2;
  const together = isShared === room.together.includes(dayKey) ? room.together
    : isShared ? [...room.together, dayKey].sort().slice(-MAX_TOGETHER) : room.together.filter((key) => key !== dayKey);
  return { ...room, days, past, together };
}

/** Marks a game as played, with a result if there is one, or as not played yet. */
export const markPlayed = (id: string, game: ListedId, dayKey: string, mark: Mark | null): Change => (room) => {
  if (!room.friends.some((f) => f.id === id)) return null;
  const day = dayIn(room.days, dayKey);
  const marks = { ...day.played[game] };
  const old = marks[id];
  if (mark ? old && mark.text === undefined : !old) return null; // a plain "played" takes no result away
  if (mark) marks[id] = { ...mark, at: old?.at ?? mark.at };
  else delete marks[id];
  const played = { ...day.played, [game]: marks };
  if (Object.keys(marks).length === 0) delete played[game];
  return withDay(room, dayKey, { ...withoutWant(day, id, mark ? game : null), played });
};

function withoutWant(day: Day, id: string, game: ListedId | null): Day {
  if (!game || !day.wants[game]?.includes(id)) return day;
  const wants = { ...day.wants, [game]: day.wants[game].filter((other) => other !== id) };
  if (wants[game]!.length === 0) delete wants[game];
  return { ...day, wants };
}

export const wantGame = (id: string, game: ListedId, dayKey: string, isWanted: boolean): Change => (room) => {
  const day = dayIn(room.days, dayKey);
  const has = day.wants[game]?.includes(id) ?? false;
  if (has === isWanted) return null;
  return withDay(room, dayKey, isWanted ? { ...day, wants: { ...day.wants, [game]: [...(day.wants[game] ?? []), id] } } : withoutWant(day, id, game));
};

export const isRoundOpen = (round: Round | null, now: number): round is Round => round !== null && !round.over && now < round.startsAt + ROUND_MAX_MS;

export const startRound = (round: Pick<Round, 'id' | 'game' | 'by' | 'dayKey'>, now: number): Change => (room) =>
  isRoundOpen(room.round, now) ? null : { ...room, round: { ...round, startsAt: now + COUNTDOWN_MS, done: {}, calls: {}, over: false } };

export const callWinner = (id: string, winner: string, roundId: string, now: number): Change => (room) => {
  const { round } = room;
  if (!isRoundOpen(round, now) || round.id !== roundId || now > round.startsAt + CALLS_CLOSE_MS || Object.keys(round.done).length > 0) return null;
  if (!room.friends.some((f) => f.id === winner) || round.calls[id] === winner) return null;
  return { ...room, round: { ...round, calls: { ...round.calls, [id]: winner } } };
};

/** One friend is done: the game counts as played, and the round ends once nobody in `waitingFor` is left. */
export const finishRound = (id: string, roundId: string, waitingFor: string[], now: number): Change => (room) => {
  const { round } = room;
  if (!isRoundOpen(round, now) || round.id !== roundId || round.done[id] || now < round.startsAt || !room.friends.some((f) => f.id === id)) return null;
  const done = { ...round.done, [id]: now };
  const next = markPlayed(id, round.game, round.dayKey, { at: now })(room) ?? room;
  const over = waitingFor.every((other) => done[other]);
  return settle({ ...next, round: { ...round, done } }, over);
};

export const endRound = (roundId: string): Change => (room) => (room.round?.id === roundId && !room.round.over ? settle(room, true) : null);

/** Who was done first, if anybody is. */
export const firstOf = (round: Round): string | undefined => Object.entries(round.done).sort((a, b) => a[1] - b[1])[0]?.[0];
/** Calls are for a race, so they only count when somebody else took part. */
export const calledIt = (round: Round): string[] => {
  const first = firstOf(round);
  return Object.keys(round.done).length < 2 ? [] : Object.keys(round.calls).filter((id) => round.calls[id] === first);
};

function settle(room: Hangout, over: boolean): Hangout {
  if (!over || !room.round) return room;
  const round = { ...room.round, over: true };
  const right = calledIt(round);
  if (right.length === 0) return { ...room, round };
  const day = dayIn(room.days, round.dayKey);
  const bonus = { ...day.bonus };
  for (const id of right) bonus[id] = (bonus[id] ?? 0) + 1;
  return { ...withDay(room, round.dayKey, { ...day, bonus }), round };
}

export const addFriend = (friend: Omit<Friend, 'color'>): Change => (room) => {
  if (room.friends.length >= MAX_FRIENDS || room.friends.some((f) => f.id === friend.id)) return null;
  const color = Array.from({ length: MAX_FRIENDS }, (_, i) => i).find((i) => !room.friends.some((f) => f.color === i))!;
  return { ...room, friends: [...room.friends, { ...friend, color }] };
};

const without = <T>(record: Record<string, T>, id: string) => Object.fromEntries(Object.entries(record).filter(([key]) => key !== id)) as Record<string, T>;

/** Takes a friend out with everything they left in the room. */
export const removeFriend = (id: string): Change => (room) => {
  if (!room.friends.some((f) => f.id === id)) return null;
  const days = Object.fromEntries(Object.entries(room.days).map(([dayKey, day]) => [dayKey, {
    played: Object.fromEntries(Object.entries(day.played).map(([game, marks]) => [game, without(marks, id)] as const).filter(([, marks]) => Object.keys(marks).length > 0)),
    wants: Object.fromEntries(Object.entries(day.wants).map(([game, ids]) => [game, ids.filter((other) => other !== id)] as const).filter(([, ids]) => ids.length > 0)),
    bonus: without(day.bonus, id),
  } satisfies Day]));
  const round = room.round && { ...room.round, done: without(room.round.done, id), calls: Object.fromEntries(Object.entries(room.round.calls).filter((call) => !call.includes(id))) };
  return { ...room, friends: room.friends.filter((f) => f.id !== id), days, past: without(room.past, id), round };
};

export const renameRoom = (name: string): Change => (room) => (room.name === name ? null : { ...room, name });
export const setTiers = (id: string, tiers: Tiers): Change => (room) =>
  room.friends.some((f) => f.id === id) ? { ...room, friends: room.friends.map((f) => (f.id === id ? { ...f, tiers } : f)) } : null;

// ---- Results ----

const LOOSE = /(?:^|[^\d/])(\d{1,4}|x)\s*\/\s*(\d{1,4})(?![\d/])/i;
/** Reads "4/6", "X/6" or a plain number, for the games whose share texts we do not know one by one. */
function looseResult(game: ListedId, raw: string): Pick<Mark, 'text' | 'value'> | null {
  const text = raw.trim();
  const [, got, of] = LOOSE.exec(text) ?? [];
  const plain = /^(?:x|\d{1,7})$/i.test(text) ? text : undefined;
  const typed = (got ?? plain)?.toUpperCase();
  if (!typed) return null;
  const n = typed === 'X' ? null : Number(typed);
  return { text: of ? `${typed}/${of}` : (n === null ? 'Failed' : String(n)), value: n === null ? null : isFewerBetter(game) ? -n : n };
}

/** A result for one game, typed or pasted. */
export function readResult(game: ListedId, raw: string, now: number): Pick<Mark, 'text' | 'value'> | null {
  if (!isCrewGame(game)) return looseResult(game, raw);
  const found = readShares(raw, now).find((share) => share.game === game) ?? typedResult(game, raw);
  return found && { text: found.text, value: found.value };
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EXTRA_NAMES = LISTED_IDS.filter((id) => !isCrewGame(id) && !listedGame(id).isOwn)
  .map((id) => ({ id, name: new RegExp(`^\\W*${escaped(listedGame(id).name).replace(/ /g, ' ?')}\\b`, 'i') }));

export interface Found extends Pick<Mark, 'text' | 'value'> {
  game: ListedId;
  dayKey: string;
}
/** Every result in a pasted text that belongs to today or yesterday. */
export function readPaste(raw: string, today: string, now: number): Found[] {
  const known: Found[] = readShares(raw, now).map(({ game, dayKey, text, value }) => ({ game, dayKey, text, value }));
  if (known.length > 0) return known.filter((f) => isCrewDayOpen(f.dayKey, now) && f.dayKey >= addDays(today, -1));
  const extra = EXTRA_NAMES.find(({ name }) => name.test(raw.trim()));
  const result = extra && looseResult(extra.id, raw);
  return result ? [{ game: extra.id, dayKey: today, ...result }] : [];
}

// ---- Tables ----

const add = (a: Totals = { played: 0, points: 0, crowns: 0 }, b: Totals): Totals => ({ played: a.played + b.played, points: a.points + b.points, crowns: a.crowns + b.crowns });

/** The best result of a game, once at least two friends have one. A tie crowns everybody in it, a lost puzzle nobody. */
export function crownsOf(marks: Record<string, Mark> = {}): string[] {
  const results = Object.entries(marks).filter(([, m]) => m.value !== undefined);
  const best = Math.max(...results.map(([, m]) => m.value ?? -Infinity));
  return results.length < 2 || best === -Infinity ? [] : results.filter(([, m]) => m.value === best).map(([id]) => id);
}

/** A point for playing, and with a result one for every friend beaten and half for a tie, as in Crew. */
export function totalsOf(days: Day[]): Record<string, Totals> {
  const all: Record<string, Totals> = {};
  for (const day of days) {
    for (const marks of Object.values(day.played)) {
      const scores = points(Object.fromEntries(Object.entries(marks).flatMap(([id, m]) => (m.value === undefined ? [] : [[id, m.value]]))));
      const crowns = crownsOf(marks);
      for (const id of Object.keys(marks)) all[id] = add(all[id], { played: 1, points: scores[id] ?? 1, crowns: crowns.includes(id) ? 1 : 0 });
    }
    for (const [id, bonus] of Object.entries(day.bonus)) all[id] = add(all[id], { played: 0, points: bonus, crowns: 0 });
  }
  return all;
}

export interface TableRow extends Totals {
  id: string;
  /** Equal points share a place. */
  place: number;
}
export function tableOf(ids: string[], totals: Record<string, Totals>): TableRow[] {
  const rows = ids.map((id) => ({ id, ...add(totals[id], { played: 0, points: 0, crowns: 0 }) }));
  return rows.map((row) => ({ ...row, place: 1 + rows.filter((r) => r.points > row.points).length })).sort((a, b) => a.place - b.place || b.crowns - a.crowns);
}

/** Days in a row on which at least two friends played, up to today or yesterday. */
export function streakOf(together: string[], today: string): number {
  const has = new Set(together);
  let day = has.has(today) ? today : addDays(today, -1);
  let days = 0;
  for (; has.has(day); day = addDays(day, -1)) days++;
  return days;
}

// ---- Bingo ----

export const BINGO_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/** Nine games for the day, the same for the whole room: more from the top of the list than from the bottom. */
export function bingoCard(code: string, dayKey: string): ListedId[] {
  const rng = createSeededRng(`hangout-bingo-${code}-${dayKey}`);
  const pick = (from: ListedId[], n: number) => seededShuffle(from, rng).slice(0, n);
  const { S, A, B, C } = DEFAULT_TIERS;
  return seededShuffle([...pick(S, 4), ...pick(A, 2), ...pick(B, 2), ...pick(C, 1)], rng);
}

export interface Bingo {
  /** Whether each square is full, and how many friends have played it. */
  squares: { game: ListedId; count: number; isFull: boolean }[];
  /** How many it takes: two, or one while nobody else is in the room. */
  needed: number;
  lines: number[][];
}
export function bingoOf(card: ListedId[], day: Day, friends: number): Bingo {
  const needed = Math.min(2, Math.max(1, friends));
  const squares = card.map((game) => {
    const count = Object.keys(day.played[game] ?? {}).length;
    return { game, count, isFull: count >= needed };
  });
  return { squares, needed, lines: BINGO_LINES.filter((line) => line.every((i) => squares[i].isFull)) };
}

// ---- What the browsers get ----

export const REACTIONS = ['\u{1F602}', '\u{1F525}', '\u{1F480}', '\u{1F44F}', '\u{1F62D}', '\u{1F9E0}', '\u{1F410}', '\u{1F440}'] as const;
export type Reaction = (typeof REACTIONS)[number];

/** A wheel that stops in the same place on every screen. */
export interface Spin {
  id: string;
  kind: 'game' | 'friend';
  by: string;
  /** Games, or ids of friends. */
  options: string[];
  pick: number;
  at: number;
}
export const SPIN_MS = 4200;
export const MAX_WHEEL = 12;

export interface FriendView {
  id: string;
  name: string;
  color: number;
  isHere: boolean;
}
export interface HangoutView {
  code: string;
  name: string;
  /** Goes up with every message, so an old one that arrives late is ignored. */
  rev: number;
  /** The server's clock, for countdowns. */
  now: number;
  friends: FriendView[];
  hostId: string;
  /** The last days around today, whole. */
  days: Record<string, Day>;
  /** The last seven days, and everything ever. */
  week: Record<string, Totals>;
  ever: Record<string, Totals>;
  together: string[];
  round: Round | null;
  spin: Spin | null;
  shared: SharedTiers;
}

export function hangoutView(room: Hangout, live: { here: ReadonlySet<string>; spin: Spin | null; rev: number }, now: number): HangoutView {
  const today = new Date(now).toISOString().slice(0, 10);
  const keys = Object.keys(room.days);
  const week = totalsOf(keys.filter((key) => key > addDays(today, -7)).map((key) => room.days[key]));
  const ever = totalsOf(Object.values(room.days));
  for (const [id, sum] of Object.entries(room.past)) ever[id] = add(ever[id], sum);
  const first = addDays(today, -2);
  return {
    code: room.code,
    name: room.name,
    rev: live.rev,
    now,
    friends: room.friends.map(({ id, name, color }) => ({ id, name, color, isHere: live.here.has(id) })),
    hostId: room.friends[0]?.id ?? '',
    days: Object.fromEntries(keys.filter((key) => key >= first).map((key) => [key, room.days[key]])),
    week,
    ever,
    together: room.together.slice(-60),
    round: room.round,
    spin: live.spin,
    shared: shareTiers(room.friends.flatMap(({ id, tiers }) => (tiers ? [{ id, tiers }] : []))),
  };
}

/** What a friend with a link sees before they join. */
export interface HangoutPeek {
  name: string;
  friends: string[];
  isFull: boolean;
}
export type HangoutMessage = { type: 'room'; view: HangoutView } | { type: 'reaction'; from: string; reaction: Reaction } | { type: 'gone'; reason: string };

// ---- Ideas for what to play ----

/** Best first: what most friends want, then what most have not played, then the order of the list. */
export function nextGames(order: ListedId[], day: Day, friendIds: string[], count: number): ListedId[] {
  const score = (game: ListedId, i: number) => {
    const played = friendIds.filter((id) => day.played[game]?.[id]).length;
    return (day.wants[game]?.length ?? 0) * 1000 + (friendIds.length - played) * 100 - i;
  };
  return order
    .map((game, i) => ({ game, score: score(game, i) }))
    .filter(({ game }) => friendIds.some((id) => !day.played[game]?.[id]))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ game }) => game);
}

/** The day as a message for a chat. Discord shows **bold**, and <> keeps it from adding a preview. */
export function recapText(view: Pick<HangoutView, 'name' | 'friends' | 'together' | 'code'>, day: Day, today: string, url: string): string {
  const name = (id: string) => (view.friends.find((f) => f.id === id)?.name ?? 'Someone').replace(/([\\*_~`|>])/g, '\\$1');
  const rows = tableOf(view.friends.map((f) => f.id), totalsOf([day])).filter((r) => r.points > 0);
  const medals = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
  const games = Object.entries(day.played) as [ListedId, Record<string, Mark>][];
  const shared = games.filter(([, marks]) => Object.keys(marks).length > 1).length;
  const streak = streakOf(view.together, today);
  const { lines } = bingoOf(bingoCard(view.code, today), day, view.friends.length);
  const best = games.flatMap(([game, marks]) => {
    const crowns = crownsOf(marks);
    return crowns.length === 1 ? [`${listedGame(game).name}: ${name(crowns[0])} with ${marks[crowns[0]].text}`] : [];
  });
  return [
    `**${view.name.replace(/([\\*_~`|>])/g, '\\$1')}**, ${today}`,
    ...rows.map((r) => `${medals[r.place - 1] ?? `${r.place}.`} ${name(r.id)}: ${r.points} points, ${r.played} played`),
    ...(best.length > 0 ? ['', ...best.slice(0, 6).map((line) => `\u{1F451} ${line}`)] : []),
    '',
    [`${games.length} games`, `${shared} together`, ...(lines.length > 0 ? [`${lines.length} bingo`] : []), ...(streak > 1 ? [`day ${streak} in a row`] : [])].join(', '),
    `<${url}>`,
  ].join('\n');
}
