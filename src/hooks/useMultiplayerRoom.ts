import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  RoomSettings,
  RoomSnapshot,
  ServerMessage,
  SoundCuePayload,
  StoredRoomSession,
} from '../types/multiplayer';
import { audio } from '../utils/sound';

const SESSION_KEY = 'meridian_online_session_v1';

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function readStoredSession(): StoredRoomSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
        playerName: typeof parsed.playerName === 'string' ? parsed.playerName : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredSession(session: StoredRoomSession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

function playSoundCue(cue: SoundCuePayload): void {
  switch (cue.type) {
    case 'reveal':
      audio.playReveal();
      break;
    case 'bid':
      audio.playBid(cue.intensity);
      break;
    case 'pass':
      audio.playPass();
      break;
    case 'sold':
      audio.playSold(cue.winnerName, cue.price, cue.itemName);
      break;
    case 'unsold':
      audio.playUnsold();
      break;
    case 'goingTap':
      audio.playGoingTap(cue.step);
      break;
    case 'rouletteTick':
      audio.playRouletteTick();
      break;
    case 'autoPick':
      audio.playAutoPickTick(cue.pickNum);
      audio.speak(`Your ${ordinal(cue.pickNum)} pick is... ${cue.cityName}!`, 1.0, 1.02);
      break;
    case 'scoreReveal':
      audio.playScoreReveal(cue.highScore);
      break;
    case 'tierReveal':
      audio.playTierReveal(cue.score);
      break;
    case 'stampSlam':
      audio.playStampSlam(cue.isSteal);
      break;
    case 'speak':
      audio.speak(cue.phrase, cue.rate ?? 1.0, cue.pitch ?? 1.0);
      break;
    case 'cancelSpeech':
      audio.cancelSpeech();
      break;
    case 'victory':
      audio.playVictory();
      break;
  }
}

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export function useMultiplayerRoom() {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<StoredRoomSession | null>(readStoredSession());
  const pendingRef = useRef<ClientMessage | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const manualCloseRef = useRef(false);
  const lastSoundSeqRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  };

  const applySnapshot = useCallback((next: RoomSnapshot, skipSound = false) => {
    setSnapshot(next);
    const seq = next.soundEvent?.seq ?? null;
    if (skipSound) {
      lastSoundSeqRef.current = seq;
      return;
    }
    if (seq !== null && seq !== lastSoundSeqRef.current) {
      lastSoundSeqRef.current = seq;
      playSoundCue(next.soundEvent!.cue);
    }
  }, []);

  const rawSend = useCallback((msg: ClientMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }, []);

  const connect = useCallback(
    (initialMsg?: ClientMessage) => {
      if (initialMsg) {
        pendingRef.current = initialMsg;
      }

      const existing = wsRef.current;
      if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
        if (existing.readyState === WebSocket.OPEN && pendingRef.current) {
          const toSend = pendingRef.current;
          pendingRef.current = null;
          rawSend(toSend);
        }
        return;
      }

      manualCloseRef.current = false;
      clearTimers();
      setConnectionState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setConnectionState('connected');
        setError(null);

        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          rawSend({ type: 'ping' });
        }, 20_000);

        if (pendingRef.current) {
          const toSend = pendingRef.current;
          pendingRef.current = null;
          rawSend(toSend);
        } else if (sessionRef.current) {
          rawSend({
            type: 'room:rejoin',
            roomCode: sessionRef.current.roomCode,
            playerId: sessionRef.current.playerId,
            sessionToken: sessionRef.current.sessionToken,
          });
        }
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'pong') return;

        if (msg.type === 'room:joined') {
          const member = msg.snapshot.members.find((m) => m.id === msg.playerId);
          const session: StoredRoomSession = {
            roomCode: msg.roomCode,
            playerId: msg.playerId,
            sessionToken: msg.sessionToken,
            playerName: member?.name ?? sessionRef.current?.playerName ?? '',
          };
          sessionRef.current = session;
          saveStoredSession(session);
          setPlayerId(msg.playerId);
          setBusy(false);
          setError(null);
          applySnapshot(msg.snapshot, true);
          return;
        }

        if (msg.type === 'room:state') {
          setBusy(false);
          applySnapshot(msg.snapshot, false);
          return;
        }

        if (msg.type === 'room:left') {
          sessionRef.current = null;
          saveStoredSession(null);
          lastSoundSeqRef.current = null;
          setSnapshot(null);
          setPlayerId(null);
          setBusy(false);
          audio.cancelSpeech();
          if (msg.reason) setError(msg.reason);
          return;
        }

        if (msg.type === 'room:error') {
          setBusy(false);
          setError(msg.message);
          if (
            msg.code === 'SESSION_EXPIRED' ||
            msg.code === 'SESSION_INVALID' ||
            msg.code === 'ROOM_NOT_FOUND'
          ) {
            if (sessionRef.current && (msg.code === 'SESSION_EXPIRED' || msg.code === 'SESSION_INVALID')) {
              sessionRef.current = null;
              saveStoredSession(null);
              setSnapshot(null);
              setPlayerId(null);
            }
          }
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        wsRef.current = null;
        if (manualCloseRef.current) {
          setConnectionState('idle');
          return;
        }
        if (sessionRef.current) {
          setConnectionState('reconnecting');
          const delay = Math.min(8000, 600 * Math.pow(1.6, reconnectAttemptRef.current));
          reconnectAttemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(() => {
            connect();
          }, delay);
        } else {
          setConnectionState('idle');
          setBusy(false);
        }
      };

      ws.onerror = () => {
        setBusy(false);
        setConnectionState('error');
      };
    },
    [applySnapshot, rawSend]
  );

  // Auto-restore an active room session if the user refreshed or reopened the tab
  useEffect(() => {
    const saved = readStoredSession();
    if (saved) {
      sessionRef.current = saved;
      connect();
    }
    return () => {
      manualCloseRef.current = true;
      clearTimers();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const send = useCallback(
    (msg: ClientMessage) => {
      if (!rawSend(msg)) {
        connect(msg);
      }
    },
    [connect, rawSend]
  );

  const createRoom = useCallback(
    (playerName: string, settings?: Partial<RoomSettings>) => {
      setError(null);
      setBusy(true);
      send({ type: 'room:create', playerName, settings });
    },
    [send]
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string) => {
      setError(null);
      setBusy(true);
      send({ type: 'room:join', roomCode, playerName });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    sessionRef.current = null;
    saveStoredSession(null);
    lastSoundSeqRef.current = null;
    audio.cancelSpeech();
    rawSend({ type: 'room:leave' });
    setSnapshot(null);
    setPlayerId(null);
    setError(null);
    setBusy(false);
  }, [rawSend]);

  const isHost = Boolean(snapshot && playerId && snapshot.hostId === playerId);
  const myMember = snapshot?.members.find((m) => m.id === playerId) ?? null;

  return {
    connectionState,
    snapshot,
    playerId,
    myMember,
    isHost,
    error,
    busy,
    clearError: () => setError(null),
    createRoom,
    joinRoom,
    leaveRoom,
    kickMember: (targetPlayerId: string) => send({ type: 'room:kick', targetPlayerId }),
    updateSettings: (settings: Partial<RoomSettings>) => send({ type: 'room:updateSettings', settings }),
    startGame: () => send({ type: 'room:start' }),
    backToLobby: () => send({ type: 'room:backToLobby' }),
    playAgain: () => send({ type: 'room:playAgain' }),
    rematchShuffled: () => send({ type: 'room:rematchShuffled' }),
    placeBid: (amount: number) => send({ type: 'auction:bid', amount }),
    pass: () => send({ type: 'auction:pass' }),
    undo: () => send({ type: 'auction:undo' }),
    revealComplete: () => send({ type: 'auction:revealComplete' }),
    nextLot: () => send({ type: 'auction:nextLot' }),
    revealAutoPickSlot: (slotIdx: number) => send({ type: 'auction:revealAutoPickSlot', slotIdx }),
    confirmAutoAward: () => send({ type: 'auction:confirmAutoAward' }),
    startRevealCeremony: () => send({ type: 'auction:startRevealCeremony' }),
    revealStep: () => send({ type: 'reveal:step' }),
    revealToggleAuto: () => send({ type: 'reveal:toggleAuto' }),
    revealSetPace: (pace: 'normal' | 'fast') => send({ type: 'reveal:setPace', pace }),
    revealAll: () => send({ type: 'reveal:all' }),
    revealFinish: () => send({ type: 'reveal:finish' }),
  };
}
