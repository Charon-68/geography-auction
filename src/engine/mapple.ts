import { COUNTRIES } from '../data/countries';
import { createSeededRng, getUtcDayKey, isOpenDay, seededShuffle } from './daily';
import { quickQuestions } from './quickGames';

export const QUIZ_MODES = ['all', 'find', 'name', 'flag', 'pick'] as const;
/** Ten questions about the whole world, with a reason after every answer. Made in `quickGames.ts`. */
export const QUICK_MODES = ['border', 'odd', 'order'] as const;
export type QuickMode = (typeof QUICK_MODES)[number];
export type QuizMode = (typeof QUIZ_MODES)[number] | QuickMode;
/** What a single question can ask. `all` has no questions: any country counts at any time. */
export type QuestionKind = Exclude<QuizMode, 'all'>;

export const QUIZ_REGIONS = ['world', 'africa', 'asia', 'europe', 'north-america', 'south-america', 'oceania'] as const;
export type QuizRegion = (typeof QUIZ_REGIONS)[number];

export const MODE_LABELS: Record<QuizMode, string> = {
  all: 'Name them all',
  find: 'Find it',
  name: 'Name it',
  flag: 'Name the flag',
  pick: 'Pick the flag',
  border: 'Neighbours',
  odd: 'Odd one out',
  order: 'Order it',
};
export const REGION_LABELS: Record<QuizRegion, string> = {
  world: 'World',
  africa: 'Africa',
  asia: 'Asia',
  europe: 'Europe',
  'north-america': 'North America',
  'south-america': 'South America',
  oceania: 'Oceania',
};

export interface QuizPick {
  mode: QuizMode;
  region: QuizRegion;
}

export interface Question {
  kind: QuestionKind;
  /** ISO code of the answer. */
  code: string;
  /** The four to choose from, for `pick`, `border` and `odd`. */
  options?: string[];
  /** What `border` and `odd` ask about: a country code, or the name of a continent. */
  of?: string;
  /** `odd`: what the other three have in common. */
  rule?: 'landlocked' | 'coast' | 'alone' | 'continent' | 'touch';
  by?: 'size' | 'people';
  /** `order`: the countries already in place, biggest first. */
  placed?: string[];
  /** The right answer where it is not `code`. In `order`: the country just below the right gap, or `code` for the bottom one. */
  answer?: string;
}

export interface Quiz {
  region: QuizRegion;
  /** Every country that can be an answer. */
  codes: readonly string[];
  /** Null for `all`. */
  questions: Question[] | null;
  /** Null for practice, which has no clock. */
  limitMs: number | null;
}

/** One line on a leaderboard. */
export interface QuizScore {
  displayName: string;
  score: number;
  total: number;
  timeMs: number;
}

export const DAILY_QUESTIONS = 10;
export const RACE_QUESTIONS = 20;
const SECONDS_PER_COUNTRY = 7;

/** Pairs with the same flag but for a shade or its proportions. */
export const TWIN_FLAGS: Record<string, string> = { TD: 'RO', RO: 'TD', ID: 'MC', MC: 'ID' };

const NAMES = new Map(COUNTRIES.map((c) => [c.isoCode!, c.name]));
const CODES_BY_REGION = Object.fromEntries(
  QUIZ_REGIONS.map((region) => [
    region,
    COUNTRIES.filter((c) => region === 'world' || c.region === REGION_LABELS[region]).map((c) => c.isoCode!),
  ])
) as Record<QuizRegion, string[]>;

export function isQuick(mode: QuizMode): mode is QuickMode {
  return QUICK_MODES.includes(mode as QuickMode);
}

export function titleOf({ mode, region }: QuizPick): string {
  return isQuick(mode) ? MODE_LABELS[mode] : `${MODE_LABELS[mode]} · ${REGION_LABELS[region]}`;
}

export function regionCodes(region: QuizRegion): readonly string[] {
  return CODES_BY_REGION[region];
}

/** The continent a country is counted under. */
export function continentOf(code: string): QuizRegion {
  return QUIZ_REGIONS.find((r) => r !== 'world' && CODES_BY_REGION[r].includes(code)) ?? 'world';
}

export function countryName(code: string): string {
  return NAMES.get(code) ?? code;
}

function limitFor(count: number): number {
  return Math.ceil((count * SECONDS_PER_COUNTRY) / 60) * 60_000;
}

function flagOptions(code: string, from: readonly string[], rng: () => number): string[] {
  const options = [code];
  for (const other of seededShuffle([...from], rng)) {
    if (options.length === 4) break;
    if (!options.includes(other) && !options.includes(TWIN_FLAGS[other])) options.push(other);
  }
  return seededShuffle(options, rng);
}

export function buildQuiz(mode: QuizMode, region: QuizRegion, seed: string, maxQuestions = Infinity): Quiz {
  const codes = regionCodes(region);
  if (mode === 'all') {
    return { region, codes, questions: null, limitMs: region === 'world' ? 15 * 60_000 : limitFor(codes.length) };
  }
  const rng = createSeededRng(`mapple:${mode}:${region}:${seed}`);
  if (isQuick(mode)) {
    const questions = quickQuestions(mode, rng);
    return { region, codes, questions, limitMs: limitFor(questions.length) };
  }
  const questions = seededShuffle([...codes], rng)
    .slice(0, maxQuestions)
    .map((code) => ({
      kind: mode,
      code,
      // Flags of one continent are the ones people mix up.
      ...(mode === 'pick' && { options: flagOptions(code, regionCodes(continentOf(code)), rng) }),
    }));
  return { region, codes, questions, limitMs: limitFor(questions.length) };
}

export function raceQuiz({ mode, region }: QuizPick, seed: string): Quiz {
  return buildQuiz(mode, region, seed, mode === 'all' ? Infinity : RACE_QUESTIONS);
}

/** The missed questions again, without a clock. */
export function practiceQuiz(questions: Question[], region: QuizRegion = 'world'): Quiz {
  return { region, codes: regionCodes(region), questions, limitMs: null };
}

function buildDailyQuiz(dayKey: string): Quiz {
  const rng = createSeededRng(`mapple-daily-v1:${dayKey}`);
  const kinds: QuestionKind[] = ['find', 'pick', 'name', 'flag'];
  const codes = regionCodes('world');
  const questions = seededShuffle([...codes], rng)
    .slice(0, DAILY_QUESTIONS)
    .map((code, i) => {
      const kind = kinds[i % kinds.length];
      return { kind, code, ...(kind === 'pick' && { options: flagOptions(code, regionCodes(continentOf(code)), rng) }) };
    });
  return { region: 'world', codes, questions, limitMs: limitFor(DAILY_QUESTIONS) };
}

export function isQuizPick(raw: unknown): raw is QuizPick {
  const pick = raw as QuizPick | null | undefined;
  if (QUICK_MODES.includes(pick?.mode as QuickMode)) return pick?.region === 'world';
  return (QUIZ_MODES as readonly unknown[]).includes(pick?.mode) && QUIZ_REGIONS.includes(pick?.region as QuizRegion);
}

/** Names the leaderboard a result belongs to, and with a seed the quiz itself. */
export function boardOf({ mode, region }: QuizPick): string {
  return `${mode}_${region}`;
}

export function dailyBoard(dayKey = getUtcDayKey()): string {
  return `daily_${dayKey}`;
}

function boardDay(board: string): string | null {
  const day = /^daily_(\d{4}-\d{2}-\d{2})$/.exec(board)?.[1];
  return day && !Number.isNaN(Date.parse(day)) ? day : null;
}

/** Rebuilds the quiz of a board, or null for a board that does not exist. */
export function quizForBoard(board: unknown, seed: string): Quiz | null {
  if (typeof board !== 'string') return null;
  const day = boardDay(board);
  if (day) return buildDailyQuiz(day);
  const [mode, region, ...rest] = board.split('_');
  const pick = { mode, region };
  return rest.length === 0 && isQuizPick(pick) ? buildQuiz(pick.mode, pick.region, seed) : null;
}

/** A daily board closes with its day; the others never do. */
export function isOpenBoard(board: unknown, now = Date.now()): board is string {
  if (typeof board !== 'string') return false;
  const day = boardDay(board);
  return day ? isOpenDay(day, now) : quizForBoard(board, '') !== null;
}

export function quizTotal(quiz: Quiz): number {
  return quiz.questions?.length ?? quiz.codes.length;
}

/** Whether untrusted input could be a run's answers: country codes, or '' for a skip. */
export function isAnswerList(raw: unknown, quiz: Quiz): raw is string[] {
  return Array.isArray(raw) && raw.length <= quizTotal(quiz) && raw.every((a) => typeof a === 'string' && /^([A-Z]{2})?$/.test(a));
}

export function isRight(question: Question, answer: string | undefined): boolean {
  return answer === (question.answer ?? question.code) || (question.kind === 'flag' && answer !== undefined && answer === TWIN_FLAGS[question.code]);
}

/** Codes that were not answered correctly, the ones never reached included. */
export function missedCodes(quiz: Quiz, answers: string[]): string[] {
  return quiz.questions
    ? quiz.questions.filter((q, i) => !isRight(q, answers[i])).map((q) => q.code)
    : quiz.codes.filter((code) => !answers.includes(code));
}

export function scoreQuiz(quiz: Quiz, answers: string[]): number {
  return quizTotal(quiz) - missedCodes(quiz, answers).length;
}

export function isComplete(quiz: Quiz, answers: string[]): boolean {
  return quiz.questions ? answers.length >= quiz.questions.length : missedCodes(quiz, answers).length === 0;
}

/** Most right first, then the least time. No quiz comes close to 10 million ms. */
export function sortValue({ score, timeMs }: Pick<QuizScore, 'score' | 'timeMs'>): number {
  return score * 10_000_000 - timeMs;
}

/** 61400 -> "1:01". */
export function formatClock(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
