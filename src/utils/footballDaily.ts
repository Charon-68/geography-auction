import { getUtcDayKey, isLimitList } from '../engine/daily';
import type { DailySave } from './dailySave';

/** The Daily Squadle in this browser. It has no leaderboard, so the streak is kept here too. */
interface Kept extends DailySave {
  /** The last day played to its end, and how many in a row that made. */
  lastDone?: string;
  streak?: number;
}

const STORAGE_KEY = 'huhdle_football_daily_v1';
const DAY_MS = 86_400_000;
const dayBefore = (dayKey: string) => getUtcDayKey(new Date(Date.parse(dayKey) - DAY_MS));

function read(): Kept | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Kept | null;
    return kept && typeof kept.dayKey === 'string' && isLimitList(kept.limits) ? kept : null;
  } catch {
    return null;
  }
}

/** Today's match as far as it got. */
export function loadFootballDaily(): DailySave {
  const today = getUtcDayKey();
  const kept = read();
  return kept?.dayKey === today ? { dayKey: today, limits: kept.limits } : { dayKey: today, limits: [] };
}

/** The streak once `dayKey` is done as well. */
export function streakAfter(dayKey: string, kept: Pick<Kept, 'lastDone' | 'streak'> | null): number {
  if (kept?.lastDone === dayKey) return kept.streak ?? 1;
  return kept?.lastDone === dayBefore(dayKey) ? (kept.streak ?? 0) + 1 : 1;
}

export function storeFootballDaily({ dayKey, limits }: DailySave, isDone: boolean): void {
  const kept = read();
  const done = isDone ? { lastDone: dayKey, streak: streakAfter(dayKey, kept) } : { lastDone: kept?.lastDone, streak: kept?.streak };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ dayKey, limits, ...done } satisfies Kept));
  } catch {
    // Private mode or full storage: the match still works, it just cannot be resumed.
  }
}

/** Days in a row that can still be continued, or 0. */
export function footballStreak(): number {
  const kept = read();
  return kept?.lastDone && kept.lastDone >= dayBefore(getUtcDayKey()) ? (kept.streak ?? 0) : 0;
}
