import type { GameMode } from '../types/game';
import { createSeededRng, DAILY_BUDGET, DAILY_LOTS, DAILY_PICKS, playDaily } from './daily';

export interface DailyReview {
  /** The best game found for this day, as limits and as a score out of 1,500. */
  limits: number[];
  score: number;
  /** The one bid that cost most, or null after a perfect game. */
  costliest: {
    /** Index of the lot. */
    lot: number;
    points: number;
    /** The same game up to that lot, and the best way on from there. */
    limits: number[];
  } | null;
}

type Line = { limits: number[]; score: number };

const scoreOf = (seed: string, mode: GameMode, limits: number[]) =>
  playDaily(seed, mode, limits).players[0].cities.reduce((sum, c) => sum + c.city.total, 0);

/**
 * The best way to go on after the first `kept` limits. Tries "all in on these three", then changes single bids for as long
 * as that does not hurt. shortcut: not proven to be the maximum, but a search ten times as long found more on no day of 24.
 */
function bestFrom(seed: string, mode: GameMode, start: Line, kept: number, starts: number, steps: number): Line {
  const rng = createSeededRng(`${seed}:best:${kept}`);
  let best = start;
  const play = (limits: number[]): Line => {
    const line = { limits, score: scoreOf(seed, mode, limits) };
    if (line.score > best.score) best = line;
    return line;
  };
  const change = (limits: number[], at: number, limit: number) => limits.map((old, i) => (i === at ? limit : old));
  const passes = start.limits.map((limit, i) => (i < kept ? limit : 0));
  const allIn = (from: number, limits: number[], left: number): void => {
    if (left === 0) play(limits);
    else for (let i = from; i < DAILY_LOTS; i++) allIn(i + 1, change(limits, i, DAILY_BUDGET), left - 1);
  };
  allIn(kept, passes, Math.min(DAILY_PICKS, DAILY_LOTS - kept));

  const anyLimit = (passing: number) => (rng() < passing ? 0 : Math.floor(rng() * (DAILY_BUDGET / 10 + 1)) * 10);
  for (let n = 0; n < starts; n++) {
    let line = n === 0 ? best : play(passes.map((limit, i) => (i < kept ? limit : anyLimit(0.6))));
    for (let step = 0; step < steps; step++) {
      const next = play(change(line.limits, kept + Math.floor(rng() * (DAILY_LOTS - kept)), anyLimit(0.35)));
      if (next.score >= line.score) line = next;
    }
  }
  return best;
}

/** One step per bid, so that a slow phone can breathe in between. */
export function* reviewSteps(seed: string, mode: GameMode, played: readonly number[]): Generator<void, DailyReview> {
  const nothing: number[] = Array(DAILY_LOTS).fill(0);
  const best = bestFrom(seed, mode, { limits: nothing, score: 0 }, 0, 25, 120);
  yield;
  const limits = nothing.map((_, i) => played[i] ?? 0);
  let after: Line = { limits, score: scoreOf(seed, mode, limits) };
  let costliest: DailyReview['costliest'] = null;
  // Backwards: what was still possible before each bid, against what was still possible after it.
  for (let lot = played.length - 1; lot >= 0; lot--) {
    const before = lot === 0 && best.score > after.score ? best : bestFrom(seed, mode, after, lot, 6, 100);
    const points = before.score - after.score;
    if (points > 0 && points >= (costliest?.points ?? 0)) costliest = { lot, points, limits: before.limits };
    after = before;
    yield;
  }
  return { ...(after.score > best.score ? after : best), costliest };
}

export function reviewDaily(seed: string, mode: GameMode, played: readonly number[]): DailyReview {
  const steps = reviewSteps(seed, mode, played);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
