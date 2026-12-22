import { getUtcDayKey, isLimitList, isOpenDay } from '../engine/daily';
import type { DailyEntry } from '../types/multiplayer';

/** This browser's Daily: enough to resume it, show it again, or submit it later. */
export interface DailySave {
  dayKey: string;
  limits: number[];
  /** The account it was submitted for, and what the server stored. */
  uid?: string;
  entry?: DailyEntry;
}

const STORAGE_KEY = 'meridian_daily_v1';

function read(uid?: string): DailySave | null {
  try {
    const save = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as DailySave | null;
    if (!save || !isLimitList(save.limits)) return null;
    // Someone else's submitted result must not stop this account from playing.
    return save.uid && uid && save.uid !== uid ? null : save;
  } catch {
    return null;
  }
}

/** Today's match, or yesterday's while it can still be finished and submitted. */
export function loadDaily(uid?: string): DailySave {
  const today = getUtcDayKey();
  const save = read(uid);
  if (save && (save.dayKey === today || (isOpenDay(save.dayKey) && !save.entry))) return save;
  return { dayKey: today, limits: [] };
}

export function storeDaily(save: DailySave): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Private mode or full storage: the match still works, it just cannot be resumed.
  }
}

/** The streak this account can still extend, or 0. */
export function liveDailyStreak(uid: string): number {
  const save = read(uid);
  const yesterday = getUtcDayKey(new Date(Date.now() - 86_400_000));
  return save?.entry && save.dayKey >= yesterday ? save.entry.streak : 0;
}
