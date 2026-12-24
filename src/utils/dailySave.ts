import { getUtcDayKey, isLimitList, isOpenDay } from '../engine/daily';
import type { DailyEntry } from '../types/multiplayer';

/** A Daily in this browser: enough to resume it, show it again, or submit it later. */
export interface DailySave {
  dayKey: string;
  limits: number[];
  /** The account it belongs to. A guest's has none. */
  uid?: string;
  /** What the server stored. */
  entry?: DailyEntry;
}

/** An account, null for a guest, or undefined while the sign-in is still loading. */
export type DailyPlayer = string | null | undefined;

const STORAGE_KEY = 'meridian_daily_v1';

/** One for each account and one for guests, the last player's first. */
function readAll(): DailySave[] {
  try {
    const kept = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]') as DailySave | DailySave[];
    return [kept].flat().filter((save) => save && isLimitList(save.limits)); // a single one was stored until 2026-12-25
  } catch {
    return [];
  }
}

const yesterday = () => getUtcDayKey(new Date(Date.now() - 86_400_000));

/** Today's match, or yesterday's while it can still be finished and submitted. */
export function loadDaily(player?: DailyPlayer): DailySave {
  const today = getUtcDayKey();
  const saves = readAll().filter((save) => save.dayKey === today || (isOpenDay(save.dayKey) && !save.entry));
  if (player === undefined && saves[0]) return saves[0];
  const uid = player ?? undefined;
  // A guest who signs in takes the match along.
  return { dayKey: today, limits: [], ...(saves.find((save) => save.uid === uid) ?? saves.find((save) => !save.uid)), uid };
}

export function storeDaily(save: DailySave): void {
  const isSame = (old: DailySave) =>
    old.uid === save.uid || (!old.uid && old.dayKey === save.dayKey && old.limits.every((limit, i) => limit === save.limits[i]));
  try {
    const others = readAll().filter((old) => old.dayKey >= yesterday() && !isSame(old));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([save, ...others]));
  } catch {
    // Private mode or full storage: the match still works, it just cannot be resumed.
  }
}

/** The streak this account can still extend, or 0. */
export function liveDailyStreak(uid: string): number {
  const save = readAll().find((s) => s.uid === uid);
  return save?.entry && save.dayKey >= yesterday() ? save.entry.streak : 0;
}
