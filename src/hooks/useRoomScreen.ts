import { useEffect, useState } from 'react';
import type { RoomSettings, RoomSnapshot } from '../types/multiplayer';
import { listenToRoom } from '../utils/roomStream';
import { audio } from '../utils/sound';
import { playSoundCue } from './useMultiplayerRoom';

const RETRY_MS = 2500;

/** `gone`: there is no such room. `full`: it is on enough screens already, which may include this one before it lost its line. */
export type ScreenLine = 'finding' | 'on' | 'lost' | 'gone' | 'full';

/** Follows a room without a seat in it. Nobody sits beside a TV to press reload, so it never gives up on its own. */
export function useRoomScreen(code: string): { snapshot: RoomSnapshot | null; line: ScreenLine } {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [line, setLine] = useState<ScreenLine>('finding');

  useEffect(() => {
    let current = new AbortController();
    let timer = 0;
    let isOver = false;
    let rev = 0;
    /** Null until the first snapshot, whose sound is an old one. */
    let heard: number | null = null;

    const listen = async () => {
      current = new AbortController();
      let next: ScreenLine = 'lost';
      try {
        const status = await listenToRoom(`/api/rooms/${encodeURIComponent(code)}/watch`, {}, current, () => setLine('on'), (message) => {
          if (message.type !== 'room:state' || isOver) return;
          const { snapshot } = message;
          if ((snapshot.rev ?? 0) < rev) return;
          rev = snapshot.rev ?? 0;
          setSnapshot(snapshot);
          const seq = snapshot.soundEvent?.seq ?? 0;
          if (heard !== null && seq > heard) playSoundCue(snapshot.soundEvent!.cue);
          heard = seq;
        });
        if (isOver) return;
        if (status === 409) next = 'full';
        else if (status !== 200) return setLine('gone');
      } catch {
        // offline, or the server is waking up
      }
      if (isOver) return;
      setLine((was) => (was === 'finding' && next === 'lost' ? was : next));
      timer = window.setTimeout(() => void listen(), RETRY_MS);
    };
    void listen();
    return () => {
      isOver = true;
      window.clearTimeout(timer);
      current.abort();
      audio.cancelSpeech();
    };
  }, [code]);

  return { snapshot, line };
}

/** Opens a room that nobody sits in yet, for a TV to show. Its code, or why there is none. */
export async function openRoomForTv(settings: Partial<RoomSettings>): Promise<{ code: string } | { error: string }> {
  try {
    const res = await fetch('/api/rooms/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ screen: true, settings }),
    });
    const data = (await res.json()) as { roomCode?: string; message?: string };
    if (data.roomCode) return { code: data.roomCode };
    return { error: data.message ?? 'Could not open a room. Try again in a moment.' };
  } catch {
    return { error: 'Could not reach the server. Try again in a moment.' };
  }
}
