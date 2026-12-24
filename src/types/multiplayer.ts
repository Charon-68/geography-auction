import type { FieldNote } from '../engine/hidden';
import type { QuizPick } from '../engine/mapple';
import type { AuctionGameState, City, CommissionId, FactorKey, GameMode } from './game';

export type RoomStatus = 'LOBBY' | 'PLAYING';

export interface RoomSettings {
  mode: GameMode;
  commission: CommissionId;
  /** What a crew cares for. Set by the server, and only then is there a `crew` commission to choose. */
  taste?: FactorKey[];
  startingBudget: number;
  citiesPerPlayer: number;
  /** Pay to push places away instead of bidding for them. Has no sealed lots. */
  hotPotato: boolean;
  /** One lot in six is settled by secret maximums. */
  sealedLots: boolean;
  /** Each player privately sees one factor per lot. Classic only: elsewhere one factor gives the score away. */
  fieldNotes: boolean;
  /** Makes this a Mapple race. The auction settings above then do nothing. */
  quiz: QuizPick | null;
}

export interface RoomMember {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  seatIndex: number;
  boundUid?: boolean;
}

export type SoundCuePayload =
  | { type: 'reveal' }
  | { type: 'bid'; intensity: number }
  | { type: 'pass' }
  | { type: 'sold'; winnerName?: string; price?: number; itemName?: string }
  | { type: 'unsold' }
  | { type: 'goingTap'; step: 1 | 2 | 3 }
  | { type: 'rouletteTick' }
  | { type: 'autoPick'; pickNum: number; cityName: string }
  | { type: 'scoreReveal'; highScore: boolean }
  | { type: 'tierReveal'; score: number }
  | { type: 'stampSlam'; isSteal: boolean }
  | { type: 'speak'; phrase: string; rate?: number; pitch?: number }
  | { type: 'cancelSpeech' }
  | { type: 'victory' };

export interface SyncedSoundEvent {
  seq: number;
  cue: SoundCuePayload;
}

export interface AutoAwardSyncState {
  revealedIds: string[];
  rouletteIdx: number | null;
  rouletteHolding: boolean;
  rouletteLabel: string;
  latestCityId: string | null;
  finished: boolean;
}

export interface RevealSyncState {
  autoPlay: boolean;
  paceMode: 'normal' | 'fast';
  activeRevealId: string | null;
  beat: 'idle' | 'counting' | 'verdict';
  revealedCityIds: string[];
  /** Only the next lot: the full order would rank every sealed portfolio. */
  nextRevealId?: string | null;
  revealedFairValues?: Record<string, number>;
  revealedValueGaps?: Record<string, number>;
}

export interface SignedMatchReceipt {
  v: 3;
  receiptId: string;
  nonce: string;
  roomCode: string;
  mode: GameMode;
  commission: CommissionId;
  hotPotato?: true;
  championName: string;
  championScore: number;
  maxScore: number;
  playerCount: number;
  citiesPerPlayer: number;
  mvpName: string;
  mvpScore: number;
  playerScores: Record<string, number>;
  seatOwners: Record<string, string>;
  issuedAt: number;
  expiresAt: number;
  sig: string;
}

export interface ServerLeaderboardEntry {
  id: string;
  displayName: string;
  mode: GameMode;
  score: number;
  maxScore: number;
  normalizedPct: number;
  playerCount: number;
  mvpName: string;
  mvpScore: number;
  receiptId: string;
  serverVerified: true;
  createdAtMs: number;
}

export interface ServerVerifiedMatch {
  id: string;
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
  receiptId: string;
  serverVerified: true;
  playedAt: string;
  createdAtMs: number;
}

/** One-tap reactions. Keys travel over the wire; labels are what players see. */
export const STAMPS = {
  hot: 'Hot lot',
  trap: 'Trap',
  bluff: 'Bluff',
  steal: 'Steal',
  overpay: 'Overpay',
} as const;
export type StampKind = keyof typeof STAMPS;

export interface StampEvent {
  seq: number;
  playerId: string;
  stamp: StampKind;
}

export interface Racer {
  id: string;
  score: number;
  /** Right or wrong. */
  answered: number;
  /** Set once this player is done. */
  timeMs: number | null;
}

/** A Mapple race. The questions follow from `settings.quiz` and the seed. */
export interface RaceState {
  seed: string;
  startsAt: number;
  endsAt: number;
  over: boolean;
  /** Best first. */
  racers: Racer[];
}

export interface RoomSnapshot {
  roomCode: string;
  rev?: number;
  status: RoomStatus;
  hostId: string;
  members: RoomMember[];
  settings: RoomSettings;
  /** The crew whose game night this is. */
  crewName?: string;
  gameState: AuctionGameState | null;
  autoAwardSync: AutoAwardSyncState | null;
  revealSync: RevealSyncState | null;
  soundEvent: SyncedSoundEvent | null;
  turnDeadlineAt?: number | null;
  turnDurationMs?: number;
  matchReceipt?: SignedMatchReceipt | null;
  stamp?: StampEvent | null;
  /** The receiving player's own bid limit for this lot. Never includes anyone else's. */
  myLimit?: number | null;
  /** The receiving player's own note on this lot. Never includes anyone else's. */
  myNote?: FieldNote | null;
  race?: RaceState | null;
  /** A TV shows this room, so the phones in front of it can keep to bidding. */
  hasTv?: boolean;
  /** The receiving player's own answers in the race, to continue after a reload. */
  myAnswers?: string[] | null;
  serverTime: number;
}

/** Marks a new room as a crew's game night. `today` is the date on the player's own calendar. */
export interface NightRequest {
  crewId: string;
  today: string;
}

export interface StoredRoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  playerName: string;
}

// Client -> Server commands
export type ClientMessage =
  | {
      type: 'room:create';
      playerName: string;
      settings?: Partial<RoomSettings>;
    }
  | {
      type: 'room:join';
      roomCode: string;
      playerName: string;
    }
  | {
      type: 'room:rejoin';
      roomCode: string;
      playerId: string;
      sessionToken: string;
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'room:kick';
      targetPlayerId: string;
    }
  | {
      type: 'room:updateSettings';
      settings: Partial<RoomSettings>;
    }
  | {
      type: 'room:start';
    }
  | {
      type: 'room:backToLobby';
    }
  | {
      type: 'room:playAgain';
    }
  | {
      type: 'room:rematchShuffled';
    }
  | {
      // Every answer so far, so a lost message is made up for by the next one.
      type: 'race:answer';
      answers: string[];
      /** The player is finished, all answered or not. */
      done: boolean;
    }
  | {
      type: 'auction:bid';
      amount: number;
    }
  | {
      type: 'auction:pass';
    }
  | {
      // The server bids the minimum for this player up to `limit`; 0 passes the lot, null cancels.
      type: 'auction:setLimit';
      limit: number | null;
    }
  | {
      type: 'room:stamp';
      stamp: StampKind;
    }
  | {
      type: 'auction:undo';
    }
  | {
      type: 'auction:revealComplete';
    }
  | {
      type: 'auction:nextLot';
    }
  | {
      type: 'auction:revealAutoPickSlot';
      slotIdx: number;
    }
  | {
      type: 'auction:confirmAutoAward';
    }
  | {
      type: 'auction:startRevealCeremony';
    }
  | {
      type: 'reveal:step';
    }
  | {
      type: 'reveal:toggleAuto';
    }
  | {
      type: 'reveal:setPace';
      pace: 'normal' | 'fast';
    }
  | {
      type: 'reveal:all';
    }
  | {
      type: 'reveal:finish';
    }
  | {
      type: 'ping';
    };

// Server -> Client events
export type ServerMessage =
  | {
      type: 'room:joined';
      roomCode: string;
      playerId: string;
      sessionToken: string;
      snapshot: RoomSnapshot;
    }
  | {
      type: 'room:state';
      snapshot: RoomSnapshot;
    }
  | {
      type: 'room:left';
      reason?: string;
    }
  | {
      type: 'room:error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
    };

export function maskCityForClient(city: City): City {
  return {
    ...city,
    tier: 'medium',
    scores: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    total: 0,
    favour: undefined,
  };
}

/** A Daily Auctionle result as everyone may see it. */
export interface DailyEntry {
  displayName: string;
  score: number;
  /** Place at the player's own table, against the three bots. */
  rank: number;
  streak: number;
}
