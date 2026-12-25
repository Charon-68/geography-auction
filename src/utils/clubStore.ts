import { useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';
import { credit, mergeClub, parseClub, type Club, type ClubEvent, type Look, type Reward } from '../engine/club';
import { getUtcDayKey } from '../engine/daily';
import { isRun, type SeasonRun } from '../engine/season';
import { syncClub } from '../services/club';
import type { DailyPlayer } from './dailySave';
import { pickShared, read, readShared, write } from './mappleSave';

/*
 * The club of whoever plays, in one place: a finished game anywhere reports to `creditClub`, and every screen that shows
 * something of the club hears of it. Kept in the browser like the Learn record, one for each account and one for guests.
 */

const CLUB_KEY = 'huhdle_club_v1';
/** Results that have been paid for, so that a refresh does not pay again. */
const PAID_KEY = 'huhdle_club_paid_v1';
const SYNC_AFTER_MS = 2500;

type Kept = Club & { uid?: string };

let player: DailyPlayer;
let user: User | null = null;
let isAhead = false;
let syncTimer = 0;
const rewards = new Map<string, Reward>();
const listeners = new Set<() => void>();

const load = (whose: DailyPlayer): Club => parseClub(pickShared(readShared<Kept>(CLUB_KEY), whose));
let club: Club = load(undefined);

function keep(next: Club): void {
  club = next;
  const all = readShared<Kept>(CLUB_KEY);
  const own = pickShared(all, player);
  const uid = player === undefined ? own?.uid : (player ?? undefined);
  write(CLUB_KEY, [{ ...next, uid }, ...all.filter((kept) => kept !== own && kept.uid !== uid)]);
  listeners.forEach((notify) => notify());
}

async function sync(): Promise<void> {
  window.clearTimeout(syncTimer);
  const whose = user;
  if (!whose) return;
  isAhead = false;
  const all = await syncClub(whose, club);
  if (user !== whose) return; // somebody else is signed in by now
  if (all) keep(mergeClub(club, all)); // what was won meanwhile stays
  else isAhead = true;
}

/** Tells the store who plays. A guest's club goes along with whoever signs in. */
export function setClubPlayer(nextPlayer: DailyPlayer, nextUser: User | null): void {
  if (nextPlayer === player && nextUser === user) return;
  if (isAhead) void sync(); // the last one's
  player = nextPlayer;
  user = nextUser;
  keep(load(player));
  if (user) void sync();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && isAhead) void sync();
});

function changed(next: Club): void {
  keep(next);
  isAhead = true;
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void sync(), SYNC_AFTER_MS);
}

/** Pays for a finished game, once. `key` names the game, so its reward can be shown again. */
export function creditClub(event: ClubEvent, key: string): Reward | null {
  const paid = (read(PAID_KEY) as string[] | null) ?? [];
  if (paid.includes(key)) return rewards.get(key) ?? null;
  const { club: next, reward } = credit(club, event, getUtcDayKey());
  rewards.set(key, reward);
  write(PAID_KEY, [key, ...paid].slice(0, 60));
  changed(next);
  return reward;
}

export const setLook = (look: Look): void => changed({ ...club, look, lookAt: Date.now() });

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};
export const useClub = (): Club => useSyncExternalStore(subscribe, () => club);
/** What a game earned, once it has been paid for. */
export const useReward = (key: string): Reward | null => useSyncExternalStore(subscribe, () => rewards.get(key) ?? null);

// ---- Games that can be left in the middle ----

const SEASON_KEY = 'huhdle_season_v1';
const MYSTERY_KEY = 'huhdle_mystery_v1';

/** One season of the career, one friend's challenge and the Daily Season can be open side by side. */
export type SeasonKind = 'career' | 'daily' | 'challenge';
export function loadRun(kind: SeasonKind): SeasonRun | null {
  const run = (read(SEASON_KEY) as Partial<Record<SeasonKind, unknown>> | null)?.[kind];
  return isRun(run) && (kind !== 'daily' || run.dayKey === getUtcDayKey()) ? run : null;
}
export function storeRun(kind: SeasonKind, run: SeasonRun | null): void {
  write(SEASON_KEY, { ...(read(SEASON_KEY) as object | null), [kind]: run });
}

export function loadMystery(dayKey: string): string[] {
  const kept = read(MYSTERY_KEY) as { dayKey?: string; guesses?: unknown } | null;
  return kept?.dayKey === dayKey && Array.isArray(kept.guesses) ? kept.guesses.filter((g): g is string => typeof g === 'string') : [];
}
export const storeMystery = (dayKey: string, guesses: string[]): void => write(MYSTERY_KEY, { dayKey, guesses });
