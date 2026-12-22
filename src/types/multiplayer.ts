import type { AuctionGameState, City, GameMode } from './game';

export type RoomStatus = 'LOBBY' | 'PLAYING';

export interface RoomSettings {
  mode: GameMode;
  startingBudget: number;
  citiesPerPlayer: number;
}

export interface RoomMember {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  seatIndex: number;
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
  revealedFairValues?: Record<string, number>;
  revealedValueGaps?: Record<string, number>;
}

export interface RoomSnapshot {
  roomCode: string;
  rev?: number;
  status: RoomStatus;
  hostId: string;
  members: RoomMember[];
  settings: RoomSettings;
  gameState: AuctionGameState | null;
  autoAwardSync: AutoAwardSyncState | null;
  revealSync: RevealSyncState | null;
  soundEvent: SyncedSoundEvent | null;
  upcomingTeaserNames: string[];
  turnDeadlineAt?: number | null;
  turnDurationMs?: number;
  serverTime: number;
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
      type: 'auction:bid';
      amount: number;
    }
  | {
      type: 'auction:pass';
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
  };
}
