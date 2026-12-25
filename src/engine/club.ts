import { FOOTBALLERS } from '../data/footballers';
import type { City } from '../types/game';
import { addDays, weekOf } from './crew';
import { LOWEST_DIVISION } from './season';

/*
 * The club a player builds with everything they play. A game reports what happened as an event, and `credit` answers with
 * the club after it and what that earned. All parts can be merged in any order, so devices can sync whenever they like.
 */

export type DailyGame = 'auction' | 'mystery' | 'season';
export const DAILY_GAMES: DailyGame[] = ['auction', 'mystery', 'season'];

/** What a finished game says about itself. `signed` are ids of footballers who join the album. */
export type ClubEvent =
  | {
      type: 'auction'; won: boolean; signed: string[]; size: number; isOnline: boolean; hotPotato: boolean;
      /** Points out of 500 lost to positions, and won by links. */
      misfit: number; chemistry: number;
      /** Nobody who can keep goal, although somebody had to. */
      noKeeper: boolean;
      /** The best rating bought for $20 or less, out of 500. */
      bargain: number;
    }
  | { type: 'dailyAuction'; rank: number; signed: string[] }
  | { type: 'mystery'; isDaily: boolean; found: boolean; tries: number; signed: string[] }
  | { type: 'duel'; streak: number; signed: string[] }
  | {
      type: 'season'; kind: 'career' | 'daily' | 'challenge'; division: number; nextDivision: number; place: number;
      won: number; drawn: number; lost: number; scored: number; signed: string[];
    };

const COUNTERS = [
  'auctions', 'wins', 'onlineWins', 'potatoWins', 'mysteries', 'hatTricks', 'seasons', 'titles', 'topTitles', 'promotions', 'unbeaten', 'perfect', 'duelBest', 'seasonBest', 'weeklies',
] as const;
export type Counter = (typeof COUNTERS)[number];

export interface DayLog {
  xp: number;
  plays: number;
  /** The dailies that are done. This and the rest is forgotten after two weeks. */
  done?: DailyGame[];
  /** How far each of the day's missions is. */
  missions?: number[];
  /** What came from Higher or Lower. */
  duelXp?: number;
}

export interface Look {
  name: string;
  badge: string;
  color: string;
  turf: string;
}

export interface Club {
  v: 1;
  look: Look;
  /** When the look was chosen, so the latest one counts on every device. */
  lookAt: number;
  /** Footballers in the album, with the day they came. */
  cards: Record<string, string>;
  /** Clubs and countries whose footballers are all there. */
  sets: Record<string, string>;
  trophies: Record<string, string>;
  counts: Partial<Record<Counter, number>>;
  days: Record<string, DayLog>;
  /** What days earned that are too long ago to list. `until` is the last of them. */
  past: { until: string; xp: number };
  /** Progress of the weekly mission, by Monday. */
  weeks: Record<string, number>;
  career: { division: number; season: number };
}

export const DEFAULT_LOOK: Look = { name: '', badge: 'ball', color: '#B84A35', turf: 'stripes' };
export const newClub = (): Club => ({
  v: 1, look: DEFAULT_LOOK, lookAt: 0, cards: {}, sets: {}, trophies: {}, counts: {}, days: {}, past: { until: '', xp: 0 }, weeks: {}, career: { division: LOWEST_DIVISION, season: 1 },
});

// ---- Levels ----

/** What it takes to reach a level. Two or three good days a level at first, a week later on. */
export const xpFor = (level: number): number => 80 * (level - 1) + 25 * (level - 1) ** 2;
export function levelOf(xp: number): { level: number; into: number; of: number } {
  let level = 1;
  while (xpFor(level + 1) <= xp) level++;
  return { level, into: xp - xpFor(level), of: xpFor(level + 1) - xpFor(level) };
}
const RANKS: [from: number, name: string][] = [
  [1, 'Ball Kid'], [3, 'Kit Assistant'], [5, 'Scout'], [8, 'Youth Coach'], [11, 'Assistant Manager'], [15, 'Manager'], [20, 'Gaffer'], [26, 'Tactician'], [33, 'Mastermind'], [42, 'Living Legend'],
];
export const rankOf = (level: number): string => RANKS.findLast(([from]) => level >= from)![1];
export const xpOf = (club: Club): number => Object.values(club.days).reduce((sum, d) => sum + d.xp, club.past.xp);

// ---- What a level unlocks ----

export interface Unlock {
  id: string;
  name: string;
  level: number;
}
export const BADGES: Unlock[] = [
  { id: 'ball', name: 'Ball', level: 1 }, { id: 'star', name: 'Star', level: 1 }, { id: 'tree', name: 'Oak', level: 1 }, { id: 'anchor', name: 'Anchor', level: 2 },
  { id: 'bolt', name: 'Bolt', level: 3 }, { id: 'bird', name: 'Swift', level: 4 }, { id: 'castle', name: 'Castle', level: 6 }, { id: 'flame', name: 'Flame', level: 8 },
  { id: 'crown', name: 'Crown', level: 10 }, { id: 'gem', name: 'Gem', level: 13 }, { id: 'rocket', name: 'Rocket', level: 16 }, { id: 'trophy', name: 'Cup', level: 20 },
];
export const COLORS: Unlock[] = [
  { id: '#B84A35', name: 'Red', level: 1 }, { id: '#1E4D6B', name: 'Blue', level: 1 }, { id: '#2E5A3E', name: 'Green', level: 1 }, { id: '#8A5F14', name: 'Amber', level: 2 },
  { id: '#6E4C6A', name: 'Plum', level: 3 }, { id: '#2F6661', name: 'Teal', level: 5 }, { id: '#383226', name: 'Black', level: 7 }, { id: '#9C3F63', name: 'Rose', level: 9 },
];
export const TURFS: Unlock[] = [
  { id: 'stripes', name: 'Stripes', level: 1 }, { id: 'plain', name: 'Park', level: 2 }, { id: 'checks', name: 'Checks', level: 4 }, { id: 'rings', name: 'Rings', level: 7 },
  { id: 'street', name: 'Street', level: 9 }, { id: 'snow', name: 'Snow', level: 12 }, { id: 'night', name: 'Floodlights', level: 15 }, { id: 'gold', name: 'Golden', level: 25 },
];
export const UNLOCKS = [...BADGES.map((u) => ({ ...u, kind: 'crest' })), ...COLORS.map((u) => ({ ...u, kind: 'colour' })), ...TURFS.map((u) => ({ ...u, kind: 'pitch' }))];
export const nextUnlock = (level: number) => UNLOCKS.filter((u) => u.level > level).sort((a, b) => a.level - b.level)[0] ?? null;

// ---- The album ----

const cardOf = new Map(FOOTBALLERS.map((f) => [f.id, f]));
export const footballer = (id: string): City | undefined => cardOf.get(id);

export interface CardSet {
  name: string;
  kind: 'club' | 'country';
  ids: string[];
}
const groups = (kind: CardSet['kind'], least: number, namesOf: (f: City) => string[]): CardSet[] => {
  const ids = new Map<string, string[]>();
  for (const f of FOOTBALLERS) for (const name of namesOf(f)) ids.set(name, [...(ids.get(name) ?? []), f.id]);
  return [...ids].filter(([, all]) => all.length >= least).map(([name, all]) => ({ name, kind, ids: all })).sort((a, b) => a.ids.length - b.ids.length || a.name.localeCompare(b.name));
};
/** Small sets come first, so that somebody new soon has one. */
export const SETS: CardSet[] = [...groups('club', 8, (f) => f.clubs!), ...groups('country', 7, (f) => [f.country])];

// ---- Missions ----

const signedAs = (event: ClubEvent, is: (f: City) => boolean): number => event.signed.filter((id) => is(cardOf.get(id)!)).length;

interface Mission {
  text: string;
  target: number;
  /** How much this event adds. With `isBest` the highest counts instead of the sum. */
  count: (event: ClubEvent) => number;
  isBest?: true;
}
const QUICK: Mission[] = [
  { text: 'Find a mystery footballer', target: 1, count: (e) => (e.type === 'mystery' && e.found ? 1 : 0) },
  { text: 'Get 5 right in a row in Higher or Lower', target: 5, isBest: true, count: (e) => (e.type === 'duel' ? e.streak : 0) },
  { text: 'Get 8 right in a row in Higher or Lower', target: 8, isBest: true, count: (e) => (e.type === 'duel' ? e.streak : 0) },
  { text: 'Find a mystery footballer in five guesses', target: 1, count: (e) => (e.type === 'mystery' && e.found && e.tries <= 5 ? 1 : 0) },
];
const BIG: Mission[] = [
  { text: 'Win an auction', target: 1, count: (e) => (e.type === 'auction' && e.won ? 1 : 0) },
  { text: 'Win 8 matches in a season', target: 8, isBest: true, count: (e) => (e.type === 'season' ? e.won : 0) },
  { text: 'Score 30 goals in a season', target: 30, isBest: true, count: (e) => (e.type === 'season' ? e.scored : 0) },
  { text: 'Finish a season in the top three', target: 1, count: (e) => (e.type === 'season' && e.place <= 3 ? 1 : 0) },
  { text: 'End an auction with 6 points of chemistry', target: 6, isBest: true, count: (e) => (e.type === 'auction' ? Math.floor(e.chemistry / 5) : 0) },
  { text: 'Buy a rating of 70 or more for $20 or less', target: 1, count: (e) => (e.type === 'auction' && e.bargain >= 350 ? 1 : 0) },
];
const SIGNINGS: Mission[] = [
  { text: 'Sign 3 defenders', target: 3, count: (e) => signedAs(e, (f) => f.position === 'DEF') },
  { text: 'Sign 3 midfielders', target: 3, count: (e) => signedAs(e, (f) => f.position === 'MID') },
  { text: 'Sign 3 forwards', target: 3, count: (e) => signedAs(e, (f) => f.position === 'FWD') },
  { text: 'Sign a goalkeeper', target: 1, count: (e) => signedAs(e, (f) => f.position === 'GK') },
  { text: 'Sign 3 legends', target: 3, count: (e) => signedAs(e, (f) => f.era === 'legends') },
  { text: 'Sign 3 modern footballers', target: 3, count: (e) => signedAs(e, (f) => f.era === 'modern') },
  { text: 'Sign somebody from Brazil', target: 1, count: (e) => signedAs(e, (f) => f.country === 'Brazil') },
  { text: 'Sign 2 footballers from England', target: 2, count: (e) => signedAs(e, (f) => f.country === 'England') },
  { text: 'Sign somebody of Manchester United', target: 1, count: (e) => signedAs(e, (f) => f.clubs!.includes('Manchester United')) },
  { text: 'Sign somebody of Barcelona or Real Madrid', target: 1, count: (e) => signedAs(e, (f) => f.clubs!.some((c) => c === 'Barcelona' || c === 'Real Madrid')) },
];
const WEEKLY: Mission[] = [
  { text: 'Win 3 auctions', target: 3, count: (e) => (e.type === 'auction' && e.won ? 1 : 0) },
  { text: 'Win 40 matches in seasons', target: 40, count: (e) => (e.type === 'season' ? e.won : 0) },
  { text: 'Sign 40 footballers', target: 40, count: (e) => e.signed.length },
  { text: 'Finish 4 seasons in the top three', target: 4, count: (e) => (e.type === 'season' && e.place <= 3 ? 1 : 0) },
  { text: 'Finish 10 games of any kind', target: 10, count: () => 1 },
];
export const MISSION_XP = 30;
export const WEEKLY_XP = 120;
export const HAT_TRICK_XP = 60;
const SET_XP = 80;

const dayNumber = (dayKey: string) => Math.floor(Date.parse(dayKey) / 86_400_000);
/** The same three for everybody: a quick one, a feat and some signings. Each list is gone through before it starts again. */
export const missionsOf = (dayKey: string): Mission[] => {
  const n = dayNumber(dayKey);
  return [QUICK[n % QUICK.length], SIGNINGS[(n * 3) % SIGNINGS.length], BIG[(n * 5) % BIG.length]];
};
export const weeklyOf = (monday: string): Mission => WEEKLY[Math.floor(dayNumber(monday) / 7) % WEEKLY.length];
const advance = (mission: Mission, had: number, event: ClubEvent): number => Math.min(mission.target, mission.isBest ? Math.max(had, mission.count(event)) : had + mission.count(event));

// ---- Trophies ----

const at = (club: Club, counter: Counter): number => club.counts[counter] ?? 0;
export interface Trophy {
  id: string;
  name: string;
  text: string;
  /** How far, and how far it goes. A feat of one game has none until it is done. */
  progress?: (club: Club) => [number, number];
  isWon?: (event: ClubEvent, club: Club) => boolean;
}
const counted = (counter: Counter, target: number) => (club: Club): [number, number] => [Math.min(target, at(club, counter)), target];
const album = (target: number) => (club: Club): [number, number] => [Math.min(target, Object.keys(club.cards).length), target];
export const TROPHIES: Trophy[] = [
  { id: 'first', name: 'Open for Business', text: 'Finish an auction.', progress: counted('auctions', 1) },
  { id: 'win1', name: 'Going, Going, Won', text: 'Win an auction.', progress: counted('wins', 1) },
  { id: 'win10', name: 'Deep Pockets', text: 'Win 10 auctions.', progress: counted('wins', 10) },
  { id: 'win50', name: 'The Hammer', text: 'Win 50 auctions.', progress: counted('wins', 50) },
  { id: 'online', name: 'Bragging Rights', text: 'Win an auction in an online room.', progress: counted('onlineWins', 1) },
  { id: 'potato', name: 'Cool Hands', text: 'Win a game of Hot Potato.', progress: counted('potatoWins', 1) },
  { id: 'bargain', name: 'Daylight Robbery', text: 'Buy a rating of 80 or more for $20 or less.', isWon: (e) => e.type === 'auction' && e.bargain >= 400 },
  { id: 'chemistry', name: 'One Big Family', text: 'Have three links for everybody in a squad.', isWon: (e) => e.type === 'auction' && e.chemistry >= e.size * 15 },
  { id: 'eleven', name: 'Textbook', text: 'Win eleven a side with nobody out of position.', isWon: (e) => e.type === 'auction' && e.won && e.size === 11 && e.misfit === 0 },
  { id: 'rush', name: 'Rush Goalie', text: 'Win an auction without a goalkeeper.', isWon: (e) => e.type === 'auction' && e.won && e.noKeeper },
  { id: 'mystery1', name: 'Good Eye', text: 'Find a mystery footballer.', progress: counted('mysteries', 1) },
  { id: 'mystery30', name: 'Chief Scout', text: 'Find 30 mystery footballers.', progress: counted('mysteries', 30) },
  { id: 'mystery2', name: 'Telepathy', text: 'Find a mystery footballer in two guesses.', isWon: (e) => e.type === 'mystery' && e.found && e.tries <= 2 },
  { id: 'duel10', name: 'On a Roll', text: 'Get 10 right in a row in Higher or Lower.', progress: counted('duelBest', 10) },
  { id: 'duel25', name: 'Human Database', text: 'Get 25 right in a row in Higher or Lower.', progress: counted('duelBest', 25) },
  { id: 'hat1', name: 'Hat-trick', text: 'Do all three dailies in a day.', progress: counted('hatTricks', 1) },
  { id: 'hat10', name: 'Match Ball Collector', text: 'Ten hat-tricks.', progress: counted('hatTricks', 10) },
  { id: 'up', name: 'Going Up', text: 'Win promotion.', progress: counted('promotions', 1) },
  { id: 'title', name: 'Champions', text: 'Win a division.', progress: counted('titles', 1) },
  { id: 'top', name: 'The Big Time', text: 'Reach the Top Flight.', isWon: (e) => e.type === 'season' && e.kind === 'career' && e.nextDivision === 0 },
  { id: 'topTitle', name: 'Kings of the Country', text: 'Win the Top Flight.', progress: counted('topTitles', 1) },
  { id: 'unbeaten', name: 'Invincible', text: 'Go through a season unbeaten.', progress: counted('unbeaten', 1) },
  { id: 'perfect', name: '14 and 0', text: 'Win every match of a season.', progress: counted('perfect', 1) },
  { id: 'album50', name: 'First Pages', text: '50 footballers in the album.', progress: album(50) },
  { id: 'album150', name: 'Half Full', text: '150 footballers in the album.', progress: album(150) },
  { id: 'albumAll', name: 'Got, Got, Got', text: 'The whole album.', progress: album(FOOTBALLERS.length) },
  { id: 'set', name: 'Full Squad', text: 'Complete a club or a country.', progress: (club) => [Math.min(1, Object.keys(club.sets).length), 1] },
  { id: 'streak7', name: 'Season Ticket', text: 'A streak of 7 days.', isWon: (_, club) => bestStreak(club) >= 7 },
  { id: 'streak30', name: 'Part of the Furniture', text: 'A streak of 30 days.', isWon: (_, club) => bestStreak(club) >= 30 },
  { id: 'weekly', name: 'Reliable', text: 'Do 5 weekly missions.', progress: counted('weeklies', 5) },
];

// ---- The streak ----

/** Days in a row with a game, up to `today`. One missed day in any seven is a rest day, and breaks nothing. */
export function streakOf(club: Club, today: string): number {
  const played = (day: string) => (club.days[day]?.plays ?? 0) > 0;
  let day = played(today) ? today : addDays(today, -1); // today is not over
  let streak = 0;
  let sinceRest = 7;
  while (true) {
    if (played(day)) {
      streak++;
      sinceRest++;
    } else if (sinceRest >= 6 && played(addDays(day, -1))) sinceRest = 0;
    else return streak;
    day = addDays(day, -1);
  }
}
const bestStreak = (club: Club): number => {
  const last = Object.keys(club.days).sort().at(-1);
  return last ? streakOf(club, last) : 0;
};

// ---- Events ----

export interface Reward {
  lines: { text: string; xp: number }[];
  xp: number;
  /** Ids of those who are new in the album. */
  newCards: string[];
  sets: string[];
  trophies: Trophy[];
  /** The new level, if this was the game that reached it. */
  levelUp: number | null;
  isHatTrick: boolean;
}

const PLACE = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
/** Higher or Lower is over in a minute, so a day of it is worth only this much. */
const DUEL_XP_A_DAY = 80;

function basicXp(event: ClubEvent, duelXp: number): Reward['lines'] {
  switch (event.type) {
    case 'auction':
      return [{ text: 'Auction finished', xp: 40 + event.size * 4 }, ...(event.won ? [{ text: 'Best squad', xp: event.isOnline ? 60 : 40 }] : [])];
    case 'dailyAuction':
      return [{ text: `Daily Auction, ${PLACE[event.rank] ?? `${event.rank}th`}`, xp: 30 + Math.max(0, 4 - event.rank) * 10 }];
    case 'mystery':
      if (!event.isDaily) return event.found ? [{ text: 'Mystery found', xp: 10 }] : [];
      return [{ text: event.found ? `Daily Mystery in ${event.tries}` : 'Daily Mystery played', xp: event.found ? 30 + (8 - event.tries) * 5 : 15 }];
    case 'duel': {
      const xp = Math.max(0, Math.min(DUEL_XP_A_DAY - duelXp, event.streak * 2));
      return xp > 0 ? [{ text: `${event.streak} in a row`, xp }] : [];
    }
    case 'season':
      return [
        { text: `${event.won} ${event.won === 1 ? 'win' : 'wins'}`, xp: 25 + event.won * 5 },
        ...(event.place <= 3 ? [{ text: event.place === 1 ? 'Champions' : `${PLACE[event.place]} place`, xp: [60, 35, 25][event.place - 1] }] : []),
        ...(event.lost === 0 ? [{ text: event.drawn === 0 ? '14 and 0' : 'Unbeaten', xp: event.drawn === 0 ? 150 : 60 }] : []),
      ];
  }
}

function countUp(club: Club, event: ClubEvent): Club['counts'] {
  const counts = { ...club.counts };
  const add = (counter: Counter, is: boolean) => {
    if (is) counts[counter] = (counts[counter] ?? 0) + 1;
  };
  const best = (counter: Counter, value: number) => {
    counts[counter] = Math.max(counts[counter] ?? 0, value);
  };
  if (event.type === 'auction') {
    add('auctions', true);
    add('wins', event.won);
    add('onlineWins', event.won && event.isOnline);
    add('potatoWins', event.won && event.hotPotato);
  } else if (event.type === 'mystery') add('mysteries', event.found);
  else if (event.type === 'duel') best('duelBest', event.streak);
  else if (event.type === 'season') {
    add('seasons', true);
    add('titles', event.place === 1);
    add('unbeaten', event.lost === 0);
    add('perfect', event.lost === 0 && event.drawn === 0);
    best('seasonBest', event.won * 3 + event.drawn);
    if (event.kind === 'career') {
      add('promotions', event.nextDivision < event.division);
      add('topTitles', event.place === 1 && event.division === 0);
    }
  }
  return counts;
}

/** What a finished game does for the club. */
export function credit(club: Club, event: ClubEvent, today: string): { club: Club; reward: Reward } {
  const before = levelOf(xpOf(club)).level;
  const day: Required<DayLog> = { xp: 0, plays: 0, done: [], missions: [], duelXp: 0, ...(club.days[today] as DayLog | undefined) };
  const monday = weekOf(today);
  const lines = basicXp(event, day.duelXp);
  const duelXp = day.duelXp + (event.type === 'duel' ? lines.reduce((sum, l) => sum + l.xp, 0) : 0);
  const counts = countUp(club, event);

  const newCards = [...new Set(event.signed)].filter((id) => cardOf.has(id) && !club.cards[id]);
  const cards = { ...club.cards, ...Object.fromEntries(newCards.map((id) => [id, today])) };
  const sets = SETS.filter((set) => !club.sets[set.name] && set.ids.every((id) => cards[id])).map((set) => set.name);
  for (const name of sets) lines.push({ text: `${name} complete`, xp: SET_XP });

  const isDailyDone = event.type === 'dailyAuction' ? 'auction' : event.type === 'mystery' && event.isDaily ? 'mystery' : event.type === 'season' && event.kind === 'daily' ? 'season' : null;
  const done: DailyGame[] = isDailyDone && !day.done.includes(isDailyDone) ? [...day.done, isDailyDone] : day.done;
  const isHatTrick = done.length === DAILY_GAMES.length && day.done.length < DAILY_GAMES.length;
  if (isHatTrick) {
    lines.push({ text: 'Hat-trick! All three dailies', xp: HAT_TRICK_XP });
    counts.hatTricks = (counts.hatTricks ?? 0) + 1;
  }

  const missions = missionsOf(today).map((mission, i) => {
    const had = day.missions[i] ?? 0;
    const now = advance(mission, had, event);
    if (had < mission.target && now >= mission.target) lines.push({ text: `Mission: ${mission.text}`, xp: MISSION_XP });
    return now;
  });
  const weekly = weeklyOf(monday);
  const hadWeekly = club.weeks[monday] ?? 0;
  const nowWeekly = advance(weekly, hadWeekly, event);
  if (hadWeekly < weekly.target && nowWeekly >= weekly.target) {
    lines.push({ text: `Mission of the week: ${weekly.text}`, xp: WEEKLY_XP });
    counts.weeklies = (counts.weeklies ?? 0) + 1;
  }

  const xp = lines.reduce((sum, l) => sum + l.xp, 0);
  const next: Club = {
    ...club,
    cards,
    sets: { ...club.sets, ...Object.fromEntries(sets.map((name) => [name, today])) },
    counts,
    days: { ...club.days, [today]: { xp: day.xp + xp, plays: day.plays + 1, done, missions, duelXp } },
    weeks: { ...club.weeks, [monday]: nowWeekly },
    career: event.type === 'season' && event.kind === 'career' ? { division: event.nextDivision, season: club.career.season + 1 } : club.career,
  };
  const trophies = TROPHIES.filter((t) => {
    if (club.trophies[t.id]) return false;
    const [now, of] = t.progress?.(next) ?? [0, 1];
    return now >= of || Boolean(t.isWon?.(event, next));
  });
  next.trophies = { ...club.trophies, ...Object.fromEntries(trophies.map((t) => [t.id, today])) };
  const after = levelOf(xpOf(next)).level;
  return { club: next, reward: { lines, xp, newCards, sets, trophies, levelUp: after > before ? after : null, isHatTrick } };
}

// ---- Keeping and merging ----

/** So many days are listed one by one. */
const LISTED_DAYS = 300;
/** And so many with their missions. */
const DETAILED_DAYS = 14;

const merged = <T>(a: Record<string, T>, b: Record<string, T>, pick: (x: T, y: T) => T): Record<string, T> => {
  const all = { ...a };
  for (const [key, value] of Object.entries(b)) all[key] = Object.hasOwn(all, key) ? pick(all[key], value) : value;
  return all;
};
const earlier = (x: string, y: string) => (x < y ? x : y);

function mergeDay(a: DayLog, b: DayLog): DayLog {
  const [done, missions] = [DAILY_GAMES.filter((g) => a.done?.includes(g) || b.done?.includes(g)), [0, 1, 2].map((i) => Math.max(a.missions?.[i] ?? 0, b.missions?.[i] ?? 0))];
  const isDetailed = Boolean(a.missions || b.missions);
  return { xp: Math.max(a.xp, b.xp), plays: Math.max(a.plays, b.plays), ...(isDetailed && { done, missions, duelXp: Math.max(a.duelXp ?? 0, b.duelXp ?? 0) }) };
}

/** Moves days that are long ago into one sum, and drops the details of older ones. */
function tidy(club: Club): Club {
  const keys = Object.keys(club.days).filter((d) => d > club.past.until).sort();
  const old = keys.slice(0, -LISTED_DAYS);
  const listed = keys.slice(-LISTED_DAYS);
  const detailedFrom = listed.length > 0 ? addDays(listed.at(-1)!, -DETAILED_DAYS) : '';
  const days = Object.fromEntries(listed.map((d) => [d, d >= detailedFrom ? club.days[d] : { xp: club.days[d].xp, plays: club.days[d].plays }]));
  const weeks = Object.fromEntries(Object.entries(club.weeks).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 4));
  return { ...club, days, weeks, past: old.length > 0 ? { until: old.at(-1)!, xp: club.past.xp + old.reduce((sum, d) => sum + club.days[d].xp, 0) } : club.past };
}

/** Two devices' clubs in one. The order does not matter, and doing it twice changes nothing. */
export function mergeClub(a: Club, b: Club): Club {
  const [older, newer] = a.lookAt <= b.lookAt ? [a, b] : [b, a];
  const ahead = b.career.season > a.career.season || (b.career.season === a.career.season && b.career.division < a.career.division) ? b : a;
  return tidy({
    v: 1,
    look: newer.lookAt > older.lookAt ? newer.look : a.look,
    lookAt: newer.lookAt,
    cards: merged(a.cards, b.cards, earlier),
    sets: merged(a.sets, b.sets, earlier),
    trophies: merged(a.trophies, b.trophies, earlier),
    counts: merged(a.counts as Record<string, number>, b.counts as Record<string, number>, Math.max) as Club['counts'],
    days: merged(a.days, b.days, mergeDay),
    past: a.past.until === b.past.until ? { until: a.past.until, xp: Math.max(a.past.xp, b.past.xp) } : a.past.until > b.past.until ? a.past : b.past,
    weeks: merged(a.weeks, b.weeks, Math.max),
    career: ahead.career,
  });
}

const isObject = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw);
const whole = (raw: unknown, most: number): number => (Number.isInteger(raw) && (raw as number) > 0 ? Math.min(raw as number, most) : 0);
const TROPHY_IDS = new Set(TROPHIES.map((t) => t.id));
const SET_NAMES = new Set(SETS.map((s) => s.name));
export const MAX_NAME = 18;
export const cleanClubName = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, MAX_NAME) : '');

/** Reads something stored or sent part by part, so that a damaged one does not lose the rest. No day may lie after `latest`. */
export function parseClub(raw: unknown, latest = '9999-12-31'): Club {
  const from = isObject(raw) ? raw : {};
  const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && day <= latest && !Number.isNaN(Date.parse(day));
  const datesOf = (value: unknown, isKnown: (key: string) => boolean): Record<string, string> =>
    Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter((entry): entry is [string, string] => isKnown(entry[0]) && isDay(entry[1])));
  const look = isObject(from.look) ? from.look : {};
  const one = (list: Unlock[], id: unknown, otherwise: string) => (list.some((u) => u.id === id) ? (id as string) : otherwise);
  const career = isObject(from.career) ? from.career : {};
  const past = isObject(from.past) && isDay(from.past.until) ? { until: from.past.until, xp: whole(from.past.xp, 10_000_000) } : { until: '', xp: 0 };
  return tidy({
    v: 1,
    look: { name: cleanClubName(look.name), badge: one(BADGES, look.badge, DEFAULT_LOOK.badge), color: one(COLORS, look.color, DEFAULT_LOOK.color), turf: one(TURFS, look.turf, DEFAULT_LOOK.turf) },
    lookAt: Number.isFinite(from.lookAt) && (from.lookAt as number) <= Date.parse(latest) + 86_400_000 ? Math.max(0, from.lookAt as number) : 0,
    cards: datesOf(from.cards, (id) => cardOf.has(id)),
    sets: datesOf(from.sets, (name) => SET_NAMES.has(name)),
    trophies: datesOf(from.trophies, (id) => TROPHY_IDS.has(id)),
    counts: Object.fromEntries(COUNTERS.flatMap((c) => (isObject(from.counts) && whole(from.counts[c], 100_000) ? [[c, whole(from.counts[c], 100_000)]] : []))),
    days: Object.fromEntries(
      Object.entries(isObject(from.days) ? from.days : {}).flatMap(([day, log]) => {
        if (!isDay(day) || !isObject(log)) return [];
        const missions = Array.isArray(log.missions) ? [0, 1, 2].map((i) => whole((log.missions as unknown[])[i], 1000)) : undefined;
        const done = DAILY_GAMES.filter((g) => Array.isArray(log.done) && log.done.includes(g));
        return [[day, { xp: whole(log.xp, 20_000), plays: whole(log.plays, 1000), ...(missions && { missions, done, duelXp: whole(log.duelXp, 1000) }) }]];
      })
    ),
    past,
    weeks: Object.fromEntries(Object.entries(isObject(from.weeks) ? from.weeks : {}).flatMap(([week, n]) => (isDay(week) ? [[week, whole(n, 1000)]] : []))),
    career: {
      division: Number.isInteger(career.division) && (career.division as number) >= 0 && (career.division as number) <= LOWEST_DIVISION ? (career.division as number) : LOWEST_DIVISION,
      season: Math.max(1, whole(career.season, 100_000)),
    },
  });
}
