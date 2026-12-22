import type { User } from 'firebase/auth';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import type { OperationType as FirestoreOperation } from '../lib/firestore';
import { isFirebaseConfigured, isOfflineError, isQuotaExceededError } from '../lib/firebaseConfig';
import type { CommissionId, GameMode } from '../types/game';
import type {
  DailyEntry,
  ServerLeaderboardEntry,
  ServerVerifiedMatch,
  SignedMatchReceipt,
} from '../types/multiplayer';

export interface CloudUserProfile {
  ownerId: string;
  displayName: string;
  gamesPlayed: number;
  wins: number;
  bestScore: number;
  totalScore: number;
  streakCurrent: number;
  streakBest: number;
  lastPlayedDay: string;
}

export interface CloudMatchRecord {
  id: string;
  ownerId: string;
  mode: GameMode;
  source: 'local';
  verified: false;
  championName: string;
  championScore: number;
  playerScore: number;
  maxScore: number;
  playerCount: number;
  citiesPerPlayer: number;
  mvpName: string;
  mvpScore: number;
  won: boolean;
  playedAt: string;
  createdAtMs: number;
}

export type CloudSyncStatus = 'synced' | 'guest' | 'offline' | 'quota' | 'error';

export interface CloudSyncResult {
  status: CloudSyncStatus;
  code?: string;
  message?: string;
  serverVerified?: boolean;
}

export interface SaveLocalMatchPayload {
  matchId: string;
  mode: GameMode;
  /** shortcut: these two only keep other scores out of bestScore; store them once firestore.rules allows the fields. */
  commission: CommissionId;
  hotPotato: boolean;
  championName: string;
  championScore: number;
  playerScore: number;
  maxScore: number;
  playerCount: number;
  citiesPerPlayer: number;
  mvpName: string;
  mvpScore: number;
  playedAt: string;
}

/** Firestore is most of Firebase, so it loads with the first read or write of a signed-in player. */
const loadFirestore = () => import('../lib/firestore');

const LEADERBOARD_CACHE_PREFIX = 'meridian_verified_lb_v2_';
const LEADERBOARD_TTL_MS = 60_000;
const PROFILE_CACHE_PREFIX = 'meridian_profile_cache_v1_';
const PROFILE_TTL_MS = 2 * 60_000;

async function reportFirestoreError(error: unknown, operation: `${FirestoreOperation}`, path: string): Promise<void> {
  try {
    const { handleFirestoreError } = await loadFirestore();
    handleFirestoreError(error, operation as FirestoreOperation, path);
  } catch {
    // logged there; the caller already tells the player
  }
}

function sanitizeText(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned || `m_${Date.now()}`;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: T };
    if (typeof parsed?.savedAt !== 'number' || Date.now() - parsed.savedAt > ttlMs) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function clearLeaderboardCache(): void {
  try {
    ['all', 'cities', 'countries'].forEach((m) =>
      window.localStorage.removeItem(`${LEADERBOARD_CACHE_PREFIX}${m}`)
    );
  } catch {
    // ignore
  }
}

function tsToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function loadMyProfile(user: User | null, force = false): Promise<{
  profile: CloudUserProfile | null;
  status: CloudSyncStatus;
}> {
  if (!user || !isFirebaseConfigured) return { profile: null, status: 'guest' };
  const cacheKey = `${PROFILE_CACHE_PREFIX}${user.uid}`;
  if (!force) {
    const cached = readCache<CloudUserProfile>(cacheKey, PROFILE_TTL_MS);
    if (cached) return { profile: cached, status: 'synced' };
  }

  const path = `users/${user.uid}`;
  try {
    const { db, doc, getDoc } = await loadFirestore();
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) {
      return { profile: null, status: 'synced' };
    }
    const d = snap.data();
    const profile: CloudUserProfile = {
      ownerId: String(d.ownerId ?? user.uid),
      displayName: String(d.displayName ?? user.displayName ?? 'Player').slice(0, 40),
      gamesPlayed: Number(d.gamesPlayed ?? 0),
      wins: Number(d.wins ?? 0),
      bestScore: Number(d.bestScore ?? 0),
      totalScore: Number(d.totalScore ?? 0),
      streakCurrent: Number(d.streakCurrent ?? 0),
      streakBest: Number(d.streakBest ?? 0),
      lastPlayedDay: String(d.lastPlayedDay ?? ''),
    };
    writeCache(cacheKey, profile);
    return { profile, status: 'synced' };
  } catch (error) {
    if (isQuotaExceededError(error)) return { profile: null, status: 'quota' };
    if (isOfflineError(error)) return { profile: null, status: 'offline' };
    void reportFirestoreError(error, 'get', path);
    return { profile: null, status: 'error' };
  }
}

export async function updateProfileDisplayName(
  user: User,
  rawName: string
): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) return { status: 'offline', message: 'Cloud sync is not configured yet.' };
  const displayName = sanitizeText(rawName, 'Player', 40);
  const path = `users/${user.uid}`;
  try {
    const { db, doc, getDoc, serverTimestamp, setDoc, updateDoc } = await loadFirestore();
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName,
        gamesPlayed: 0,
        wins: 0,
        bestScore: 0,
        totalScore: 0,
        streakCurrent: 0,
        streakBest: 0,
        lastPlayedDay: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
    window.localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${user.uid}`);
    return { status: 'synced' };
  } catch (error) {
    if (isQuotaExceededError(error)) return { status: 'quota', message: 'Daily free-tier quota reached.' };
    if (isOfflineError(error)) return { status: 'offline', message: 'Offline — saved locally only.' };
    void reportFirestoreError(error, 'update', path);
    return { status: 'error', message: 'Could not update display name.' };
  }
}

/**
 * Saves an unverified local Pass & Play match into the owner's personal Firestore archive.
 * Strictly never writes to /leaderboard or claims server verification.
 */
export async function saveLocalMatchToCloud(
  user: User | null,
  payload: SaveLocalMatchPayload
): Promise<CloudSyncResult> {
  if (!user || !isFirebaseConfigured) return { status: 'guest' };
  if (!user.emailVerified) {
    return { status: 'error', message: 'Sign in with a verified Google account to sync.' };
  }

  const uid = user.uid;
  const safeMatchId = sanitizeId(payload.matchId);
  const safePicks = clampInt(payload.citiesPerPlayer, 2, 12);
  const safeMax = safePicks * 500;
  const safeChampScore = clampInt(payload.championScore, 0, safeMax);
  const safePlayerScore = clampInt(payload.playerScore, 0, safeMax);
  const safePlayers = clampInt(payload.playerCount, 2, 8);
  const safeMvpScore = clampInt(payload.mvpScore, 1, 500);
  const safePlayedAt = sanitizeText(payload.playedAt, 'Today', 32);
  const safeChampName = sanitizeText(payload.championName, 'Champion', 40);
  const safeMvpName = sanitizeText(payload.mvpName, 'Unknown', 60);
  const won = safePlayerScore === safeChampScore;

  try {
    const { db, doc, getDoc, serverTimestamp, setDoc, writeBatch } = await loadFirestore();
    const profileRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(profileRef);
    const handle = sanitizeText(
      (existingSnap.exists() ? existingSnap.data().displayName : user.displayName) ?? 'Player',
      'Player',
      40
    );

    // Zero-initialized profile create (required by hardened firestore.rules).
    if (!existingSnap.exists()) {
      await setDoc(profileRef, {
        ownerId: uid,
        displayName: handle,
        gamesPlayed: 0,
        wins: 0,
        bestScore: 0,
        totalScore: 0,
        streakCurrent: 0,
        streakBest: 0,
        lastPlayedDay: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const prevGames = existingData ? Number(existingData.gamesPlayed ?? 0) : 0;
    const prevWins = existingData ? Number(existingData.wins ?? 0) : 0;
    const prevBest = existingData ? Number(existingData.bestScore ?? 0) : 0;
    const prevTotal = existingData ? Number(existingData.totalScore ?? 0) : 0;

    const batch = writeBatch(db);
    const matchRef = doc(db, 'matches', safeMatchId);
    batch.set(matchRef, {
      ownerId: uid,
      mode: payload.mode,
      source: 'local',
      verified: false,
      championName: safeChampName,
      championScore: safeChampScore,
      playerScore: safePlayerScore,
      maxScore: safeMax,
      playerCount: safePlayers,
      citiesPerPlayer: safePicks,
      mvpName: safeMvpName,
      mvpScore: safeMvpScore,
      won,
      dayKey: '',
      receiptSig: '',
      receiptId: '',
      playedAt: safePlayedAt,
      createdAt: serverTimestamp(),
    });

    batch.update(profileRef, {
      displayName: handle,
      gamesPlayed: prevGames + 1,
      wins: prevWins + (won ? 1 : 0),
      bestScore: payload.commission === 'classic' && !payload.hotPotato ? Math.max(prevBest, safePlayerScore) : prevBest,
      totalScore: prevTotal + safePlayerScore,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    window.localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    return { status: 'synced', serverVerified: false };
  } catch (error) {
    if (isQuotaExceededError(error)) {
      return { status: 'quota', message: 'Daily free quota reached — saved locally.' };
    }
    if (isOfflineError(error)) {
      return { status: 'offline', message: 'Offline — saved locally.' };
    }
    void reportFirestoreError(error, 'write', `matches/${safeMatchId}`);
    return { status: 'error', message: 'Cloud sync failed — saved locally.' };
  }
}

/**
 * Submits a server-signed v2 online match receipt to the authoritative Render backend.
 * The backend verifies the Firebase ID token, HMAC signature, seat ownership, expiry,
 * and replay status before adding the score to the verified global leaderboard.
 */
export async function submitVerifiedOnlineMatch(
  user: User | null,
  playerId: string | null,
  receipt: SignedMatchReceipt | null,
  displayName?: string
): Promise<CloudSyncResult> {
  if (!user) return { status: 'guest', message: 'Playing as guest — local ledger only.' };
  if (!user.emailVerified) {
    return { status: 'error', message: 'Verified Google account required for online leaderboard.' };
  }
  if (!playerId || !receipt) {
    return { status: 'error', code: 'NO_RECEIPT', message: 'No signed match receipt available.' };
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/matches/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        playerId,
        receipt,
        displayName: displayName ? sanitizeText(displayName, 'Player', 40) : undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      message?: string;
      serverVerified?: boolean;
    };
    if (res.status === 409 && data.code === 'RECEIPT_REPLAYED') {
      clearLeaderboardCache();
      return {
        status: 'synced',
        code: 'RECEIPT_REPLAYED',
        message: 'Already recorded on verified leaderboard.',
        serverVerified: true,
      };
    }
    if (!res.ok || !data.ok) {
      return {
        status: 'error',
        code: data.code,
        message: data.message ?? 'Could not verify match receipt with server.',
        serverVerified: false,
      };
    }
    clearLeaderboardCache();
    return {
      status: 'synced',
      serverVerified: true,
      message: 'Verified by server and posted to global leaderboard.',
    };
  } catch {
    return {
      status: 'offline',
      message: 'Could not reach verification server — saved locally.',
      serverVerified: false,
    };
  }
}

export async function loadMyMatches(
  user: User | null,
  pageSize = 12,
  cursor?: QueryDocumentSnapshot | null
): Promise<{
  items: CloudMatchRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  status: CloudSyncStatus;
}> {
  if (!user || !isFirebaseConfigured) {
    return { items: [], lastDoc: null, hasMore: false, status: 'guest' };
  }
  const path = 'matches';
  try {
    const { collection, db, documentId, getDocs, limit, orderBy, query, startAfter, where } = await loadFirestore();
    const constraints = [
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize),
    ];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items: CloudMatchRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId),
        mode: d.mode === 'countries' ? 'countries' : 'cities',
        source: 'local',
        verified: false,
        championName: String(d.championName ?? ''),
        championScore: Number(d.championScore ?? 0),
        playerScore: Number(d.playerScore ?? 0),
        maxScore: Number(d.maxScore ?? 3000),
        playerCount: Number(d.playerCount ?? 2),
        citiesPerPlayer: Number(d.citiesPerPlayer ?? 6),
        mvpName: String(d.mvpName ?? '—'),
        mvpScore: Number(d.mvpScore ?? 0),
        won: Boolean(d.won),
        playedAt: String(d.playedAt ?? ''),
        createdAtMs: tsToMs(d.createdAt),
      };
    });
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return { items, lastDoc, hasMore: snap.docs.length === pageSize, status: 'synced' };
  } catch (error) {
    if (isQuotaExceededError(error)) return { items: [], lastDoc: null, hasMore: false, status: 'quota' };
    if (isOfflineError(error)) return { items: [], lastDoc: null, hasMore: false, status: 'offline' };
    void reportFirestoreError(error, 'list', path);
    return { items: [], lastDoc: null, hasMore: false, status: 'error' };
  }
}

export async function loadMyVerifiedMatches(
  user: User | null,
  pageSize = 20
): Promise<{
  items: ServerVerifiedMatch[];
  status: CloudSyncStatus;
}> {
  if (!user) return { items: [], status: 'guest' };
  try {
    const idToken = await user.getIdToken();
    const res = await fetch(`/api/matches/mine?limit=${encodeURIComponent(String(pageSize))}`, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!res.ok) return { items: [], status: 'error' };
    const data = (await res.json()) as { ok?: boolean; items?: ServerVerifiedMatch[] };
    const items = Array.isArray(data.items)
      ? data.items.filter((m) => m.serverVerified === true)
      : [];
    return { items, status: 'synced' };
  } catch {
    return { items: [], status: 'offline' };
  }
}

export async function loadServerLeaderboard(
  modeFilter: 'all' | GameMode = 'all',
  pageSize = 20,
  force = false
): Promise<{
  items: ServerLeaderboardEntry[];
  status: CloudSyncStatus;
  fromCache: boolean;
}> {
  const cacheKey = `${LEADERBOARD_CACHE_PREFIX}${modeFilter}`;
  if (!force) {
    const cached = readCache<ServerLeaderboardEntry[]>(cacheKey, LEADERBOARD_TTL_MS);
    if (cached) return { items: cached, status: 'synced', fromCache: true };
  }

  try {
    const res = await fetch(
      `/api/leaderboard?mode=${encodeURIComponent(modeFilter)}&limit=${encodeURIComponent(String(pageSize))}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return { items: [], status: 'error', fromCache: false };
    const data = (await res.json()) as { ok?: boolean; items?: ServerLeaderboardEntry[] };
    const items = Array.isArray(data.items)
      ? data.items.filter((e) => e.serverVerified === true)
      : [];
    writeCache(cacheKey, items);
    return { items, status: 'synced', fromCache: false };
  } catch {
    return { items: [], status: 'offline', fromCache: false };
  }
}

/** Sends the limits, not the score: the server replays the match itself. */
export async function submitDailyResult(
  user: User,
  dayKey: string,
  limits: number[]
): Promise<{ entry: DailyEntry } | { entry: null; message: string; canRetry: boolean }> {
  try {
    // Right after sign-in the chosen name may not be loaded yet, and the leaderboard is public.
    const [idToken, { profile }] = await Promise.all([user.getIdToken(), loadMyProfile(user)]);
    const res = await fetch('/api/daily/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ dayKey, limits, displayName: profile?.displayName }),
    });
    const data = (await res.json()) as { entry?: DailyEntry; message?: string };
    if (data.entry) return { entry: data.entry }; // a 409 carries the result that already counts
    return { entry: null, message: data.message ?? 'Could not save your result.', canRetry: res.status >= 429 };
  } catch {
    return { entry: null, message: 'Could not reach the server. Your result is kept in this browser.', canRetry: true };
  }
}

/** A day's top scores, or null when they cannot be loaded. */
export async function loadDailyLeaderboard(dayKey: string): Promise<DailyEntry[] | null> {
  try {
    const res = await fetch(`/api/daily/leaderboard?day=${dayKey}`);
    return res.ok ? ((await res.json()) as { items: DailyEntry[] }).items : null;
  } catch {
    return null;
  }
}

export async function verifyReceiptWithServer(
  receipt: SignedMatchReceipt,
  playerId?: string | null,
  firebaseIdToken?: string | null
): Promise<{
  valid: boolean;
  sigValid?: boolean;
  notExpired?: boolean;
  ownershipValid?: boolean;
  replayed?: boolean;
}> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (firebaseIdToken) headers['X-Firebase-Id-Token'] = firebaseIdToken;
    const res = await fetch('/api/receipts/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ receipt, playerId: playerId ?? undefined }),
    });
    if (!res.ok) return { valid: false };
    const data = (await res.json()) as {
      valid?: boolean;
      sigValid?: boolean;
      notExpired?: boolean;
      ownershipValid?: boolean;
      replayed?: boolean;
    };
    return {
      valid: Boolean(data.valid),
      sigValid: data.sigValid,
      notExpired: data.notExpired,
      ownershipValid: data.ownershipValid,
      replayed: data.replayed,
    };
  } catch {
    return { valid: false };
  }
}
