import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { gameInfo, type CrewView, type GameId, type LeftCrew, type SavedShare } from '../../engine/crew';
import type { CrewHistory } from '../../engine/crewHistory';
import { callCrew, type CrewAnswer } from '../../services/crew';
import { loadCrews, loadUnsent, localDay, storeCrews, storeUnsent } from '../../utils/crewSave';
import { countPlay } from '../../utils/notes';
import { audio } from '../../utils/sound';
import { formatDay } from '../DailyView';

export const listOf = (words: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(words);

/** One line about the last thing that happened. */
export interface Note {
  isGood: boolean;
  text: string;
}

function describe(results: SavedShare[]): Note {
  const today = localDay();
  const named = (outcome: SavedShare['outcome']) =>
    results.filter((r) => r.outcome === outcome).map((r) => `${gameInfo(r.game).name} ${r.text}${r.dayKey === today ? '' : ` (${formatDay(r.dayKey)})`}`);
  const [saved, already, closed, other] = (['saved', 'already', 'closed', 'other'] as const).map(named);
  return {
    isGood: saved.length > 0,
    text: [
      saved.length > 0 && `Saved ${listOf(saved)}.`,
      already.length > 0 && `${listOf(already)}: your first result for that day stands.`,
      closed.length > 0 && `${listOf(closed)}: that day has closed.`,
      other.length > 0 && `${listOf(other)}: not one of your crew\u2019s games that week.`,
    ].filter(Boolean).join(' '),
  };
}

/** The player's crews, kept fresh: read on opening and whenever the player comes back to this tab. */
export function useCrew(user: User, displayName: string | undefined) {
  const name = useRef(displayName);
  name.current = displayName;
  const [crews, setCrews] = useState<CrewView[] | null>(() => loadCrews(user.uid));
  const [left, setLeft] = useState<LeftCrew[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const started = useRef(0);
  const applied = useRef(0);

  /** Answers can overtake each other, so an older one never replaces a newer one. */
  const call = useCallback(
    async (path?: string, body?: object): Promise<CrewAnswer> => {
      const turn = ++started.current;
      const answer = await callCrew(user, name.current, path, body);
      if ('crews' in answer && turn > applied.current) {
        applied.current = turn;
        setCrews(answer.crews);
        setLeft(answer.left ?? []);
        storeCrews(user.uid, answer.crews);
      }
      return answer;
    },
    [user]
  );

  /** Something the player asked for. Answers with the crews as they are now, or null if it did not work. */
  const act = useCallback(
    async (path: string, body: object, done?: string): Promise<CrewView[] | null> => {
      setIsBusy(true);
      const answer = await call(path, body);
      setIsBusy(false);
      if (!('crews' in answer)) {
        setNote({ isGood: false, text: answer.message });
        return null;
      }
      setNote(done ? { isGood: true, text: done } : null);
      return answer.crews;
    },
    [call]
  );

  /** Saves in the background: nothing on the page waits for it. */
  const save = useCallback(async (path: string, body: object): Promise<boolean> => 'crews' in (await call(path, body)), [call]);

  const send = useCallback(
    async (body: { text: string } | { game: GameId; dayKey: string; score: string }): Promise<void> => {
      setIsBusy(true);
      const answer = await call('/result', body);
      setIsBusy(false);
      if ('crews' in answer) {
        const next = describe(answer.results ?? []);
        if (next.isGood) {
          audio.playStampSlam(true);
          countPlay('crew');
        }
        setNote(next);
      } else if ('text' in body && answer.code === 'OFFLINE') {
        storeUnsent(user.uid, body.text);
        setNote({ isGood: false, text: 'No connection. Your result is kept here and is sent as soon as you are back.' });
      } else setNote({ isGood: false, text: answer.message });
    },
    [call, user.uid]
  );

  /** The history of one crew, or why it could not be read. */
  const loadHistory = useCallback(
    async (crewId: string): Promise<CrewHistory | string> => {
      const answer = await call('/history', { crewId });
      return 'crews' in answer ? answer.history! : answer.message;
    },
    [call]
  );

  const refresh = useCallback(async () => {
    const answer = await call();
    setIsLoading(false);
    if (!('crews' in answer)) {
      setNote({ isGood: false, text: loadCrews(user.uid) ? `${answer.message} This is the board as you last saw it.` : answer.message });
      return;
    }
    setNote((old) => (old?.isGood ? old : null));
    const unsent = loadUnsent(user.uid);
    if (!unsent) return;
    storeUnsent(user.uid, null); // `send` puts it back if the connection drops again
    await send({ text: unsent });
  }, [call, send, user.uid]);

  useEffect(() => {
    void refresh();
    const onReturn = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
    };
  }, [refresh]);

  return { crews, left, isLoading, isBusy, note, setNote, act, save, send, loadHistory, refresh };
}
export type CrewActions = ReturnType<typeof useCrew>;
