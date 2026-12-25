import { FOOTBALLERS } from '../data/footballers';
import type { City } from '../types/game';

/* Higher or Lower: one rating is known, the next is not. It goes on until the first mistake. */

/** The gap between two ratings, out of 500, at the start and later on. */
const FIRST_GAP = 110;
const LAST_GAP = 12;

/** The least and the most two footballers may differ after `streak` right answers. */
export function gapFor(streak: number): [least: number, most: number] {
  const least = Math.max(LAST_GAP, FIRST_GAP - streak * 8);
  return [least, least + 110];
}

/** Somebody new to compare with, whose rating is far enough away to be a fair question. */
export function nextRival(known: City, seen: readonly string[], streak: number, random: () => number = Math.random): City {
  const [least, most] = gapFor(streak);
  const fresh = FOOTBALLERS.filter((f) => f.id !== known.id && !seen.slice(-40).includes(f.id));
  const gap = (f: City) => Math.abs(f.total - known.total);
  const fair = fresh.filter((f) => gap(f) >= least && gap(f) <= most);
  // For a very good or a bad one all fair questions may have the same answer, which soon gets noticed, so take from both sides if there are two.
  const side = random() < 0.5 ? 1 : -1;
  const onSide = fair.filter((f) => Math.sign(f.total - known.total) === side);
  const pool = onSide.length >= 5 ? onSide : fair.length > 0 ? fair : fresh.filter((f) => gap(f) >= LAST_GAP);
  return pool[Math.floor(random() * pool.length)];
}

export const isRightCall = (known: City, rival: City, call: 'higher' | 'lower'): boolean => (call === 'higher') === rival.total > known.total;

export const firstCard = (random: () => number = Math.random): City => {
  const middle = FOOTBALLERS.filter((f) => f.tier === 'medium');
  return middle[Math.floor(random() * middle.length)];
};
