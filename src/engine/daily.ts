import { getPoolForMode } from './auction';
import { MIN_BID, MIN_INCREMENT, type City, type GameMode } from '../types/game';

/** Returns the current UTC day key in YYYY-MM-DD format for zero-cost global daily challenges. */
export function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Streak after a match on `today`: unchanged on the same day, +1 after yesterday, otherwise restarts at 1. */
export function nextDailyStreak(lastPlayedDay: string, streak: number, today: string): number {
  if (lastPlayedDay === today) return streak;
  const yesterday = getUtcDayKey(new Date(Date.parse(today) - 86_400_000));
  return lastPlayedDay === yesterday ? streak + 1 : 1;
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

function seededShuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Alternates Cities and Countries by day parity, yielding the exact same 6-lot market worldwide. */
export function buildDailyChallenge(dayKey = getUtcDayKey()): {
  dayKey: string;
  mode: GameMode;
  deck: City[];
  budget: number;
  lotsPerPlayer: number;
} {
  const rng = createSeededRng(`meridian-daily-v1:${dayKey}`);
  const dayNum = Math.floor(Date.parse(`${dayKey}T00:00:00Z`) / 86_400_000);
  const mode: GameMode = dayNum % 2 === 0 ? 'cities' : 'countries';
  const pool = getPoolForMode(mode);

  const high = seededShuffle(pool.filter((c) => c.tier === 'high'), rng).slice(0, 8);
  const med = seededShuffle(pool.filter((c) => c.tier === 'medium'), rng).slice(0, 10);
  const low = seededShuffle(pool.filter((c) => c.tier === 'low'), rng).slice(0, 6);

  return {
    dayKey,
    mode,
    deck: seededShuffle([...high, ...med, ...low], rng),
    budget: 1000,
    lotsPerPlayer: 6,
  };
}

export type BotPersona = 'shark' | 'bargain' | 'wildcard';

export interface BotDecisionContext {
  persona: BotPersona;
  city: City;
  currentBid: number;
  balance: number;
  remainingSlots: number;
  lotNumber: number;
  rng?: () => number;
}

/**
 * Pure rule-based AI auction bidder (zero LLM/API calls, zero cost).
 * Returns the next bid integer, or null to pass.
 */
export function computeRuleBasedBotBid(ctx: BotDecisionContext): number | null {
  const { persona, city, currentBid, balance, remainingSlots, lotNumber } = ctx;
  const rng = ctx.rng ?? createSeededRng(`${city.id}:${lotNumber}:${persona}:${currentBid}`);
  const minReq = currentBid === 0 ? MIN_BID : currentBid + MIN_INCREMENT;

  if (remainingSlots <= 0 || balance < minReq) return null;

  // Estimate fair willingness-to-pay from the hidden score with imperfect human-like noise.
  const avgPerSlot = balance / Math.max(remainingSlots, 1);
  const tierBase = city.tier === 'high' ? 1.32 : city.tier === 'medium' ? 0.96 : 0.62;
  const noise = 0.86 + rng() * 0.28;

  const personaFactor =
    persona === 'shark'
      ? city.tier === 'high'
        ? 1.24
        : 0.9
      : persona === 'bargain'
        ? city.tier === 'low'
          ? 0.92
          : 0.84
        : 0.8 + rng() * 0.45;

  const maxWilling = Math.min(balance, Math.round((avgPerSlot * tierBase * personaFactor * noise) / 10) * 10);

  if (minReq > maxWilling) return null;

  // Sharks occasionally jump by +20 or +30 to apply pressure.
  const jump =
    persona === 'shark' && maxWilling >= minReq + 20 && rng() < 0.35
      ? MIN_INCREMENT * (rng() < 0.6 ? 2 : 3)
      : MIN_INCREMENT;

  const target = currentBid === 0 ? Math.max(MIN_BID, Math.min(maxWilling, jump * 2)) : currentBid + jump;
  const rounded = Math.max(minReq, Math.min(balance, Math.round(target / 10) * 10));
  return rounded <= maxWilling ? rounded : minReq;
}
