import crypto from 'node:crypto';
import type { Express, Request } from 'express';
import { GAP_DAYS, parseLearnRecord } from '../src/engine/learn';
import { isAnswerList, isOpenBoard, quizForBoard, quizTotal, regionCodes, scoreQuiz } from '../src/engine/mapple';
import type { DurableMatchLedger, VerifiedFirebaseUser } from './firebaseAdmin';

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
}

interface Result {
  kind: 'result';
  board: string;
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
  /** Told about every daily result that counts, after it is saved. */
  onDaily: (uid: string, dayKey: string, rightAnswers: number) => Promise<void>;
}

export function mountMapple(app: Express, { secret, ledger, whoIs, submittedName, onDaily }: MappleDeps): void {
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

  app.post('/api/mapple/start', (req, res) => {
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
    return { kind: 'result', board: ticket.board, score, total: quizTotal(quiz), timeMs, endedAt: now };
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
    if (!user) {
      // shortcut: a signed result is not tied to one account, bind it to one if scores ever matter
      res.json({ ok: true, signed: seal(result) });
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
      if (board.startsWith('daily_')) await onDaily(user.uid, board.slice('daily_'.length), entry.score);
      res.json({ ok: true, entry });
    } catch (err) {
      console.error('Mapple persistence failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save your score right now.' });
    }
  });

  /** What this account knows from the Learn page: takes what one device knows, answers with what all of them do. */
  app.post('/api/mapple/learn', async (req, res) => {
    const user = await whoIs(req);
    if (!user || user === 'invalid') {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in first.' });
      return;
    }
    const record = parseLearnRecord(req.body?.record, regionCodes('world'), Date.now() + (GAP_DAYS.at(-1)! + 1) * 86_400_000);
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
}
