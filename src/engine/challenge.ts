import { sortValue, type QuizScore } from './mapple';

/** One person's go at a challenge. */
export interface ChallengeRow extends QuizScore {
  id: string;
}

/** A finished quiz that friends can play as well, with the same questions. */
export interface Challenge {
  board: string;
  seed: string;
  createdAt: number;
  /** Best first. */
  rows: ChallengeRow[];
}

/** What a browser gets to see. The seed comes with the clock. */
export interface ChallengeInfo {
  code: string;
  board: string;
  rows: ChallengeRow[];
}

/** No letters or digits that look alike. */
export const CHALLENGE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CHALLENGE_CODE = new RegExp(`^[${CHALLENGE_LETTERS}]{7}$`);
const MAX_ROWS = 50;

/** The first go stands. */
export function withRow(challenge: Challenge, row: ChallengeRow): Challenge {
  if (challenge.rows.some((r) => r.id === row.id)) return challenge;
  return { ...challenge, rows: [...challenge.rows, row].sort((a, b) => sortValue(b) - sortValue(a)).slice(0, MAX_ROWS) };
}
