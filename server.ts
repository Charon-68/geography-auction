import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  computeGameAnalytics,
  createNewGameState,
  formatPoints,
  getEligiblePlayers,
  getMinRequiredBid,
  getOpeningPlayerId,
  validateBidAmount,
  revealOrder,
} from './src/engine/auction';
import { isCommissionId } from './src/engine/commissions';
import type { TasteRules } from './src/engine/taste';
import { GAMES } from './src/engine/crew';
import { dailyMode, dailySeed, dailyStandings, isLimitList, isOpenDay, playDaily, resolveSealedLot } from './src/engine/daily';
import { dealFieldNotes, SEALED_EVERY, type FieldNote } from './src/engine/hidden';
import { isAnswerList, isComplete, isQuizPick, raceQuiz, scoreQuiz, sortValue } from './src/engine/mapple';
import { grantFreePicks, nextLot, passTurn, placeBid, sellLot, shelveLot } from './src/engine/turns';
import {
  CITIES_PER_PLAYER,
  MIN_BID,
  MIN_INCREMENT,
  PLAYER_COLORS,
  STARTING_BUDGET,
  type AuctionGameState,
  type City,
  type GameMode,
  type Player,
} from './src/types/game';
import {
  maskCityForClient,
  STAMPS,
  type AutoAwardSyncState,
  type ClientMessage,
  type RaceState,
  type RevealSyncState,
  type RoomMember,
  type RoomSettings,
  type RoomSnapshot,
  type ServerMessage,
  type SignedMatchReceipt,
  type StampEvent,
  type SoundCuePayload,
  type SyncedSoundEvent,
} from './src/types/multiplayer';
import { createFirebaseServerRuntime, LEADERBOARD_SIZE, ReplayDetectedError } from './server/firebaseAdmin';
import { crewNight, mountCrew, Refusal, type CrewNight } from './server/crew';
import { mountMapple } from './server/mapple';
import { mountNotes } from './server/notes';
import { withPreview } from './server/preview';
import { SITE, SITEMAP, withAddress } from './server/address';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;
/** TVs one room may be shown on. */
const MAX_SCREENS = 4;
const HOST_FAILOVER_MS = 18_000;
const EMPTY_ROOM_TTL_MS = 15 * 60_000;
const MAX_ROOM_IDLE_MS = 3 * 60 * 60_000;
/** How long everybody has to come back after the server was replaced. */
const COMEBACK_MS = 15_000;
/** Added to the revision of a room that comes back: browsers ignore snapshots older than the one they have. */
const REVIVED_AHEAD = 1000;
const AUTO_ROULETTE_DELAYS = [95, 105, 120, 140, 165, 200, 245, 300, 370, 460];

interface InternalMember {
  id: string;
  name: string;
  color: string;
  sessionToken: string;
  firebaseUid: string | null;
  seatIndex: number;
  connected: boolean;
  socket: WebSocket | null;
  sseCount: number;
  disconnectTimer: NodeJS.Timeout | null;
  disconnectedAt: number | null;
  lastStampAt: number;
}

interface RoomRecord {
  code: string;
  rev: number;
  status: 'LOBBY' | 'PLAYING';
  hostId: string;
  members: InternalMember[];
  settings: RoomSettings;
  gameState: AuctionGameState | null;
  autoAwardSync: AutoAwardSyncState | null;
  revealSync: RevealSyncState | null;
  currentMatchReceipt: SignedMatchReceipt | null;
  soundSeq: number;
  lastSoundEvent: SyncedSoundEvent | null;
  upcomingTeaserNames: string[];
  bidLimits: Map<string, number>; // this lot only, in the order they arrived
  fieldNotes: Map<string, FieldNote>; // this lot only
  sealedLot: number; // the sealed lot in the current block of SEALED_EVERY
  lastStamp: StampEvent | null;
  race: RaceRecord | null;
  /** Set when the room was opened from a crew's page. */
  crewNight: CrewNight | null;
  /** What that crew's own taps add to a place. Its factors are in `settings.taste`. */
  favours?: Record<string, number>;
  timers: Set<NodeJS.Timeout>;
  phaseToken: number;
  turnDeadlineAt: number | null;
  /** When the clock runs out if the player is here; `turnDeadlineAt` is sooner while they are away. */
  fullTurnEndsAt: number;
  hostTransferTimer: NodeJS.Timeout | null;
  sseClients: Set<{ memberId: string; res: express.Response }>;
  lastActivityAt: number;
  /** What `keepRoom` saved last, and the saves still on their way. */
  savedStep: string;
  savedAt: number;
  saving: Promise<void>;
}

interface RaceRecord {
  seed: string;
  startsAt: number;
  endsAt: number;
  over: boolean;
  runs: Map<string, { answers: string[]; finishedAt: number | null }>;
}

const RACE_COUNTDOWN_MS = 3_500;
const RACE_LATE_MS = 2_000; // answers given in the last second are still on their way
const TURN_DURATION_MS = 10_000;
const LIMIT_BID_DELAY_MS = 700; // slow enough to follow as an auction
const SAVE_GAP_MS = 5_000;
const ABSENT_TURN_MS = 3_000; // nobody waits out a full clock for a player who has gone
const STAMP_COOLDOWN_MS = 1500;
const RECEIPT_TTL_MS = 15 * 60_000;
const MAX_ACTIVE_ROOMS = Math.max(20, Math.min(5000, Number(process.env.MAX_ACTIVE_ROOMS || 500)));

const RECEIPT_SECRET = (() => {
  const configured = (process.env.RECEIPT_SECRET || '').trim();
  if (configured.length >= 32) return configured;
  if (isProduction) {
    console.warn(
      'SECURITY: RECEIPT_SECRET env var is unset or shorter than 32 chars. Using an ephemeral secret; receipts will invalidate on restart.'
    );
  }
  return crypto.randomBytes(32).toString('hex');
})();

const firebaseRuntime = createFirebaseServerRuntime();

function isPlainSafeObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const keys = Object.getOwnPropertyNames(val);
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
  }
  return true;
}

function sortRecord<T extends string | number>(rec: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of Object.keys(rec).sort()) {
    out[k] = rec[k];
  }
  return out;
}

function computeReceiptSignature(payload: Omit<SignedMatchReceipt, 'sig'>): string {
  const canonical = JSON.stringify({
    v: 3,
    receiptId: payload.receiptId,
    nonce: payload.nonce,
    roomCode: payload.roomCode,
    mode: payload.mode,
    commission: payload.commission,
    ...(payload.hotPotato && { hotPotato: true }), // left out otherwise, so older receipts still verify
    championName: payload.championName,
    championScore: payload.championScore,
    maxScore: payload.maxScore,
    playerCount: payload.playerCount,
    citiesPerPlayer: payload.citiesPerPlayer,
    mvpName: payload.mvpName,
    mvpScore: payload.mvpScore,
    playerScores: sortRecord(payload.playerScores),
    seatOwners: sortRecord(payload.seatOwners),
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
  });
  return crypto.createHmac('sha256', RECEIPT_SECRET).update(canonical).digest('hex');
}

function validateReceiptStructure(raw: unknown): SignedMatchReceipt | null {
  if (!isPlainSafeObject(raw)) return null;
  if (raw.v !== 3) return null;
  if (typeof raw.receiptId !== 'string' || !/^rcpt_[a-f0-9]{24}$/.test(raw.receiptId)) return null;
  if (typeof raw.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(raw.nonce)) return null;
  if (typeof raw.roomCode !== 'string' || !/^[A-Z0-9]{4}$/.test(raw.roomCode)) return null;
  if (raw.mode !== 'cities' && raw.mode !== 'countries') return null;
  if (!isCommissionId(raw.commission) && raw.commission !== 'crew') return null;
  if (typeof raw.championName !== 'string' || raw.championName.length < 1 || raw.championName.length > 40) return null;
  if (typeof raw.citiesPerPlayer !== 'number' || !Number.isInteger(raw.citiesPerPlayer) || raw.citiesPerPlayer < 2 || raw.citiesPerPlayer > 12) return null;
  if (typeof raw.playerCount !== 'number' || !Number.isInteger(raw.playerCount) || raw.playerCount < 2 || raw.playerCount > 8) return null;
  if (typeof raw.maxScore !== 'number' || !Number.isInteger(raw.maxScore) || raw.maxScore !== raw.citiesPerPlayer * 500) return null;
  if (typeof raw.championScore !== 'number' || !Number.isInteger(raw.championScore) || raw.championScore < 0 || raw.championScore > raw.maxScore) return null;
  if (typeof raw.mvpName !== 'string' || raw.mvpName.length < 1 || raw.mvpName.length > 60) return null;
  if (typeof raw.mvpScore !== 'number' || !Number.isInteger(raw.mvpScore) || raw.mvpScore < 1 || raw.mvpScore > 500) return null;
  if (typeof raw.issuedAt !== 'number' || !Number.isInteger(raw.issuedAt) || raw.issuedAt <= 0) return null;
  if (typeof raw.expiresAt !== 'number' || !Number.isInteger(raw.expiresAt) || raw.expiresAt <= raw.issuedAt) return null;
  if (raw.expiresAt - raw.issuedAt > 24 * 60 * 60_000) return null;
  if (typeof raw.sig !== 'string' || !/^[a-f0-9]{64}$/.test(raw.sig)) return null;

  if (!isPlainSafeObject(raw.playerScores)) return null;
  const scoreKeys = Object.keys(raw.playerScores);
  if (scoreKeys.length !== raw.playerCount) return null;
  const playerScores: Record<string, number> = {};
  for (const k of scoreKeys) {
    if (!/^p-[a-zA-Z0-9-]{4,32}$/.test(k)) return null;
    const v = raw.playerScores[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > raw.maxScore) return null;
    playerScores[k] = v;
  }

  if (!isPlainSafeObject(raw.seatOwners)) return null;
  const ownerKeys = Object.keys(raw.seatOwners);
  if (ownerKeys.length > raw.playerCount) return null;
  const seatOwners: Record<string, string> = {};
  for (const k of ownerKeys) {
    if (!Object.prototype.hasOwnProperty.call(playerScores, k)) return null;
    const uid = raw.seatOwners[k];
    if (typeof uid !== 'string' || uid.length < 1 || uid.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(uid)) return null;
    seatOwners[k] = uid;
  }

  return {
    v: 3,
    receiptId: raw.receiptId,
    nonce: raw.nonce,
    roomCode: raw.roomCode,
    mode: raw.mode,
    commission: raw.commission,
    ...(raw.hotPotato === true && { hotPotato: true }),
    championName: raw.championName,
    championScore: raw.championScore,
    maxScore: raw.maxScore,
    playerCount: raw.playerCount,
    citiesPerPlayer: raw.citiesPerPlayer,
    mvpName: raw.mvpName,
    mvpScore: raw.mvpScore,
    playerScores,
    seatOwners,
    issuedAt: raw.issuedAt,
    expiresAt: raw.expiresAt,
    sig: raw.sig,
  };
}

function isValidReceiptSignature(receipt: SignedMatchReceipt): boolean {
  const { sig, ...unsigned } = receipt;
  const expected = computeReceiptSignature(unsigned);
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function mintMatchReceiptOnce(room: RoomRecord): SignedMatchReceipt | null {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'RESULTS') return null;
  const analytics = computeGameAnalytics(gs.players, gs.citiesPerPlayer, gs.startingBudget);
  const champ = analytics.standings[0];
  if (!champ) return null;

  const playerScores: Record<string, number> = {};
  for (const s of analytics.standings) {
    playerScores[s.player.id] = s.totalScore;
  }

  const seatOwners: Record<string, string> = {};
  for (const m of room.members) {
    if (m.firebaseUid && Object.prototype.hasOwnProperty.call(playerScores, m.id)) {
      seatOwners[m.id] = m.firebaseUid;
    }
  }

  const issuedAt = Date.now();
  const unsigned: Omit<SignedMatchReceipt, 'sig'> = {
    v: 3,
    receiptId: `rcpt_${crypto.randomBytes(12).toString('hex')}`,
    nonce: crypto.randomBytes(16).toString('hex'),
    roomCode: room.code,
    mode: gs.mode,
    commission: gs.commission,
    ...(gs.hotPotato && { hotPotato: true }),
    championName: champ.player.name.slice(0, 40),
    championScore: champ.totalScore,
    maxScore: gs.citiesPerPlayer * 500,
    playerCount: gs.players.length,
    citiesPerPlayer: gs.citiesPerPlayer,
    mvpName: (analytics.mvpCity?.city.name ?? 'Unknown').slice(0, 60),
    mvpScore: Math.max(1, Math.min(500, analytics.mvpCity?.city.total ?? 1)),
    playerScores,
    seatOwners,
    issuedAt,
    expiresAt: issuedAt + RECEIPT_TTL_MS,
  };
  return { ...unsigned, sig: computeReceiptSignature(unsigned) };
}

interface SocketMeta {
  roomCode: string | null;
  memberId: string | null;
  alive: boolean;
  msgWindowStart: number;
  msgCount: number;
}

const rooms = new Map<string, RoomRecord>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 22);
  return cleaned || fallback;
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

function sanitizeSettings(
  current: RoomSettings,
  patch: Partial<RoomSettings> | undefined
): RoomSettings {
  if (!patch || typeof patch !== 'object') return current;
  const mode: GameMode =
    patch.mode === 'countries' ? 'countries' : patch.mode === 'cities' ? 'cities' : current.mode;
  const rawPicks =
    typeof patch.citiesPerPlayer === 'number' && Number.isFinite(patch.citiesPerPlayer)
      ? Math.round(patch.citiesPerPlayer)
      : current.citiesPerPlayer;
  const citiesPerPlayer = Math.max(2, Math.min(12, rawPicks));
  const rawBudget =
    typeof patch.startingBudget === 'number' && Number.isFinite(patch.startingBudget)
      ? Math.round(patch.startingBudget / 10) * 10
      : current.startingBudget;
  const minBudget = Math.max(50, citiesPerPlayer * MIN_BID);
  const startingBudget = Math.max(minBudget, Math.min(50_000, rawBudget));
  const { taste } = current; // never from a browser
  const commission = isCommissionId(patch.commission) || (taste && patch.commission === 'crew') ? patch.commission! : current.commission;
  const hotPotato = typeof patch.hotPotato === 'boolean' ? patch.hotPotato : current.hotPotato;
  const sealedLots = !hotPotato && (typeof patch.sealedLots === 'boolean' ? patch.sealedLots : current.sealedLots);
  const fieldNotes =
    commission === 'classic' && (typeof patch.fieldNotes === 'boolean' ? patch.fieldNotes : current.fieldNotes);
  const quiz = isQuizPick(patch.quiz) ? { mode: patch.quiz.mode, region: patch.quiz.region } : current.quiz;
  return { mode, commission, ...(taste && { taste }), startingBudget, citiesPerPlayer, hotPotato, sealedLots, fieldNotes, quiz };
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[idx];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pickAvailableColor(members: InternalMember[]): string {
  const used = new Set(members.map((m) => m.color));
  for (const c of PLAYER_COLORS) {
    if (!used.has(c)) return c;
  }
  return PLAYER_COLORS[members.length % PLAYER_COLORS.length];
}

function clearRoomTimers(room: RoomRecord): void {
  room.phaseToken += 1;
  room.turnDeadlineAt = null;
  for (const t of room.timers) {
    clearTimeout(t);
  }
  room.timers.clear();
}

function scheduleRoomTimer(room: RoomRecord, ms: number, fn: () => void): void {
  const token = room.phaseToken;
  const t = setTimeout(() => {
    room.timers.delete(t);
    if (room.phaseToken !== token) return;
    fn();
  }, ms);
  room.timers.add(t);
}

function sendJson(ws: WebSocket | null, payload: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore closed transport errors
  }
}

function emitError(ws: WebSocket, code: string, message: string): void {
  sendJson(ws, { type: 'room:error', code, message });
}

function sanitizeCityForPhase(city: City, phase: AuctionGameState['phase'], revealedSet: Set<string>): City {
  if (phase === 'RESULTS') return city;
  if (phase === 'REVEAL_CEREMONY' && revealedSet.has(city.id)) return city;
  return maskCityForClient(city);
}

function buildSanitizedGameState(room: RoomRecord): AuctionGameState | null {
  const gs = room.gameState;
  if (!gs) return null;
  const revealedSet = new Set(room.revealSync?.revealedCityIds ?? gs.revealedCityIds);

  return {
    ...gs,
    deck: [],
    reserveDeck: [],
    currentCity: gs.currentCity ? sanitizeCityForPhase(gs.currentCity, gs.phase, revealedSet) : null,
    players: gs.players.map((p) => ({
      ...p,
      cities: p.cities.map((ac) => ({
        ...ac,
        city: sanitizeCityForPhase(ac.city, gs.phase, revealedSet),
      })),
    })),
    lastSold: gs.lastSold
      ? {
          ...gs.lastSold,
          city: sanitizeCityForPhase(gs.lastSold.city, gs.phase, revealedSet),
        }
      : null,
    lastUnsold: gs.lastUnsold ? sanitizeCityForPhase(gs.lastUnsold, gs.phase, revealedSet) : null,
    autoAwardQueue: gs.autoAwardQueue
      ? {
          ...gs.autoAwardQueue,
          cities: gs.autoAwardQueue.cities.map((c) => {
            // During AUTO_AWARD keep city scores masked; also mask names until flipped by autoAwardSync!
            const base = maskCityForClient(c);
            const revealed = room.autoAwardSync?.revealedIds.includes(c.id) ?? false;
            return revealed ? base : { ...base, name: 'Sealed', country: base.region, isoCode: undefined };
          }),
        }
      : null,
    unsoldHistory: gs.unsoldHistory.map((u) => ({
      ...u,
      city: gs.phase === 'RESULTS' ? u.city : maskCityForClient(u.city),
    })),
    revealedCityIds: [...revealedSet],
    activeRevealCityId: room.revealSync?.activeRevealId ?? null,
  };
}

/** What only this player may see. Everything else in a snapshot reaches the whole room. */
function privateView(room: RoomRecord, viewerId: string): Pick<RoomSnapshot, 'myLimit' | 'myNote' | 'myAnswers' | 'matchReceipt'> {
  return {
    matchReceipt: viewerId && room.gameState?.phase === 'RESULTS' ? room.currentMatchReceipt : null, // it names the accounts
    myAnswers: room.race && (room.race.runs.get(viewerId)?.answers ?? []),
    myLimit: room.bidLimits.get(viewerId) ?? null,
    myNote: room.gameState?.currentCity ? room.fieldNotes.get(viewerId) ?? null : null,
  };
}

function buildRaceState(room: RoomRecord): RaceState | null {
  if (!room.race || !room.settings.quiz) return null;
  const { seed, startsAt, endsAt, over, runs } = room.race;
  const quiz = raceQuiz(room.settings.quiz, seed);
  const racers = room.members
    .filter((m) => m.connected || runs.get(m.id)?.answers.length)
    .map((m) => {
      const { answers, finishedAt } = runs.get(m.id) ?? { answers: [], finishedAt: null };
      const end = finishedAt ?? (over ? endsAt : null);
      return { id: m.id, score: scoreQuiz(quiz, answers), answered: answers.length, timeMs: end && end - startsAt };
    })
    .sort((a, b) => sortValue({ score: b.score, timeMs: b.timeMs ?? 0 }) - sortValue({ score: a.score, timeMs: a.timeMs ?? 0 }));
  return { seed, startsAt, endsAt, over, racers };
}

function startRace(room: RoomRecord): void {
  clearRoomTimers(room);
  const startsAt = Date.now() + RACE_COUNTDOWN_MS;
  const seed = crypto.randomBytes(8).toString('hex');
  const endsAt = startsAt + raceQuiz(room.settings.quiz!, seed).limitMs!;
  room.race = { seed, startsAt, endsAt, over: false, runs: new Map() };
  room.status = 'PLAYING';
  scheduleRaceEnd(room, endsAt);
  firebaseRuntime.notes.count('race');
  broadcastRoom(room, { type: 'reveal' });
}

function scheduleRaceEnd(room: RoomRecord, endsAt: number): void {
  scheduleRoomTimer(room, endsAt + RACE_LATE_MS - Date.now(), () => {
    finishRace(room);
    broadcastRoom(room, { type: 'victory' });
  });
}

/** Hands a finished match to the crew this room plays for. `ranking` is by seat. */
function recordNight(room: RoomRecord, game: string, ranking: Record<string, number>): void {
  const scores = room.members.flatMap((m) => (m.firebaseUid && Object.hasOwn(ranking, m.id) ? [[m.firebaseUid, ranking[m.id]]] : []));
  void room.crewNight?.record(game, Object.fromEntries(scores));
}

function finishRace(room: RoomRecord): void {
  room.race!.over = true;
  firebaseRuntime.notes.count('race', 'finish');
  const { racers } = buildRaceState(room)!;
  recordNight(room, 'Mapple race', Object.fromEntries(racers.map(({ id, score, timeMs }) => [id, sortValue({ score, timeMs: timeMs ?? 0 })])));
}

/** A race ends early once everyone still here is done. */
function isRaceDecided(room: RoomRecord): boolean {
  const here = room.members.filter((m) => m.connected);
  return Boolean(room.race && !room.race.over && here.length > 0 && here.every((m) => room.race!.runs.get(m.id)?.finishedAt));
}

/** A TV is a stream that belongs to no player. */
const screensOf = (room: RoomRecord) => [...room.sseClients].filter((client) => !client.memberId);
const hasTv = (room: RoomRecord) => screensOf(room).length > 0;

function buildSnapshot(room: RoomRecord, viewerId: string): RoomSnapshot {
  const members: RoomMember[] = room.members
    .slice()
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      isHost: m.id === room.hostId,
      connected: m.connected,
      seatIndex: m.seatIndex,
      boundUid: Boolean(m.firebaseUid),
    }));

  let revealSyncOut: RevealSyncState | null = null;
  if (room.revealSync) {
    const revealedFairValues: Record<string, number> = {};
    const revealedValueGaps: Record<string, number> = {};
    if (room.gameState && room.revealSync.revealedCityIds.length > 0) {
      const revealedSet = new Set(room.revealSync.revealedCityIds);
      const analytics = computeGameAnalytics(
        room.gameState.players,
        room.gameState.citiesPerPlayer,
        room.gameState.startingBudget
      );
      for (const v of analytics.allValuations) {
        if (revealedSet.has(v.city.id)) {
          revealedFairValues[v.city.id] = v.fairValue;
          revealedValueGaps[v.city.id] = v.valueGap;
        }
      }
    }
    revealSyncOut = {
      ...room.revealSync,
      nextRevealId: room.gameState
        ? revealOrder(room.gameState.players, room.gameState.citiesPerPlayer).find(
            (id) => !room.revealSync!.revealedCityIds.includes(id)
          ) ?? null
        : null,
      revealedCityIds: [...room.revealSync.revealedCityIds],
      revealedFairValues,
      revealedValueGaps,
    };
  }

  return {
    roomCode: room.code,
    rev: room.rev,
    status: room.status,
    hostId: room.hostId,
    members,
    settings: room.settings,
    crewName: room.crewNight?.crewName,
    gameState: buildSanitizedGameState(room),
    autoAwardSync: room.autoAwardSync ? { ...room.autoAwardSync } : null,
    revealSync: revealSyncOut,
    soundEvent: room.lastSoundEvent,
    turnDeadlineAt: room.turnDeadlineAt,
    turnDurationMs: TURN_DURATION_MS,
    stamp: room.lastStamp,
    race: buildRaceState(room),
    hasTv: hasTv(room),
    ...privateView(room, viewerId),
    serverTime: Date.now(),
  };
}

/** Keeps sending the room to one browser until either side hangs up. */
function openStream(req: express.Request, res: express.Response, room: RoomRecord, memberId: string, onClose: () => void): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  const entry = { memberId, res };
  room.sseClients.add(entry);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 15_000);

  const cleanup = () => {
    clearInterval(keepAlive);
    if (room.sseClients.delete(entry)) onClose();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
}

function sendSse(res: express.Response, payload: ServerMessage): void {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // ignore closed stream
  }
}

function broadcastRoom(room: RoomRecord, soundCue?: SoundCuePayload): void {
  room.lastActivityAt = Date.now();
  room.rev += 1;
  if (isRaceDecided(room)) {
    clearRoomTimers(room);
    finishRace(room);
    soundCue = { type: 'victory' };
  }
  if (soundCue) {
    room.soundSeq += 1;
    room.lastSoundEvent = { seq: room.soundSeq, cue: soundCue };
  }
  const shared = buildSnapshot(room, '');
  const messageFor = (viewerId: string): ServerMessage => ({
    type: 'room:state',
    snapshot: { ...shared, ...privateView(room, viewerId) },
  });
  for (const member of room.members) {
    if (member.connected && member.socket) {
      sendJson(member.socket, messageFor(member.id));
    }
  }
  for (const client of room.sseClients) {
    sendSse(client.res, messageFor(client.memberId));
  }
  // Once a lot, not once a bid, and never in a hurry: the free database takes 20,000 writes a day.
  // What comes too soon is saved with the next message, or when the server stops.
  const phase = room.gameState?.phase ?? '';
  const isMidLot = ['REVEALING', 'BIDDING', 'SOLD_BANNER', 'UNSOLD_BANNER'].includes(phase);
  const step = [room.status, room.members.length, room.gameState?.lotNumber, isMidLot || phase, room.race?.startsAt, room.race?.over].join();
  if (step !== room.savedStep && Date.now() - room.savedAt >= SAVE_GAP_MS) {
    room.savedStep = step;
    room.savedAt = Date.now();
    keepRoom(room);
  }
}

/** The room as it is stored: everything but the connections and the timers. */
function packRoom({ members, bidLimits, fieldNotes, race, crewNight: night, timers: _timers, hostTransferTimer: _transfer, sseClients: _clients, saving: _saving, ...rest }: RoomRecord) {
  return {
    ...rest,
    members: members.map(({ socket: _socket, sseCount: _count, disconnectTimer: _timer, ...member }) => member),
    bidLimits: [...bidLimits],
    fieldNotes: [...fieldNotes],
    race: race && { ...race, runs: [...race.runs] },
    crewNight: night && { crewId: night.crewId, crewName: night.crewName, today: night.today },
  };
}

/** Saves one after the other. If another server has the room by now, this one lets go of it. */
function keepRoom(room: RoomRecord, isLast = false): void {
  firebaseRuntime.rooms.watch(handOver);
  room.saving = room.saving
    .then(() => firebaseRuntime.rooms.save(room.code, packRoom(room), isLast))
    .then(
      (isOurs) => {
        if (!isOurs) dropRoom(room);
      },
      (err) => console.warn('Could not save a room:', err instanceof Error ? err.message : 'unknown error')
    );
}

/** Ends the room on this server. Its browsers then ask again, and reach whichever server has it. */
function dropRoom(room: RoomRecord): void {
  clearRoomTimers(room);
  if (room.hostTransferTimer) clearTimeout(room.hostTransferTimer);
  for (const m of room.members) if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
  for (const client of room.sseClients) {
    try {
      client.res.end();
    } catch {
      // ignore
    }
  }
  room.sseClients.clear();
  if (rooms.get(room.code) === room) rooms.delete(room.code);
}

/** For good: nobody is coming back. */
function closeRoom(room: RoomRecord): void {
  dropRoom(room);
  room.saving = room.saving.then(() => firebaseRuntime.rooms.forget(room.code)).catch(() => {}); // the sweep gets it later
}

/** The last player left the lobby. In front of a TV somebody else comes next, and runs the room. */
function emptyLobby(room: RoomRecord): void {
  if (!hasTv(room)) return closeRoom(room);
  room.hostId = '';
  broadcastRoom(room);
}

/** Gives a room up as it is at this moment, for the server that asked for it or the one that starts next. */
function handOver(code: string): Promise<void> | undefined {
  const room = rooms.get(code);
  if (!room) return undefined;
  dropRoom(room);
  keepRoom(room, true);
  return room.saving;
}

/** Carries on with a room that another server had. */
function reviveRoom(saved: ReturnType<typeof packRoom>): void {
  const room: RoomRecord = {
    ...saved,
    rev: saved.rev + REVIVED_AHEAD,
    soundSeq: saved.soundSeq + REVIVED_AHEAD,
    members: saved.members.map((m) => ({ ...m, socket: null, sseCount: 0, disconnectTimer: null })),
    bidLimits: new Map(saved.bidLimits),
    fieldNotes: new Map(saved.fieldNotes),
    race: saved.race && { ...saved.race, runs: new Map(saved.race.runs) },
    crewNight: saved.crewNight && crewNight(firebaseRuntime.ledger, saved.crewNight),
    timers: new Set(),
    turnDeadlineAt: null,
    hostTransferTimer: null,
    sseClients: new Set(),
    lastActivityAt: Date.now(),
    savedAt: 0,
    saving: Promise.resolve(),
  };
  rooms.set(room.code, room);
  firebaseRuntime.rooms.watch(handOver);
  // Everybody lost the line at once, so nobody is treated as away before they had time to come back.
  for (const m of room.members) if (m.connected) scheduleMemberOffline(room, m, COMEBACK_MS);
  promoteNextHostIfNeeded(room);
  if (room.race && !room.race.over) return scheduleRaceEnd(room, room.race.endsAt);
  switch (room.gameState?.phase) {
    case 'REVEALING':
      return startRevealingPhaseTimer(room);
    case 'BIDDING':
      return startTurnTimer(room);
    case 'SOLD_BANNER':
    case 'UNSOLD_BANNER':
      return scheduleRoomTimer(room, 2500, () => advanceRoom(room));
    case 'AUTO_AWARD':
      return scheduleAutoAwardChoreography(room);
    case 'REVEAL_CEREMONY':
      room.revealSync = { ...room.revealSync!, activeRevealId: null, beat: 'idle' };
      if (room.revealSync.autoPlay) scheduleRoomTimer(room, 800, () => triggerRevealNextItem(room, true));
  }
}

const finding = new Map<string, Promise<void>>();
/** Looks for a room this server does not know, which can be one from before an update. */
function findRoom(code: string): Promise<void> {
  const search =
    finding.get(code) ??
    firebaseRuntime.rooms
      .take(code)
      .then((saved) => {
        if (saved && !rooms.has(code)) reviveRoom(saved as ReturnType<typeof packRoom>);
      })
      .finally(() => finding.delete(code));
  finding.set(code, search);
  return search;
}

function getRevealSequence(gs: AuctionGameState) {
  const analytics = computeGameAnalytics(gs.players, gs.citiesPerPlayer, gs.startingBudget);
  const valuationById = new Map<string, (typeof analytics.allValuations)[number]>();
  analytics.allValuations.forEach((v) => valuationById.set(v.city.id, v));

  return revealOrder(gs.players, gs.citiesPerPlayer).map((cityId) => {
    const { city, valueGap } = valuationById.get(cityId)!;
    return { cityId, cityName: city.name, total: city.total, valueGap };
  });
}

function refreshTeasers(room: RoomRecord): void {
  const gs = room.gameState;
  if (!gs) {
    room.upcomingTeaserNames = [];
    return;
  }
  const pool = [...gs.deck.slice(0, 6), ...gs.reserveDeck.slice(0, 6)].map((c) => c.name);
  room.upcomingTeaserNames = pool.length > 0 ? pool : ['Atlas', 'Latitude', 'Mystery', 'Horizon'];
}

/** Puts a player's move on the table: starts the next clock, or shows how the lot ended. */
function settleMove(room: RoomRecord, next: AuctionGameState, move: 'bid' | 'pass' = 'pass'): void {
  if (next === room.gameState) return;
  room.gameState = next;
  if (next.phase === 'BIDDING') {
    startTurnTimer(room);
    const intensity = next.bidHistory.filter((b) => b.type === 'bid').length;
    broadcastRoom(room, move === 'bid' ? { type: 'bid', intensity } : { type: 'pass' });
    return;
  }
  room.bidLimits.clear();
  clearRoomTimers(room);
  if (next.phase === 'UNSOLD_BANNER' || !next.lastSold) {
    broadcastRoom(room, { type: 'unsold' });
    scheduleRoomTimer(room, 2500, () => advanceRoom(room));
    return;
  }
  const { playerName, city, price } = next.lastSold;
  broadcastRoom(room, { type: 'sold', winnerName: playerName, itemName: city.name, ...(!next.hotPotato && { price }) });
  const spoken = `Sold! ${city.name} to ${playerName} for ${price} dollars.`;
  scheduleRoomTimer(room, next.hotPotato ? 4000 : Math.max(3000, Math.min(5400, spoken.length * 76 + 900)), () => advanceRoom(room));
}

/** Sets up a newly drawn lot: whether it is sealed, and what each player privately knows about it. */
function prepareLot(room: RoomRecord): void {
  const gs = room.gameState;
  if (!gs || !gs.currentCity) return;
  if ((gs.lotNumber - 1) % SEALED_EVERY === 0) room.sealedLot = gs.lotNumber + crypto.randomInt(SEALED_EVERY);
  const isSealedLot = room.settings.sealedLots && gs.lotNumber === room.sealedLot;
  room.gameState = { ...gs, isSealedLot, activePlayerId: isSealedLot ? '' : gs.activePlayerId };
  room.fieldNotes = room.settings.fieldNotes
    ? dealFieldNotes(gs.currentCity, getEligiblePlayers(gs.players, gs.citiesPerPlayer).map((p) => p.id))
    : new Map();
}

/** Settles a sealed lot. Losing offers are shown; the winner's own maximum is not. */
function openEnvelopes(room: RoomRecord): void {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'BIDDING' || !gs.isSealedLot) return;
  const sale = resolveSealedLot([...room.bidLimits].map(([playerId, limit]) => ({ playerId, limit })));
  const entry = (p: Player, amount: number): AuctionGameState['bidHistory'][number] => ({
    playerId: p.id,
    playerName: p.name,
    amount,
    type: amount > 0 ? 'bid' : 'pass',
  });
  const open = getEligiblePlayers(gs.players, gs.citiesPerPlayer);
  const winner = open.find((p) => p.id === sale?.winnerId);
  const history = open
    .filter((p) => p !== winner)
    .map((p) => entry(p, room.bidLimits.get(p.id) ?? 0))
    .sort((a, b) => a.amount - b.amount);
  settleMove(
    room,
    sale && winner
      ? sellLot(gs, winner.id, sale.price, [...history, entry(winner, sale.price)])
      : shelveLot(gs, open.map((p) => p.id), history)
  );
}

const isAway = (room: RoomRecord, playerId: string): boolean => !room.members.find((m) => m.id === playerId)?.connected;

function startTurnTimer(room: RoomRecord, deadline = Date.now() + TURN_DURATION_MS): void {
  clearRoomTimers(room);
  const gs = room.gameState;
  if (!gs || gs.phase !== 'BIDDING' || !(gs.activePlayerId || gs.isSealedLot)) {
    room.turnDeadlineAt = null;
    return;
  }
  if (room.members.every((m) => !m.connected)) return; // an empty table waits; `presenceChanged` starts it again
  room.fullTurnEndsAt = deadline;
  if (gs.isSealedLot) {
    room.turnDeadlineAt = deadline;
    const msLeft = Math.max(0, deadline - Date.now());
    const waiting = getEligiblePlayers(gs.players, gs.citiesPerPlayer).some(
      (p) => p.balance >= MIN_BID && !room.bidLimits.has(p.id) && !isAway(room, p.id)
    );
    scheduleRoomTimer(room, waiting ? msLeft : Math.min(LIMIT_BID_DELAY_MS, msLeft), () => openEnvelopes(room));
    return;
  }
  const activeIdAtStart = gs.activePlayerId;
  const lotAtStart = gs.lotNumber;
  const histLenAtStart = gs.bidHistory.length;
  if (isAway(room, activeIdAtStart)) deadline = Math.min(deadline, Date.now() + ABSENT_TURN_MS);
  room.turnDeadlineAt = deadline;
  const msLeft = Math.max(0, deadline - Date.now());
  const isStuck = gs.hotPotato && !gs.players.some((p) => p.id === activeIdAtStart && p.balance >= MIN_BID); // cannot open
  const delay = isStuck || room.bidLimits.has(activeIdAtStart) ? Math.min(LIMIT_BID_DELAY_MS, msLeft) : msLeft;
  scheduleRoomTimer(room, delay, () => {
    const curr = room.gameState;
    if (
      !curr ||
      curr.phase !== 'BIDDING' ||
      curr.activePlayerId !== activeIdAtStart ||
      curr.lotNumber !== lotAtStart ||
      curr.bidHistory.length !== histLenAtStart
    ) {
      return;
    }
    const nextBid = getMinRequiredBid(curr.currentBid);
    // Read the limit now, not when the timer started: the player may have left since.
    if (nextBid <= (room.bidLimits.get(activeIdAtStart) ?? 0)) {
      settleMove(room, placeBid(curr, nextBid), 'bid');
    } else {
      settleMove(room, passTurn(curr));
    }
  });
}

/** Call before broadcasting that a player came or went: it can shorten, restore, stop or restart the clock. */
function presenceChanged(room: RoomRecord, member: InternalMember): void {
  const gs = room.gameState;
  if (gs?.phase !== 'BIDDING') return;
  if (room.turnDeadlineAt === null) startTurnTimer(room);
  else if (gs.isSealedLot || gs.activePlayerId === member.id || room.members.every((m) => !m.connected)) {
    startTurnTimer(room, room.fullTurnEndsAt);
  }
}

function startRevealingPhaseTimer(room: RoomRecord): void {
  clearRoomTimers(room);
  scheduleRoomTimer(room, 820, () => {
    if (!room.gameState || room.gameState.phase !== 'REVEALING') return;
    room.gameState = { ...room.gameState, phase: 'BIDDING' };
    startTurnTimer(room);
    broadcastRoom(room);
  });
}

/** Moves the room on from a settled lot or from free picks. */
function advanceRoom(room: RoomRecord): void {
  if (!room.gameState) return;
  clearRoomTimers(room);
  const away = room.gameState.players.filter((p) => isAway(room, p.id)).map((p) => p.id);
  const next = nextLot(room.gameState, away.length < room.members.length ? away : []); // an empty table waits
  room.gameState = next;
  room.autoAwardSync = null;
  if (next.phase === 'REVEALING') {
    prepareLot(room);
    refreshTeasers(room);
    broadcastRoom(room, { type: 'reveal' });
    startRevealingPhaseTimer(room);
  } else if (next.phase === 'AUTO_AWARD') {
    room.autoAwardSync = {
      revealedIds: [],
      rouletteIdx: null,
      rouletteHolding: false,
      rouletteLabel: '',
      latestCityId: null,
      finished: false,
    };
    refreshTeasers(room);
    broadcastRoom(room, { type: 'reveal' });
    scheduleAutoAwardChoreography(room);
  } else {
    room.revealSync = { autoPlay: false, paceMode: 'normal', activeRevealId: null, beat: 'idle', revealedCityIds: [] };
    broadcastRoom(room, { type: 'scoreReveal', highScore: true });
  }
}

function revealAutoAwardSlotServer(room: RoomRecord, slotIdx: number, fromManual = false): void {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'AUTO_AWARD' || !gs.autoAwardQueue || !room.autoAwardSync) return;
  const cities = gs.autoAwardQueue.cities;
  const city = cities[slotIdx];
  if (!city || room.autoAwardSync.revealedIds.includes(city.id)) return;

  const owner = gs.players.find((p) => p.id === gs.autoAwardQueue?.playerId);
  const pickNum = (owner?.cities.length ?? 0) + slotIdx + 1;
  const nextRevealed = [...room.autoAwardSync.revealedIds, city.id];
  const finished = nextRevealed.length >= cities.length;

  room.autoAwardSync = {
    revealedIds: nextRevealed,
    rouletteIdx: null,
    rouletteHolding: false,
    rouletteLabel: '',
    latestCityId: city.id,
    finished,
  };

  broadcastRoom(room, { type: 'autoPick', pickNum, cityName: city.name });

  if (fromManual) {
    clearRoomTimers(room);
    if (finished) {
      scheduleRoomTimer(room, 2600, () => confirmAutoAwardServer(room));
    } else {
      const nextIdx = cities.findIndex((c) => !room.autoAwardSync?.revealedIds.includes(c.id));
      if (nextIdx >= 0) {
        scheduleRoomTimer(room, 2200, () => runAutoAwardSlot(room, nextIdx));
      }
    }
  }
}

function runAutoAwardSlot(room: RoomRecord, idx: number): void {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'AUTO_AWARD' || !gs.autoAwardQueue || !room.autoAwardSync) return;
  const cities = gs.autoAwardQueue.cities;

  if (idx >= cities.length) {
    scheduleRoomTimer(room, 1400, () => confirmAutoAwardServer(room));
    return;
  }

  const city = cities[idx];
  if (!city || room.autoAwardSync.revealedIds.includes(city.id)) {
    runAutoAwardSlot(room, idx + 1);
    return;
  }

  let elapsed = 0;
  AUTO_ROULETTE_DELAYS.forEach((stepDelay, t) => {
    scheduleRoomTimer(room, elapsed, () => {
      if (!room.autoAwardSync || room.autoAwardSync.revealedIds.includes(city.id)) return;
      const teaser =
        room.upcomingTeaserNames[(idx * 5 + t) % Math.max(room.upcomingTeaserNames.length, 1)] ||
        'Atlas';
      room.autoAwardSync = {
        ...room.autoAwardSync,
        rouletteIdx: idx,
        rouletteHolding: false,
        rouletteLabel: teaser,
      };
      broadcastRoom(room, { type: 'rouletteTick' });
    });
    elapsed += stepDelay;
  });

  scheduleRoomTimer(room, elapsed + 60, () => {
    if (!room.autoAwardSync || room.autoAwardSync.revealedIds.includes(city.id)) return;
    room.autoAwardSync = {
      ...room.autoAwardSync,
      rouletteIdx: idx,
      rouletteHolding: true,
      rouletteLabel: '…',
    };
    broadcastRoom(room, { type: 'goingTap', step: 1 });
  });

  scheduleRoomTimer(room, elapsed + 780, () => {
    if (!room.autoAwardSync || room.autoAwardSync.revealedIds.includes(city.id)) return;
    revealAutoAwardSlotServer(room, idx, false);
    const allDone = room.autoAwardSync.finished;
    if (allDone) {
      scheduleRoomTimer(room, 3200, () => confirmAutoAwardServer(room));
    } else {
      scheduleRoomTimer(room, 2800, () => runAutoAwardSlot(room, idx + 1));
    }
  });
}

function scheduleAutoAwardChoreography(room: RoomRecord): void {
  clearRoomTimers(room);
  scheduleRoomTimer(room, 1100, () => runAutoAwardSlot(room, 0));
}

function confirmAutoAwardServer(room: RoomRecord): void {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'AUTO_AWARD' || !gs.autoAwardQueue) return;
  clearRoomTimers(room);

  room.gameState = grantFreePicks(gs);
  room.autoAwardSync = null;
  broadcastRoom(room, { type: 'sold' });
  advanceRoom(room);
}

function triggerRevealNextItem(room: RoomRecord, spokenMode: boolean): void {
  const gs = room.gameState;
  if (!gs || gs.phase !== 'REVEAL_CEREMONY' || !room.revealSync) return;

  const seq = getRevealSequence(gs);
  const revealedSet = new Set(room.revealSync.revealedCityIds);
  const nextItem = seq.find((x) => !revealedSet.has(x.cityId));
  if (!nextItem) {
    room.revealSync = {
      ...room.revealSync,
      autoPlay: false,
      activeRevealId: null,
      beat: 'idle',
    };
    broadcastRoom(room, { type: 'victory' });
    return;
  }

  clearRoomTimers(room);
  const isFast = room.revealSync.paceMode === 'fast';
  const nextRevealedIds = [...room.revealSync.revealedCityIds, nextItem.cityId];

  room.revealSync = {
    ...room.revealSync,
    activeRevealId: nextItem.cityId,
    beat: 'counting',
    revealedCityIds: nextRevealedIds,
  };
  room.gameState = {
    ...gs,
    revealedCityIds: nextRevealedIds,
    activeRevealCityId: nextItem.cityId,
  };

  broadcastRoom(room, { type: 'tierReveal', score: nextItem.total });

  const verdictAt = isFast ? 380 : 540;
  scheduleRoomTimer(room, verdictAt, () => {
    if (!room.revealSync || room.revealSync.activeRevealId !== nextItem.cityId) return;
    room.revealSync = { ...room.revealSync, beat: 'verdict' };
    if (Math.abs(nextItem.valueGap) >= 45) {
      broadcastRoom(room, { type: 'stampSlam', isSteal: nextItem.valueGap > 0 });
    } else {
      broadcastRoom(room);
    }
  });

  if (spokenMode) {
    const phrase = `${nextItem.cityName}, ${formatPoints(nextItem.total)} points.`;
    scheduleRoomTimer(room, isFast ? 110 : 180, () => {
      if (!room.revealSync || room.revealSync.activeRevealId !== nextItem.cityId) return;
      broadcastRoom(room, {
        type: 'speak',
        phrase,
        rate: isFast ? 1.15 : 1.0,
        pitch: 1.02,
      });
    });
  }

  const remainingCount = seq.length - nextRevealedIds.length;
  const holdMs = isFast
    ? spokenMode
      ? 1850
      : 950
    : spokenMode
      ? 2650
      : 1450;

  scheduleRoomTimer(room, holdMs, () => {
    if (!room.revealSync || !room.gameState) return;
    const stillAuto = room.revealSync.autoPlay;
    room.revealSync = {
      ...room.revealSync,
      activeRevealId: null,
      beat: 'idle',
      autoPlay: remainingCount === 0 ? false : stillAuto,
    };
    room.gameState = { ...room.gameState, activeRevealCityId: null };

    if (remainingCount === 0) {
      broadcastRoom(room, { type: 'victory' });
      return;
    }

    broadcastRoom(room);
    if (stillAuto) {
      scheduleRoomTimer(room, isFast ? 460 : 800, () => {
        if (room.revealSync?.autoPlay) {
          triggerRevealNextItem(room, true);
        }
      });
    }
  });
}

function startNewMatchInRoom(room: RoomRecord, shuffleOrder: boolean): void {
  clearRoomTimers(room);
  room.bidLimits.clear();
  room.lastStamp = null;
  const orderedMembers = room.members.slice().sort((a, b) => a.seatIndex - b.seatIndex);
  if (shuffleOrder) {
    for (let i = orderedMembers.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [orderedMembers[i], orderedMembers[j]] = [orderedMembers[j], orderedMembers[i]];
    }
    orderedMembers.forEach((m, idx) => {
      m.seatIndex = idx;
    });
  }

  const gs = createNewGameState(
    orderedMembers.map((m) => m.name),
    room.settings.mode,
    true,
    true,
    room.settings.startingBudget,
    room.settings.citiesPerPlayer,
    room.settings.commission,
    room.settings.hotPotato,
    room.settings.taste && { factors: room.settings.taste, favours: room.favours ?? {} }
  );

  // Align game player IDs & colors strictly to authoritative room member IDs
  const alignedPlayers: Player[] = orderedMembers.map((m, idx) => ({
    ...gs.players[idx],
    id: m.id,
    name: m.name,
    color: m.color,
  }));
  const openingPlayerId = getOpeningPlayerId(alignedPlayers, null, gs.citiesPerPlayer);

  room.gameState = {
    ...gs,
    players: alignedPlayers,
    openingPlayerId,
    activePlayerId: openingPlayerId,
    phase: 'REVEALING',
  };
  room.status = 'PLAYING';
  firebaseRuntime.notes.count(gs.hotPotato ? 'onlinePotato' : 'online');
  room.autoAwardSync = null;
  room.revealSync = null;
  room.currentMatchReceipt = null;
  prepareLot(room);
  refreshTeasers(room);
  broadcastRoom(room, { type: 'reveal' });
  startRevealingPhaseTimer(room);
}

/** Between matches: gives up the seats of players who left, so the next one does not deal them in. */
function removeAbsentMembers(room: RoomRecord): void {
  for (const m of room.members) {
    if (!m.connected && m.disconnectTimer) clearTimeout(m.disconnectTimer);
  }
  room.members = room.members.filter((m) => m.connected);
  if (!room.members.some((m) => m.id === room.hostId) && room.members[0]) room.hostId = room.members[0].id;
}

function promoteNextHostIfNeeded(room: RoomRecord, immediate = false): void {
  const currentHost = room.members.find((m) => m.id === room.hostId);
  if (currentHost && currentHost.connected) {
    if (room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }
    return;
  }

  const promoteNow = () => {
    room.hostTransferTimer = null;
    const stillOffline = !room.members.find((m) => m.id === room.hostId)?.connected;
    if (!stillOffline) return;
    const next = room.members
      .filter((m) => m.connected)
      .sort((a, b) => a.seatIndex - b.seatIndex)[0];
    if (next) {
      room.hostId = next.id;
      broadcastRoom(room);
    }
  };

  if (immediate) {
    if (room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }
    promoteNow();
  } else if (!room.hostTransferTimer) {
    // Counted from when the host left, which can be long ago in a room that was empty or moved to this server.
    room.hostTransferTimer = setTimeout(promoteNow, Math.max(0, HOST_FAILOVER_MS - (Date.now() - (currentHost?.disconnectedAt ?? 0))));
  }
}

function detachSocketFromRoom(ws: WebSocket, explicitLeave: boolean): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode || !meta.memberId) return;

  const room = rooms.get(meta.roomCode);
  const memberId = meta.memberId;
  meta.roomCode = null;
  meta.memberId = null;

  if (!room) return;
  const idx = room.members.findIndex((m) => m.id === memberId);
  if (idx === -1) return;
  const member = room.members[idx];
  if (member.socket === ws) {
    member.socket = null;
  }

  if (explicitLeave) {
    room.bidLimits.delete(memberId);
    if (room.status === 'LOBBY') {
      room.members.splice(idx, 1);
      if (room.members.length === 0) return emptyLobby(room);
      if (room.hostId === memberId) {
        promoteNextHostIfNeeded(room, true);
      } else {
        broadcastRoom(room);
      }
    } else {
      // Mid-game: keep seat so other players' portfolios stay intact, mark offline
      member.connected = false;
      member.disconnectedAt = Date.now();
      presenceChanged(room, member);
      if (room.hostId === memberId) {
        promoteNextHostIfNeeded(room, true);
      } else {
        broadcastRoom(room);
      }
    }
  } else {
    member.connected = false;
    member.disconnectedAt = Date.now();
    presenceChanged(room, member);
    if (room.hostId === memberId) {
      promoteNextHostIfNeeded(room, false);
    }
    broadcastRoom(room);
  }
}

/** Opens a room with nobody in it. The first one to join runs it. */
function createRoomRecord(
  rawSettings: Partial<RoomSettings> | undefined,
  crewNight: CrewNight | null = null,
  taste?: TasteRules
): { ok: true; room: RoomRecord } | { ok: false; code: string; message: string } {
  if (rooms.size >= MAX_ACTIVE_ROOMS) {
    return { ok: false, code: 'SERVER_BUSY', message: 'Server room capacity reached. Please try again shortly.' };
  }
  const code = generateRoomCode();
  const settings = sanitizeSettings(
    {
      mode: 'cities',
      commission: 'classic',
      ...(taste && { taste: taste.factors }),
      startingBudget: STARTING_BUDGET,
      citiesPerPlayer: CITIES_PER_PLAYER,
      hotPotato: false,
      sealedLots: false,
      fieldNotes: false,
      quiz: null,
    },
    rawSettings
  );

  const room: RoomRecord = {
    code,
    rev: 1,
    status: 'LOBBY',
    hostId: '',
    members: [],
    settings,
    gameState: null,
    autoAwardSync: null,
    revealSync: null,
    currentMatchReceipt: null,
    soundSeq: 0,
    lastSoundEvent: null,
    upcomingTeaserNames: [],
    bidLimits: new Map(),
    fieldNotes: new Map(),
    sealedLot: 0,
    lastStamp: null,
    race: null,
    crewNight,
    favours: taste?.favours,
    timers: new Set(),
    phaseToken: 0,
    turnDeadlineAt: null,
    fullTurnEndsAt: 0,
    hostTransferTimer: null,
    sseClients: new Set(),
    lastActivityAt: Date.now(),
    savedStep: '',
    savedAt: 0,
    saving: Promise.resolve(),
  };

  rooms.set(code, room);
  return { ok: true, room };
}

function joinRoomRecord(
  roomCode: unknown,
  playerName: unknown,
  socket: WebSocket | null,
  firebaseUid: string | null = null
): { ok: true; room: RoomRecord; member: InternalMember } | { ok: false; code: string; message: string } {
  const code = normalizeRoomCode(roomCode);
  const room = rooms.get(code);
  if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Room code not found.' };
  if (room.status !== 'LOBBY') {
    return { ok: false, code: 'GAME_IN_PROGRESS', message: 'This game has already started.' };
  }
  if (room.members.length >= MAX_PLAYERS) {
    return { ok: false, code: 'ROOM_FULL', message: 'This room already has 8 players.' };
  }
  if (firebaseUid && room.members.some((m) => m.firebaseUid === firebaseUid)) {
    return {
      ok: false,
      code: 'UID_ALREADY_BOUND_IN_ROOM',
      message: 'This Google account is already seated in this room.',
    };
  }

  const memberId = `p-${crypto.randomUUID().slice(0, 8)}`;
  const sessionToken = crypto.randomBytes(24).toString('hex');
  const seatIndex = room.members.reduce((max, m) => Math.max(max, m.seatIndex), -1) + 1;
  const member: InternalMember = {
    id: memberId,
    name: sanitizeName(playerName, room.members.length ? `Player ${room.members.length + 1}` : 'Host'),
    color: pickAvailableColor(room.members),
    sessionToken,
    firebaseUid,
    seatIndex,
    connected: true,
    socket,
    sseCount: 0,
    disconnectTimer: null,
    disconnectedAt: null,
    lastStampAt: 0,
  };

  room.members.push(member);
  room.hostId ||= memberId;
  promoteNextHostIfNeeded(room);
  broadcastRoom(room);
  return { ok: true, room, member };
}

function removeMemberFromRoomExplicit(room: RoomRecord, memberId: string): void {
  room.bidLimits.delete(memberId);
  const idx = room.members.findIndex((m) => m.id === memberId);
  if (idx === -1) return;
  const member = room.members[idx];
  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }
  if (member.socket) {
    const mMeta = socketMeta.get(member.socket);
    if (mMeta) {
      mMeta.roomCode = null;
      mMeta.memberId = null;
    }
    member.socket = null;
  }
  for (const client of [...room.sseClients]) {
    if (client.memberId === memberId) {
      room.sseClients.delete(client);
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
  }

  if (room.status === 'LOBBY') {
    room.members.splice(idx, 1);
    if (room.members.length === 0) return emptyLobby(room);
    if (room.hostId === memberId) {
      promoteNextHostIfNeeded(room, true);
    } else {
      broadcastRoom(room);
    }
  } else {
    member.connected = false;
    member.disconnectedAt = Date.now();
    presenceChanged(room, member);
    if (room.hostId === memberId) {
      promoteNextHostIfNeeded(room, true);
    } else {
      broadcastRoom(room);
    }
  }
}

function markMemberConnected(room: RoomRecord, member: InternalMember): void {
  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }
  const wasOffline = !member.connected;
  member.connected = true;
  member.disconnectedAt = null;
  if (room.hostId === member.id && room.hostTransferTimer) {
    clearTimeout(room.hostTransferTimer);
    room.hostTransferTimer = null;
  }
  if (wasOffline) {
    presenceChanged(room, member);
    promoteNextHostIfNeeded(room);
    broadcastRoom(room);
  }
}

function scheduleMemberOffline(room: RoomRecord, member: InternalMember, graceMs = 4_500): void {
  if (member.sseCount > 0 || (member.socket && member.socket.readyState === WebSocket.OPEN)) return;
  if (member.disconnectTimer) return;
  member.disconnectTimer = setTimeout(() => {
    member.disconnectTimer = null;
    if (member.sseCount > 0 || (member.socket && member.socket.readyState === WebSocket.OPEN)) return;
    member.connected = false;
    member.disconnectedAt = Date.now();
    presenceChanged(room, member);
    if (room.hostId === member.id) {
      promoteNextHostIfNeeded(room, false);
    }
    broadcastRoom(room);
  }, graceMs);
}

function handleMessage(ws: WebSocket, raw: unknown): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;

  // Per-socket simple burst rate limiter (30 msgs/sec)
  const now = Date.now();
  if (now - meta.msgWindowStart > 1000) {
    meta.msgWindowStart = now;
    meta.msgCount = 0;
  }
  meta.msgCount += 1;
  if (meta.msgCount > 30) {
    emitError(ws, 'RATE_LIMIT', 'Too many actions. Please slow down.');
    return;
  }

  let msg: ClientMessage;
  try {
    const str = typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : '';
    if (!str) return;
    msg = JSON.parse(str) as ClientMessage;
  } catch {
    emitError(ws, 'BAD_JSON', 'Invalid message format.');
    return;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

  if (msg.type === 'ping') {
    sendJson(ws, { type: 'pong' });
    return;
  }

  if (msg.type === 'room:create' || msg.type === 'room:join') {
    detachSocketFromRoom(ws, true);
    const opened = msg.type === 'room:create' ? createRoomRecord(msg.settings) : null;
    const res = opened?.ok === false ? opened : joinRoomRecord(opened ? opened.room.code : (msg as { roomCode?: unknown }).roomCode, msg.playerName, ws);
    if (!res.ok) {
      emitError(ws, res.code, res.message);
      return;
    }
    meta.roomCode = res.room.code;
    meta.memberId = res.member.id;
    sendJson(ws, {
      type: 'room:joined',
      roomCode: res.room.code,
      playerId: res.member.id,
      sessionToken: res.member.sessionToken,
      snapshot: buildSnapshot(res.room, res.member.id),
    });
    return;
  }

  if (msg.type === 'room:rejoin') {
    const code = normalizeRoomCode(msg.roomCode);
    const room = rooms.get(code);
    if (!room || typeof msg.playerId !== 'string' || typeof msg.sessionToken !== 'string') {
      emitError(ws, 'SESSION_EXPIRED', 'Previous room is no longer available.');
      return;
    }
    const member = room.members.find((m) => m.id === msg.playerId);
    if (!member || !safeTokenEquals(member.sessionToken, msg.sessionToken)) {
      emitError(ws, 'SESSION_INVALID', 'Could not restore your seat.');
      return;
    }

    if (member.socket && member.socket !== ws) {
      try {
        member.socket.close();
      } catch {
        // ignore
      }
    }
    member.socket = ws;
    markMemberConnected(room, member);
    meta.roomCode = code;
    meta.memberId = member.id;

    sendJson(ws, {
      type: 'room:joined',
      roomCode: code,
      playerId: member.id,
      sessionToken: member.sessionToken,
      snapshot: buildSnapshot(room, member.id),
    });
    broadcastRoom(room);
    return;
  }

  // All subsequent messages require membership in a live room
  if (!meta.roomCode || !meta.memberId) {
    emitError(ws, 'NOT_IN_ROOM', 'Join a room first.');
    return;
  }
  const room = rooms.get(meta.roomCode);
  if (!room) {
    meta.roomCode = null;
    meta.memberId = null;
    emitError(ws, 'ROOM_NOT_FOUND', 'Room closed.');
    return;
  }
  const caller = room.members.find((m) => m.id === meta.memberId);
  if (!caller) {
    emitError(ws, 'NOT_IN_ROOM', 'You are no longer in this room.');
    return;
  }
  executeRoomCommand(
    room,
    caller,
    msg,
    (code, message) => emitError(ws, code, message),
    () => {
      detachSocketFromRoom(ws, true);
      sendJson(ws, { type: 'room:left' });
    }
  );
}

function executeRoomCommand(
  room: RoomRecord,
  caller: InternalMember,
  msg: ClientMessage,
  onError: (code: string, message: string) => void,
  onLeaveSelf: () => void
): void {
  const isHost = caller.id === room.hostId;
  room.lastActivityAt = Date.now();

  switch (msg.type) {
    case 'room:leave': {
      onLeaveSelf();
      return;
    }

    case 'room:kick': {
      if (!isHost || room.status !== 'LOBBY') return;
      if (msg.targetPlayerId === caller.id) return;
      const idx = room.members.findIndex((m) => m.id === msg.targetPlayerId);
      if (idx === -1) return;
      const [removed] = room.members.splice(idx, 1);
      if (removed.disconnectTimer) {
        clearTimeout(removed.disconnectTimer);
        removed.disconnectTimer = null;
      }
      if (removed.socket) {
        const removedMeta = socketMeta.get(removed.socket);
        if (removedMeta) {
          removedMeta.roomCode = null;
          removedMeta.memberId = null;
        }
        sendJson(removed.socket, { type: 'room:left', reason: 'Removed by host.' });
      }
      for (const client of [...room.sseClients]) {
        if (client.memberId === removed.id) {
          sendSse(client.res, { type: 'room:left', reason: 'Removed by host.' });
          room.sseClients.delete(client);
          try {
            client.res.end();
          } catch {
            // ignore
          }
        }
      }
      broadcastRoom(room);
      return;
    }

    case 'room:updateSettings': {
      if (!isHost || room.status !== 'LOBBY') return;
      room.settings = sanitizeSettings(room.settings, msg.settings);
      broadcastRoom(room);
      return;
    }

    case 'room:start': {
      if (!isHost || room.status !== 'LOBBY') return;
      if (room.members.length < MIN_PLAYERS) {
        onError('NEED_PLAYERS', `Need at least ${MIN_PLAYERS} players to start.`);
        return;
      }
      if (room.settings.quiz) startRace(room);
      else startNewMatchInRoom(room, false);
      return;
    }

    case 'race:answer': {
      const { race } = room;
      if (!race || race.over || !room.settings.quiz) return;
      const quiz = raceQuiz(room.settings.quiz, race.seed);
      const now = Date.now();
      const run = race.runs.get(caller.id) ?? { answers: [], finishedAt: null };
      // shortcut: the browser says when an answer was given and nothing checks for a script, enough among friends
      if (run.finishedAt || now < race.startsAt || !isAnswerList(msg.answers, quiz)) return;
      // Messages can overtake each other, and an answer once given stands.
      if (msg.answers.length < run.answers.length || run.answers.some((a, i) => msg.answers[i] !== a)) return;
      const finished = msg.done === true || isComplete(quiz, msg.answers);
      race.runs.set(caller.id, { answers: msg.answers, finishedAt: finished ? Math.min(now, race.endsAt) : null });
      broadcastRoom(room);
      return;
    }

    case 'room:backToLobby': {
      if (!isHost) return;
      clearRoomTimers(room);
      room.bidLimits.clear();
      room.lastStamp = null;
      room.status = 'LOBBY';
      room.race = null;
      room.gameState = null;
      room.autoAwardSync = null;
      room.revealSync = null;
      room.currentMatchReceipt = null;
      removeAbsentMembers(room);
      broadcastRoom(room);
      return;
    }

    case 'room:playAgain':
    case 'room:rematchShuffled': {
      const isRematch = msg.type === 'room:rematchShuffled';
      const isOver = room.settings.quiz ? room.race?.over && !isRematch : room.gameState?.phase === 'RESULTS';
      if (!isHost || !isOver) return;
      if (room.members.filter((m) => m.connected).length < MIN_PLAYERS) {
        onError('NEED_PLAYERS', 'Everyone else has left. Go back to the lobby to invite players.');
        return;
      }
      removeAbsentMembers(room);
      if (room.settings.quiz) startRace(room);
      else startNewMatchInRoom(room, isRematch);
      return;
    }

    case 'auction:revealComplete': {
      if (!room.gameState || room.gameState.phase !== 'REVEALING') return;
      if (!isHost && caller.id !== room.gameState.activePlayerId) return;
      clearRoomTimers(room);
      room.gameState = { ...room.gameState, phase: 'BIDDING' };
      startTurnTimer(room);
      broadcastRoom(room);
      return;
    }

    case 'auction:bid': {
      const prev = room.gameState;
      if (!prev || prev.phase !== 'BIDDING' || !prev.currentCity) return;
      if (prev.activePlayerId !== caller.id) {
        onError('NOT_YOUR_TURN', 'Wait for your turn to bid.');
        return;
      }
      const bidder = prev.players.find((p) => p.id === caller.id);
      if (!bidder) return;

      const check = validateBidAmount(bidder, msg.amount, prev.currentBid);
      if (!check.valid) {
        onError('INVALID_BID', check.reason ?? 'Invalid bid amount.');
        return;
      }

      room.bidLimits.delete(caller.id);
      settleMove(room, placeBid(prev, msg.amount), 'bid');
      return;
    }

    case 'auction:pass': {
      const prev = room.gameState;
      if (!prev || prev.phase !== 'BIDDING' || !prev.currentCity) return;
      if (prev.activePlayerId !== caller.id) {
        onError('NOT_YOUR_TURN', 'Wait for your turn to pass.');
        return;
      }
      room.bidLimits.delete(caller.id);
      settleMove(room, passTurn(prev));
      return;
    }

    case 'auction:setLimit': {
      const gs = room.gameState;
      if (!gs || (gs.phase !== 'BIDDING' && gs.phase !== 'REVEALING')) return;
      const player = gs.players.find((p) => p.id === caller.id);
      if (!player || player.cities.length >= gs.citiesPerPlayer || gs.passedPlayerIds.includes(caller.id)) return;
      const { limit } = msg;
      if (limit === null) {
        room.bidLimits.delete(caller.id);
      } else if (!Number.isInteger(limit) || limit % MIN_INCREMENT !== 0 || limit < 0 || limit > player.balance) {
        onError('INVALID_LIMIT', `Set a limit in steps of $${MIN_INCREMENT}, up to $${player.balance}.`);
        return;
      } else {
        room.bidLimits.delete(caller.id); // a changed limit goes to the back, which settles ties on a sealed lot
        room.bidLimits.set(caller.id, limit);
      }
      // Keep the current deadline, so toggling a limit cannot buy more time.
      if (gs.phase === 'BIDDING' && (gs.isSealedLot || gs.activePlayerId === caller.id)) {
        startTurnTimer(room, room.turnDeadlineAt ?? undefined);
      }
      // Not broadcast: other players must not learn that a limit was set. HTTP callers get it in the response.
      sendJson(caller.socket, { type: 'room:state', snapshot: buildSnapshot(room, caller.id) });
      return;
    }

    case 'room:stamp': {
      if (room.status !== 'PLAYING') return;
      if (typeof msg.stamp !== 'string' || !Object.hasOwn(STAMPS, msg.stamp)) {
        onError('INVALID_STAMP', 'Unknown stamp.');
        return;
      }
      const now = Date.now();
      if (now - caller.lastStampAt < STAMP_COOLDOWN_MS) return;
      caller.lastStampAt = now;
      room.lastStamp = { seq: (room.lastStamp?.seq ?? 0) + 1, playerId: caller.id, stamp: msg.stamp };
      broadcastRoom(room);
      return;
    }

    case 'auction:undo': {
      onError('UNDO_DISABLED', 'Undo is disabled in online multiplayer rooms.');
      return;
    }

    case 'auction:nextLot': {
      if (!room.gameState) return;
      if (room.gameState.phase !== 'SOLD_BANNER' && room.gameState.phase !== 'UNSOLD_BANNER') return;
      if (!isHost) return;
      advanceRoom(room);
      return;
    }

    case 'auction:revealAutoPickSlot': {
      const gs = room.gameState;
      if (!gs || gs.phase !== 'AUTO_AWARD' || !gs.autoAwardQueue) return;
      if (!isHost && gs.autoAwardQueue.playerId !== caller.id) return;
      if (!Number.isInteger(msg.slotIdx)) return;
      revealAutoAwardSlotServer(room, msg.slotIdx, true);
      return;
    }

    case 'auction:confirmAutoAward': {
      const gs = room.gameState;
      if (!gs || gs.phase !== 'AUTO_AWARD' || !gs.autoAwardQueue) return;
      if (!isHost && gs.autoAwardQueue.playerId !== caller.id) return;
      confirmAutoAwardServer(room);
      return;
    }

    case 'auction:startRevealCeremony': {
      const gs = room.gameState;
      if (!gs || !isHost) return;
      if (gs.phase === 'SOLD_BANNER' || gs.phase === 'UNSOLD_BANNER') {
        advanceRoom(room);
      }
      return;
    }

    case 'reveal:step': {
      if (!isHost || room.gameState?.phase !== 'REVEAL_CEREMONY' || !room.revealSync) return;
      triggerRevealNextItem(room, room.revealSync.autoPlay);
      return;
    }

    case 'reveal:toggleAuto': {
      if (!isHost || room.gameState?.phase !== 'REVEAL_CEREMONY' || !room.revealSync) return;
      if (room.revealSync.autoPlay) {
        clearRoomTimers(room);
        room.revealSync = {
          ...room.revealSync,
          autoPlay: false,
          activeRevealId: null,
          beat: 'idle',
        };
        if (room.gameState) {
          room.gameState = { ...room.gameState, activeRevealCityId: null };
        }
        broadcastRoom(room, { type: 'cancelSpeech' });
      } else {
        room.revealSync = { ...room.revealSync, autoPlay: true };
        broadcastRoom(room);
        scheduleRoomTimer(room, 260, () => {
          if (room.revealSync?.autoPlay) {
            triggerRevealNextItem(room, true);
          }
        });
      }
      return;
    }

    case 'reveal:setPace': {
      if (!isHost || room.gameState?.phase !== 'REVEAL_CEREMONY' || !room.revealSync) return;
      room.revealSync = {
        ...room.revealSync,
        paceMode: msg.pace === 'fast' ? 'fast' : 'normal',
      };
      broadcastRoom(room);
      return;
    }

    case 'reveal:all': {
      if (!isHost || room.gameState?.phase !== 'REVEAL_CEREMONY' || !room.revealSync) return;
      clearRoomTimers(room);
      const seq = getRevealSequence(room.gameState);
      const allIds = seq.map((x) => x.cityId);
      room.revealSync = {
        ...room.revealSync,
        autoPlay: false,
        activeRevealId: null,
        beat: 'idle',
        revealedCityIds: allIds,
      };
      room.gameState = {
        ...room.gameState,
        revealedCityIds: allIds,
        activeRevealCityId: null,
      };
      broadcastRoom(room, { type: 'victory' });
      return;
    }

    case 'reveal:finish': {
      if (!isHost || room.gameState?.phase !== 'REVEAL_CEREMONY') return;
      clearRoomTimers(room);
      const seq = getRevealSequence(room.gameState);
      const allIds = seq.map((x) => x.cityId);
      room.revealSync = null;
      room.gameState = {
        ...room.gameState,
        phase: 'RESULTS',
        revealedCityIds: allIds,
        activeRevealCityId: null,
      };
      // Mint the HMAC receipt exactly ONCE when transitioning to RESULTS so signatures are immutable.
      room.currentMatchReceipt = mintMatchReceiptOnce(room);
      firebaseRuntime.notes.count(room.gameState.hotPotato ? 'onlinePotato' : 'online', 'finish');
      recordNight(room, room.gameState.hotPotato ? 'Hot Potato' : 'Auctionle', room.currentMatchReceipt?.playerScores ?? {});
      broadcastRoom(room, { type: 'victory' });
      return;
    }

    default:
      break;
  }
}

function getBearerToken(req: express.Request): string {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function authenticateHttpMember(
  req: express.Request,
  roomCodeRaw: unknown,
  playerIdRaw: unknown
): { ok: true; room: RoomRecord; member: InternalMember } | { ok: false; status: number; code: string; message: string } {
  const code = normalizeRoomCode(roomCodeRaw);
  const room = rooms.get(code);
  if (!room) return { ok: false, status: 404, code: 'ROOM_NOT_FOUND', message: 'Room code not found.' };
  const playerId = typeof playerIdRaw === 'string' ? playerIdRaw : '';
  const token = getBearerToken(req);
  if (!playerId || !token) {
    return { ok: false, status: 401, code: 'SESSION_INVALID', message: 'Missing session credentials.' };
  }
  const member = room.members.find((m) => m.id === playerId);
  if (!member || !safeTokenEquals(member.sessionToken, token)) {
    return { ok: false, status: 401, code: 'SESSION_INVALID', message: 'Could not verify your seat.' };
  }
  return { ok: true, room, member };
}

/** The name a player asked to be listed under, or their account's. */
function submittedName(raw: unknown, accountName: string): string {
  const cleaned =
    typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return cleaned || accountName || 'Player';
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  // On Render a request comes through Cloudflare and two of Render's own machines. Count one too few and all visitors share one limit.
  app.set('trust proxy', 3);
  app.use(express.json({ limit: '32kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (isProduction) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const ipRateBuckets = new Map<string, { windowStart: number; count: number }>();
  const isTooMany = (req: express.Request, what: string, max: number, windowMs: number, by = 1): boolean => {
    const key = `${what}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    let bucket = ipRateBuckets.get(key);
    if (!bucket || now - bucket.windowStart > windowMs) {
      bucket = { windowStart: now, count: 0 };
      ipRateBuckets.set(key, bucket);
    }
    bucket.count += by;
    return bucket.count > max;
  };
  const rateLimitMiddleware = (maxPerSec: number): express.RequestHandler => (req, res, next) => {
    if (isTooMany(req, req.baseUrl, maxPerSec, 1000)) {
      res.status(429).json({ ok: false, code: 'RATE_LIMIT', message: 'Too many requests.' });
      return;
    }
    next();
  };

  app.use('/api/rooms', rateLimitMiddleware(60));
  app.use('/api/receipts', rateLimitMiddleware(20));
  app.use('/api/matches', rateLimitMiddleware(20));
  app.use('/api/leaderboard', rateLimitMiddleware(30));
  app.use('/api/daily', rateLimitMiddleware(30));
  app.use('/api/mapple', rateLimitMiddleware(30));
  app.use('/api/crew', rateLimitMiddleware(20));
  app.use('/api/notes', rateLimitMiddleware(10));

  const whoIs = async (req: express.Request) => {
    const idToken = getBearerToken(req);
    return idToken ? (await firebaseRuntime.verifyFirebaseIdToken(idToken, true)) ?? ('invalid' as const) : null;
  };
  const crew = mountCrew(app, { ledger: firebaseRuntime.ledger, whoIs, submittedName });

  mountNotes(app, { store: firebaseRuntime.notes, whoIs });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      rooms: rooms.size,
      uptimeSec: Math.floor(process.uptime()),
      persistence: firebaseRuntime.ledger.mode,
    });
  });

  // Strict HMAC-SHA256 verification (plus optional ownership & replay status check).
  app.post('/api/receipts/verify', async (req, res) => {
    const body = isPlainSafeObject(req.body) ? req.body : {};
    const receipt = validateReceiptStructure(body.receipt ?? body);
    if (!receipt) {
      res.status(400).json({ ok: false, valid: false, message: 'Malformed receipt payload.' });
      return;
    }

    const sigValid = isValidReceiptSignature(receipt);
    const now = Date.now();
    const notExpired = now <= receipt.expiresAt && receipt.issuedAt <= now + 60_000;
    let ownershipValid: boolean | undefined;
    let replayed: boolean | undefined;

    const idTokenHeader = req.headers['x-firebase-id-token'];
    const idToken = typeof idTokenHeader === 'string' ? idTokenHeader.trim() : getBearerToken(req);
    const playerId = typeof body.playerId === 'string' ? body.playerId : '';
    if (idToken && playerId) {
      const verifiedUser = await firebaseRuntime.verifyFirebaseIdToken(idToken, true);
      if (verifiedUser) {
        ownershipValid =
          Object.prototype.hasOwnProperty.call(receipt.seatOwners, playerId) &&
          receipt.seatOwners[playerId] === verifiedUser.uid;
        try {
          replayed = await firebaseRuntime.ledger.isReplayed(
            `${receipt.receiptId}:${verifiedUser.uid}`,
            `${receipt.nonce}:${verifiedUser.uid}`
          );
        } catch (err) {
          console.warn(
            'Could not check receipt replay status:',
            err instanceof Error ? err.message : 'unknown error'
          );
        }
      } else {
        ownershipValid = false;
      }
    }

    res.json({
      ok: true,
      valid: sigValid && notExpired && ownershipValid !== false,
      sigValid,
      notExpired,
      ...(ownershipValid !== undefined ? { ownershipValid } : {}),
      ...(replayed !== undefined ? { replayed } : {}),
    });
  });

  // Authoritative online match submission: verifies Firebase ID token, HMAC signature,
  // seat ownership binding, expiration, and replay protection before writing to leaderboard.
  app.post('/api/matches/submit', async (req, res) => {
    const idToken = getBearerToken(req);
    if (!idToken) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in with Google to submit verified matches.' });
      return;
    }
    const verifiedUser = await firebaseRuntime.verifyFirebaseIdToken(idToken, true);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, code: 'INVALID_ID_TOKEN', message: 'Could not verify your Google account token.' });
      return;
    }

    const body = isPlainSafeObject(req.body) ? req.body : {};
    const playerId = typeof body.playerId === 'string' ? body.playerId : '';
    const receipt = validateReceiptStructure(body.receipt);
    if (!playerId || !receipt) {
      res.status(400).json({
        ok: false,
        code: 'MALFORMED_RECEIPT',
        message: 'This receipt is invalid or from an older version of the game.',
      });
      return;
    }

    if (!isValidReceiptSignature(receipt)) {
      res.status(400).json({ ok: false, code: 'INVALID_SIGNATURE', message: 'Match receipt signature is invalid.' });
      return;
    }

    const now = Date.now();
    if (now > receipt.expiresAt || receipt.issuedAt > now + 60_000) {
      res.status(400).json({ ok: false, code: 'RECEIPT_EXPIRED', message: 'Match receipt has expired.' });
      return;
    }

    if (
      !Object.prototype.hasOwnProperty.call(receipt.seatOwners, playerId) ||
      receipt.seatOwners[playerId] !== verifiedUser.uid
    ) {
      res.status(403).json({
        ok: false,
        code: 'RECEIPT_OWNERSHIP_MISMATCH',
        message: 'This receipt seat is not bound to your signed-in Google account.',
      });
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(receipt.playerScores, playerId)) {
      res.status(400).json({ ok: false, code: 'PLAYER_NOT_IN_RECEIPT', message: 'Seat not found in match receipt.' });
      return;
    }

    // Derive all score fields strictly from the server-signed receipt — never trust client scores.
    const playerScore = receipt.playerScores[playerId];
    const normalizedPct = Number(((playerScore / receipt.maxScore) * 100).toFixed(1));
    const won = playerScore === receipt.championScore;
    const playedAt = new Date(receipt.issuedAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });

    try {
      const result = await firebaseRuntime.ledger.submitVerifiedMatch({
        entryId: `${receipt.receiptId}_${playerId}`,
        receiptKey: `${receipt.receiptId}:${verifiedUser.uid}`,
        nonceKey: `${receipt.nonce}:${verifiedUser.uid}`,
        receiptId: receipt.receiptId,
        nonce: receipt.nonce,
        ownerUid: verifiedUser.uid,
        displayName: submittedName(body.displayName, verifiedUser.displayName),
        mode: receipt.mode,
        commission: receipt.commission,
        hotPotato: receipt.hotPotato,
        championName: receipt.championName,
        championScore: receipt.championScore,
        playerScore,
        maxScore: receipt.maxScore,
        normalizedPct,
        playerCount: receipt.playerCount,
        citiesPerPlayer: receipt.citiesPerPlayer,
        mvpName: receipt.mvpName,
        mvpScore: receipt.mvpScore,
        won,
        playedAt,
        createdAtMs: now,
      });

      res.json({
        ok: true,
        serverVerified: true,
        persistence: firebaseRuntime.ledger.mode,
        match: result.match,
        leaderboardEntry: result.leaderboardEntry,
      });
    } catch (err) {
      if (err instanceof ReplayDetectedError) {
        res.status(409).json({
          ok: false,
          code: 'RECEIPT_REPLAYED',
          message: err.message,
        });
        return;
      }
      console.error(
        'Verified match persistence failed:',
        err instanceof Error ? err.message : 'unknown error'
      );
      res.status(503).json({
        ok: false,
        code: 'PERSISTENCE_UNAVAILABLE',
        message: 'Could not persist verified match right now. Please try again shortly.',
      });
    }
  });

  app.get('/api/leaderboard', async (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=15');
    const mode = req.query.mode === 'cities' || req.query.mode === 'countries' ? req.query.mode : 'all';
    const rawLimit = Number(req.query.limit ?? 20);
    const maxItems = Number.isFinite(rawLimit) ? Math.max(1, Math.min(LEADERBOARD_SIZE, Math.round(rawLimit))) : 20;
    try {
      const items = await firebaseRuntime.ledger.getLeaderboard(mode, maxItems);
      res.json({ ok: true, persistence: firebaseRuntime.ledger.mode, items });
    } catch (err) {
      console.error(
        'Leaderboard read failed:',
        err instanceof Error ? err.message : 'unknown error'
      );
      res.status(503).json({
        ok: false,
        code: 'PERSISTENCE_UNAVAILABLE',
        message: 'Could not load leaderboard right now.',
      });
    }
  });

  // The client sends its limits, never a score: the server replays the day to work it out.
  app.post('/api/daily/submit', async (req, res) => {
    const idToken = getBearerToken(req);
    const verifiedUser = idToken ? await firebaseRuntime.verifyFirebaseIdToken(idToken, true) : null;
    if (!verifiedUser) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in with Google to save your Daily result.' });
      return;
    }
    const body = isPlainSafeObject(req.body) ? req.body : {};
    const { dayKey, limits } = body;
    if (!isOpenDay(dayKey)) {
      res.status(400).json({ ok: false, code: 'DAY_CLOSED', message: 'That day has closed. Play today\u2019s match instead.' });
      return;
    }
    const mode = dailyMode(dayKey);
    const state = isLimitList(limits) ? playDaily(dailySeed(dayKey), mode, limits) : null;
    // Every limit must have been used: extra ones mean this is not a match anyone could have played.
    const finishedEarly = state && playDaily(dailySeed(dayKey), mode, (limits as number[]).slice(0, -1)).current === null;
    if (!state || state.current || finishedEarly) {
      res.status(400).json({ ok: false, code: 'INVALID_LIMITS', message: 'This Daily result is incomplete or invalid.' });
      return;
    }
    const mine = dailyStandings(state).find((s) => s.player.id === state.players[0].id)!;
    try {
      const { entry, alreadyPlayed } = await firebaseRuntime.ledger.submitDaily({
        dayKey,
        ownerUid: verifiedUser.uid,
        displayName: submittedName(body.displayName, verifiedUser.displayName),
        mode,
        score: mine.totalScore,
        rank: mine.rank,
      });
      if (alreadyPlayed) {
        res.status(409).json({ ok: false, code: 'DAILY_ALREADY_PLAYED', message: 'Your first result today stands.', entry });
        return;
      }
      await crew.recordOwn(verifiedUser.uid, { game: 'meridian', dayKey, value: entry.score, text: formatPoints(entry.score) });
      res.json({ ok: true, entry });
    } catch (err) {
      console.error('Daily persistence failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not save your result right now.' });
    }
  });

  app.get('/api/daily/leaderboard', async (req, res) => {
    // Only open days, so made-up dates cannot spend the free read quota.
    if (!isOpenDay(req.query.day)) {
      res.status(400).json({ ok: false, code: 'DAY_CLOSED', message: 'Only today\u2019s leaderboard is available.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      res.json({ ok: true, items: await firebaseRuntime.ledger.getDailyLeaderboard(req.query.day) });
    } catch (err) {
      console.error('Daily leaderboard read failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not load the leaderboard right now.' });
    }
  });

  const { describeChallenge } = mountMapple(app, {
    secret: RECEIPT_SECRET,
    ledger: firebaseRuntime.ledger,
    whoIs,
    submittedName,
    isTooMany,
    onDaily: (uid, dayKey, rightAnswers) => crew.recordOwn(uid, { game: 'mapple', dayKey, value: rightAnswers, text: `${rightAnswers}/${GAMES.mapple.max}` }),
  });

  app.get('/api/matches/mine', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const idToken = getBearerToken(req);
    if (!idToken) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in required.' });
      return;
    }
    const verifiedUser = await firebaseRuntime.verifyFirebaseIdToken(idToken, true);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, code: 'INVALID_ID_TOKEN', message: 'Could not verify token.' });
      return;
    }
    const rawLimit = Number(req.query.limit ?? 20);
    const maxItems = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 20;
    try {
      const items = await firebaseRuntime.ledger.getMyVerifiedMatches(verifiedUser.uid, maxItems);
      res.json({ ok: true, persistence: firebaseRuntime.ledger.mode, items });
    } catch (err) {
      console.error(
        'Verified matches read failed:',
        err instanceof Error ? err.message : 'unknown error'
      );
      res.status(503).json({
        ok: false,
        code: 'PERSISTENCE_UNAVAILABLE',
        message: 'Could not load verified matches right now.',
      });
    }
  });

  // The room may be one from before an update: fetch it before the routes below look for it. A code that leads nowhere
  // costs a read, so one address gets only so many tries.
  app.use('/api/rooms', (req, res, next) => {
    const code = normalizeRoomCode(req.body?.roomCode ?? /^\/(\w{4})\/(state|stream|watch)$/.exec(req.path)?.[1]);
    if (code.length !== 4 || rooms.has(code)) return next();
    const busy = () => res.status(503).json({ ok: false, code: 'TRY_AGAIN', message: 'The server has just restarted. Try again in a moment.' });
    if (shuttingDown || (!finding.has(code) && isTooMany(req, 'find', 20, 60_000))) return busy();
    findRoom(code).then(
      () => next(),
      (err) => {
        console.warn('Could not look for a room:', err instanceof Error ? err.message : 'unknown error');
        busy();
      }
    );
  });

  // Binds an authenticated Firebase UID to an active room seat strictly prior to RESULTS.
  app.post('/api/rooms/bind-auth', async (req, res) => {
    const body = isPlainSafeObject(req.body) ? req.body : {};
    const memberAuth = authenticateHttpMember(req, body.roomCode, body.playerId);
    if (!memberAuth.ok) {
      res.status(memberAuth.status).json({ ok: false, code: memberAuth.code, message: memberAuth.message });
      return;
    }
    const idTokenHeader = req.headers['x-firebase-id-token'];
    const idToken = typeof idTokenHeader === 'string' ? idTokenHeader.trim() : '';
    if (!idToken) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Missing Firebase ID token.' });
      return;
    }
    const verifiedUser = await firebaseRuntime.verifyFirebaseIdToken(idToken, true);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, code: 'INVALID_ID_TOKEN', message: 'Could not verify Google account.' });
      return;
    }

    const { room, member } = memberAuth;
    if (room.gameState?.phase === 'RESULTS') {
      res.status(409).json({
        ok: false,
        code: 'MATCH_ALREADY_FINISHED',
        message: 'Cannot bind account after match results are finalized.',
      });
      return;
    }
    if (member.firebaseUid && member.firebaseUid !== verifiedUser.uid) {
      res.status(409).json({
        ok: false,
        code: 'SEAT_ALREADY_BOUND',
        message: 'This seat is already bound to a different Google account.',
      });
      return;
    }
    if (room.members.some((m) => m.id !== member.id && m.firebaseUid === verifiedUser.uid)) {
      res.status(409).json({
        ok: false,
        code: 'UID_ALREADY_BOUND_IN_ROOM',
        message: 'This Google account is already bound to another seat in this room.',
      });
      return;
    }

    const changed = member.firebaseUid !== verifiedUser.uid;
    member.firebaseUid = verifiedUser.uid;
    if (changed) broadcastRoom(room);
    res.json({ ok: true, bound: true, snapshot: buildSnapshot(room, member.id) });
  });

  app.post('/api/rooms/create', async (req, res) => {
    const body = (req.body ?? {}) as { playerName?: unknown; settings?: Partial<RoomSettings>; night?: unknown; screen?: unknown };
    const idTokenHeader = req.headers['x-firebase-id-token'];
    const idToken = typeof idTokenHeader === 'string' ? idTokenHeader.trim() : '';
    const verifiedUser = idToken ? await firebaseRuntime.verifyFirebaseIdToken(idToken, true) : null;
    let opened: Partial<Awaited<ReturnType<typeof crew.openNight>>> = {};
    if (body.night !== undefined) {
      try {
        opened = await crew.openNight(verifiedUser?.uid, body.night, body.settings);
      } catch (err) {
        const { status, code, message } = err instanceof Refusal ? err : { status: 503, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not reach your crew right now. Try again in a moment.' };
        res.status(status).json({ ok: false, code, message });
        return;
      }
    }
    const created = createRoomRecord(body.settings, opened.night, opened.taste);
    if (created.ok && body.screen === true) {
      res.json({ ok: true, roomCode: created.room.code }); // a TV takes no seat
      return;
    }
    const seated = created.ok ? joinRoomRecord(created.room.code, body.playerName, null, verifiedUser?.uid ?? null) : created;
    if (!seated.ok) {
      res.status(503).json({ ok: false, code: seated.code, message: seated.message });
      return;
    }
    res.json({
      ok: true,
      roomCode: seated.room.code,
      playerId: seated.member.id,
      sessionToken: seated.member.sessionToken,
      snapshot: buildSnapshot(seated.room, seated.member.id),
    });
  });

  app.post('/api/rooms/join', async (req, res) => {
    const body = (req.body ?? {}) as { roomCode?: unknown; playerName?: unknown };
    const idTokenHeader = req.headers['x-firebase-id-token'];
    const idToken = typeof idTokenHeader === 'string' ? idTokenHeader.trim() : '';
    const verifiedUser = idToken ? await firebaseRuntime.verifyFirebaseIdToken(idToken, true) : null;
    const joined = joinRoomRecord(body.roomCode, body.playerName, null, verifiedUser?.uid ?? null);
    if (!joined.ok) {
      res.status(joined.code === 'ROOM_NOT_FOUND' ? 404 : 409).json({
        ok: false,
        code: joined.code,
        message: joined.message,
      });
      return;
    }
    res.json({
      ok: true,
      roomCode: joined.room.code,
      playerId: joined.member.id,
      sessionToken: joined.member.sessionToken,
      snapshot: buildSnapshot(joined.room, joined.member.id),
    });
  });

  app.post('/api/rooms/rejoin', (req, res) => {
    const body = (req.body ?? {}) as { roomCode?: unknown; playerId?: unknown; sessionToken?: unknown };
    const code = normalizeRoomCode(body.roomCode);
    const room = rooms.get(code);
    if (!room || typeof body.playerId !== 'string' || typeof body.sessionToken !== 'string') {
      res.status(404).json({ ok: false, code: 'SESSION_EXPIRED', message: 'Previous room is no longer available.' });
      return;
    }
    const member = room.members.find((m) => m.id === body.playerId);
    if (!member || !safeTokenEquals(member.sessionToken, body.sessionToken)) {
      res.status(401).json({ ok: false, code: 'SESSION_INVALID', message: 'Could not restore your seat.' });
      return;
    }
    markMemberConnected(room, member);
    res.json({
      ok: true,
      roomCode: room.code,
      playerId: member.id,
      sessionToken: member.sessionToken,
      snapshot: buildSnapshot(room, member.id),
    });
  });

  app.post('/api/rooms/action', (req, res) => {
    const body = (req.body ?? {}) as { roomCode?: unknown; playerId?: unknown; message?: ClientMessage };
    const auth = authenticateHttpMember(req, body.roomCode, body.playerId);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    const msg = body.message;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      res.status(400).json({ ok: false, code: 'BAD_ACTION', message: 'Invalid action payload.' });
      return;
    }
    markMemberConnected(auth.room, auth.member);

    let errPayload: { code: string; message: string } | null = null;
    let didLeave = false;
    executeRoomCommand(
      auth.room,
      auth.member,
      msg,
      (code, message) => {
        errPayload = { code, message };
      },
      () => {
        didLeave = true;
        removeMemberFromRoomExplicit(auth.room, auth.member.id);
      }
    );

    if (errPayload) {
      res.status(400).json({ ok: false, ...(errPayload as { code: string; message: string }) });
      return;
    }
    if (didLeave) {
      res.json({ ok: true, left: true });
      return;
    }
    res.json({ ok: true, snapshot: buildSnapshot(auth.room, auth.member.id) });
  });

  app.get('/api/rooms/:code/state', (req, res) => {
    const playerId = req.headers['x-player-id'];
    const auth = authenticateHttpMember(req, req.params.code, playerId);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    markMemberConnected(auth.room, auth.member);
    const since = Number(req.query.since);
    if (Number.isFinite(since) && since === auth.room.rev) {
      res.json({ ok: true, unchanged: true, rev: auth.room.rev });
      return;
    }
    res.json({ ok: true, snapshot: buildSnapshot(auth.room, auth.member.id) });
  });

  app.get('/api/rooms/:code/stream', (req, res) => {
    const playerId = req.headers['x-player-id'];
    const auth = authenticateHttpMember(req, req.params.code, playerId);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }

    const { room, member } = auth;
    openStream(req, res, room, member.id, () => {
      member.sseCount = Math.max(0, member.sseCount - 1);
      scheduleMemberOffline(room, member);
    });
    member.sseCount += 1;
    markMemberConnected(room, member);
    sendSse(res, { type: 'room:state', snapshot: buildSnapshot(room, member.id) });
  });

  // For a TV. It sees what every player sees and holds no seat, so the code of the room is enough.
  app.get('/api/rooms/:code/watch', (req, res) => {
    const room = rooms.get(normalizeRoomCode(req.params.code));
    if (!room) {
      res.status(404).json({ ok: false, code: 'ROOM_NOT_FOUND', message: 'Room code not found.' });
      return;
    }
    if (screensOf(room).length >= MAX_SCREENS) {
      res.status(409).json({ ok: false, code: 'TOO_MANY_SCREENS', message: 'This room is already on enough screens.' });
      return;
    }
    openStream(req, res, room, '', () => broadcastRoom(room));
    broadcastRoom(room); // to the phones too: a TV is on
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Only dist/client is public; this bundle runs from dist/server.mjs, beside it.
    const staticRoot = path.join(__dirname, 'client');
    app.use('/api', (_req, res) => {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'API route not found.' });
    });
    const index = fs.readFileSync(path.join(staticRoot, 'index.html'), 'utf8');
    app.use(
      express.static(staticRoot, {
        index: false, // pages are sent below
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    // A file that is gone is a 404, not the app: after a deploy, an open tab must notice that its old files went away.
    app.use('/assets', (_req, res) => {
      res.status(404).type('text').send('Not found');
    });
    app.get('/c/:code', rateLimitMiddleware(10), async (req, res, next) => {
      const card = await describeChallenge(req, String(req.params.code)).catch(() => null);
      if (!card) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(withPreview(withAddress(index, req.path), { ...card, url: SITE + req.path }));
    });
    app.get('/sitemap.xml', (_req, res) => {
      res.type('xml').send(SITEMAP);
    });
    app.get('/{*path}', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(withAddress(index, req.path));
    });
  }

  // Clients read every API answer as JSON, errors included.
  app.use('/api', ((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = typeof err?.status === 'number' && err.status < 500 ? err.status : 500;
    if (status === 500) console.error('Request failed:', err instanceof Error ? err.message : 'unknown error');
    res.status(status).json({ ok: false, code: 'BAD_REQUEST', message: 'Could not read that request.' });
  }) as express.ErrorRequestHandler);

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  wss.on('connection', (ws) => {
    socketMeta.set(ws, {
      roomCode: null,
      memberId: null,
      alive: true,
      msgWindowStart: Date.now(),
      msgCount: 0,
    });

    ws.on('pong', () => {
      const m = socketMeta.get(ws);
      if (m) m.alive = true;
    });

    ws.on('message', (data) => {
      handleMessage(ws, data);
    });

    ws.on('close', () => {
      detachSocketFromRoom(ws, false);
    });

    ws.on('error', () => {
      detachSocketFromRoom(ws, false);
    });
  });

  // Periodic keepalive ping so mobile drops clear quickly
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      const m = socketMeta.get(client);
      if (!m) continue;
      if (!m.alive) {
        client.terminate();
        continue;
      }
      m.alive = false;
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
  }, 25_000);

  // Room TTL & rate-limit bucket sweep
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, bucket] of ipRateBuckets) {
      if (now - bucket.windowStart > 60_000) {
        ipRateBuckets.delete(ip);
      }
    }
    for (const room of rooms.values()) {
      const anyConnected = room.members.some((m) => m.connected) || hasTv(room);
      const idleMs = now - room.lastActivityAt;
      if ((!anyConnected && idleMs > EMPTY_ROOM_TTL_MS) || idleMs > MAX_ROOM_IDLE_MS) closeRoom(room);
    }
  }, 5 * 60_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    clearInterval(cleanupInterval);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(heartbeatInterval);
    clearInterval(cleanupInterval);
    setTimeout(() => process.exit(0), 10_000).unref(); // the host allows 30 seconds
    wss.close();
    await Promise.all([firebaseRuntime.notes.flush().catch(() => {}), ...[...rooms.keys()].map(handOver)]);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Huhdle server running on http://0.0.0.0:${PORT}`);
    void firebaseRuntime.rooms.sweep().catch(() => {}); // next time, then
  });
}

void startServer();
