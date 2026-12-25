import { computeGameAnalytics, createInitialPlayers, getPoolForMode } from './auction';
import { MIN_BID, MIN_INCREMENT, type BotPersona, type City, type GameMode, type Player, type PlayerStanding } from '../types/game';

/** Returns the current UTC day key in YYYY-MM-DD format for zero-cost global daily challenges. */
export function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Deterministic string -> 32-bit FNV-1a seed hash. */
function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Fast deterministic PRNG (Mulberry32) requiring zero external APIs or backend jobs. */
export function createSeededRng(seedStr: string): () => number {
  let a = hashSeed(seedStr);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const DAILY_PICKS = 3;
export const DAILY_BUDGET = 1000;
/** Lots per match from each tier: 12, one for every slot at a table of four. */
const DECK_MIX = { high: 4, medium: 5, low: 3 } as const;
export const DAILY_LOTS = DECK_MIX.high + DECK_MIX.medium + DECK_MIX.low;
/** How long yesterday's match is still accepted, for games played across UTC midnight. */
const GRACE_MS = 10 * 60_000;

/** `nerve` scales what a bot pays; `blur` is how far it can misjudge a score. Tuned by simulation (tests/daily.test.ts). */
export const BOTS: Record<BotPersona, { name: string; style: string; nerve: number; blur: number }> = {
  shark: { name: 'Max', style: 'Bids high', nerve: 1.25, blur: 280 },
  bargain: { name: 'Mia', style: 'Waits for bargains', nerve: 1, blur: 240 },
  wildcard: { name: 'Sam', style: 'Hard to read', nerve: 1.1, blur: 320 },
};
export const PERSONAS = Object.keys(BOTS) as BotPersona[];
/** The three bots in seat order, after the player. */
export const DAILY_RIVALS = PERSONAS.map((p) => ({ name: BOTS[p].name, style: BOTS[p].style }));

export interface DailyLot {
  city: City;
  winnerId: string;
  price: number;
  /** What everyone still playing offered, in seat order. Empty once the last player fills up for free. */
  bids: { playerId: string; limit: number }[];
}

export interface DailyState {
  /** The player is always first, then the three bots. */
  players: Player[];
  lots: DailyLot[];
  /** The lot waiting for the player's limit, or null once the match is over. */
  current: City | null;
}

/** Cities on even days, countries on odd ones. */
export function dailyMode(dayKey: string): GameMode {
  return Math.floor(Date.parse(dayKey) / 86_400_000) % 2 === 0 ? 'cities' : 'countries';
}

/** Today, or yesterday just after midnight. */
export function isOpenDay(dayKey: unknown, now = Date.now()): dayKey is string {
  return dayKey === getUtcDayKey(new Date(now)) || dayKey === getUtcDayKey(new Date(now - GRACE_MS));
}

export function dailySeed(dayKey: string): string {
  return `meridian-daily-v1:${dayKey}`;
}

/** The Daily Squadle: footballers every day, for this browser only. */
export function footballDailySeed(dayKey: string): string {
  return `squadle-daily-v1:${dayKey}`;
}

/** Whether untrusted input could be a player's limits: one $10 step per lot, 0 to pass. */
export function isLimitList(raw: unknown): raw is number[] {
  return (
    Array.isArray(raw) &&
    raw.length <= DAILY_LOTS &&
    raw.every((n) => Number.isInteger(n) && n >= 0 && n <= DAILY_BUDGET && n % MIN_INCREMENT === 0)
  );
}

/** The most a player can offer while keeping $10 for each other open slot. */
export function maxLimit(player: Player): number {
  return player.balance - MIN_BID * (DAILY_PICKS - player.cities.length - 1);
}

/** Highest limit wins at $10 over the next one, never above its own. Ties go to the earlier entry. */
export function resolveSealedLot(limits: { playerId: string; limit: number }[]): { winnerId: string; price: number } | null {
  const [first, second] = limits.filter((l) => l.limit >= MIN_BID).sort((a, b) => b.limit - a.limit);
  if (!first) return null;
  return { winnerId: first.playerId, price: Math.min(first.limit, (second?.limit ?? 0) + MIN_INCREMENT) };
}

export function botLimit(persona: BotPersona, city: City, balance: number, openSlots: number, rng: () => number): number {
  const { nerve, blur } = BOTS[persona];
  const seen = city.total + (rng() + rng() - 1) * blur;
  const worth = Math.max(0.05, (seen - 125) / 160); // 1 is an average lot
  return Math.max(MIN_BID, Math.round(((balance / openSlots) * nerve * worth) / MIN_INCREMENT) * MIN_INCREMENT);
}

/** Replays a match from the start, so the browser and the server always agree on the score. */
export function playDaily(seed: string, mode: GameMode, limits: number[]): DailyState {
  const rng = createSeededRng(seed);
  const pool = getPoolForMode(mode);
  const deck = seededShuffle(
    (['high', 'medium', 'low'] as const).flatMap((tier) =>
      seededShuffle(pool.filter((c) => c.tier === tier), rng).slice(0, DECK_MIX[tier])
    ),
    rng
  );
  const players = createInitialPlayers(['You', ...PERSONAS.map((p) => BOTS[p].name)], DAILY_BUDGET);
  const [me] = players;
  const lots: DailyLot[] = [];
  let used = 0;

  for (const [i, city] of deck.entries()) {
    const open = players.filter((p) => p.cities.length < DAILY_PICKS);
    let sale: { winnerId: string; price: number };
    let bids: DailyLot['bids'] = [];
    if (open.length === 1) {
      sale = { winnerId: open[0].id, price: 0 }; // as in every mode, the last player fills up for free
    } else {
      if (open[0] === me && used >= limits.length) return { players, lots, current: city };
      bids = open.map((p) => {
        const persona = PERSONAS[players.indexOf(p) - 1];
        const want = persona
          ? botLimit(persona, city, p.balance, DAILY_PICKS - p.cities.length, createSeededRng(`${seed}:${i}:${persona}`))
          : limits[used++];
        return { playerId: p.id, limit: Math.min(want, maxLimit(p)) };
      });
      sale = resolveSealedLot(bids)!; // two players are open, so at least one is a bot, and bots always offer $10
    }
    const winner = players.find((p) => p.id === sale.winnerId)!;
    winner.balance -= sale.price;
    winner.cities.push({ city, price: sale.price, lotNumber: i + 1, isFreeAutoAward: sale.price === 0, bidCount: 1 });
    lots.push({ city, ...sale, bids });
  }
  return { players, lots, current: null };
}

/** The table as it stood once lot `n` (from 1) was sold; the replay may already have run past it. */
export function playersAfterLot(state: DailyState, n: number): Player[] {
  return state.players.map((p) => {
    const cities = p.cities.filter((c) => c.lotNumber <= n);
    return { ...p, cities, balance: DAILY_BUDGET - cities.reduce((sum, c) => sum + c.price, 0) };
  });
}

/** Final places, best first. Equal scores share a rank. */
export function dailyStandings(state: DailyState): PlayerStanding[] {
  return computeGameAnalytics(state.players, DAILY_PICKS, DAILY_BUDGET).standings;
}
