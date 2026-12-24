import type { User } from 'firebase/auth';
import type { ChallengeInfo, ChallengeRow } from '../engine/challenge';
import type { LearnRecord } from '../engine/learn';
import type { QuizScore } from '../engine/mapple';
import { loadMyProfile } from './cloudSync';

const START_TIMEOUT_MS = 4000;

/** Asks the server to start its clock. Null means the game can be played but not ranked. */
export async function startRankedQuiz(board: string): Promise<{ ticket: string; seed: string } | null> {
  try {
    const res = await fetch('/api/mapple/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board }),
      signal: AbortSignal.timeout(START_TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as { ticket: string; seed: string }) : null;
  } catch {
    return null;
  }
}

/** A finished run, or the signed result the server gave for it earlier. */
export type RankedProof = { ticket: string; answers: string[]; timeMs: number } | { signed: string };

/** The server's own scoring, and the code of the challenge this game can become. */
type Kept = { signed: string; challenge?: string };
export type FinishResult =
  | ({ entry: QuizScore } & Kept)
  /** Scored but not saved, because nobody is signed in. */
  | Kept
  /** A go at a challenge. */
  | { rows: ChallengeRow[]; rowId: string }
  | { message: string; canRetry: boolean };

/** `guestName` is only used without an account. */
export async function finishRankedQuiz(user: User | null, proof: RankedProof, guestName?: string): Promise<FinishResult> {
  try {
    const [idToken, displayName] = user
      ? await Promise.all([user.getIdToken(), loadMyProfile(user).then(({ profile }) => profile?.displayName)])
      : [null, guestName];
    const res = await fetch('/api/mapple/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(idToken && { Authorization: `Bearer ${idToken}` }) },
      body: JSON.stringify({ ...proof, displayName }),
    });
    const data = (await res.json()) as FinishResult & { message?: string };
    return res.ok ? data : { message: data.message ?? 'Could not save your result.', canRetry: res.status >= 429 };
  } catch {
    return { message: 'Could not reach the server.', canRetry: true };
  }
}

/** Keeps a finished game for friends. The link already works for the sender, so this runs while the share sheet is open. */
export async function saveChallenge(user: User | null, signed: string, guestName: string): Promise<string | null> {
  try {
    const [idToken, displayName] = user
      ? await Promise.all([user.getIdToken(), loadMyProfile(user).then(({ profile }) => profile?.displayName)])
      : [null, guestName];
    const res = await fetch('/api/mapple/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(idToken && { Authorization: `Bearer ${idToken}` }) },
      body: JSON.stringify({ signed, displayName }),
      keepalive: true, // the player may be in another app by now
    });
    return res.ok ? ((await res.json()) as { rowId: string }).rowId : null;
  } catch {
    return null;
  }
}

const UNREACHABLE = { message: 'Could not reach the server.' };

export async function loadChallenge(code: string): Promise<ChallengeInfo | { message: string }> {
  try {
    return (await (await fetch(`/api/mapple/challenge/${code}`)).json()) as ChallengeInfo | { message: string };
  } catch {
    return UNREACHABLE;
  }
}

/** Starts the clock and hands out the questions. */
export async function startChallenge(challenge: string): Promise<{ board: string; seed: string; ticket: string } | { message: string }> {
  try {
    const res = await fetch('/api/mapple/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challenge }) });
    return (await res.json()) as { board: string; seed: string; ticket: string } | { message: string };
  } catch {
    return UNREACHABLE;
  }
}

/** Adds what this device knows to the account, and answers with what all devices do. Null if that did not work. */
export async function syncLearn(user: User, record: LearnRecord): Promise<LearnRecord | null> {
  try {
    const res = await fetch('/api/mapple/learn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ record }),
      keepalive: true, // the tab may be closing
    });
    return res.ok ? ((await res.json()) as { record: LearnRecord }).record : null;
  } catch {
    return null;
  }
}

/** The best scores of a board, or null when they cannot be loaded. */
export async function loadQuizBoard(board: string): Promise<QuizScore[] | null> {
  try {
    const res = await fetch(`/api/mapple/leaderboard?board=${board}`);
    return res.ok ? ((await res.json()) as { items: QuizScore[] }).items : null;
  } catch {
    return null;
  }
}
