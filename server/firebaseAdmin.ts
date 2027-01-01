import crypto from 'node:crypto';
import fs from 'node:fs';
import { getApp, getApps, initializeApp, cert, applicationDefault, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { isCommissionId, isRankedMatch } from '../src/engine/commissions';
import { asGameMode, type CommissionId, type GameMode } from '../src/types/game';
import { getUtcDayKey } from '../src/engine/daily';
import type { Challenge } from '../src/engine/challenge';
import { membersHere, type Crew, type CrewWeek } from '../src/engine/crew';
import { mergeClub, parseClub, type Club } from '../src/engine/club';
import { mergeLearn, type LearnRecord } from '../src/engine/learn';
import { sortValue, type QuizScore } from '../src/engine/mapple';
import { envValue } from '../src/lib/envValue';
import type { DailyEntry, ServerLeaderboardEntry, ServerVerifiedMatch } from '../src/types/multiplayer';
import { HangoutStore } from './hangoutStore';
import { NoteStore } from './notes';
import { RoomStore } from './roomStore';

export interface VerifiedFirebaseUser {
  uid: string;
  displayName: string;
  emailVerified: boolean;
}

export interface MatchSubmissionWriteInput {
  entryId: string;
  receiptKey: string;
  nonceKey: string;
  receiptId: string;
  nonce: string;
  ownerUid: string;
  displayName: string;
  mode: GameMode;
  commission: CommissionId;
  hotPotato?: true;
  championName: string;
  championScore: number;
  playerScore: number;
  maxScore: number;
  normalizedPct: number;
  playerCount: number;
  citiesPerPlayer: number;
  mvpName: string;
  mvpScore: number;
  won: boolean;
  playedAt: string;
  createdAtMs: number;
}

export interface DailyWriteInput {
  dayKey: string;
  ownerUid: string;
  displayName: string;
  mode: GameMode;
  score: number;
  rank: number;
}

export class ReplayDetectedError extends Error {
  constructor(message = 'This match receipt has already been submitted.') {
    super(message);
    this.name = 'ReplayDetectedError';
  }
}

/** Who is in a crew, who was, and the code that opens it. */
type CrewField = 'memberUids' | 'formerUids' | 'code';

export interface DurableMatchLedger {
  readonly mode: 'firestore' | 'memory';
  submitVerifiedMatch(input: MatchSubmissionWriteInput): Promise<{
    match: ServerVerifiedMatch;
    leaderboardEntry: ServerLeaderboardEntry | null;
  }>;
  isReplayed(receiptKey: string, nonceKey: string): Promise<boolean>;
  getLeaderboard(mode: 'all' | GameMode, maxItems: number): Promise<ServerLeaderboardEntry[]>;
  getMyVerifiedMatches(ownerUid: string, maxItems: number): Promise<ServerVerifiedMatch[]>;
  /** Stores a player's first result of the day. A later one changes nothing and returns the first. */
  submitDaily(input: DailyWriteInput): Promise<{ entry: DailyEntry; alreadyPlayed: boolean }>;
  getDailyLeaderboard(dayKey: string): Promise<DailyEntry[]>;
  /** Keeps a player's best Mapple score on a board, or their first on a daily board. Returns the one that counts. */
  saveQuizScore(board: string, uid: string, score: QuizScore): Promise<QuizScore>;
  getQuizBoard(board: string): Promise<QuizScore[]>;
  /** Adds to what an account knows from the Learn page, and answers with all of it. */
  mergeLearn(uid: string, record: LearnRecord): Promise<LearnRecord>;
  /** Adds to an account's Squadle club, and answers with all of it. */
  mergeClub(uid: string, club: Club): Promise<Club>;
  /** Like `updateCrew`, for a challenge. */
  updateChallenge(code: string, change: (challenge: Challenge | null) => Challenge | null): Promise<Challenge | null>;
  /** The crews a player is in, those they have left, or the one an invite code opens. */
  crewsWhere(field: CrewField, value: string): Promise<Crew[]>;
  /** Changes or starts a crew in one transaction. `change` gets what is stored and returns the new version, or null to leave it. It may run twice, or throw to stop. */
  updateCrew(id: string, change: (crew: Crew | null) => Crew | null): Promise<Crew | null>;
  /** Removes a crew with all its weeks. */
  deleteCrew(id: string): Promise<void>;
  /** Weeks by their Monday. One without results is empty, never missing. */
  loadWeeks(crewId: string, mondays: string[]): Promise<Record<string, CrewWeek>>;
  /** Like `updateCrew`, for one week. */
  updateWeek(crewId: string, monday: string, change: (week: CrewWeek) => CrewWeek | null): Promise<CrewWeek>;
}

/** The longest list anybody can ask for. Shorter ones are cut from it. */
export const LEADERBOARD_SIZE = 50;
const MAX_VERIFIED_MATCHES_MEM = 1000;
const MAX_LEADERBOARD_ENTRIES_MEM = 500;
const MAX_USED_KEYS_MEM = 5000;
/**
 * Only this server writes the leaderboards, and a new score clears its board from the cache. So these can be long, and have
 * to be: the free database gives 50,000 reads a day.
 */
const LEADERBOARD_CACHE_TTL_MS = 10 * 60_000;
/** Mapple has 35 boards. */
const QUIZ_CACHE_TTL_MS = 60 * 60_000;
const CREW_CACHE_TTL_MS = 60_000;
const CREW_CACHE_SIZE = 500;
const NO_RESULTS: CrewWeek = { results: {}, nights: [] };
const DAILY_BOARD_SIZE = 20;
const FIRESTORE_ALREADY_EXISTS = 6; // gRPC status
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface AdminContext {
  projectId: string;
  auth: Auth | null;
  db: Firestore | null;
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const projectId = typeof parsed.project_id === 'string' ? parsed.project_id : '';
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email : '';
    const privateKeyRaw = typeof parsed.private_key === 'string' ? parsed.private_key : '';
    if (!projectId || !clientEmail || !privateKeyRaw) {
      console.warn('SECURITY: FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields.');
      return null;
    }
    return {
      projectId,
      clientEmail,
      // Support Render env vars where newlines are escaped as \\n.
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
  } catch {
    console.warn('SECURITY: Could not parse FIREBASE_SERVICE_ACCOUNT_JSON; falling back to memory mode.');
    return null;
  }
}

function hasValidAdcFile(): boolean {
  const p = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (!p) return false;
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Player';
  return (
    raw
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40) || 'Player'
  );
}

function initAdminContext(): AdminContext {
  const envProjectId = envValue(process.env.FIREBASE_PROJECT_ID);
  const validEnvProjectId = /^[a-z0-9-]+$/.test(envProjectId) ? envProjectId : '';
  const serviceAccount = parseServiceAccountFromEnv();
  const databaseId = envValue(process.env.FIRESTORE_DATABASE_ID);

  const resolvedProjectId = serviceAccount?.projectId || validEnvProjectId;

  if (serviceAccount || hasValidAdcFile()) {
    try {
      const app = getApps().length
        ? getApp()
        : initializeApp({
            credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
            ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
          });
      const db =
        databaseId && databaseId !== '(default)'
          ? getFirestore(app, databaseId)
          : getFirestore(app);
      const auth = getAuth(app);
      return {
        projectId: resolvedProjectId,
        auth,
        db,
      };
    } catch (err) {
      console.warn(
        'Firebase Admin initialization failed; falling back to memory mode:',
        err instanceof Error ? err.message : 'unknown error'
      );
    }
  }

  return {
    projectId: validEnvProjectId,
    auth: null,
    db: null,
  };
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) throw new Error('Could not fetch Firebase signing certificates.');
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  const ttlMs = Math.max(5 * 60_000, Math.min(3600_000, maxAgeSec * 1000));
  const data = (await resp.json()) as Record<string, string>;
  cachedCerts = data;
  certsExpiresAt = now + ttlMs;
  return cachedCerts;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const buf = Buffer.from(segment, 'base64url');
    const parsed: unknown = JSON.parse(buf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function verifyTokenViaPublicCerts(
  token: string,
  projectId: string,
  requireEmailVerified: boolean
): Promise<VerifiedFirebaseUser | null> {
  if (!projectId) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);
  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

  let certs: Record<string, string>;
  try {
    certs = await getGooglePublicCerts();
  } catch {
    return null;
  }

  let certPem = Object.prototype.hasOwnProperty.call(certs, header.kid) ? certs[header.kid] : null;
  if (!certPem) {
    certsExpiresAt = 0;
    try {
      certs = await getGooglePublicCerts();
      certPem = Object.prototype.hasOwnProperty.call(certs, header.kid) ? certs[header.kid] : null;
    } catch {
      return null;
    }
  }
  if (!certPem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    if (!verifier.verify(certPem, Buffer.from(sigB64, 'base64url'))) return null;
  } catch {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const emailVerified = payload.email_verified === true;

  if (!uid || uid.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(uid)) return null;
  if (aud !== projectId) return null;
  if (iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (exp <= nowSec) return null;
  if (iat <= 0 || iat > nowSec + 60) return null;
  if (authTime <= 0 || authTime > nowSec + 60) return null;
  if (requireEmailVerified && !emailVerified) return null;

  return {
    uid,
    displayName: sanitizeDisplayName(payload.name),
    emailVerified,
  };
}

function makeDocIdSafe(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 200);
}

function dayBefore(dayKey: string): string {
  return getUtcDayKey(new Date(Date.parse(dayKey) - 86_400_000));
}

function toDailyEntry(d: Record<string, unknown>): DailyEntry {
  return {
    displayName: sanitizeDisplayName(d.displayName),
    score: Number(d.score ?? 0),
    rank: Number(d.rank ?? 0),
    streak: Number(d.streak ?? 0),
  };
}

/** Daily boards count the first try, the others the best one. */
function keepsOldScore(board: string, old: QuizScore, next: QuizScore): boolean {
  return board.startsWith('daily_') || sortValue(old) >= sortValue(next);
}

function toQuizScore(d: Record<string, unknown>): QuizScore {
  return {
    displayName: sanitizeDisplayName(d.displayName),
    score: Number(d.score ?? 0),
    total: Number(d.total ?? 0),
    timeMs: Number(d.timeMs ?? 0),
  };
}

/** Remembers answers for a while, so a busy crew does not spend the free read quota. */
export class Remembered<T> {
  private readonly entries = new Map<string, { expiresAt: number; value: T }>();
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && Date.now() < entry.expiresAt ? entry.value : undefined;
  }
  set(key: string, value: T): void {
    if (this.entries.size >= CREW_CACHE_SIZE) this.entries.clear();
    this.entries.set(key, { expiresAt: Date.now() + CREW_CACHE_TTL_MS, value });
  }
  clear(): void {
    this.entries.clear();
  }
}

/**
 * Durable Firestore ledger backed by firebase-admin atomic transactions.
 * Keeps daily Spark read/write usage minimal via a 60s per-mode server cache.
 */
export class FirestoreAdminLedger implements DurableMatchLedger {
  public readonly mode = 'firestore' as const;
  private readonly lbCache = new Map<string, { expiresAt: number; items: ServerLeaderboardEntry[] }>();
  private readonly dailyCache = new Map<string, { expiresAt: number; items: DailyEntry[] }>();
  private readonly quizCache = new Map<string, { expiresAt: number; items: QuizScore[] }>();
  private readonly crewCache = new Remembered<Crew[]>();
  private readonly weekCache = new Remembered<CrewWeek>();
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly db: Firestore) {}

  async isReplayed(receiptKey: string, nonceKey: string): Promise<boolean> {
    const rId = makeDocIdSafe(receiptKey);
    const nId = makeDocIdSafe(nonceKey);
    const [rSnap, nSnap] = await this.db.getAll(
      this.db.collection('usedReceipts').doc(rId),
      this.db.collection('usedNonces').doc(nId)
    );
    return rSnap.exists || nSnap.exists;
  }

  async submitVerifiedMatch(input: MatchSubmissionWriteInput): Promise<{
    match: ServerVerifiedMatch;
    leaderboardEntry: ServerLeaderboardEntry | null;
  }> {
    const rId = makeDocIdSafe(input.receiptKey);
    const nId = makeDocIdSafe(input.nonceKey);
    const usedReceiptRef = this.db.collection('usedReceipts').doc(rId);
    const usedNonceRef = this.db.collection('usedNonces').doc(nId);
    const matchRef = this.db.collection('verifiedMatches').doc(input.entryId);
    const lbRef = this.db.collection('leaderboard').doc(input.entryId);

    const match: ServerVerifiedMatch = {
      id: input.entryId,
      mode: input.mode,
      commission: input.commission,
      ...(input.hotPotato && { hotPotato: true }),
      championName: input.championName,
      championScore: input.championScore,
      playerScore: input.playerScore,
      maxScore: input.maxScore,
      normalizedPct: input.normalizedPct,
      playerCount: input.playerCount,
      citiesPerPlayer: input.citiesPerPlayer,
      mvpName: input.mvpName,
      mvpScore: input.mvpScore,
      won: input.won,
      receiptId: input.receiptId,
      serverVerified: true,
      playedAt: input.playedAt,
      createdAtMs: input.createdAtMs,
    };

    // Commission scores run higher than Classic ones, so only Classic is ranked.
    const leaderboardEntry: ServerLeaderboardEntry | null = !isRankedMatch(input) ? null : {
      id: input.entryId,
      displayName: input.displayName,
      mode: input.mode,
      score: input.playerScore,
      maxScore: input.maxScore,
      normalizedPct: input.normalizedPct,
      playerCount: input.playerCount,
      mvpName: input.mvpName,
      mvpScore: input.mvpScore,
      receiptId: input.receiptId,
      serverVerified: true,
      createdAtMs: input.createdAtMs,
    };

    await this.db.runTransaction(async (tx) => {
      // Firestore transactions require all reads before any writes.
      const [rSnap, nSnap, mSnap] = await Promise.all([
        tx.get(usedReceiptRef),
        tx.get(usedNonceRef),
        tx.get(matchRef),
      ]);
      if (rSnap.exists || nSnap.exists || mSnap.exists) {
        throw new ReplayDetectedError();
      }

      tx.create(usedReceiptRef, {
        receiptId: input.receiptId,
        ownerId: input.ownerUid,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(usedNonceRef, {
        nonce: input.nonce,
        ownerId: input.ownerUid,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(matchRef, {
        ownerId: input.ownerUid,
        mode: input.mode,
        commission: input.commission,
      ...(input.hotPotato && { hotPotato: true }),
        championName: input.championName,
        championScore: input.championScore,
        playerScore: input.playerScore,
        maxScore: input.maxScore,
        normalizedPct: input.normalizedPct,
        playerCount: input.playerCount,
        citiesPerPlayer: input.citiesPerPlayer,
        mvpName: input.mvpName,
        mvpScore: input.mvpScore,
        won: input.won,
        receiptId: input.receiptId,
        serverVerified: true,
        playedAt: input.playedAt,
        createdAtMs: input.createdAtMs,
        createdAt: FieldValue.serverTimestamp(),
      });
      if (leaderboardEntry) tx.create(lbRef, {
        ownerId: input.ownerUid,
        displayName: input.displayName,
        mode: input.mode,
        source: 'online',
        score: input.playerScore,
        maxScore: input.maxScore,
        normalizedPct: input.normalizedPct,
        playerCount: input.playerCount,
        mvpName: input.mvpName,
        mvpScore: input.mvpScore,
        receiptId: input.receiptId,
        serverVerified: true,
        visibility: 'public',
        createdAtMs: input.createdAtMs,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    this.lbCache.clear();
    return { match, leaderboardEntry };
  }

  async getLeaderboard(mode: 'all' | GameMode, maxItems: number): Promise<ServerLeaderboardEntry[]> {
    const cached = this.lbCache.get(mode);
    if (cached && Date.now() < cached.expiresAt) return cached.items.slice(0, maxItems);

    let q = this.db
      .collection('leaderboard')
      .where('visibility', '==', 'public')
      .where('serverVerified', '==', true);
    if (mode !== 'all') {
      q = q.where('mode', '==', mode);
    }
    const snap = await q
      .orderBy('normalizedPct', 'desc')
      .orderBy('createdAtMs', 'asc')
      .limit(LEADERBOARD_SIZE)
      .get();

    const items: ServerLeaderboardEntry[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        displayName: sanitizeDisplayName(d.displayName),
        mode: asGameMode(d.mode),
        score: Number(d.score ?? 0),
        maxScore: Number(d.maxScore ?? 3000),
        normalizedPct: Number(d.normalizedPct ?? 0),
        playerCount: Number(d.playerCount ?? 2),
        mvpName: String(d.mvpName ?? '—').slice(0, 60),
        mvpScore: Number(d.mvpScore ?? 0),
        receiptId: String(d.receiptId ?? ''),
        serverVerified: true,
        createdAtMs: Number(d.createdAtMs ?? Date.now()),
      };
    });

    this.lbCache.set(mode, { expiresAt: Date.now() + LEADERBOARD_CACHE_TTL_MS, items });
    return items.slice(0, maxItems);
  }

  async getMyVerifiedMatches(ownerUid: string, maxItems: number): Promise<ServerVerifiedMatch[]> {
    const snap = await this.db
      .collection('verifiedMatches')
      .where('ownerId', '==', ownerUid)
      .orderBy('createdAtMs', 'desc')
      .limit(maxItems)
      .get();

    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        mode: asGameMode(d.mode),
        commission: isCommissionId(d.commission) ? d.commission : 'classic',
        ...(d.hotPotato === true && { hotPotato: true }),
        championName: String(d.championName ?? 'Champion').slice(0, 40),
        championScore: Number(d.championScore ?? 0),
        playerScore: Number(d.playerScore ?? 0),
        maxScore: Number(d.maxScore ?? 3000),
        normalizedPct: Number(d.normalizedPct ?? 0),
        playerCount: Number(d.playerCount ?? 2),
        citiesPerPlayer: Number(d.citiesPerPlayer ?? 6),
        mvpName: String(d.mvpName ?? '—').slice(0, 60),
        mvpScore: Number(d.mvpScore ?? 0),
        won: Boolean(d.won),
        receiptId: String(d.receiptId ?? ''),
        serverVerified: true,
        playedAt: String(d.playedAt ?? ''),
        createdAtMs: Number(d.createdAtMs ?? Date.now()),
      };
    });
  }

  async submitDaily(input: DailyWriteInput): Promise<{ entry: DailyEntry; alreadyPlayed: boolean }> {
    const entries = this.db.collection('dailyEntries');
    const ref = entries.doc(`${input.dayKey}_${input.ownerUid}`);
    const previous = await entries.doc(`${dayBefore(input.dayKey)}_${input.ownerUid}`).get();
    const entry = toDailyEntry({ ...input, streak: Number(previous.get('streak') ?? 0) + 1 });
    try {
      await ref.create({
        ...entry,
        ownerId: input.ownerUid,
        dayKey: input.dayKey,
        mode: input.mode,
        createdAtMs: Date.now(),
      });
    } catch (err) {
      if ((err as { code?: unknown }).code !== FIRESTORE_ALREADY_EXISTS) throw err;
      return { entry: toDailyEntry((await ref.get()).data() ?? {}), alreadyPlayed: true };
    }
    this.dailyCache.delete(input.dayKey);
    return { entry, alreadyPlayed: false };
  }

  async getDailyLeaderboard(dayKey: string): Promise<DailyEntry[]> {
    const cached = this.dailyCache.get(dayKey);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    const snap = await this.db
      .collection('dailyEntries')
      .where('dayKey', '==', dayKey)
      .orderBy('score', 'desc')
      .orderBy('createdAtMs', 'asc')
      .limit(DAILY_BOARD_SIZE)
      .get();
    const items = snap.docs.map((docSnap) => toDailyEntry(docSnap.data()));
    this.dailyCache.set(dayKey, { expiresAt: Date.now() + LEADERBOARD_CACHE_TTL_MS, items });
    return items;
  }

  async saveQuizScore(board: string, uid: string, score: QuizScore): Promise<QuizScore> {
    const ref = this.db.collection('mappleBoards').doc(board).collection('scores').doc(uid);
    const kept = await this.db.runTransaction(async (tx) => {
      const old = await tx.get(ref);
      if (old.exists && keepsOldScore(board, toQuizScore(old.data()!), score)) return toQuizScore(old.data()!);
      tx.set(ref, { ...score, sort: sortValue(score), createdAtMs: Date.now() });
      return score;
    });
    if (kept === score) this.quizCache.delete(board);
    return kept;
  }

  async getQuizBoard(board: string): Promise<QuizScore[]> {
    const cached = this.quizCache.get(board);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    const snap = await this.db.collection('mappleBoards').doc(board).collection('scores').orderBy('sort', 'desc').limit(DAILY_BOARD_SIZE).get();
    const items = snap.docs.map((docSnap) => toQuizScore(docSnap.data()));
    this.quizCache.set(board, { expiresAt: Date.now() + QUIZ_CACHE_TTL_MS, items });
    return items;
  }

  async mergeLearn(uid: string, record: LearnRecord): Promise<LearnRecord> {
    const ref = this.db.collection('learnRecords').doc(uid);
    return this.db.runTransaction(async (tx) => {
      const stored = (await tx.get(ref)).get('cards') as string | undefined; // one text, or every card would get an index of its own
      const merged = mergeLearn(stored ? (JSON.parse(stored) as LearnRecord) : record, record);
      const cards = JSON.stringify(merged);
      if (cards !== stored) tx.set(ref, { cards });
      return merged;
    });
  }

  async mergeClub(uid: string, club: Club): Promise<Club> {
    const ref = this.db.collection('clubRecords').doc(uid);
    return this.db.runTransaction(async (tx) => {
      const stored = (await tx.get(ref)).get('club') as string | undefined; // one text, like the Learn record
      const merged = mergeClub(stored ? parseClub(JSON.parse(stored)) : club, club);
      const text = JSON.stringify(merged);
      if (text !== stored) tx.set(ref, { club: text });
      return merged;
    });
  }

  async updateChallenge(code: string, change: (challenge: Challenge | null) => Challenge | null): Promise<Challenge | null> {
    const ref = this.db.collection('challenges').doc(code);
    return this.db.runTransaction(async (tx) => {
      const old = ((await tx.get(ref)).data() as Challenge | undefined) ?? null;
      const next = change(old);
      if (next && next !== old) tx.set(ref, next);
      return next ?? old;
    });
  }

  async crewsWhere(field: CrewField, value: string): Promise<Crew[]> {
    const cached = this.crewCache.get(`${field} ${value}`);
    if (cached) return cached;
    const snap = await this.db.collection('crews').where(field, field === 'code' ? '==' : 'array-contains', value).get();
    const crews = snap.docs.map((docSnap) => toCrew(docSnap.data()));
    // Crews last saved before 2026-12-26 do not say who has left. Saving them once more adds it.
    for (const { id } of snap.docs.filter((docSnap) => !docSnap.get('formerUids'))) void this.updateCrew(id, (crew) => crew && { ...crew }).catch(() => {});
    this.crewCache.set(`${field} ${value}`, crews);
    return crews;
  }

  /** One change of a document after another: friends who post together would lock each other out until some are refused. */
  private inTurn<T>({ path }: FirebaseFirestore.DocumentReference, change: (tx: FirebaseFirestore.Transaction) => Promise<T>): Promise<T> {
    const run = () => this.db.runTransaction(change);
    const turn = (this.queues.get(path) ?? Promise.resolve()).then(run, run);
    this.queues.set(path, turn);
    const leave = () => this.queues.get(path) === turn && this.queues.delete(path);
    turn.then(leave, leave);
    return turn;
  }

  async updateCrew(id: string, change: (crew: Crew | null) => Crew | null): Promise<Crew | null> {
    const ref = this.db.collection('crews').doc(id);
    const crew = await this.inTurn(ref, async (tx) => {
      const snap = await tx.get(ref);
      const old = snap.exists ? toCrew(snap.data()!) : null;
      const next = change(old);
      if (next) tx.set(ref, { ...next, memberUids: membersHere(next).map((m) => m.uid), formerUids: next.members.flatMap((m) => (m.left ? [m.uid] : [])) });
      return next ?? old;
    });
    this.crewCache.clear(); // crews change rarely, and one change can touch several players' lists
    return crew;
  }

  async deleteCrew(id: string): Promise<void> {
    await this.db.recursiveDelete(this.db.collection('crews').doc(id));
    this.crewCache.clear();
    this.weekCache.clear();
  }

  async loadWeeks(crewId: string, mondays: string[]): Promise<Record<string, CrewWeek>> {
    const missing = mondays.filter((monday) => !this.weekCache.get(`${crewId} ${monday}`));
    const weeks = this.db.collection('crews').doc(crewId).collection('weeks');
    const fetched = missing.length > 0 ? await this.db.getAll(...missing.map((monday) => weeks.doc(monday))) : [];
    const fresh = Object.fromEntries(fetched.map((snap) => [snap.id, snap.exists ? (snap.data() as CrewWeek) : NO_RESULTS]));
    for (const [monday, week] of Object.entries(fresh)) this.weekCache.set(`${crewId} ${monday}`, week);
    return Object.fromEntries(mondays.map((monday) => [monday, fresh[monday] ?? this.weekCache.get(`${crewId} ${monday}`) ?? NO_RESULTS]));
  }

  async updateWeek(crewId: string, monday: string, change: (week: CrewWeek) => CrewWeek | null): Promise<CrewWeek> {
    const ref = this.db.collection('crews').doc(crewId).collection('weeks').doc(monday);
    const week = await this.inTurn(ref, async (tx) => {
      const snap = await tx.get(ref);
      const old = snap.exists ? (snap.data() as CrewWeek) : NO_RESULTS;
      const next = change(old);
      if (next) tx.set(ref, next);
      return next ?? old;
    });
    this.weekCache.set(`${crewId} ${monday}`, week);
    return week;
  }
}

function toCrew({ memberUids: _here, formerUids: _gone, ...crew }: FirebaseFirestore.DocumentData): Crew {
  return crew as Crew;
}

/**
 * Bounded in-memory fallback used only when Firebase Admin credentials are not configured
 * (for local development or isolated previews).
 */
export class MemoryMatchLedger implements DurableMatchLedger {
  public readonly mode = 'memory' as const;
  private readonly usedReceiptKeys = new Set<string>();
  private readonly usedNonceKeys = new Set<string>();
  private readonly verifiedMatches: Array<ServerVerifiedMatch & { ownerUid: string }> = [];
  private readonly leaderboard: Array<ServerLeaderboardEntry & { ownerUid: string }> = [];
  private readonly daily = new Map<string, DailyEntry>();
  private readonly quizBoards = new Map<string, Map<string, QuizScore>>();
  private readonly learned = new Map<string, LearnRecord>();
  private readonly clubs = new Map<string, Club>();
  private readonly challenges = new Map<string, Challenge>();
  private readonly crews = new Map<string, { crew: Crew; weeks: Map<string, CrewWeek> }>();

  private prune(s: Set<string>): void {
    while (s.size > MAX_USED_KEYS_MEM) {
      const first = s.values().next().value;
      if (first === undefined) break;
      s.delete(first);
    }
  }

  async isReplayed(receiptKey: string, nonceKey: string): Promise<boolean> {
    return this.usedReceiptKeys.has(receiptKey) || this.usedNonceKeys.has(nonceKey);
  }

  async submitVerifiedMatch(input: MatchSubmissionWriteInput): Promise<{
    match: ServerVerifiedMatch;
    leaderboardEntry: ServerLeaderboardEntry | null;
  }> {
    if (this.usedReceiptKeys.has(input.receiptKey) || this.usedNonceKeys.has(input.nonceKey)) {
      throw new ReplayDetectedError();
    }

    this.usedReceiptKeys.add(input.receiptKey);
    this.usedNonceKeys.add(input.nonceKey);
    this.prune(this.usedReceiptKeys);
    this.prune(this.usedNonceKeys);

    const match: ServerVerifiedMatch = {
      id: input.entryId,
      mode: input.mode,
      commission: input.commission,
      ...(input.hotPotato && { hotPotato: true }),
      championName: input.championName,
      championScore: input.championScore,
      playerScore: input.playerScore,
      maxScore: input.maxScore,
      normalizedPct: input.normalizedPct,
      playerCount: input.playerCount,
      citiesPerPlayer: input.citiesPerPlayer,
      mvpName: input.mvpName,
      mvpScore: input.mvpScore,
      won: input.won,
      receiptId: input.receiptId,
      serverVerified: true,
      playedAt: input.playedAt,
      createdAtMs: input.createdAtMs,
    };

    // Commission scores run higher than Classic ones, so only Classic is ranked.
    const leaderboardEntry: ServerLeaderboardEntry | null = !isRankedMatch(input) ? null : {
      id: input.entryId,
      displayName: input.displayName,
      mode: input.mode,
      score: input.playerScore,
      maxScore: input.maxScore,
      normalizedPct: input.normalizedPct,
      playerCount: input.playerCount,
      mvpName: input.mvpName,
      mvpScore: input.mvpScore,
      receiptId: input.receiptId,
      serverVerified: true,
      createdAtMs: input.createdAtMs,
    };

    this.verifiedMatches.unshift({ ...match, ownerUid: input.ownerUid });
    if (this.verifiedMatches.length > MAX_VERIFIED_MATCHES_MEM) {
      this.verifiedMatches.length = MAX_VERIFIED_MATCHES_MEM;
    }

    if (leaderboardEntry) this.leaderboard.push({ ...leaderboardEntry, ownerUid: input.ownerUid });
    this.leaderboard.sort((a, b) =>
      b.normalizedPct !== a.normalizedPct
        ? b.normalizedPct - a.normalizedPct
        : a.createdAtMs - b.createdAtMs
    );
    if (this.leaderboard.length > MAX_LEADERBOARD_ENTRIES_MEM) {
      this.leaderboard.length = MAX_LEADERBOARD_ENTRIES_MEM;
    }

    return { match, leaderboardEntry };
  }

  async getLeaderboard(mode: 'all' | GameMode, maxItems: number): Promise<ServerLeaderboardEntry[]> {
    const filtered =
      mode === 'all' ? this.leaderboard : this.leaderboard.filter((e) => e.mode === mode);
    return filtered.slice(0, maxItems).map(({ ownerUid: _ownerUid, ...pub }) => pub);
  }

  async getMyVerifiedMatches(ownerUid: string, maxItems: number): Promise<ServerVerifiedMatch[]> {
    return this.verifiedMatches
      .filter((m) => m.ownerUid === ownerUid)
      .slice(0, maxItems)
      .map(({ ownerUid: _ownerUid, ...pub }) => pub);
  }

  async submitDaily(input: DailyWriteInput): Promise<{ entry: DailyEntry; alreadyPlayed: boolean }> {
    const id = `${input.dayKey}_${input.ownerUid}`;
    const existing = this.daily.get(id);
    if (existing) return { entry: existing, alreadyPlayed: true };
    const streak = (this.daily.get(`${dayBefore(input.dayKey)}_${input.ownerUid}`)?.streak ?? 0) + 1;
    const entry = toDailyEntry({ ...input, streak });
    this.daily.set(id, entry);
    return { entry, alreadyPlayed: false };
  }

  async getDailyLeaderboard(dayKey: string): Promise<DailyEntry[]> {
    return [...this.daily]
      .filter(([id]) => id.startsWith(`${dayKey}_`))
      .map(([, entry]) => entry)
      .sort((a, b) => b.score - a.score)
      .slice(0, DAILY_BOARD_SIZE);
  }

  async saveQuizScore(board: string, uid: string, score: QuizScore): Promise<QuizScore> {
    const scores = this.quizBoards.get(board) ?? new Map<string, QuizScore>();
    this.quizBoards.set(board, scores);
    const old = scores.get(uid);
    if (old && keepsOldScore(board, old, score)) return old;
    scores.set(uid, score);
    return score;
  }

  async getQuizBoard(board: string): Promise<QuizScore[]> {
    return [...(this.quizBoards.get(board)?.values() ?? [])]
      .sort((a, b) => sortValue(b) - sortValue(a))
      .slice(0, DAILY_BOARD_SIZE);
  }

  async mergeLearn(uid: string, record: LearnRecord): Promise<LearnRecord> {
    const merged = mergeLearn(this.learned.get(uid) ?? record, record);
    this.learned.set(uid, merged);
    return merged;
  }

  async mergeClub(uid: string, club: Club): Promise<Club> {
    const merged = mergeClub(this.clubs.get(uid) ?? club, club);
    this.clubs.set(uid, merged);
    return merged;
  }

  async updateChallenge(code: string, change: (challenge: Challenge | null) => Challenge | null): Promise<Challenge | null> {
    const old = this.challenges.get(code) ?? null;
    const next = change(old);
    if (next) this.challenges.set(code, next);
    return next ?? old;
  }

  async crewsWhere(field: CrewField, value: string): Promise<Crew[]> {
    return [...this.crews.values()].map(({ crew }) => crew).filter((crew) => (field === 'code' ? crew.code === value : crew.members.some((m) => m.uid === value && Boolean(m.left) === (field === 'formerUids'))));
  }

  async updateCrew(id: string, change: (crew: Crew | null) => Crew | null): Promise<Crew | null> {
    const stored = this.crews.get(id);
    const next = change(stored?.crew ?? null);
    if (next) this.crews.set(id, { crew: next, weeks: stored?.weeks ?? new Map() });
    return next ?? stored?.crew ?? null;
  }

  async deleteCrew(id: string): Promise<void> {
    this.crews.delete(id);
  }

  async loadWeeks(crewId: string, mondays: string[]): Promise<Record<string, CrewWeek>> {
    return Object.fromEntries(mondays.map((monday) => [monday, this.crews.get(crewId)?.weeks.get(monday) ?? NO_RESULTS]));
  }

  async updateWeek(crewId: string, monday: string, change: (week: CrewWeek) => CrewWeek | null): Promise<CrewWeek> {
    const weeks = this.crews.get(crewId)?.weeks;
    const old = weeks?.get(monday) ?? NO_RESULTS;
    const next = change(old);
    if (next) weeks?.set(monday, next);
    return next ?? old;
  }
}

export interface FirebaseServerRuntime {
  projectId: string;
  ledger: DurableMatchLedger;
  rooms: RoomStore;
  notes: NoteStore;
  hangouts: HangoutStore;
  verifyFirebaseIdToken: (
    token: string,
    requireEmailVerified?: boolean
  ) => Promise<VerifiedFirebaseUser | null>;
}

export function createFirebaseServerRuntime(): FirebaseServerRuntime {
  const ctx = initAdminContext();
  const ledger: DurableMatchLedger = ctx.db
    ? new FirestoreAdminLedger(ctx.db)
    : new MemoryMatchLedger();

  const verifyFirebaseIdToken = async (
    token: string,
    requireEmailVerified = true
  ): Promise<VerifiedFirebaseUser | null> => {
    if (typeof token !== 'string' || token.length < 100 || token.length > 4096) return null;

    if (ctx.auth) {
      try {
        const decoded = await ctx.auth.verifyIdToken(token, false);
        if (!decoded.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(decoded.uid)) return null;
        if (requireEmailVerified && decoded.email_verified !== true) return null;
        return {
          uid: decoded.uid,
          displayName: sanitizeDisplayName(decoded.name),
          emailVerified: decoded.email_verified === true,
        };
      } catch {
        return null;
      }
    }

    return verifyTokenViaPublicCerts(token, ctx.projectId, requireEmailVerified);
  };

  if (ledger.mode === 'firestore') {
    console.log('Huhdle persistence: Firebase Admin Firestore (durable Spark mode)');
  } else {
    console.log(
      'Huhdle persistence: in-memory fallback (set FIREBASE_SERVICE_ACCOUNT_JSON on Render for durable Firestore)'
    );
  }

  return {
    projectId: ctx.projectId,
    ledger,
    rooms: new RoomStore(ctx.db),
    notes: new NoteStore(ctx.db),
    hangouts: new HangoutStore(ctx.db),
    verifyFirebaseIdToken,
  };
}
