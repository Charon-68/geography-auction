import { parseLearnRecord, type LearnRecord } from '../engine/learn';
import { dailyBoard, isAnswerList, isOpenBoard, quizForBoard, regionCodes, sortValue, type QuizScore } from '../engine/mapple';
import type { DailyPlayer } from './dailySave';

/** One game on a board: enough to play on, show the result again, or send it later. */
export interface MappleRun {
  board: string;
  seed: string;
  /** Null when the server could not start its clock, so the result cannot be ranked. */
  ticket: string | null;
  startedAt: number;
  answers: string[];
  /** Set once the game is over. */
  timeMs: number | null;
  /** The server's own scoring of a guest's game, to save after signing in. */
  signed?: string;
  /** The code of the challenge this game can become. */
  challenge?: string;
  /** What the server stored. */
  entry?: QuizScore;
  /** The account it belongs to. A guest's has none. */
  uid?: string;
}

type Best = Pick<QuizScore, 'score' | 'timeMs'>;

const BEST_KEY = 'meridian_mapple_best_v1';
const DAILY_KEY = 'meridian_mapple_daily_v1';
const CHALLENGES_KEY = 'meridian_mapple_challenges_v1';
const MAX_CHALLENGES = 30;
const LEARN_KEY = 'meridian_mapple_learn_v1';

export function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the game still works, it is just not remembered.
  }
}

export function loadBest(board: string): Best | null {
  const best = (read(BEST_KEY) as Record<string, Best> | null)?.[board];
  return best && Number.isFinite(best.score) && Number.isFinite(best.timeMs) ? best : null;
}

/** Keeps the result if it beats this browser's best, and says whether it did. */
export function recordBest(board: string, result: Best): boolean {
  const old = loadBest(board);
  if (result.score === 0 || (old && sortValue(old) >= sortValue(result))) return false;
  write(BEST_KEY, { ...(read(BEST_KEY) as object | null), [board]: { score: result.score, timeMs: result.timeMs } });
  return true;
}

/** What several people kept in this browser: one for each account and one for guests, the last player's first. */
export function readShared<T extends { uid?: string }>(key: string): T[] {
  const kept = read(key) as T | T[] | null;
  return (Array.isArray(kept) ? kept : [kept]).filter((one): one is T => Boolean(one)); // a single one was stored until 2026-12-25
}

/** A player's own, or a guest's, who takes it along when signing in. */
export function pickShared<T extends { uid?: string }>(all: T[], player: DailyPlayer): T | undefined {
  if (player === undefined) return all[0];
  return all.find((kept) => kept.uid === (player ?? undefined)) ?? all.find((kept) => !kept.uid);
}

function isOpenRun(run: MappleRun): boolean {
  const quiz = isOpenBoard(run.board) ? quizForBoard(run.board, '') : null;
  return quiz !== null && isAnswerList(run.answers, quiz) && Number.isFinite(run.startedAt) && (run.board === dailyBoard() || !run.entry);
}

const dailyRuns = () => readShared<MappleRun>(DAILY_KEY).filter(isOpenRun);

/** Today's daily, or yesterday's while it can still be sent. */
export function loadDailyRun(player?: DailyPlayer): MappleRun | null {
  const run = pickShared(dailyRuns(), player);
  return run ? { ...run, uid: player === undefined ? run.uid : (player ?? undefined) } : null;
}

export function storeDailyRun(run: MappleRun): void {
  const isSame = (old: MappleRun) => old.uid === run.uid || (!old.uid && old.startedAt === run.startedAt);
  write(DAILY_KEY, [run, ...dailyRuns().filter((old) => !isSame(old))]);
}

/** A go at a challenge. `rowId` is its line in the table, once the server has it. */
export type ChallengeRun = Pick<MappleRun, 'board' | 'seed' | 'ticket' | 'startedAt' | 'answers' | 'timeMs'> & { rowId?: string };

const challengeRuns = () => (Array.isArray(read(CHALLENGES_KEY)) ? (read(CHALLENGES_KEY) as { code: string; run: ChallengeRun }[]) : []);

/** Whoever has played a challenge, or made it, knows the questions: they get the table. */
export function loadChallengeRun(code: string): ChallengeRun | null {
  const run = challengeRuns().find((c) => c?.code === code)?.run;
  const quiz = run && quizForBoard(run.board, run.seed);
  return quiz && isAnswerList(run.answers, quiz) && Number.isFinite(run.startedAt) ? run : null;
}

export function storeChallengeRun(code: string, { board, seed, ticket, startedAt, answers, timeMs, rowId }: ChallengeRun): void {
  const run = { board, seed, ticket, startedAt, answers, timeMs, rowId };
  write(CHALLENGES_KEY, [{ code, run }, ...challengeRuns().filter((c) => c?.code !== code)].slice(0, MAX_CHALLENGES));
}

type Learned = LearnRecord & { uid?: string };

/** What a player knows from the Learn page. */
export function loadLearn(player?: DailyPlayer): LearnRecord {
  return parseLearnRecord(pickShared(readShared<Learned>(LEARN_KEY), player), regionCodes('world'));
}

export function storeLearn(record: LearnRecord, player?: DailyPlayer): void {
  const all = readShared<Learned>(LEARN_KEY);
  const own = pickShared(all, player);
  const uid = player === undefined ? own?.uid : (player ?? undefined);
  write(LEARN_KEY, [{ ...record, uid }, ...all.filter((kept) => kept !== own && kept.uid !== uid)]);
}
