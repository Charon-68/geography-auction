import { createSeededRng, getUtcDayKey, seededShuffle } from './daily';
import { formatPoints } from './auction';

/*
 * Crew: a private group of friends who play the same three daily games. Everything here is pure and shared by the browser
 * and the server. A day is a UTC date like "2026-12-24"; a week is known by its Monday.
 */

export type Slot = 'word' | 'map' | 'wild';
export const SLOTS: Slot[] = ['word', 'map', 'wild'];

interface Game {
  name: string;
  slot: Slot;
  url: string;
  /** Asks for the score when someone types it. */
  ask: string;
  min: number;
  max: number;
  /** A puzzle that can be lost: it still earns the point for playing. */
  canFail?: true;
}

export const GAMES = {
  wordle: { name: 'Wordle', slot: 'word', url: 'https://www.nytimes.com/games/wordle/index.html', ask: 'Guesses, 1 to 6, or X', min: 1, max: 6, canFail: true },
  connections: { name: 'Connections', slot: 'word', url: 'https://www.nytimes.com/games/connections', ask: 'Mistakes, 0 to 3, or X', min: 0, max: 3, canFail: true },
  maptap: { name: 'MapTap', slot: 'map', url: 'https://maptap.gg/', ask: 'Final score, up to 1,000', min: 0, max: 1000 },
  geoguessr: { name: 'GeoGuessr Daily', slot: 'map', url: 'https://www.geoguessr.com/daily-challenges', ask: 'Points, up to 25,000', min: 0, max: 25_000 },
  travle: { name: 'Travle', slot: 'map', url: 'https://travle.earth/', ask: 'Extra guesses, or X if you ran out', min: 0, max: 20, canFail: true },
  mapple: { name: 'Mapple Daily', slot: 'map', url: '/mapple', ask: 'Right answers, up to 10', min: 0, max: 10 },
  krillion: { name: 'Krillion', slot: 'wild', url: 'https://krillion.io/', ask: 'Score', min: 0, max: 1_000_000 },
  timeguessr: { name: 'TimeGuessr', slot: 'wild', url: 'https://timeguessr.com/', ask: 'Points, up to 50,000', min: 0, max: 50_000 },
  foodguessr: { name: 'FoodGuessr', slot: 'wild', url: 'https://www.foodguessr.com/', ask: 'Points', min: 0, max: 50_000 },
  farflung: { name: 'Farflung', slot: 'wild', url: 'https://farflung.game/', ask: 'Score, up to 500', min: 0, max: 500 },
  meridian: { name: 'Daily Meridian', slot: 'wild', url: '/daily', ask: 'Points, up to 300', min: 0, max: 300 },
} satisfies Record<string, Game>;
export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];
export const gameInfo = (game: GameId): Game => GAMES[game];
/** The games of Meridian itself, which record themselves. */
export const isOwnGame = (game: GameId) => game === 'mapple' || game === 'meridian';
export const isGameOf = (slot: Slot, raw: unknown): raw is GameId => GAME_IDS.some((id) => id === raw && GAMES[id].slot === slot);
export const FIRST_GAMES = { word: 'wordle', map: 'maptap', wild: 'krillion' } as const satisfies Record<Slot, GameId>;

export const MAX_MEMBERS = 12;
export const MAX_CREWS = 3;
export const UNDO_MS = 10 * 60_000;
const COUNTED_DAYS = 5;
export const SEASON_WEEKS = 4;

export interface Result {
  /** Higher is better; null is a failed puzzle. */
  value: number | null;
  /** As shown: "4/6", "929". */
  text: string;
  /** The emoji rows of the shared text, or empty. */
  grid: string;
  at: number;
  how: 'paste' | 'typed' | 'auto';
}
export interface Share extends Pick<Result, 'value' | 'text' | 'grid'> {
  game: GameId;
  dayKey: string;
}
/** What became of one pasted result: saved, there already, its day has closed, or no crew of yours plays it that week. */
export type Outcome = 'saved' | 'already' | 'closed' | 'other';
export interface SavedShare extends Pick<Share, 'game' | 'dayKey' | 'text'> {
  outcome: Outcome;
}

export interface Member {
  uid: string;
  name: string;
  /** The day they joined, and the day they left. */
  joined: string;
  left?: string;
}
export interface Crew {
  id: string;
  /** The secret in the invite link. */
  code: string;
  name: string;
  ownerUid: string;
  /** In joining order. Whoever left stays listed, so old tables keep their names. */
  members: Member[];
  /** By the Monday it starts on; the latest one at or before a week applies. */
  lineup: Record<string, { word: GameId; map: GameId }>;
  /** Wildcards somebody chose, by Monday. */
  wild: Record<string, GameId>;
  startedWeek: string;
}
/** A match the crew played together, with what each player is ranked by, by uid. */
export interface Night {
  at: number;
  name: string;
  scores: Record<string, number>;
}
export type DayResults = Partial<Record<GameId, Record<string, Result>>>;
export interface CrewWeek {
  results: Record<string, DayResults>;
  nights: Night[];
}

// ---- Days and weeks ----

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export const addDays = (dayKey: string, days: number) => getUtcDayKey(new Date(Date.parse(dayKey) + days * DAY_MS));

/** 12:00 UTC on the next day, when it is no longer that day anywhere. */
export const dayClosesAt = (dayKey: string) => Date.parse(dayKey) + 36 * HOUR_MS;

/** From the moment the day starts somewhere on Earth until it has ended everywhere. */
export function isCrewDayOpen(dayKey: unknown, now: number): dayKey is string {
  if (typeof dayKey !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(dayKey)) return false;
  const start = Date.parse(dayKey);
  return now >= start - 14 * HOUR_MS && now < dayClosesAt(dayKey) && getUtcDayKey(new Date(start)) === dayKey;
}

/** The Monday of a day's week. */
export const weekOf = (dayKey: string) => addDays(dayKey, -((new Date(dayKey).getUTCDay() + 6) % 7));
/** Whether no more results can come in for a week. */
export const isWeekClosed = (week: string, now: number) => now >= dayClosesAt(addDays(week, 6));
const thisWeek = (now: number) => weekOf(getUtcDayKey(new Date(now)));
export const daysOf = (week: string) => Array.from({ length: 7 }, (_, i) => addDays(week, i));
const weeksBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / (7 * DAY_MS));

/** The first week whose games can still change: none of its days has started anywhere. */
export const nextChoiceWeek = (now: number) => addDays(weekOf(getUtcDayKey(new Date(now + 14 * HOUR_MS))), 7);

/** The season a moment belongs to. Seasons follow each other without a gap. */
export function seasonOf(crew: Crew, now: number): { number: number; weeks: string[] } {
  const index = Math.max(0, Math.floor(weeksBetween(crew.startedWeek, thisWeek(now)) / SEASON_WEEKS));
  const first = addDays(crew.startedWeek, index * SEASON_WEEKS * 7);
  return { number: index + 1, weeks: Array.from({ length: SEASON_WEEKS }, (_, i) => addDays(first, i * 7)) };
}

// ---- The games of a week ----

const WILDS = GAME_IDS.filter((id) => GAMES[id].slot === 'wild' && id !== FIRST_GAMES.wild);

/** The word game, the map game and the wildcard of a week. */
export function gamesOf(crew: Crew, week: string): GameId[] {
  const from = Object.keys(crew.lineup).filter((monday) => monday <= week).sort().at(-1);
  const { word, map } = from ? crew.lineup[from] : FIRST_GAMES;
  // Nobody chose: every wildcard gets its turn, in an order of the crew's own.
  const wilds: GameId[] = [FIRST_GAMES.wild, ...seededShuffle(WILDS, createSeededRng(crew.id))];
  const turn = Math.max(0, weeksBetween(crew.startedWeek, week)) % wilds.length;
  return [word, map, crew.wild[week] ?? wilds[turn]];
}

export const membersHere = (crew: Crew) => crew.members.filter((m) => !m.left);

/** Whose turn it is to choose the wildcard of a week. */
export function pickerOf(crew: Crew, week: string): string | undefined {
  const members = membersHere(crew);
  return members[Math.max(0, weeksBetween(crew.startedWeek, week)) % members.length]?.uid;
}

// ---- Reading results ----

/** What a game's own number means, for a shared text and a typed one alike. Null is a failed puzzle. */
function scoreOf(game: GameId, n: number | null): Pick<Result, 'value' | 'text'> {
  switch (game) {
    case 'wordle':
      return { value: n === null ? null : 7 - n, text: `${n ?? 'X'}/6` };
    case 'connections':
      return n === null ? { value: null, text: 'Failed' } : { value: 4 - n, text: n === 0 ? 'Perfect' : `${n} mistake${n === 1 ? '' : 's'}` };
    case 'travle':
      return n === null ? { value: null, text: 'Failed' } : { value: 0 - n, text: `+${n}` };
    case 'mapple':
      return { value: n, text: `${n}/${GAMES.mapple.max}` };
    case 'meridian': // stored out of 500 a place, shown out of 100
      return { value: Math.round(n! * 5), text: formatPoints(Math.round(n! * 5)) };
    default:
      return { value: n, text: n!.toLocaleString('en-US') };
  }
}

/** Digits with the thousands mark of any language: 24,609 and 24.609 and 24 609. */
const NUM = "(\\d[\\d.,'’ \\u00a0\\u202f]*)";
const num = (raw: string) => Number(raw.replace(/\D/g, ''));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dateKey = (year: number, month: number, date: number) => getUtcDayKey(new Date(Date.UTC(year, month - 1, date)));
/** The day of a numbered puzzle: one number a day, counted from a day we know. */
const numbered = (raw: string, knownDay: string, knownNumber = 0) => {
  const n = num(raw) - knownNumber;
  return Math.abs(n) < 100_000 ? addDays(knownDay, n) : null;
};

/** How each game's shared text looks. The groups go to `read`, which gives the day and the number, or no day at all. */
const READERS: { game: GameId; pattern: string; read: (g: string[], now: number) => [dayKey: string | null, n: number | null] }[] = [
  { game: 'wordle', pattern: `\\bWordle ${NUM} ([1-6X])/6`, read: ([n, guesses]) => [numbered(n, '2021-06-19'), /x/i.test(guesses) ? null : Number(guesses)] },
  {
    game: 'connections',
    pattern: `\\bConnections\\s*\\n\\s*Puzzle #${NUM}\\s*\\n((?:[🟨🟩🟦🟪]{4}\\s*)+)`,
    read: ([n, grid]) => {
      const rows = grid.trim().split(/\s+/);
      const solved = rows.filter((row) => new Set(row).size === 1).length;
      return [numbered(n, '2023-06-11'), solved < 4 ? null : Math.min(3, rows.length - solved)];
    },
  },
  { game: 'krillion', pattern: `\\bKrillion #(\\d+)[^\\n]*\\n\\s*(\\d+)`, read: ([n, score]) => [numbered(n, '2026-12-24', 162), num(score)] },
  { game: 'travle', pattern: `#travle #(\\d+) \\+(\\d+)`, read: ([n, extra]) => [numbered(n, '2026-12-24', 1471), num(extra)] },
  { game: 'timeguessr', pattern: `\\bTimeGuessr #(\\d+) \\S+ ${NUM}/50`, read: ([n, score]) => [numbered(n, '2026-12-23', 1302), num(score)] },
  { game: 'farflung', pattern: `\\bFarflung #(\\d+) \\S+ (\\d+)/500`, read: ([n, score]) => [numbered(n, '2026-12-24', 81), num(score)] },
  {
    game: 'maptap',
    pattern: `\\bmaptap\\.gg ([a-z]{3})[a-z]* (\\d{1,2})[\\s\\S]{0,200}?Final score: ${NUM}`,
    read: ([month, date, score], now) => {
      const m = MONTHS.indexOf(month.toLowerCase()) + 1;
      const year = new Date(now).getUTCFullYear();
      // It prints no year, so take the nearest one.
      const [nearest] = [year - 1, year, year + 1]
        .map((y) => dateKey(y, m, Number(date)))
        .sort((a, b) => Math.abs(Date.parse(a) - now) - Math.abs(Date.parse(b) - now));
      return [m ? nearest : null, num(score)];
    },
  },
  {
    game: 'geoguessr',
    pattern: `\\bGeoGuessr Daily \\S+ (\\d{1,2})[/.](\\d{1,2})[/.](\\d{4}) \\S+ ${NUM}`,
    read: ([a, b, year, score], now) => {
      const dayFirst = dateKey(Number(year), Number(b), Number(a));
      const monthFirst = dateKey(Number(year), Number(a), Number(b));
      return [!isCrewDayOpen(dayFirst, now) && isCrewDayOpen(monthFirst, now) ? monthFirst : dayFirst, num(score)];
    },
  },
  {
    game: 'foodguessr',
    pattern: `\\bI got ${NUM} on the FoodGuessr Daily![\\s\\S]{0,500}?([a-z]{3})[a-z]* (\\d{1,2}), (\\d{4})`,
    read: ([score, month, date, year]) => {
      const m = MONTHS.indexOf(month.toLowerCase()) + 1;
      return [m ? dateKey(Number(year), m, Number(date)) : null, num(score)];
    },
  },
];

const isEmojiRow = (row: string) => /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D} ]+$/u.test(row) && row.trim() !== '';
const emojiRows = (text: string) =>
  text.split('\n').map((row) => row.trim()).filter(isEmojiRow).slice(0, 8).map((row) => [...row].slice(0, 40).join('')).join('\n');

const inRange = (game: GameId, n: number | null) => (n === null ? gameInfo(game).canFail === true : n >= GAMES[game].min && n <= GAMES[game].max);

/** Every result found in a pasted text, in its order. Whether their days are still open is the caller's question. */
export function readShares(raw: string, now: number): Share[] {
  const text = raw.replace(/\r\n?/g, '\n');
  const found = READERS.flatMap((reader) =>
    [...text.matchAll(new RegExp(reader.pattern, 'giu'))].map((match) => ({ ...reader, match }))
  ).sort((a, b) => a.match.index - b.match.index);
  return found.flatMap(({ game, match, read }, i) => {
    const [dayKey, n] = read(match.slice(1), now);
    if (!dayKey || !inRange(game, n)) return [];
    return [{ game, dayKey, ...scoreOf(game, n), grid: emojiRows(text.slice(match.index, found[i + 1]?.match.index)) }];
  });
}

/** A score somebody typed, or null when it cannot be one. */
export function typedResult(game: GameId, raw: string): Pick<Result, 'value' | 'text'> | null {
  const typed = raw.trim().replace(/^\+/, '').replace(/\/6$/, '');
  if (/^x$/i.test(typed)) return gameInfo(game).canFail ? scoreOf(game, null) : null;
  if (!new RegExp(`^${NUM}$`).test(typed)) return null;
  const n = game === 'meridian' ? Number(typed.replace(',', '.')) : num(typed);
  return n >= GAMES[game].min && n <= GAMES[game].max ? scoreOf(game, n) : null;
}

/** The week with one more result, or null if that player already has one: the first stands. */
export function withResult(week: CrewWeek, uid: string, { game, dayKey, value, text, grid }: Share, how: Result['how'], now: number): CrewWeek | null {
  const day = week.results[dayKey] ?? {};
  if (day[game]?.[uid]) return null;
  const result: Result = { value, text, grid, at: now, how };
  return { ...week, results: { ...week.results, [dayKey]: { ...day, [game]: { ...day[game], [uid]: result } } } };
}

const canUndo = (mine: Result | undefined, now: number): mine is Result => mine !== undefined && mine.how !== 'auto' && now <= mine.at + UNDO_MS;

/** The week without a player's own fresh result, or null when it is too late for that. */
export function withoutResult(week: CrewWeek, uid: string, game: GameId, dayKey: string, now: number): CrewWeek | null {
  const day = week.results[dayKey] ?? {};
  if (!canUndo(day[game]?.[uid], now)) return null;
  const { [uid]: _, ...others } = day[game]!;
  return { ...week, results: { ...week.results, [dayKey]: { ...day, [game]: others } } };
}

const MAX_NIGHTS = 20;

/** The week with one more match in it, or null when fewer than two friends played it. */
export function withNight(week: CrewWeek, night: Night): CrewWeek | null {
  if (Object.keys(night.scores).length < 2 || week.nights.length >= MAX_NIGHTS) return null;
  return { ...week, nights: [...week.nights, night] };
}

// ---- Points and tables ----

/** One point for playing, one for each friend beaten, half for each tie. Friends who did not play are not beaten. */
export function points(scores: Record<string, number | null>): Record<string, number> {
  const all = Object.entries(scores).map(([uid, value]) => [uid, value ?? -Infinity] as const);
  return Object.fromEntries(
    all.map(([uid, mine]) => [uid, 1 + all.reduce((sum, [other, theirs]) => sum + (other === uid ? 0 : mine > theirs ? 1 : mine === theirs ? 0.5 : 0), 0)])
  );
}

const valuesOf = (results: Record<string, Result> = {}) => Object.fromEntries(Object.entries(results).map(([uid, r]) => [uid, r.value]));

/** A day enters the table when it closes, or as soon as everybody has played all three. */
function isDayDone(crew: Crew, day: string, results: DayResults | undefined, now: number): boolean {
  if (now >= dayClosesAt(day)) return true;
  const games = gamesOf(crew, weekOf(day));
  return membersHere(crew).filter((m) => m.joined <= day).every((m) => games.every((g) => results?.[g]?.[m.uid]));
}

export interface Row {
  uid: string;
  name: string;
  /** Equal points share a place. */
  place: number;
  points: number;
}
export interface WeekRow extends Row {
  /** Points of the seven days, and which of them count. */
  days: number[];
  counts: boolean[];
  /** Points of the week's first game night, which counts double. Always on top of the days. */
  night: number;
}
export interface SeasonRow extends Row {
  weeks: number[];
}

function placed<T extends { points: number }>(rows: T[]): (T & { place: number })[] {
  return [...rows].sort((a, b) => b.points - a.points).map((row, _i, sorted) => ({ ...row, place: 1 + sorted.filter((r) => r.points > row.points).length }));
}

export function weekTable(crew: Crew, week: string, data: CrewWeek | undefined, now: number): WeekRow[] {
  const days = daysOf(week);
  const games = gamesOf(crew, week);
  const earned = days.map((day) => {
    const results = data?.results[day];
    return results && isDayDone(crew, day, results, now) ? games.map((g) => points(valuesOf(results[g]))) : [];
  });
  const nightPoints = data?.nights[0] ? points(data.nights[0].scores) : {};
  const rows = crew.members
    .map(({ uid, name, joined, left }) => {
      const night = 2 * (nightPoints[uid] ?? 0);
      const perDay = earned.map((all) => all.reduce((sum, one) => sum + (one[uid] ?? 0), 0));
      const best = perDay.map((p, i) => ({ p, i })).filter(({ p }) => p > 0).sort((a, b) => b.p - a.p).slice(0, COUNTED_DAYS);
      const counts = days.map((_, i) => best.some((b) => b.i === i));
      const total = best.reduce((sum, { p }) => sum + p, night);
      return { uid, name, points: total, days: perDay, counts, night, isShown: (!left && joined <= days[6]) || total > 0 };
    })
    .filter((row) => row.isShown)
    .map(({ isShown: _, ...row }) => row);
  return placed(rows);
}

export function seasonTable(crew: Crew, weeks: string[], data: Record<string, CrewWeek>, now: number): SeasonRow[] {
  const tables = weeks.map((week) => weekTable(crew, week, data[week], now));
  const rows = crew.members
    .filter(({ uid }) => tables.some((table) => table.some((row) => row.uid === uid)))
    .map(({ uid, name }) => {
      const perWeek = tables.map((table) => table.find((row) => row.uid === uid)?.points ?? 0);
      return { uid, name, points: perWeek.reduce((a, b) => a + b, 0), weeks: perWeek };
    });
  return placed(rows);
}

// ---- What one member may see ----

export interface GameView {
  game: GameId;
  slot: Slot;
  /** Who has played, in the order they are listed in the crew. */
  played: string[];
  /** Best first. Missing while sealed: the viewer has not played, and the day is still open. */
  results?: (Pick<Result, 'value' | 'text' | 'grid' | 'how'> & { uid: string; place: number; points: number })[];
  /** Until when the viewer can take their own result back. */
  undoUntil?: number;
}
export interface DayView {
  dayKey: string;
  closesAt: number;
  isClosed: boolean;
  games: GameView[];
}
export interface NightView extends Pick<Night, 'at' | 'name'> {
  winners: string[];
}
export interface CrewView {
  id: string;
  code: string;
  name: string;
  ownerUid: string;
  members: Pick<Member, 'uid' | 'name' | 'left'>[];
  /** The last two days, today, and tomorrow once it has started somewhere. All in UTC: the browser picks its own. */
  days: DayView[];
  /** In the order they were played: only the first night counts. */
  week: { monday: string; rows: WeekRow[]; nights: NightView[] };
  /** Left out in a crew's first week. */
  lastWeek?: { monday: string; rows: WeekRow[] };
  season: { number: number; weeks: string[]; rows: SeasonRow[] };
  /** The first week whose games can still be changed. */
  next: { week: string; games: GameId[]; pickerUid?: string };
}

export function nightView({ at, name, scores }: Night): NightView {
  const best = Math.max(...Object.values(scores));
  return { at, name, winners: Object.keys(scores).filter((uid) => scores[uid] === best) };
}

function daysToShow(now: number): string[] {
  const today = getUtcDayKey(new Date(now));
  return [-2, -1, 0, 1].map((n) => addDays(today, n)).filter((day, i) => i < 3 || isCrewDayOpen(day, now));
}

/** The weeks `crewView` reads. */
export function weeksToLoad(crew: Crew, now: number): string[] {
  const current = thisWeek(now);
  const wanted = [...daysToShow(now).map(weekOf), addDays(current, -7), ...seasonOf(crew, now).weeks.filter((week) => week <= current)];
  return [...new Set(wanted)].filter((week) => week >= crew.startedWeek).sort();
}

export function crewView(crew: Crew, weeks: Record<string, CrewWeek>, viewer: string, now: number): CrewView {
  const dayView = (dayKey: string): DayView => {
    const isClosed = now >= dayClosesAt(dayKey);
    const results = weeks[weekOf(dayKey)]?.results[dayKey];
    const games = gamesOf(crew, weekOf(dayKey)).map((game, i): GameView => {
      const all = results?.[game] ?? {};
      const mine = all[viewer];
      const played = crew.members.filter((m) => all[m.uid]).map((m) => m.uid);
      const view: GameView = { game, slot: SLOTS[i], played };
      if (!mine && !isClosed) return view;
      const earned = points(valuesOf(all));
      const rows = played.map((uid) => {
        const { value, text, grid, how } = all[uid];
        return { uid, value, text, grid, how, points: earned[uid] };
      });
      return { ...view, results: placed(rows), ...(canUndo(mine, now) && { undoUntil: mine.at + UNDO_MS }) };
    });
    return { dayKey, closesAt: dayClosesAt(dayKey), isClosed, games };
  };
  // A crew started on a Monday morning in India begins while it is still Sunday in UTC.
  const monday = [thisWeek(now), crew.startedWeek].sort()[1];
  const before = addDays(monday, -7);
  const season = seasonOf(crew, now);
  const next = nextChoiceWeek(now);
  return {
    id: crew.id,
    code: crew.code,
    name: crew.name,
    ownerUid: crew.ownerUid,
    members: crew.members.map(({ uid, name, left }) => ({ uid, name, ...(left && { left }) })),
    days: daysToShow(now).filter((day) => weekOf(day) >= crew.startedWeek).map(dayView),
    week: { monday, rows: weekTable(crew, monday, weeks[monday], now), nights: (weeks[monday]?.nights ?? []).map(nightView) },
    ...(before >= crew.startedWeek && { lastWeek: { monday: before, rows: weekTable(crew, before, weeks[before], now) } }),
    season: { ...season, rows: seasonTable(crew, season.weeks, weeks, now) },
    next: { week: next, games: gamesOf(crew, next), pickerUid: pickerOf(crew, next) },
  };
}
