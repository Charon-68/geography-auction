import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  collectCitiesForAutoAward,
  computeGameAnalytics,
  createNewGameState,
  drawNextCity,
  getEligiblePlayers,
  getNextEligiblePlayerId,
  getOpeningPlayerId,
  validateBidAmount,
} from './src/engine/auction';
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
  type AutoAwardSyncState,
  type ClientMessage,
  type RevealSyncState,
  type RoomMember,
  type RoomSettings,
  type RoomSnapshot,
  type ServerMessage,
  type SoundCuePayload,
  type SyncedSoundEvent,
} from './src/types/multiplayer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;
const HOST_FAILOVER_MS = 18_000;
const EMPTY_ROOM_TTL_MS = 15 * 60_000;
const MAX_ROOM_IDLE_MS = 3 * 60 * 60_000;
const AUTO_ROULETTE_DELAYS = [95, 105, 120, 140, 165, 200, 245, 300, 370, 460];

interface InternalMember {
  id: string;
  name: string;
  color: string;
  sessionToken: string;
  seatIndex: number;
  connected: boolean;
  socket: WebSocket | null;
  disconnectedAt: number | null;
}

interface RoomRecord {
  code: string;
  status: 'LOBBY' | 'PLAYING';
  hostId: string;
  members: InternalMember[];
  settings: RoomSettings;
  gameState: AuctionGameState | null;
  autoAwardSync: AutoAwardSyncState | null;
  revealSync: RevealSyncState | null;
  soundSeq: number;
  lastSoundEvent: SyncedSoundEvent | null;
  upcomingTeaserNames: string[];
  timers: Set<NodeJS.Timeout>;
  phaseToken: number;
  hostTransferTimer: NodeJS.Timeout | null;
  lastActivityAt: number;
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
  return { mode, startingBudget, citiesPerPlayer };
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

function buildSnapshot(room: RoomRecord): RoomSnapshot {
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
      revealedCityIds: [...room.revealSync.revealedCityIds],
      revealedFairValues,
      revealedValueGaps,
    };
  }

  return {
    roomCode: room.code,
    status: room.status,
    hostId: room.hostId,
    members,
    settings: room.settings,
    gameState: buildSanitizedGameState(room),
    autoAwardSync: room.autoAwardSync ? { ...room.autoAwardSync } : null,
    revealSync: revealSyncOut,
    soundEvent: room.lastSoundEvent,
    upcomingTeaserNames: room.upcomingTeaserNames,
    serverTime: Date.now(),
  };
}

function broadcastRoom(room: RoomRecord, soundCue?: SoundCuePayload): void {
  room.lastActivityAt = Date.now();
  if (soundCue) {
    room.soundSeq += 1;
    room.lastSoundEvent = { seq: room.soundSeq, cue: soundCue };
  }
  const snapshot = buildSnapshot(room);
  const msg: ServerMessage = { type: 'room:state', snapshot };
  for (const member of room.members) {
    if (member.connected && member.socket) {
      sendJson(member.socket, msg);
    }
  }
}

function getRevealSequence(gs: AuctionGameState) {
  const analytics = computeGameAnalytics(gs.players, gs.citiesPerPlayer, gs.startingBudget);
  const valuationById = new Map<string, (typeof analytics.allValuations)[number]>();
  analytics.allValuations.forEach((v) => valuationById.set(v.city.id, v));

  const seq: {
    cityId: string;
    cityName: string;
    total: number;
    valueGap: number;
  }[] = [];

  for (let slot = 0; slot < gs.citiesPerPlayer; slot++) {
    for (const player of gs.players) {
      const ac = player.cities[slot];
      if (ac) {
        const val = valuationById.get(ac.city.id);
        seq.push({
          cityId: ac.city.id,
          cityName: ac.city.name,
          total: ac.city.total,
          valueGap: val?.valueGap ?? 0,
        });
      }
    }
  }
  return seq;
}

function refreshTeasers(room: RoomRecord): void {
  const gs = room.gameState;
  if (!gs) {
    room.upcomingTeaserNames = [];
    return;
  }
  const pool = [...gs.deck.slice(0, 6), ...gs.reserveDeck.slice(0, 6)].map((c) => c.name);
  room.upcomingTeaserNames = pool.length > 0 ? pool : ['Atlas', 'Meridian', 'Mystery', 'Horizon'];
}

function startRevealingPhaseTimer(room: RoomRecord): void {
  clearRoomTimers(room);
  scheduleRoomTimer(room, 820, () => {
    if (!room.gameState || room.gameState.phase !== 'REVEALING') return;
    room.gameState = { ...room.gameState, phase: 'BIDDING' };
    broadcastRoom(room);
  });
}

function closeLotAsSoldServer(
  room: RoomRecord,
  winnerId: string,
  finalPrice: number,
  bidHistory: AuctionGameState['bidHistory']
): void {
  const prev = room.gameState;
  if (!prev || !prev.currentCity) return;
  const city = prev.currentCity;
  const winner = prev.players.find((p) => p.id === winnerId);
  if (!winner) return;

  const updatedPlayers = prev.players.map((p) =>
    p.id === winnerId
      ? {
          ...p,
          balance: p.balance - finalPrice,
          cities: [
            ...p.cities,
            {
              city,
              price: finalPrice,
              lotNumber: prev.lotNumber,
              isFreeAutoAward: false,
              bidCount: bidHistory.filter((b) => b.type === 'bid').length,
            },
          ],
        }
      : p
  );

  room.gameState = {
    ...prev,
    phase: 'SOLD_BANNER',
    players: updatedPlayers,
    soldCount: prev.soldCount + 1,
    previousWinnerId: winnerId,
    currentBid: finalPrice,
    highestBidderId: winnerId,
    bidHistory,
    lotUndoStack: [],
    lastSold: {
      city,
      playerId: winnerId,
      playerName: winner.name,
      price: finalPrice,
      wasAutoAward: false,
      lotNumber: prev.lotNumber,
    },
    lastUnsold: null,
  };

  clearRoomTimers(room);
  broadcastRoom(room, {
    type: 'sold',
    winnerName: winner.name,
    price: finalPrice,
    itemName: city.name,
  });

  const spokenPhrase = `Sold! ${city.name} to ${winner.name} for ${finalPrice} dollars.`;
  const waitMs = Math.max(3000, Math.min(5400, spokenPhrase.length * 76 + 900));
  scheduleRoomTimer(room, waitMs, () => {
    if (!room.gameState || room.gameState.phase !== 'SOLD_BANNER') return;
    advanceAfterResolutionServer(room, false);
  });
}

function advanceAfterResolutionServer(room: RoomRecord, wasUnsold: boolean): void {
  const prev = room.gameState;
  if (!prev) return;
  clearRoomTimers(room);

  const eligible = getEligiblePlayers(prev.players, prev.citiesPerPlayer);

  if (eligible.length === 0) {
    room.gameState = {
      ...prev,
      currentCity: null,
      phase: 'REVEAL_CEREMONY',
      autoAwardQueue: null,
      revealedCityIds: [],
      activeRevealCityId: null,
    };
    room.autoAwardSync = null;
    room.revealSync = {
      autoPlay: false,
      paceMode: 'normal',
      activeRevealId: null,
      beat: 'idle',
      revealedCityIds: [],
    };
    broadcastRoom(room, { type: 'scoreReveal', highScore: true });
    return;
  }

  if (eligible.length === 1) {
    const sole = eligible[0];
    const needed = prev.citiesPerPlayer - sole.cities.length;
    const collected = collectCitiesForAutoAward(needed, null, prev.deck, prev.reserveDeck);
    room.gameState = {
      ...prev,
      deck: collected.deck,
      reserveDeck: collected.reserveDeck,
      currentCity: null,
      phase: 'AUTO_AWARD',
      autoAwardQueue: {
        playerId: sole.id,
        playerName: sole.name,
        cities: collected.awarded,
        reason: 'last_eligible',
      },
      bidHistory: [],
      passedPlayerIds: [],
      currentBid: 0,
      highestBidderId: null,
    };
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
    return;
  }

  const anyoneCanOpen = eligible.some((p) => p.balance >= MIN_BID);
  if (!anyoneCanOpen) {
    const target = [...eligible].sort((a, b) => a.cities.length - b.cities.length)[0];
    const collected = collectCitiesForAutoAward(1, null, prev.deck, prev.reserveDeck);
    room.gameState = {
      ...prev,
      deck: collected.deck,
      reserveDeck: collected.reserveDeck,
      currentCity: null,
      phase: 'AUTO_AWARD',
      autoAwardQueue: {
        playerId: target.id,
        playerName: target.name,
        cities: collected.awarded,
        reason: 'no_funds',
      },
      bidHistory: [],
      passedPlayerIds: [],
      currentBid: 0,
      highestBidderId: null,
    };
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
    return;
  }

  const drawn = drawNextCity(prev.deck, prev.reserveDeck);
  if (!drawn.city) {
    room.gameState = {
      ...prev,
      deck: drawn.deck,
      reserveDeck: drawn.reserveDeck,
      phase: 'REVEAL_CEREMONY',
      revealedCityIds: [],
      activeRevealCityId: null,
    };
    room.autoAwardSync = null;
    room.revealSync = {
      autoPlay: false,
      paceMode: 'normal',
      activeRevealId: null,
      beat: 'idle',
      revealedCityIds: [],
    };
    broadcastRoom(room, { type: 'scoreReveal', highScore: true });
    return;
  }

  const preferredOpener = wasUnsold ? prev.openingPlayerId : prev.previousWinnerId;
  const openingPlayerId = getOpeningPlayerId(prev.players, preferredOpener, prev.citiesPerPlayer);

  room.gameState = {
    ...prev,
    deck: drawn.deck,
    reserveDeck: drawn.reserveDeck,
    lotNumber: prev.lotNumber + 1,
    currentCity: drawn.city,
    isReplacementLot: wasUnsold,
    openingPlayerId,
    activePlayerId: openingPlayerId,
    currentBid: 0,
    highestBidderId: null,
    passedPlayerIds: [],
    bidHistory: [],
    lotUndoStack: [],
    lastSold: null,
    lastUnsold: null,
    autoAwardQueue: null,
    phase: 'REVEALING',
  };
  room.autoAwardSync = null;
  refreshTeasers(room);
  broadcastRoom(room, { type: 'reveal' });
  startRevealingPhaseTimer(room);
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

  const { playerId, cities } = gs.autoAwardQueue;
  const startLot = gs.lotNumber + 1;
  const updatedPlayers = gs.players.map((p) => {
    if (p.id !== playerId) return p;
    return {
      ...p,
      cities: [
        ...p.cities,
        ...cities.map((c, idx) => ({
          city: c,
          price: 0,
          lotNumber: startLot + idx,
          isFreeAutoAward: true,
          bidCount: 0,
        })),
      ],
    };
  });

  room.gameState = {
    ...gs,
    players: updatedPlayers,
    soldCount: gs.soldCount + cities.length,
    lotNumber: gs.lotNumber + cities.length,
    autoAwardQueue: null,
  };
  room.autoAwardSync = null;
  broadcastRoom(room, { type: 'sold' });
  advanceAfterResolutionServer(room, false);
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
    const phrase = `${nextItem.cityName}, ${nextItem.total} points.`;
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
    room.settings.citiesPerPlayer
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
  room.autoAwardSync = null;
  room.revealSync = null;
  refreshTeasers(room);
  broadcastRoom(room, { type: 'reveal' });
  startRevealingPhaseTimer(room);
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
    room.hostTransferTimer = setTimeout(promoteNow, HOST_FAILOVER_MS);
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
    if (room.status === 'LOBBY') {
      room.members.splice(idx, 1);
      if (room.members.length === 0) {
        clearRoomTimers(room);
        rooms.delete(room.code);
        return;
      }
      if (room.hostId === memberId) {
        promoteNextHostIfNeeded(room, true);
      } else {
        broadcastRoom(room);
      }
    } else {
      // Mid-game: keep seat so other players' portfolios stay intact, mark offline
      member.connected = false;
      member.disconnectedAt = Date.now();
      if (room.hostId === memberId) {
        promoteNextHostIfNeeded(room, true);
      } else {
        broadcastRoom(room);
      }
    }
  } else {
    member.connected = false;
    member.disconnectedAt = Date.now();
    if (room.hostId === memberId) {
      promoteNextHostIfNeeded(room, false);
    }
    broadcastRoom(room);
  }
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

  if (msg.type === 'room:create') {
    detachSocketFromRoom(ws, true);
    const code = generateRoomCode();
    const memberId = `p-${crypto.randomUUID().slice(0, 8)}`;
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const name = sanitizeName(msg.playerName, 'Host');
    const settings = sanitizeSettings(
      {
        mode: 'cities',
        startingBudget: STARTING_BUDGET,
        citiesPerPlayer: CITIES_PER_PLAYER,
      },
      msg.settings
    );

    const host: InternalMember = {
      id: memberId,
      name,
      color: PLAYER_COLORS[0],
      sessionToken,
      seatIndex: 0,
      connected: true,
      socket: ws,
      disconnectedAt: null,
    };

    const room: RoomRecord = {
      code,
      status: 'LOBBY',
      hostId: memberId,
      members: [host],
      settings,
      gameState: null,
      autoAwardSync: null,
      revealSync: null,
      soundSeq: 0,
      lastSoundEvent: null,
      upcomingTeaserNames: [],
      timers: new Set(),
      phaseToken: 0,
      hostTransferTimer: null,
      lastActivityAt: Date.now(),
    };

    rooms.set(code, room);
    meta.roomCode = code;
    meta.memberId = memberId;

    sendJson(ws, {
      type: 'room:joined',
      roomCode: code,
      playerId: memberId,
      sessionToken,
      snapshot: buildSnapshot(room),
    });
    return;
  }

  if (msg.type === 'room:join') {
    const code = normalizeRoomCode(msg.roomCode);
    const room = rooms.get(code);
    if (!room) {
      emitError(ws, 'ROOM_NOT_FOUND', 'Room code not found.');
      return;
    }
    if (room.status !== 'LOBBY') {
      emitError(ws, 'GAME_IN_PROGRESS', 'This auction has already started.');
      return;
    }
    if (room.members.length >= MAX_PLAYERS) {
      emitError(ws, 'ROOM_FULL', 'This room already has 8 players.');
      return;
    }

    detachSocketFromRoom(ws, true);
    const memberId = `p-${crypto.randomUUID().slice(0, 8)}`;
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const seatIndex = room.members.reduce((max, m) => Math.max(max, m.seatIndex), -1) + 1;
    const member: InternalMember = {
      id: memberId,
      name: sanitizeName(msg.playerName, `Player ${room.members.length + 1}`),
      color: pickAvailableColor(room.members),
      sessionToken,
      seatIndex,
      connected: true,
      socket: ws,
      disconnectedAt: null,
    };

    room.members.push(member);
    meta.roomCode = code;
    meta.memberId = memberId;

    sendJson(ws, {
      type: 'room:joined',
      roomCode: code,
      playerId: memberId,
      sessionToken,
      snapshot: buildSnapshot(room),
    });
    broadcastRoom(room);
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
    member.connected = true;
    member.disconnectedAt = null;
    if (room.hostId === member.id && room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }
    meta.roomCode = code;
    meta.memberId = member.id;

    sendJson(ws, {
      type: 'room:joined',
      roomCode: code,
      playerId: member.id,
      sessionToken: member.sessionToken,
      snapshot: buildSnapshot(room),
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
  const isHost = caller.id === room.hostId;
  room.lastActivityAt = Date.now();

  switch (msg.type) {
    case 'room:leave': {
      detachSocketFromRoom(ws, true);
      sendJson(ws, { type: 'room:left' });
      return;
    }

    case 'room:kick': {
      if (!isHost || room.status !== 'LOBBY') return;
      if (msg.targetPlayerId === caller.id) return;
      const idx = room.members.findIndex((m) => m.id === msg.targetPlayerId);
      if (idx === -1) return;
      const [removed] = room.members.splice(idx, 1);
      if (removed.socket) {
        const removedMeta = socketMeta.get(removed.socket);
        if (removedMeta) {
          removedMeta.roomCode = null;
          removedMeta.memberId = null;
        }
        sendJson(removed.socket, { type: 'room:left', reason: 'Removed by host.' });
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
        emitError(ws, 'NEED_PLAYERS', `Need at least ${MIN_PLAYERS} players to start.`);
        return;
      }
      startNewMatchInRoom(room, false);
      return;
    }

    case 'room:backToLobby': {
      if (!isHost) return;
      clearRoomTimers(room);
      room.status = 'LOBBY';
      room.gameState = null;
      room.autoAwardSync = null;
      room.revealSync = null;
      // Remove players who left permanently during the game
      room.members = room.members.filter((m) => m.connected);
      if (!room.members.some((m) => m.id === room.hostId) && room.members[0]) {
        room.hostId = room.members[0].id;
      }
      broadcastRoom(room);
      return;
    }

    case 'room:playAgain': {
      if (!isHost) return;
      if (room.members.length < MIN_PLAYERS) return;
      startNewMatchInRoom(room, false);
      return;
    }

    case 'room:rematchShuffled': {
      if (!isHost) return;
      if (room.members.length < MIN_PLAYERS) return;
      startNewMatchInRoom(room, true);
      return;
    }

    case 'auction:revealComplete': {
      if (!room.gameState || room.gameState.phase !== 'REVEALING') return;
      if (!isHost && caller.id !== room.gameState.activePlayerId) return;
      clearRoomTimers(room);
      room.gameState = { ...room.gameState, phase: 'BIDDING' };
      broadcastRoom(room);
      return;
    }

    case 'auction:bid': {
      const prev = room.gameState;
      if (!prev || prev.phase !== 'BIDDING' || !prev.currentCity) return;
      if (prev.activePlayerId !== caller.id) {
        emitError(ws, 'NOT_YOUR_TURN', 'Wait for your turn to bid.');
        return;
      }
      const bidder = prev.players.find((p) => p.id === caller.id);
      if (!bidder) return;

      const check = validateBidAmount(bidder, msg.amount, prev.currentBid);
      if (!check.valid) {
        emitError(ws, 'INVALID_BID', check.reason ?? 'Invalid bid amount.');
        return;
      }

      const amount = msg.amount;
      const snapshot = {
        currentBid: prev.currentBid,
        highestBidderId: prev.highestBidderId,
        passedPlayerIds: prev.passedPlayerIds,
        activePlayerId: prev.activePlayerId,
        bidHistory: prev.bidHistory,
      };
      const nextHistory: AuctionGameState['bidHistory'] = [
        ...prev.bidHistory,
        { playerId: bidder.id, playerName: bidder.name, amount, type: 'bid' },
      ];

      const nextPassed = [...prev.passedPlayerIds];
      let searchFrom = bidder.id;
      let nextActive: string | null = null;

      for (let guard = 0; guard < prev.players.length; guard++) {
        const candidateId = getNextEligiblePlayerId(
          prev.players,
          searchFrom,
          [...nextPassed, bidder.id],
          prev.citiesPerPlayer
        );
        if (!candidateId) {
          nextActive = null;
          break;
        }
        const candidate = prev.players.find((p) => p.id === candidateId);
        if (!candidate) break;
        if (candidate.balance < amount + MIN_INCREMENT) {
          nextPassed.push(candidate.id);
          nextHistory.push({
            playerId: candidate.id,
            playerName: candidate.name,
            amount: 0,
            type: 'pass',
          });
          searchFrom = candidate.id;
        } else {
          nextActive = candidate.id;
          break;
        }
      }

      if (!nextActive) {
        closeLotAsSoldServer(room, bidder.id, amount, nextHistory);
        return;
      }

      const bidCount = nextHistory.filter((b) => b.type === 'bid').length;
      room.gameState = {
        ...prev,
        currentBid: amount,
        highestBidderId: bidder.id,
        passedPlayerIds: nextPassed,
        activePlayerId: nextActive,
        bidHistory: nextHistory,
        lotUndoStack: [...prev.lotUndoStack, snapshot],
      };
      broadcastRoom(room, { type: 'bid', intensity: bidCount });
      return;
    }

    case 'auction:pass': {
      const prev = room.gameState;
      if (!prev || prev.phase !== 'BIDDING' || !prev.currentCity) return;
      if (prev.activePlayerId !== caller.id) {
        emitError(ws, 'NOT_YOUR_TURN', 'Wait for your turn to pass.');
        return;
      }
      const passer = prev.players.find((p) => p.id === caller.id);
      if (!passer) return;

      const snapshot = {
        currentBid: prev.currentBid,
        highestBidderId: prev.highestBidderId,
        passedPlayerIds: prev.passedPlayerIds,
        activePlayerId: prev.activePlayerId,
        bidHistory: prev.bidHistory,
      };
      const nextPassed = [...prev.passedPlayerIds, passer.id];
      const nextHistory: AuctionGameState['bidHistory'] = [
        ...prev.bidHistory,
        { playerId: passer.id, playerName: passer.name, amount: 0, type: 'pass' },
      ];

      if (prev.highestBidderId) {
        const nextActive = getNextEligiblePlayerId(
          prev.players,
          passer.id,
          [...nextPassed, prev.highestBidderId],
          prev.citiesPerPlayer
        );
        if (!nextActive) {
          closeLotAsSoldServer(room, prev.highestBidderId, prev.currentBid, nextHistory);
          return;
        }
        room.gameState = {
          ...prev,
          passedPlayerIds: nextPassed,
          activePlayerId: nextActive,
          bidHistory: nextHistory,
          lotUndoStack: [...prev.lotUndoStack, snapshot],
        };
        broadcastRoom(room, { type: 'pass' });
        return;
      }

      const nextActive = getNextEligiblePlayerId(
        prev.players,
        passer.id,
        nextPassed,
        prev.citiesPerPlayer
      );
      if (!nextActive) {
        room.gameState = {
          ...prev,
          phase: 'UNSOLD_BANNER',
          passedPlayerIds: nextPassed,
          bidHistory: nextHistory,
          lotUndoStack: [],
          lastUnsold: prev.currentCity,
          lastSold: null,
          unsoldHistory: [
            ...prev.unsoldHistory,
            {
              city: prev.currentCity,
              lotNumber: prev.lotNumber,
              isReplacement: prev.isReplacementLot,
            },
          ],
        };
        clearRoomTimers(room);
        broadcastRoom(room, { type: 'unsold' });
        scheduleRoomTimer(room, 2500, () => {
          if (!room.gameState || room.gameState.phase !== 'UNSOLD_BANNER') return;
          advanceAfterResolutionServer(room, true);
        });
        return;
      }

      room.gameState = {
        ...prev,
        passedPlayerIds: nextPassed,
        activePlayerId: nextActive,
        bidHistory: nextHistory,
        lotUndoStack: [...prev.lotUndoStack, snapshot],
      };
      broadcastRoom(room, { type: 'pass' });
      return;
    }

    case 'auction:undo': {
      const prev = room.gameState;
      if (!prev || prev.phase !== 'BIDDING' || prev.lotUndoStack.length === 0) return;
      const lastEntry = prev.bidHistory[prev.bidHistory.length - 1];
      if (!isHost && lastEntry?.playerId !== caller.id) return;
      const snapshot = prev.lotUndoStack[prev.lotUndoStack.length - 1];
      room.gameState = {
        ...prev,
        currentBid: snapshot.currentBid,
        highestBidderId: snapshot.highestBidderId,
        passedPlayerIds: snapshot.passedPlayerIds,
        activePlayerId: snapshot.activePlayerId,
        bidHistory: snapshot.bidHistory,
        lotUndoStack: prev.lotUndoStack.slice(0, -1),
      };
      broadcastRoom(room);
      return;
    }

    case 'auction:nextLot': {
      if (!room.gameState) return;
      if (room.gameState.phase !== 'SOLD_BANNER' && room.gameState.phase !== 'UNSOLD_BANNER') return;
      if (!isHost) return;
      advanceAfterResolutionServer(room, room.gameState.phase === 'UNSOLD_BANNER');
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
        advanceAfterResolutionServer(room, gs.phase === 'UNSOLD_BANNER');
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
      broadcastRoom(room, { type: 'victory' });
      return;
    }

    default:
      break;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const fallbackDist = path.resolve(__dirname);
    const staticRoot = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : fallbackDist;
    app.use(express.static(staticRoot));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
  }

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

  // Room TTL sweep
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      const anyConnected = room.members.some((m) => m.connected);
      const idleMs = now - room.lastActivityAt;
      if ((!anyConnected && idleMs > EMPTY_ROOM_TTL_MS) || idleMs > MAX_ROOM_IDLE_MS) {
        clearRoomTimers(room);
        if (room.hostTransferTimer) clearTimeout(room.hostTransferTimer);
        rooms.delete(code);
      }
    }
  }, 5 * 60_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    clearInterval(cleanupInterval);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
