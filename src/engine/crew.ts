import { createSeededRng, getUtcDayKey, seededShuffle } from './daily';
import type { StampKind } from '../types/multiplayer';
import { formatPoints } from './auction';
import { tasteView, type Taste, type TasteView } from './taste';

/*
 * Crew: a private group of friends who play the same three daily games. Everything here is pure and shared by the browser
 * and the server. A day is a UTC date like "2026-12-24"; a week is known by its Monday.
 */

export type Slot = 'word' | 'map' | 'wild';
export const SLOTS: Slot[] = ['word', 'map', 'wild'];

interface Game {
  name: string;
  slot: Slot;
  /** What you do in it, for friends who have never played it. */
  about: string;
  url: string;
  /** Asks for the score when someone types it. */
  ask: string;
  min: number;
  max: number;
  /** A puzzle that can be lost: it still earns the point for playing. */
  canFail?: true;
  /** Set when fewer is better. A result is stored as this minus the number, so that higher is better in every game. */
  fewer?: number;
  /** The number is seconds, typed and shown like 5:23. */
  isTime?: true;
  hasDecimals?: true;
  /** The number as friends see it, null being a lost puzzle. */
  show?: (n: number | null) => string;
}

const outOf = (max: number) => (n: number | null) => `${n ?? 'X'}/${max}`;
const count = (one: string, many = `${one}s`) => (n: number | null) => (n === null ? 'Failed' : `${n} ${n === 1 ? one : many}`);
const percent = (n: number | null) => `${n}%`;
export const clock = (n: number | null) => (n === null ? 'Failed' : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`);
/** The many puzzles that give you six guesses. */
const SIX_GUESSES = { ask: 'Guesses, 1 to 6, or X', min: 1, max: 6, canFail: true, fewer: 0, show: outOf(6) } as const;

// shortcut: a new or removed wildcard reshuffles the turns of every crew, weeks already played included. Fine while every crew is
// in its first week (always Krillion). Before the next change, give games a first and a last week and let `gamesOf` look at them.
export const GAMES = {
  wordle: { name: 'Wordle', slot: 'word', about: 'Guess a five-letter word in six tries', url: 'https://www.nytimes.com/games/wordle/index.html', ...SIX_GUESSES, fewer: 7 },
  connections: {
    name: 'Connections', slot: 'word', about: 'Sort 16 words into four hidden groups', url: 'https://www.nytimes.com/games/connections', ask: 'Mistakes, 0 to 3, or X', min: 0, max: 3, canFail: true, fewer: 4,
    show: (n: number | null) => (n === 0 ? 'Perfect' : count('mistake')(n)),
  },
  strands: { name: 'Strands', slot: 'word', about: 'Find the words of a secret theme in a grid', url: 'https://www.nytimes.com/games/strands', ask: 'Hints you used', min: 0, max: 20, fewer: 0, show: count('hint') },
  quordle: { name: 'Quordle', slot: 'word', about: 'Four Wordles at once', url: 'https://www.merriam-webster.com/games/quordle/', ask: 'The four numbers added up, or X', min: 10, max: 30, canFail: true, fewer: 0 },
  octordle: { name: 'Octordle', slot: 'word', about: 'Eight Wordles at once', url: 'https://www.merriam-webster.com/games/octordle/daily', ask: 'Score. Lower is better', min: 36, max: 112, fewer: 0 },
  waffle: { name: 'Waffle', slot: 'word', about: 'Swap letters until every word is right', url: 'https://wafflegame.net/daily', ask: 'Stars, 0 to 5, or X', min: 0, max: 5, canFail: true, show: outOf(5) },
  contexto: { name: 'Contexto', slot: 'word', about: 'Find the secret word by its meaning', url: 'https://contexto.me/en/', ask: 'Guesses, or X if you gave up', min: 1, max: 2000, canFail: true, fewer: 0, show: count('guess', 'guesses') },
  betweenle: { name: 'Betweenle', slot: 'word', about: 'Close in on a word, before or after in the alphabet', url: 'https://betweenle.com/', ask: 'Trophies, 0 to 5', min: 0, max: 5, show: outOf(5) },
  raddle: { name: 'Raddle', slot: 'word', about: 'Climb from one word to another, clue by clue', url: 'https://raddle.quest/', ask: 'Percent, up to 100', min: 0, max: 100, show: percent },
  alphaguess: { name: 'Alphaguess', slot: 'word', about: 'Find the word with only before and after to help', url: 'https://alphaguess.com/', ask: 'Guesses, or X if you gave up', min: 1, max: 500, canFail: true, fewer: 0, show: count('guess', 'guesses') },

  maptap: { name: 'MapTap', slot: 'map', about: 'Tap five places on a blank globe', url: 'https://maptap.gg/', ask: 'Final score, up to 1,000', min: 0, max: 1000 },
  geoguessr: { name: 'GeoGuessr Daily', slot: 'map', about: 'Work out where a street view was taken', url: 'https://www.geoguessr.com/daily-challenges', ask: 'Points, up to 25,000', min: 0, max: 25_000 },
  travle: {
    name: 'Travle', slot: 'map', about: 'Get from one country to another by its neighbours', url: 'https://travle.earth/', ask: 'Extra guesses, or X if you ran out', min: 0, max: 20, canFail: true, fewer: 0,
    show: (n: number | null) => (n === null ? 'Failed' : `+${n}`),
  },
  mapple: { name: 'Mapple Daily', slot: 'map', about: 'Ten questions on flags, capitals and places', url: '/mapple', ask: 'Right answers, up to 10', min: 0, max: 10, show: outOf(10) },
  worldle: { name: 'Worldle', slot: 'map', about: 'Name a country from its outline', url: 'https://worldle.teuteuf.fr/', ...SIX_GUESSES },
  globle: { name: 'Globle', slot: 'map', about: 'Find the country: warmer means closer', url: 'https://globle-game.com/', ask: 'Guesses', min: 1, max: 200, fewer: 0, show: count('guess', 'guesses') },
  globlecapitals: { name: 'Globle: Capitals', slot: 'map', about: 'Find the capital city: warmer means closer', url: 'https://globle-capitals.com/', ask: 'Guesses', min: 1, max: 200, fewer: 0, show: count('guess', 'guesses') },
  flagle: { name: 'Flagle', slot: 'map', about: 'Name a flag as its pieces are uncovered', url: 'https://www.flagle.io/', ...SIX_GUESSES },
  tradle: { name: 'Tradle', slot: 'map', about: 'Name a country from what it exports', url: 'https://games.oec.world/en/tradle/', ...SIX_GUESSES },
  geonections: { name: 'Geonections', slot: 'map', about: 'Sort 16 street views into four countries', url: 'https://geonections.com/', ask: 'Mistakes, or X', min: 0, max: 20, canFail: true, fewer: 0, show: count('mistake') },
  factmap: { name: 'FactMap', slot: 'map', about: 'Read a fact, then point to its place', url: 'https://www.factmap.world/', ask: 'Points, up to 5,000', min: 0, max: 5000 },

  krillion: { name: 'Krillion', slot: 'wild', about: 'Seven prompts: the rarer your answer, the better', url: 'https://krillion.io/', ask: 'Score', min: 0, max: 1_000_000 },
  timeguessr: { name: 'TimeGuessr', slot: 'wild', about: 'Guess where and when a photo was taken', url: 'https://timeguessr.com/', ask: 'Points, up to 50,000', min: 0, max: 50_000 },
  foodguessr: { name: 'FoodGuessr', slot: 'wild', about: 'Guess which country a dish comes from', url: 'https://www.foodguessr.com/', ask: 'Points', min: 0, max: 50_000 },
  farflung: { name: 'Farflung', slot: 'wild', about: 'Five prompts: pin the rarest country that fits', url: 'https://farflung.game/', ask: 'Score, up to 500', min: 0, max: 500 },
  meridian: {
    name: 'Daily Auctionle', slot: 'wild', about: 'Today\u2019s sealed auction of cities', url: '/daily', ask: 'Points, up to 300', min: 0, max: 300, hasDecimals: true,
  },
  whentaken: { name: 'WhenTaken', slot: 'wild', about: 'Guess when and where five photos were taken', url: 'https://whentaken.com/', ask: 'Points, up to 1,000', min: 0, max: 1000 },
  songless: { name: 'Songless', slot: 'wild', about: 'Name a hit from its first second. Play Top Hits', url: 'https://lessgames.com/songless', ask: 'Top Hits: tries, 1 to 5, or X', min: 1, max: 5, canFail: true, fewer: 0, show: outOf(5) },
  bandle: { name: 'Bandle', slot: 'wild', about: 'Name the song as the band joins in', url: 'https://bandle.app/daily', ...SIX_GUESSES },
  framed: { name: 'Framed', slot: 'wild', about: 'Name the film from six stills', url: 'https://framed.wtf/', ...SIX_GUESSES },
  guessthegame: { name: 'Guess The Game', slot: 'wild', about: 'Name the video game from six pictures', url: 'https://guessthe.game/', ...SIX_GUESSES },
  moreless: { name: 'More or Less', slot: 'wild', about: 'Which has more? Five rounds in five topics', url: 'https://lessgames.com/moreless', ask: 'Right answers, up to 25', min: 0, max: 25, show: outOf(25) },
  cluesbysam: { name: 'Clues by Sam', slot: 'wild', about: 'Work out who is innocent and who is not', url: 'https://cluesbysam.com/', ask: 'Your time, like 5:23', min: 1, max: 86_400, fewer: 0, isTime: true, show: clock },
  nerdle: { name: 'Nerdle', slot: 'wild', about: 'Wordle with sums', url: 'https://nerdlegame.com/', ...SIX_GUESSES },
  scrandle: { name: 'Scrandle', slot: 'wild', about: 'Pick the better-rated stadium food, ten times', url: 'https://scrandle.com/', ask: 'Right answers, up to 10', min: 0, max: 10, show: outOf(10) },
  enclose: { name: 'enclose.horse', slot: 'wild', about: 'Fence in a horse with only a few walls', url: 'https://enclose.horse/', ask: 'Percent, up to 100', min: 0, max: 100, show: percent },
  angle: { name: 'Angle', slot: 'wild', about: 'Guess the size of an angle in four tries', url: 'https://www.angle.wtf/', ask: 'Guesses, 1 to 4, or X', min: 1, max: 4, canFail: true, fewer: 0, show: outOf(4) },
  catfishing: { name: 'Catfishing', slot: 'wild', about: 'Guess Wikipedia articles from their categories', url: 'https://catfishing.net/', ask: 'Score, up to 10', min: 0, max: 10, hasDecimals: true, show: outOf(10) },
  wikiparty: { name: 'WikiParty', slot: 'wild', about: 'Race through Wikipedia by its links', url: 'https://wikiparty.org/', ask: 'Your time, like 2:22, or X', min: 1, max: 86_400, canFail: true, fewer: 0, isTime: true, show: clock },
  chronophoto: { name: 'Chronophoto', slot: 'wild', about: 'Guess the year of five photos', url: 'https://www.chronophoto.app/?mode=daily', ask: 'Points, up to 5,000', min: 0, max: 5000 },
} satisfies Record<string, Game>;
export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];
/** For a page older than the server, which has met a game that was added since. */
const NEWER_GAME: Game = { name: 'A new game', slot: 'wild', about: 'Reload this page to see it', url: '/crew', ask: 'Reload this page first', min: 1, max: 0 };
export const gameInfo = (game: GameId): Game => (GAMES as Partial<Record<GameId, Game>>)[game] ?? NEWER_GAME;
/** Our own games, which record themselves. Daily Auctionle was once called Meridian, and its results are stored under that name. */
export const isOwnGame = (game: GameId) => game === 'mapple' || game === 'meridian';
/** What a player can still post for a day. Our own games record themselves. */
export const openGames = (day: DayView, uid: string): GameId[] =>
  day.isClosed ? [] : day.games.filter((g) => !g.played.includes(uid) && !isOwnGame(g.game)).map((g) => g.game);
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
  /** What friends think of it: one stamp each, by friend. */
  stamps?: Record<string, StampKind>;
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
  /** What they said on "This or that". */
  taste?: Taste;
}
/** What somebody still learns about a crew they are no longer in. */
export type LeftCrew = Pick<Crew, 'id' | 'name'>;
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
  if (game === 'meridian') return { value: Math.round(n! * 5), text: formatPoints(Math.round(n! * 5)) }; // stored out of 500 a place, shown out of 100
  const { fewer, show = (shown: number | null) => (shown === null ? 'Failed' : shown.toLocaleString('en-US')) } = gameInfo(game);
  return { value: n === null || fewer === undefined ? n : fewer - n, text: show(n) };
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

const seconds = (minutes: string, rest: string) => Number(minutes) * 60 + Number(rest);

/** A date with its month as a word, in any order: "Dec 24, 2026", "24 Dec 2026", "Dec 24th 2026". */
const spelled = (raw: string) => {
  const month = MONTHS.indexOf(raw.match(/[a-z]{3}/i)?.[0].toLowerCase() ?? '') + 1;
  const [date] = raw.match(/\b\d{1,2}(?!\d)/) ?? [];
  const [year] = raw.match(/\d{4}/) ?? [];
  return month && date && year ? dateKey(Number(year), month, Number(date)) : null;
};
/** A date like 24.12.2026. */
const DOTTED = '(\\d\\d)\\.(\\d\\d)\\.(\\d{4})';
const dotted = (date: string, month: string, year: string) => dateKey(Number(year), Number(month), Number(date));

/** A number of guesses, or X (or a face) for a lost puzzle. */
const guesses = (raw: string) => (/^\d+$/.test(raw) ? Number(raw) : null);
/** Which square of a row is the green one. */
const greenAt = (row: string) => {
  const at = [...row].filter((c) => '🟥🟨🟩⬛⬜'.includes(c)).indexOf('🟩');
  return at < 0 ? null : at + 1;
};
const SQUARES = '((?: ?[🟥🟨🟩⬛⬜]\\uFE0F?){1,6})';
/** The emoji rows a text starts with. */
const firstRows = (text: string) => {
  const rows = text.split('\n').map((row) => row.trim());
  const end = rows.findIndex((row) => !isEmojiRow(row));
  return end < 0 ? rows : rows.slice(0, end);
};
/** Songless tells the number of tries only by its face. */
const SONGLESS_FACES = ['🤯', '🥳', '😎', '🤩', '🎱'];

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
  {
    game: 'strands',
    pattern: '\\bStrands #(\\d+)\\s*\\n[^\\n]*\\n([\\s\\S]{0,120})',
    read: ([n, rest]) => {
      const cells = firstRows(rest).join('');
      // On some days it uses other pictures, and then a hint cannot be told from a word.
      return [/^[🔵🟡💡]+$/u.test(cells) ? numbered(n, '2026-12-24', 1026) : null, [...cells].filter((c) => c === '💡').length];
    },
  },
  {
    game: 'quordle',
    pattern: '\\bDaily Quordle (\\d+)\\s{1,9}((?:\\s{0,9}[\\d🟥]\\uFE0F?\\u20E3?){4})',
    read: ([n, four]) => [numbered(n, '2026-12-24', 1795), four.includes('🟥') ? null : [...four.matchAll(/\d/g)].reduce((sum, [d]) => sum + Number(d), 0)],
  },
  { game: 'octordle', pattern: '\\bDaily Octordle #(\\d+)[\\s\\S]{0,80}?Score: (\\d+)', read: ([n, score]) => [numbered(n, '2026-12-24', 1795), num(score)] },
  { game: 'waffle', pattern: '#waffle(\\d+) ([0-5X])/5', read: ([n, stars]) => [numbered(n, '2026-12-24', 1798), guesses(stars)] },
  {
    game: 'contexto',
    pattern: '\\bcontexto\\.me (\\d\\d)/(\\d\\d)/(\\d{4}) (and got it|but I gave up) in (\\d+) guess',
    read: ([month, date, year, end, n]) => [dotted(date, month, year), /got/i.test(end) ? num(n) : null],
  },
  { game: 'betweenle', pattern: '\\bBetweenle (\\d+) - (\\d)/5', read: ([n, trophies]) => [numbered(n, '2026-12-24', 1379), num(trophies)] },
  { game: 'raddle', pattern: '\\[(💯|\\d{1,3}%)\\]\\s{1,9}Raddle #(\\d+)', read: ([score, n]) => [numbered(n, '2026-12-24', 668), score === '💯' ? 100 : num(score)] },
  { game: 'alphaguess', pattern: '🧩 Puzzle #(\\d+)\\s{1,9}(🤔|👎)\\D{0,20}(\\d+) guess', read: ([n, face, made]) => [numbered(n, '2026-12-24', 1249), face === '🤔' ? num(made) : null] },
  { game: 'worldle', pattern: `#Worldle #\\d+ \\(${DOTTED}\\) (\\S{1,3})/6`, read: ([d, m, y, n]) => [dotted(d, m, y), guesses(n)] },
  { game: 'flagle', pattern: `#Flagle #\\d+ \\(${DOTTED}\\) (\\S{1,3})/6`, read: ([d, m, y, n]) => [dotted(d, m, y), guesses(n)] },
  { game: 'tradle', pattern: '#Tradle #(\\d+) ([1-6X])/6', read: ([n, made]) => [numbered(n, '2026-12-24', 1754), guesses(made)] },
  { game: 'globle', pattern: '🌎 ([^\\n]{6,40}) 🌍[\\s\\S]{0,300}? = (\\d+)\\s+https://globle-game\\.com', read: ([date, n]) => [spelled(date), num(n)] },
  { game: 'globlecapitals', pattern: '🌎 ([^\\n]{6,40}) 🌍[\\s\\S]{0,300}? = (\\d+)\\s+https://globle-capitals\\.com', read: ([date, n]) => [spelled(date), num(n)] },
  {
    game: 'geonections',
    pattern: '\\bGeonections #(\\d+)\\s*\\n(?:Streak[^\\n]*\\n)?([\\s\\S]{0,300})',
    read: ([n, rest]) => {
      const rows = firstRows(rest);
      const solved = rows.filter((row) => row.includes('✅')).length;
      // A circle is a wrong name for the country, a row of mixed colours a wrong group.
      const mistakes = rows.reduce((sum, row) => sum + ([...row].filter((c) => c === '⭕').length || (row.includes('✅') ? 0 : 1)), 0);
      return [numbered(n, '2026-12-24', 473), solved < 4 ? null : mistakes];
    },
  },
  { game: 'factmap', pattern: `\\bFactMap · ([^\\n]{6,40}?) 🌍[\\s\\S]{0,160}?${NUM}/ 5,000`, read: ([date, score]) => [spelled(date), num(score)] },
  { game: 'whentaken', pattern: `#WhenTaken #\\d+ \\(${DOTTED}\\)\\s+I scored (\\d+)/1000`, read: ([d, m, y, score]) => [dotted(d, m, y), num(score)] },
  {
    game: 'songless',
    pattern: `\\bI (?:found|couldn['’]t find) the Top Hits song[^\\n[]*?(${SONGLESS_FACES.join('|')}|💀) \\[Songless #(\\d+)\\]`,
    read: ([face, n]) => [numbered(n, '2026-12-24', 483), SONGLESS_FACES.indexOf(face) + 1 || null],
  },
  { game: 'moreless', pattern: '\\bMore/Less #(\\d+) \\S+ (\\d+)/25', read: ([n, right]) => [numbered(n, '2026-12-24', 483), num(right)] },
  { game: 'bandle', pattern: '\\bBandle #(\\d+) (\\d|x)/\\d', read: ([n, tries]) => [numbered(n, '2026-12-24', 1590), guesses(tries)] },
  { game: 'framed', pattern: `\\bFramed #(\\d+)\\s{1,9}🎥${SQUARES}`, read: ([n, row]) => [numbered(n, '2026-12-24', 1749), greenAt(row)] },
  { game: 'guessthegame', pattern: `#GuessTheGame #(\\d+)\\s{1,9}🎮${SQUARES}`, read: ([n, row]) => [numbered(n, '2026-12-24', 1685), greenAt(row)] },
  {
    game: 'cluesbysam',
    pattern: '#CluesBySam(?:,| -) ([a-z]{3} \\d{1,2}[a-z]{2} \\d{4})[\\s\\S]{0,30}?(?:(\\d+):(\\d\\d)|less than (\\d+) minutes)',
    read: ([date, min, sec, under]) => [spelled(date), under ? seconds(under, '0') : seconds(min, sec)],
  },
  { game: 'nerdle', pattern: '(?<!\\w ?)nerdlegame (\\d+) ([1-6X])/6', read: ([n, made]) => [numbered(n, '2026-12-24', 1800), guesses(made)] },
  { game: 'scrandle', pattern: '[🟩🟥] (\\d+)/10 \\| (\\d{4}-\\d\\d-\\d\\d) \\| https://scrandle\\.com', read: ([right, day]) => [day, num(right)] },
  { game: 'enclose', pattern: '\\benclose\\.horse Day (\\d+)\\s*\\n[^\\n%]{0,60}?(\\d{1,3})%', read: ([n, score]) => [numbered(n, '2026-12-24', 360), num(score)] },
  { game: 'angle', pattern: '#Angle #(\\d+) ([1-4X])/4', read: ([n, made]) => [numbered(n, '2026-12-24', 1647), guesses(made)] },
  { game: 'catfishing', pattern: '\\bcatfishing\\.net>?\\s{1,9}#(\\d+) - (\\d+(?:[.,]\\d)?)/10', read: ([n, score]) => [numbered(n, '2026-12-24', 914), Number(score.replace(',', '.'))] },
  {
    game: 'wikiparty',
    pattern: '\\bWikiParty Daily (\\d{4}-\\d\\d-\\d\\d)\\s*\\n([🟩⬜]+) (?:(\\d+):)?(\\d+):(\\d\\d)',
    read: ([day, found, hours, min, sec]) => [day, found.includes('⬜') ? null : seconds(hours ?? '0', '0') * 60 + seconds(min, sec)],
  },
  { game: 'chronophoto', pattern: "\\bI got a score of (\\d+) on today['’]s Chronophoto: ([^\\n]{6,40})", read: ([score, date]) => [spelled(date), num(score)] },
];

const isEmojiRow = (row: string) => /^(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D} ]|\d\u{FE0F}?\u{20E3})+$/u.test(row) && row.trim() !== '';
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
  const { min, max, canFail, isTime, hasDecimals } = gameInfo(game);
  const typed = raw.trim().replace(/^\+/, '').replace(/(?:\/[\d,]+|%)$/, '');
  if (/^x$/i.test(typed)) return canFail ? scoreOf(game, null) : null;
  const [, minutes, rest] = typed.match(/^(\d{1,4}):([0-5]\d)$/) ?? [];
  if (isTime ? !minutes : !new RegExp(`^${NUM}$`).test(typed)) return null;
  const n = isTime ? seconds(minutes, rest) : hasDecimals ? Number(typed.replace(',', '.')) : num(typed);
  return n >= min && n <= max ? scoreOf(game, n) : null;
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

/** The week with one friend's stamp on another's result, or without it for null. Null when that changes nothing. */
export function withStamp(week: CrewWeek, from: string, { game, dayKey, uid, stamp }: { game: GameId; dayKey: string; uid: string; stamp: StampKind | null }): CrewWeek | null {
  const day = week.results[dayKey];
  const result = day?.[game]?.[uid];
  if (!result || uid === from || (result.stamps?.[from] ?? null) === stamp) return null;
  const { [from]: _, ...others } = result.stamps ?? {};
  const stamped: Result = { ...result, stamps: stamp ? { ...others, [from]: stamp } : others };
  return { ...week, results: { ...week.results, [dayKey]: { ...day, [game]: { ...day[game], [uid]: stamped } } } };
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

/** Points count from the moment a result is posted. A friend who posts later can only add to them. */
export function weekTable(crew: Crew, week: string, data: CrewWeek | undefined): WeekRow[] {
  const days = daysOf(week);
  const games = gamesOf(crew, week);
  const earned = days.map((day) => {
    const results = data?.results[day];
    return results ? games.map((g) => points(valuesOf(results[g]))) : [];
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

export function seasonTable(crew: Crew, weeks: string[], data: Record<string, CrewWeek>): SeasonRow[] {
  const tables = weeks.map((week) => weekTable(crew, week, data[week]));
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
  /** Best first. */
  results: (Required<Pick<Result, 'value' | 'text' | 'grid' | 'how' | 'stamps'>> & { uid: string; place: number; points: number })[];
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
  /** Who won last week. Empty in a crew's first week. */
  champions: string[];
  season: { number: number; weeks: string[]; rows: SeasonRow[] };
  /** The first week whose games can still be changed. */
  next: { week: string; games: GameId[]; pickerUid?: string };
  taste: TasteView;
}

export function nightView({ at, name, scores }: Night): NightView {
  const best = Math.max(...Object.values(scores));
  return { at, name, winners: Object.keys(scores).filter((uid) => scores[uid] === best) };
}

/** The days `crewView` shows. */
export function daysToShow(now: number): string[] {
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
      const earned = points(valuesOf(all));
      const rows = played.map((uid) => {
        const { value, text, grid, how, stamps = {} } = all[uid];
        return { uid, value, text, grid, how, stamps, points: earned[uid] };
      });
      return { game, slot: SLOTS[i], played, results: placed(rows), ...(canUndo(mine, now) && { undoUntil: mine.at + UNDO_MS }) };
    });
    return { dayKey, closesAt: dayClosesAt(dayKey), isClosed, games };
  };
  // A crew started on a Monday morning in India begins while it is still Sunday in UTC.
  const monday = [thisWeek(now), crew.startedWeek].sort()[1];
  const lastWeek = addDays(monday, -7);
  const season = seasonOf(crew, now);
  const next = nextChoiceWeek(now);
  return {
    id: crew.id,
    code: crew.code,
    name: crew.name,
    ownerUid: crew.ownerUid,
    members: crew.members.map(({ uid, name, left }) => ({ uid, name, ...(left && { left }) })),
    days: daysToShow(now).filter((day) => weekOf(day) >= crew.startedWeek).map(dayView),
    week: { monday, rows: weekTable(crew, monday, weeks[monday]), nights: (weeks[monday]?.nights ?? []).map(nightView) },
    champions: weekTable(crew, lastWeek, weeks[lastWeek]).filter((row) => row.place === 1 && row.points > 0).map((row) => row.uid),
    season: { ...season, rows: seasonTable(crew, season.weeks, weeks) },
    next: { week: next, games: gamesOf(crew, next), pickerUid: pickerOf(crew, next) },
    taste: tasteView(crew.taste, viewer),
  };
}
