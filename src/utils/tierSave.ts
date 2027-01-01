import { useSyncExternalStore } from 'react';
import { DEFAULT_TIERS, isListed, isSameTiers, parseTiers, type ListedId, type Tiers } from '../engine/tierList';
import { localDay } from './crewSave';

/* This player's own tier list, and what they have marked as played today. Both stay in the browser. */

const TIERS_KEY = 'huhdle_tiers_v1';
const PLAYED_KEY = 'huhdle_played_v1';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: it lasts as long as the page.
  }
}

const listeners = new Set<() => void>();
const listen = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
const tell = () => listeners.forEach((notify) => notify());

let tiers: Tiers = parseTiers(read(TIERS_KEY));
export const myTiers = () => tiers;
export const useTiers = () => useSyncExternalStore(listen, myTiers);
export const hasOwnTiers = () => !isSameTiers(tiers, DEFAULT_TIERS);
export function storeTiers(next: Tiers): void {
  tiers = next;
  // Nobody who never changed anything should be stuck with an old default.
  write(TIERS_KEY, hasOwnTiers() ? next : null);
  tell();
}

interface Played {
  dayKey: string;
  games: ListedId[];
}
function readPlayed(): Played {
  const raw = read(PLAYED_KEY) as Partial<Played> | null;
  return { dayKey: String(raw?.dayKey ?? ''), games: Array.isArray(raw?.games) ? raw.games.filter(isListed) : [] };
}
let played = readPlayed();
const NONE: ListedId[] = [];
export const usePlayedToday = () => useSyncExternalStore(listen, () => (played.dayKey === localDay() ? played.games : NONE));
export function storePlayedToday(games: ListedId[]): void {
  const dayKey = localDay();
  if (played.dayKey === dayKey && played.games.join() === games.join()) return;
  played = { dayKey, games };
  write(PLAYED_KEY, played);
  tell();
}

// Another tab may have moved something.
window.addEventListener('storage', ({ key }) => {
  if (key === TIERS_KEY) tiers = parseTiers(read(TIERS_KEY));
  else if (key === PLAYED_KEY) played = readPlayed();
  else return;
  tell();
});
