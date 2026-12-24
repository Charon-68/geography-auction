import { parseLearnRecord, type LearnRecord } from '../engine/learn';
import { dailyBoard, isAnswerList, isOpenBoard, quizForBoard, regionCodes, sortValue, type QuizScore } from '../engine/mapple';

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
  /** What the server stored, and for which account. */
  entry?: QuizScore;
  uid?: string;
}

type Best = Pick<QuizScore, 'score' | 'timeMs'>;

const BEST_KEY = 'meridian_mapple_best_v1';
const DAILY_KEY = 'meridian_mapple_daily_v1';
const LEARN_KEY = 'meridian_mapple_learn_v1';

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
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

/** Today's daily, or yesterday's while it can still be sent. */
export function loadDailyRun(uid?: string): MappleRun | null {
  const run = read(DAILY_KEY) as MappleRun | null;
  if (!run || !isOpenBoard(run.board)) return null;
  const quiz = quizForBoard(run.board, '');
  if (!quiz || !isAnswerList(run.answers, quiz) || !Number.isFinite(run.startedAt)) return null;
  if (run.board !== dailyBoard() && run.entry) return null;
  // Someone else's saved result must not stop this account from playing.
  return run.uid && uid && run.uid !== uid ? null : run;
}

export function storeDailyRun(run: MappleRun): void {
  write(DAILY_KEY, run);
}

const learnOwner = () => (read(LEARN_KEY) as { uid?: string } | null)?.uid;

/** What this browser's player knows from the Learn page. Another account starts with nothing here. */
export function loadLearn(uid?: string): LearnRecord {
  const owner = learnOwner();
  return parseLearnRecord(uid && owner && owner !== uid ? null : read(LEARN_KEY), regionCodes('world'));
}

export function storeLearn(record: LearnRecord, uid = learnOwner()): void {
  write(LEARN_KEY, { ...record, uid });
}
