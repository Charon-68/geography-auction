import type { CrewView } from '../engine/crew';

/*
 * What this browser remembers of Crew: the last board, so the page opens at once while the free server wakes up, and a
 * pasted result that could not be sent.
 */
interface Saved<T> {
  uid: string;
  value: T;
}
const BOARD_KEY = 'meridian_crew_v3'; // a new number whenever CrewView gains a required field
const UNSENT_KEY = 'meridian_crew_unsent';

function load<T>(key: string, uid: string): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved<T> | null;
    return saved?.uid === uid ? saved.value : null;
  } catch {
    return null;
  }
}

function store<T>(key: string, uid: string, value: T | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ uid, value }));
  } catch {
    // Private mode or full storage: the page asks the server every time instead.
  }
}

export const loadCrews = (uid: string) => load<CrewView[]>(BOARD_KEY, uid);
export const storeCrews = (uid: string, crews: CrewView[]) => store(BOARD_KEY, uid, crews);
export const loadUnsent = (uid: string) => load<string>(UNSENT_KEY, uid);
export const storeUnsent = (uid: string, text: string | null) => store(UNSENT_KEY, uid, text);

/** The date on this player's own calendar. */
export function localDay(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export interface CrewToday {
  played: number;
  total: number;
}
/** How far today is, from this browser's last look at the board. Null when there is nothing to say. */
export function crewToday(uid: string | undefined): CrewToday | null {
  const [crew] = (uid && loadCrews(uid)) || [];
  if (!crew || !uid) return null;
  const games = crew.days.find((d) => d.dayKey === localDay())?.games ?? [];
  return games.length > 0 ? { played: games.filter((g) => g.played.includes(uid)).length, total: games.length } : null;
}
