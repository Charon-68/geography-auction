import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { CHALLENGE_CODE, CHALLENGE_LETTERS, withRow, type Challenge, type ChallengeInfo, type ChallengeRow } from '../src/engine/challenge';
import { GAP_DAYS, parseLearnRecord } from '../src/engine/learn';
import { formatClock, isAnswerList, isOpenBoard, quizForBoard, quizTotal, regionCodes, scoreQuiz, titleOf, type QuizPick } from '../src/engine/mapple';
import { Remembered, type DurableMatchLedger, type VerifiedFirebaseUser } from './firebaseAdmin';

/** How long after the last second a result may still arrive. */
const LATE_MS = 20_000;
/** A claimed time may be this much shorter than what the server saw. The rest is the network's. */
const NETWORK_MS = 3_000;
/** Nobody reads a question and answers it faster than this. */
const MIN_MS_PER_ANSWER = 400;
const RESULT_TTL_MS = 24 * 60 * 60_000;

interface Ticket {
  kind: 'ticket';
  board: string;
  seed: string;
  startedAt: number;
  /** The code of the challenge it belongs to. */
  challenge?: string;
}

interface Result {
  kind: 'result';
  board: string;
  seed: string;
  challenge?: string;
  score: number;
  total: number;
  timeMs: number;
  endedAt: number;
}

interface MappleDeps {
  secret: string;
  ledger: DurableMatchLedger;
  /** The signed-in player, null for a guest, or 'invalid' for a token that does not check out. */
  whoIs: (req: Request) => Promise<VerifiedFirebaseUser | null | 'invalid'>;
  submittedName: (raw: unknown, accountName: string) => string;
  /** Counts one more `what` from this address (or none, with `by` 0) and tells whether that is too many. */
  isTooMany: (req: Request, what: string, max: number, windowMs: number, by?: number) => boolean;
  /** Told about every daily result that counts, after it is saved. */
  onDaily: (uid: string, dayKey: string, rightAnswers: number) => Promise<void>;
}

const DAY_MS = 86_400_000;
const isDaily = (board: string) => board.startsWith('daily_');

/** Answers with what a chat app may show of a challenge link, or null if there is no such challenge. */
export type DescribeChallenge = (req: Request, code: string) => Promise<{ title: string; description: string } | null>;

export function mountMapple(app: Express, { secret, ledger, whoIs, submittedName, onDaily, isTooMany }: MappleDeps): { describeChallenge: DescribeChallenge } {
  const mac = (body: string) => crypto.createHmac('sha256', secret).update(`mapple.${body}`).digest();
  const seal = (payload: Ticket | Result): string => {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${mac(body).toString('base64url')}`;
  };
  const unseal = <T extends Ticket | Result>(raw: unknown, kind: T['kind']): T | null => {
    if (typeof raw !== 'string' || raw.length > 1000) return null;
    const [body, sig = ''] = raw.split('.');
    const given = Buffer.from(sig, 'base64url');
    const expected = mac(body);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as T;
    return payload.kind === kind ? payload : null;
  };

  /** Short names made from longer secrets: always the same one, and nobody can guess the secret from it. */
  const letters = (text: string, length: number) => [...mac(text).subarray(0, length)].map((byte) => CHALLENGE_LETTERS[byte % CHALLENGE_LETTERS.length]).join('');
  /** Every ranked game could become a challenge. It is only stored once somebody sends it. */
  const codeOf = ({ board, seed, score, timeMs, endedAt }: Result) => letters(`challenge ${board} ${seed} ${score} ${timeMs} ${endedAt}`, 7);
  /** One row per account, or per `go` for a guest. */
  const rowOf = (result: Result, code: string, user: VerifiedFirebaseUser | null, name: unknown, go: unknown = 'the first'): ChallengeRow => ({
    id: letters(`row ${code} ${user?.uid ?? go}`, 10),
    displayName: submittedName(name, user?.displayName || 'Somebody'),
    score: result.score,
    total: result.total,
    timeMs: result.timeMs,
  });
  const infoOf = (code: string, { board, rows }: Challenge): ChallengeInfo => ({ code, board, rows });
  const challenges = new Remembered<Challenge>();
  const changeChallenge = async (code: string, change: (stored: Challenge | null) => Challenge | null) => {
    const challenge = await ledger.updateChallenge(code, change);
    if (challenge) challenges.set(code, challenge);
    return challenge;
  };
  /** Throws for an address that keeps guessing: a code that leads nowhere costs a read each time. */
  const readChallenge = async (req: Request, code: unknown): Promise<Challenge | null> => {
    if (typeof code !== 'string' || !CHALLENGE_CODE.test(code)) return null;
    const known = challenges.get(code);
    if (known) return known;
    if (isTooMany(req, 'wrong code', 20, 60_000, 0)) throw new Error('too many wrong codes');
    const challenge = await changeChallenge(code, () => null);
    if (!challenge) isTooMany(req, 'wrong code', 20, 60_000);
    return challenge;
  };
  const cannotLoad = (res: Response, err: unknown) => {
    console.error('Challenge read failed:', err instanceof Error ? err.message : 'unknown error');
    res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not load the challenge right now.' });
  };

  app.post('/api/mapple/start', async (req, res) => {
    if (req.body?.challenge !== undefined) {
      const { challenge: code } = req.body;
      try {
        const challenge = await readChallenge(req, code);
        if (!challenge) {
          res.status(404).json({ ok: false, code: 'CHALLENGE_NOT_FOUND', message: 'That challenge was not found.' });
          return;
        }
        const { board, seed } = challenge;
        res.json({ ok: true, board, seed, ticket: seal({ kind: 'ticket', board, seed, startedAt: Date.now(), challenge: code }) });
      } catch (err) {
        cannotLoad(res, err);
      }
      return;
    }
    const board: unknown = req.body?.board;
    if (!isOpenBoard(board)) {
      res.status(400).json({ ok: false, code: 'BOARD_CLOSED', message: 'That quiz is not open.' });
      return;
    }
    const seed = crypto.randomBytes(8).toString('hex');
    res.json({ ok: true, seed, ticket: seal({ kind: 'ticket', board, seed, startedAt: Date.now() }) });
  });

  /** Scores a finished run. The browser's own score is never asked for. */
  const judge = (body: Record<string, unknown>): Result | string => {
    if (body.signed !== undefined) {
      const result = unseal<Result>(body.signed, 'result');
      if (!result) return 'This result is not valid.';
      return Date.now() - result.endedAt > RESULT_TTL_MS ? 'This result is too old to save.' : result;
    }
    const ticket = unseal<Ticket>(body.ticket, 'ticket');
    const quiz = ticket && quizForBoard(ticket.board, ticket.seed);
    const { answers, timeMs: claimed } = body;
    if (!quiz || !isAnswerList(answers, quiz) || typeof claimed !== 'number' || !Number.isFinite(claimed)) {
      return 'This result is not valid.';
    }
    const now = Date.now();
    const elapsed = now - ticket.startedAt;
    if (elapsed > quiz.limitMs! + LATE_MS) return 'This result arrived too late to be ranked.';
    const score = scoreQuiz(quiz, answers);
    if (elapsed < score * MIN_MS_PER_ANSWER) return 'This result is not valid.';
    const timeMs = Math.round(Math.min(quiz.limitMs!, elapsed, Math.max(claimed, elapsed - NETWORK_MS)));
    return { kind: 'result', board: ticket.board, seed: ticket.seed, challenge: ticket.challenge, score, total: quizTotal(quiz), timeMs, endedAt: now };
  };

  app.post('/api/mapple/finish', async (req, res) => {
    const body: Record<string, unknown> = req.body && typeof req.body === 'object' ? req.body : {};
    const user = await whoIs(req);
    if (user === 'invalid') {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in with Google again to save your score.' });
      return;
    }
    const result = judge(body);
    if (typeof result === 'string') {
      res.status(400).json({ ok: false, code: 'INVALID_RESULT', message: result });
      return;
    }
    if (result.challenge) {
      // Its questions may have been seen before, so it counts among friends and on no leaderboard.
      const code = result.challenge;
      const row = rowOf(result, code, user, body.displayName, body.ticket);
      try {
        const challenge = await changeChallenge(code, (stored) => stored && withRow(stored, row));
        res.json({ ok: true, rows: challenge?.rows ?? [row], rowId: row.id });
      } catch (err) {
        console.error('Challenge result failed:', err instanceof Error ? err.message : 'unknown error');
        res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save your score right now.' });
      }
      return;
    }
    // shortcut: a signed result is not tied to one account, bind it to one if scores ever matter
    const kept = { signed: seal(result), ...(!isDaily(result.board) && result.seed && result.score > 0 && { challenge: codeOf(result) }) };
    if (!user) {
      res.json({ ok: true, ...kept });
      return;
    }
    if (!isOpenBoard(result.board)) {
      res.status(400).json({ ok: false, code: 'BOARD_CLOSED', message: 'That day has closed.' });
      return;
    }
    const { board, score, total, timeMs } = result;
    try {
      const displayName = submittedName(body.displayName, user.displayName);
      const entry = await ledger.saveQuizScore(board, user.uid, { displayName, score, total, timeMs });
      if (isDaily(board)) await onDaily(user.uid, board.slice('daily_'.length), entry.score);
      res.json({ ok: true, entry, ...kept });
    } catch (err) {
      console.error('Mapple persistence failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save your score right now.' });
    }
  });

  /** Keeps a finished game for friends to play as well. */
  app.post('/api/mapple/challenge', async (req, res) => {
    const user = await whoIs(req);
    const result = unseal<Result>(req.body?.signed, 'result');
    if (!result?.seed || isDaily(result.board) || result.score === 0 || user === 'invalid') {
      res.status(400).json({ ok: false, code: 'INVALID_RESULT', message: 'This result is not valid.' });
      return;
    }
    if (isTooMany(req, 'challenge', 20, 60_000)) {
      res.status(429).json({ ok: false, code: 'RATE_LIMITED', message: 'Too many challenges at once. Wait a minute.' });
      return;
    }
    const code = codeOf(result);
    const row = rowOf(result, code, user, req.body.displayName);
    const { board, seed } = result;
    try {
      const challenge = await changeChallenge(code, (stored) => stored ?? { board, seed, createdAt: Date.now(), rows: [row] });
      res.json({ ok: true, ...infoOf(code, challenge!), rowId: row.id });
    } catch (err) {
      console.error('Challenge failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save the challenge right now.' });
    }
  });

  app.get('/api/mapple/challenge/:code', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const challenge = await readChallenge(req, req.params.code);
      if (challenge) res.json({ ok: true, ...infoOf(req.params.code, challenge) });
      else res.status(404).json({ ok: false, code: 'CHALLENGE_NOT_FOUND', message: 'That challenge was not found.' });
    } catch (err) {
      cannotLoad(res, err);
    }
  });

  /** What this account knows from the Learn page: takes what one device knows, answers with what all of them do. */
  app.post('/api/mapple/learn', async (req, res) => {
    const user = await whoIs(req);
    if (!user || user === 'invalid') {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in first.' });
      return;
    }
    const record = parseLearnRecord(req.body?.record, regionCodes('world'), Date.now() + (GAP_DAYS.at(-1)! + 1) * DAY_MS);
    try {
      res.json({ ok: true, record: await ledger.mergeLearn(user.uid, record) });
    } catch (err) {
      console.error('Learn record failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save what you learned right now.' });
    }
  });

  app.get('/api/mapple/leaderboard', async (req, res) => {
    const board: unknown = req.query.board;
    // Only real boards, so made-up names cannot spend the free read quota.
    if (!isOpenBoard(board)) {
      res.status(400).json({ ok: false, code: 'BOARD_CLOSED', message: 'That leaderboard is not open.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      res.json({ ok: true, items: await ledger.getQuizBoard(board) });
    } catch (err) {
      console.error('Mapple leaderboard read failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not load the leaderboard right now.' });
    }
  });

  return {
    describeChallenge: async (req, code) => {
      const challenge = await readChallenge(req, code);
      if (!challenge) return null;
      const [first] = challenge.rows;
      const [mode, region] = challenge.board.split('_');
      return {
        title: `${first.displayName} got ${first.score} of ${first.total}. Beat that.`,
        description: `${titleOf({ mode, region } as QuizPick)}, in ${formatClock(first.timeMs)}. The same questions for you, one try.`,
      };
    },
  };
}
