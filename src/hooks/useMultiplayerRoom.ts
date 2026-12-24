import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  NightRequest,
  RoomSettings,
  RoomSnapshot,
  ServerMessage,
  SoundCuePayload,
  StampKind,
  StoredRoomSession,
} from '../types/multiplayer';
import { audio } from '../utils/sound';

const SESSION_KEY = 'meridian_online_session_v1';
/** The same seat for a new tab, because phones drop a tab's own storage when they close it. */
const LAST_SEAT_KEY = 'meridian_last_seat_v1';
const LAST_SEAT_MAX_AGE_MS = 3 * 60 * 60_000; // the server keeps an idle room no longer
/** Waits between tries to get a seat back: about 90 seconds in all, enough for a sleeping server to wake. */
const SILENCE_MS = 35_000;
const RESTORE_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000, 20_000, 20_000, 20_000];

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function parseSession(raw: string | null): StoredRoomSession | null {
  try {
    const parsed = JSON.parse(raw ?? 'null') as (Partial<StoredRoomSession> & { savedAt?: number }) | null;
    if (
      !parsed ||
      typeof parsed.roomCode !== 'string' ||
      typeof parsed.playerId !== 'string' ||
      typeof parsed.sessionToken !== 'string' ||
      (parsed.savedAt !== undefined && Date.now() - parsed.savedAt > LAST_SEAT_MAX_AGE_MS)
    ) {
      return null;
    }
    return {
      roomCode: parsed.roomCode,
      playerId: parsed.playerId,
      sessionToken: parsed.sessionToken,
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName : '',
    };
  } catch {
    return null;
  }
}

function readStoredSession(): StoredRoomSession | null {
  try {
    return parseSession(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

/** A seat left behind by a tab that was closed without leaving the room. */
function readLastSeat(): StoredRoomSession | null {
  try {
    return parseSession(localStorage.getItem(LAST_SEAT_KEY));
  } catch {
    return null;
  }
}

function forgetLastSeat(): void {
  try {
    localStorage.removeItem(LAST_SEAT_KEY);
  } catch {
    // ignore storage errors
  }
}

function saveStoredSession(session: StoredRoomSession | null): void {
  try {
    if (!session) {
      const left = readStoredSession();
      sessionStorage.removeItem(SESSION_KEY);
      // Another tab may hold a different seat: only forget this one.
      if (left && left.playerId === readLastSeat()?.playerId) forgetLastSeat();
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(LAST_SEAT_KEY, JSON.stringify({ ...session, savedAt: Date.now() }));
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
  /** True while a seat from before a refresh is being asked back. */
  const [restoring, setRestoring] = useState(() => readStoredSession() !== null);
  const [lastSeat, setLastSeat] = useState(() => (readStoredSession() ? null : readLastSeat()));

  const sessionRef = useRef<StoredRoomSession | null>(readStoredSession());
  const streamAbortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const lastRevRef = useRef<number>(0);
  const lastSoundSeqRef = useRef<number | null>(null);
  const activeRunIdRef = useRef<number>(0);

  const stopSyncLoops = useCallback(() => {
    activeRunIdRef.current += 1;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearRoomLocal = useCallback(
    (reason?: string) => {
      stopSyncLoops();
      sessionRef.current = null;
      saveStoredSession(null);
      lastRevRef.current = 0;
      lastSoundSeqRef.current = null;
      setSnapshot(null);
      setPlayerId(null);
      setBusy(false);
      setRestoring(false);
      setLastSeat(null);
      setConnectionState('idle');
      audio.cancelSpeech();
      if (reason) setError(reason);
    },
    [stopSyncLoops]
  );

  const applySnapshot = useCallback((next: RoomSnapshot, skipSound = false) => {
    const rev = next.rev ?? 0;
    if (rev > 0 && rev < lastRevRef.current) {
      return;
    }
    if (rev > 0) {
      lastRevRef.current = rev;
    }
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

  const startPollingFallback = useCallback(
    (session: StoredRoomSession, runId: number) => {
      if (pollTimerRef.current) return;
      pollTimerRef.current = window.setInterval(async () => {
        if (activeRunIdRef.current !== runId || !sessionRef.current) return;
        try {
          const res = await fetch(
            `/api/rooms/${encodeURIComponent(session.roomCode)}/state?since=${lastRevRef.current}`,
            {
              headers: {
                Authorization: `Bearer ${session.sessionToken}`,
                'X-Player-Id': session.playerId,
              },
              cache: 'no-store',
            }
          );
          if (res.status === 401 || res.status === 404) {
            clearRoomLocal('Room closed or session expired.');
            return;
          }
          if (!res.ok) return;
          const data = (await res.json()) as {
            ok?: boolean;
            unchanged?: boolean;
            snapshot?: RoomSnapshot;
          };
          setConnectionState('connected');
          if (data.snapshot) {
            applySnapshot(data.snapshot, false);
          }
        } catch {
          setConnectionState('reconnecting');
        }
      }, 950);
    },
    [applySnapshot, clearRoomLocal]
  );

  const startRoomSync = useCallback(
    (session: StoredRoomSession) => {
      stopSyncLoops();
      const runId = activeRunIdRef.current;
      setConnectionState('connected');

      // Lightweight SSE stream using fetch + Bearer header (never puts token in URL)
      const openStream = async () => {
        if (activeRunIdRef.current !== runId || !sessionRef.current) return;
        const controller = new AbortController();
        streamAbortRef.current = controller;
        // A phone that changes network gets no error, only silence. The server pings every 15 seconds.
        let silence = window.setTimeout(() => controller.abort(), SILENCE_MS);
        const drop = () => controller.abort();
        window.addEventListener('offline', drop);

        try {
          const res = await fetch(`/api/rooms/${encodeURIComponent(session.roomCode)}/stream`, {
            headers: {
              Authorization: `Bearer ${session.sessionToken}`,
              'X-Player-Id': session.playerId,
              Accept: 'text/event-stream',
            },
            cache: 'no-store',
            signal: controller.signal,
          });

          if (res.status === 401 || res.status === 404) {
            clearRoomLocal('Room closed or session expired.');
            return;
          }
          if (!res.ok || !res.body) {
            throw new Error(`Stream HTTP ${res.status}`);
          }

          // Stream connected — clear fallback poll timer if running
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setConnectionState('connected');

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (activeRunIdRef.current === runId) {
            const { value, done } = await reader.read();
            if (done) break;
            window.clearTimeout(silence);
            silence = window.setTimeout(drop, SILENCE_MS);
            buffer += decoder.decode(value, { stream: true });

            let sepIdx: number;
            while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
              const block = buffer.slice(0, sepIdx);
              buffer = buffer.slice(sepIdx + 2);
              const lines = block.split('\n');
              for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                const rawJson = line.slice(5).trim();
                if (!rawJson) continue;
                try {
                  const msg = JSON.parse(rawJson) as ServerMessage;
                  if (msg.type === 'room:state') {
                    applySnapshot(msg.snapshot, false);
                  } else if (msg.type === 'room:left') {
                    clearRoomLocal(msg.reason);
                    return;
                  }
                } catch {
                  // ignore malformed chunk
                }
              }
            }
          }
        } catch {
          if (activeRunIdRef.current !== runId || !sessionRef.current) return;
          setConnectionState('reconnecting');
          startPollingFallback(session, runId);
          retryTimerRef.current = window.setTimeout(() => {
            void openStream();
          }, 3500);
          return;
        } finally {
          window.clearTimeout(silence);
          window.removeEventListener('offline', drop);
        }

        if (activeRunIdRef.current === runId && sessionRef.current) {
          startPollingFallback(session, runId);
          retryTimerRef.current = window.setTimeout(() => {
            void openStream();
          }, 1500);
        }
      };

      void openStream();
    },
    [applySnapshot, clearRoomLocal, startPollingFallback, stopSyncLoops]
  );

  /** Asks for a seat back. Only the server saying it is gone ends that: a sleeping or unreachable one is tried again. */
  const restoreSeat = useCallback(
    async (saved: StoredRoomSession) => {
      stopSyncLoops();
      const runId = activeRunIdRef.current;
      sessionRef.current = saved;
      setRestoring(true);
      setConnectionState('connecting');
      const { roomCode, playerId: seatId, sessionToken } = saved;
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetch('/api/rooms/rejoin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomCode, playerId: seatId, sessionToken }),
          });
          if (activeRunIdRef.current !== runId) return;
          if (res.status === 401 || res.status === 404) {
            saveStoredSession(saved); // so that clearing forgets this seat in both places
            clearRoomLocal(`Room ${roomCode} is no longer open.`);
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as { snapshot: RoomSnapshot };
            if (activeRunIdRef.current !== runId) return;
            saveStoredSession(saved);
            setPlayerId(seatId);
            setRestoring(false);
            setLastSeat(null);
            lastRevRef.current = 0;
            applySnapshot(data.snapshot, true);
            startRoomSync(saved);
            return;
          }
        } catch {
          // offline, or the server is waking up
        }
        if (activeRunIdRef.current !== runId) return;
        const delay = RESTORE_DELAYS_MS[attempt];
        if (delay === undefined) break;
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        if (activeRunIdRef.current !== runId) return;
      }
      // Keep the seat: it may still be there once the connection is back.
      sessionRef.current = null;
      setRestoring(false);
      setLastSeat(saved);
      setConnectionState('idle');
      setError('Could not reach the server. Your seat is kept, so try again in a moment.');
    },
    [applySnapshot, clearRoomLocal, startRoomSync, stopSyncLoops]
  );

  // A refreshed tab takes its seat back by itself.
  useEffect(() => {
    const saved = readStoredSession();
    if (saved) void restoreSeat(saved);
    return () => {
      stopSyncLoops();
    };
  }, [restoreSeat, stopSyncLoops]);

  const sendAction = useCallback(
    async (message: ClientMessage) => {
      const session = sessionRef.current;
      if (!session) return;
      try {
        const res = await fetch('/api/rooms/action', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.sessionToken}`,
          },
          body: JSON.stringify({
            roomCode: session.roomCode,
            playerId: session.playerId,
            message,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          left?: boolean;
          code?: string;
          message?: string;
          snapshot?: RoomSnapshot;
        };
        if (data.left) {
          clearRoomLocal();
          return;
        }
        if (!res.ok || !data.ok) {
          if (res.status === 401 || res.status === 404) {
            clearRoomLocal(data.message ?? 'Room is no longer available.');
          } else {
            setError(data.message ?? 'Could not complete action.');
          }
          return;
        }
        if (data.snapshot) {
          applySnapshot(data.snapshot, false);
        }
      } catch {
        setError('Connection interrupted. Please try again.');
      }
    },
    [applySnapshot, clearRoomLocal]
  );

  const createRoom = useCallback(
    (playerName: string, settings?: Partial<RoomSettings>, firebaseIdToken?: string | null, night?: NightRequest) => {
      setError(null);
      setBusy(true);
      setConnectionState('connecting');
      void (async () => {
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (firebaseIdToken) headers['X-Firebase-Id-Token'] = firebaseIdToken;
          const res = await fetch('/api/rooms/create', {
            method: 'POST',
            headers,
            body: JSON.stringify({ playerName, settings, night }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            message?: string;
            roomCode?: string;
            playerId?: string;
            sessionToken?: string;
            snapshot?: RoomSnapshot;
          };
          if (!res.ok || !data.ok || !data.roomCode || !data.playerId || !data.sessionToken || !data.snapshot) {
            setError(data.message ?? 'Could not create room. Please try again.');
            setBusy(false);
            setConnectionState('error');
            return;
          }
          const session: StoredRoomSession = {
            roomCode: data.roomCode,
            playerId: data.playerId,
            sessionToken: data.sessionToken,
            playerName,
          };
          sessionRef.current = session;
          saveStoredSession(session);
          setPlayerId(data.playerId);
          setBusy(false);
          setError(null);
          lastRevRef.current = 0;
          applySnapshot(data.snapshot, true);
          startRoomSync(session);
        } catch {
          setBusy(false);
          setConnectionState('error');
          setError('Unable to reach server. Please try again.');
        }
      })();
    },
    [applySnapshot, startRoomSync]
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string, firebaseIdToken?: string | null) => {
      setError(null);
      setBusy(true);
      setConnectionState('connecting');
      void (async () => {
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (firebaseIdToken) headers['X-Firebase-Id-Token'] = firebaseIdToken;
          const res = await fetch('/api/rooms/join', {
            method: 'POST',
            headers,
            body: JSON.stringify({ roomCode, playerName }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            message?: string;
            roomCode?: string;
            playerId?: string;
            sessionToken?: string;
            snapshot?: RoomSnapshot;
          };
          if (!res.ok || !data.ok || !data.roomCode || !data.playerId || !data.sessionToken || !data.snapshot) {
            setError(data.message ?? 'Could not join room.');
            setBusy(false);
            setConnectionState('idle');
            return;
          }
          const session: StoredRoomSession = {
            roomCode: data.roomCode,
            playerId: data.playerId,
            sessionToken: data.sessionToken,
            playerName,
          };
          sessionRef.current = session;
          saveStoredSession(session);
          setPlayerId(data.playerId);
          setBusy(false);
          setError(null);
          lastRevRef.current = 0;
          applySnapshot(data.snapshot, true);
          startRoomSync(session);
        } catch {
          setBusy(false);
          setConnectionState('error');
          setError('Unable to reach server. Please try again.');
        }
      })();
    },
    [applySnapshot, startRoomSync]
  );

  const leaveRoom = useCallback(() => {
    const session = sessionRef.current;
    clearRoomLocal();
    if (session) {
      void fetch('/api/rooms/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.sessionToken}`,
        },
        body: JSON.stringify({
          roomCode: session.roomCode,
          playerId: session.playerId,
          message: { type: 'room:leave' },
        }),
      }).catch(() => {});
    }
  }, [clearRoomLocal]);

  const bindFirebaseIdentity = useCallback(
    async (firebaseIdToken: string): Promise<boolean> => {
      const session = sessionRef.current;
      if (!session || !firebaseIdToken) return false;
      try {
        const res = await fetch('/api/rooms/bind-auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.sessionToken}`,
            'X-Firebase-Id-Token': firebaseIdToken,
          },
          body: JSON.stringify({
            roomCode: session.roomCode,
            playerId: session.playerId,
          }),
        });
        if (!res.ok) return false;
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          snapshot?: RoomSnapshot;
        };
        if (data.snapshot) applySnapshot(data.snapshot, true);
        return Boolean(data.ok);
      } catch {
        return false;
      }
    },
    [applySnapshot]
  );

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
    restoring,
    /** A room this browser still has a seat in, when the tab that held it was closed. */
    lastRoomCode: lastSeat?.roomCode ?? null,
    rejoinLastRoom: () => {
      setError(null);
      if (lastSeat) void restoreSeat(lastSeat);
    },
    forgetLastRoom: () => {
      forgetLastSeat();
      setLastSeat(null);
    },
    clearError: () => setError(null),
    createRoom,
    joinRoom,
    bindFirebaseIdentity,
    leaveRoom,
    kickMember: (targetPlayerId: string) => void sendAction({ type: 'room:kick', targetPlayerId }),
    updateSettings: (settings: Partial<RoomSettings>) =>
      void sendAction({ type: 'room:updateSettings', settings }),
    startGame: () => void sendAction({ type: 'room:start' }),
    backToLobby: () => void sendAction({ type: 'room:backToLobby' }),
    playAgain: () => void sendAction({ type: 'room:playAgain' }),
    rematchShuffled: () => void sendAction({ type: 'room:rematchShuffled' }),
    sendRaceAnswers: (answers: string[], done: boolean) => void sendAction({ type: 'race:answer', answers, done }),
    placeBid: (amount: number) => void sendAction({ type: 'auction:bid', amount }),
    pass: () => void sendAction({ type: 'auction:pass' }),
    setLimit: (limit: number | null) => void sendAction({ type: 'auction:setLimit', limit }),
    sendStamp: (stamp: StampKind) => void sendAction({ type: 'room:stamp', stamp }),
    undo: () => void sendAction({ type: 'auction:undo' }),
    revealComplete: () => void sendAction({ type: 'auction:revealComplete' }),
    nextLot: () => void sendAction({ type: 'auction:nextLot' }),
    revealAutoPickSlot: (slotIdx: number) =>
      void sendAction({ type: 'auction:revealAutoPickSlot', slotIdx }),
    confirmAutoAward: () => void sendAction({ type: 'auction:confirmAutoAward' }),
    startRevealCeremony: () => void sendAction({ type: 'auction:startRevealCeremony' }),
    revealStep: () => void sendAction({ type: 'reveal:step' }),
    revealToggleAuto: () => void sendAction({ type: 'reveal:toggleAuto' }),
    revealSetPace: (pace: 'normal' | 'fast') => void sendAction({ type: 'reveal:setPace', pace }),
    revealAll: () => void sendAction({ type: 'reveal:all' }),
    revealFinish: () => void sendAction({ type: 'reveal:finish' }),
  };
}
