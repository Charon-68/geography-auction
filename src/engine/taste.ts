import { CITIES } from '../data/cities';
import { COUNTRIES } from '../data/countries';
import { FACTORS, type City, type FactorKey } from '../types/game';

/*
 * What a crew likes, learned from taps on "This or that": which of two places would you rather visit? Everybody's taps
 * together tell which three factors matter to them. An auction then counts only those, like any other commission.
 */

/** As kept with the crew. A tap reads "winner>loser"; Firestore does not take lists of lists. */
export interface Taste {
  taps: Record<string, string[]>;
  factors: FactorKey[];
}
/** What an auction needs of it. */
export interface TasteRules {
  factors: FactorKey[];
  /** What a place gains or loses for its own duels, out of 500. */
  favours: Record<string, number>;
}
export interface TasteView {
  taps: number;
  mine: number;
  /** Empty until there are enough taps to say. */
  factors: FactorKey[];
}

export const TAPS_NEEDED = 30;
/** The newest of each friend. */
const MAX_TAPS = 40;
const MAX_SENT = 50;
/** Places this close in worth (out of 500) make the choice a matter of taste. */
const LEVEL = 40;

/** The places people have an opinion on: the most visited and the most influential. */
const famous = (places: City[], count: number) => [...places].sort((a, b) => b.scores[7] + b.scores[8] - a.scores[7] - a.scores[8]).slice(0, count);
const POOLS = [famous(CITIES, 120), famous(COUNTRIES, 70)];
export const TASTE_PLACES = new Map(POOLS.flat().map((place) => [place.id, place]));

/** Two places to choose from: cities and countries in turn. */
export function nextPair(n: number, random: () => number = Math.random): [City, City] {
  const pool = POOLS[n % 2];
  const first = pool[Math.floor(random() * pool.length)];
  const rivals = pool.filter((place) => place !== first && Math.abs(place.total - first.total) <= LEVEL);
  return rivals.length > 0 ? [first, rivals[Math.floor(random() * rivals.length)]] : nextPair(n, random);
}

const placesOf = (tap: string) => tap.split('>').map((id) => TASTE_PLACES.get(id));

/** Fits how much each factor pulls (a logistic regression that starts from "nothing matters") and names the strongest three. */
function readFactors(taps: string[]): FactorKey[] {
  const gaps = taps.flatMap((tap) => {
    const [won, lost] = placesOf(tap);
    return won && lost ? [won.scores.map((score, i) => (score - lost.scores[i]) / 10)] : [];
  });
  const pull = FACTORS.map(() => 0);
  for (let round = 0; round < 200; round++) {
    const slope = pull.map((p) => -4 * p); // keeps a few odd taps from deciding everything
    for (const gap of gaps) {
      const surprise = 1 / (1 + Math.exp(gap.reduce((sum, g, i) => sum + g * pull[i], 0)));
      gap.forEach((g, i) => (slope[i] += surprise * g));
    }
    slope.forEach((s, i) => (pull[i] += (0.15 / Math.sqrt(gaps.length || 1)) * s));
  }
  const strongest = [...FACTORS].sort((a, b) => pull[b.index] - pull[a.index]).slice(0, 3);
  return FACTORS.filter((f) => strongest.includes(f)).map((f) => f.key);
}

/** One friend's new taps (winner first), or null to forget theirs. Answers null for anything that is not a list of taps. */
export function withTaps(taste: Taste | undefined, uid: string, sent: unknown): Taste | null {
  const isTap = (tap: unknown) =>
    Array.isArray(tap) && tap.length === 2 && tap[0] !== tap[1] && tap.every((id) => TASTE_PLACES.has(id)) && TASTE_PLACES.get(tap[0])!.kind === TASTE_PLACES.get(tap[1])!.kind;
  if (sent !== null && !(Array.isArray(sent) && sent.length > 0 && sent.length <= MAX_SENT && sent.every(isTap))) return null;
  const { [uid]: mine = [], ...others } = taste?.taps ?? {};
  const taps = sent === null ? others : { ...others, [uid]: [...mine, ...(sent as string[][]).map((tap) => tap.join('>'))].slice(-MAX_TAPS) };
  return { taps, factors: readFactors(Object.values(taps).flat()) };
}

/** Up to ten points of a hundred, and less for a place that was seen only once or twice. */
export function favoursOf(taste: Taste): Record<string, number> {
  const duels = new Map<string, { won: number; seen: number }>();
  for (const tap of Object.values(taste.taps).flat()) {
    tap.split('>').forEach((id, i) => {
      const { won, seen } = duels.get(id) ?? { won: 0, seen: 0 };
      duels.set(id, { won: won + (i === 0 ? 1 : -1), seen: seen + 1 });
    });
  }
  return Object.fromEntries([...duels].map(([id, { won, seen }]): [string, number] => [id, Math.round((50 * won) / (seen + 2))]).filter(([, favour]) => favour !== 0));
}

export function tasteView(taste: Taste | undefined, viewer: string): TasteView {
  const count = Object.values(taste?.taps ?? {}).flat().length;
  return { taps: count, mine: taste?.taps[viewer]?.length ?? 0, factors: count >= TAPS_NEEDED ? taste!.factors : [] };
}
