import { useCallback, useEffect, useRef, useState } from 'react';
import { dayIn, type HangoutMessage, type HangoutPeek, type HangoutView, type Reaction } from '../../engine/hangout';
import { listedGame, type ListedId, type Tiers } from '../../engine/tierList';
import { localDay } from '../../utils/crewSave';
import { findSeat, forgetSeat, storeSeat, type Seat } from '../../utils/hangoutSave';
import { listenToRoom } from '../../utils/roomStream';
import { audio } from '../../utils/sound';
import { myTiers, storePlayedToday, useTiers } from '../../utils/tierSave';

interface Answer {
  ok: boolean;
  code?: string;
  message?: string;
  view?: HangoutView;
  peek?: HangoutPeek;
  note?: string;
  seat?: Omit<Seat, 'name'>;
  lists?: { id: string; tiers: Tiers }[];
}
const OFFLINE: Answer = { ok: false, code: 'OFFLINE', message: 'No connection. Try again in a moment.' };

async function ask(path: string, { seat, body }: { seat?: Seat; body?: object } = {}): Promise<Answer> {
  try {
    const res = await fetch(`/api/hangouts${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headersOf(seat) },
      body: body && JSON.stringify(body),
      cache: 'no-store',
    });
    return (await res.json()) as Answer;
  } catch {
    return OFFLINE;
  }
}
const headersOf = (seat?: Seat): Record<string, string> => (seat ? { 'X-Hangout-Key': `${seat.id}.${seat.key}` } : {});
const keyOfTiers = (tiers: Tiers) => Object.values(tiers).map((row) => row.join()).join('|');

/** Opens a new hangout, or takes a place in one. Answers with an error to show, or the code. */
export async function enterHangout(path: string, body: { name?: string; playerName: string }): Promise<{ code: string } | { error: string }> {
  const tiers = myTiers();
  const { seat, view, message } = await ask(path, { body: { ...body, tiers, today: localDay() } });
  if (!seat || !view) return { error: message ?? OFFLINE.message! };
  storeSeat({ ...seat, name: view.name, sentTiers: keyOfTiers(tiers) });
  return { code: seat.code };
}
export const peekHangout = async (code: string): Promise<HangoutPeek | { error: string }> => {
  const { peek, message } = await ask(`/${code}`);
  return peek ?? { error: message ?? OFFLINE.message! };
};
export const loadTierLists = async (seat: Seat) => (await ask(`/${seat.code}/tiers`, { seat })).lists ?? null;

export interface Flying {
  id: number;
  emoji: string;
  name: string;
  /** Across the screen, in percent. */
  left: number;
}
export interface News {
  id: number;
  text: string;
}
const RETRY_MS = [500, 1500, 4000, 8000];
const POLL_MS = 15_000;

/** What friends did between two views of the same day. */
function newsOf(old: HangoutView, next: HangoutView, me: string, dayKey: string): string[] {
  const [before, after] = [dayIn(old.days, dayKey).played, dayIn(next.days, dayKey).played];
  const marks = Object.entries(after).flatMap(([game, all]) =>
    next.friends.flatMap(({ id, name }) => {
      const [was, is] = [before[game as ListedId]?.[id], all[id]];
      if (id === me || !is || (was && was.text === is.text)) return [];
      return [`${name} ${is.text ? `got ${is.text} in` : 'played'} ${listedGame(game as ListedId).name}`];
    })
  );
  const joined = next.friends.filter((f) => f.id !== me && !old.friends.some((o) => o.id === f.id)).map((f) => `${f.name} joined`);
  return [...joined, ...marks];
}

/** The room behind a seat: its latest view, kept fresh by the server, and everything a friend can do in it. */
export function useHangout(seat: Seat, dayKey: string, onGone: (reason: string) => void) {
  const [view, setView] = useState<HangoutView | null>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flying, setFlying] = useState<Flying[]>([]);
  const [news, setNews] = useState<News[]>([]);
  /** What to add to this device's clock to get the server's. */
  const [offset, setOffset] = useState(0);
  const latest = useRef<HangoutView | null>(null);
  const count = useRef(0);
  const gone = useRef(onGone);
  gone.current = onGone;
  const day = useRef(dayKey);
  day.current = dayKey;

  const fly = useCallback((emoji: string, name: string, howMany = 1) => {
    const fresh = Array.from({ length: howMany }, () => ({ id: ++count.current, emoji, name, left: 8 + Math.random() * 84 }));
    setFlying((all) => [...all.slice(-40), ...fresh]);
    window.setTimeout(() => setFlying((all) => all.filter((f) => !fresh.includes(f))), 3600);
  }, []);
  const tell = useCallback((texts: string[]) => {
    if (texts.length === 0) return;
    const fresh = texts.slice(0, 3).map((text) => ({ id: ++count.current, text }));
    setNews((all) => [...all, ...fresh].slice(-3));
    window.setTimeout(() => setNews((all) => all.filter((n) => !fresh.includes(n))), 5000);
  }, []);

  const take = useCallback((next: HangoutView) => {
    const old = latest.current;
    if (old && next.rev < old.rev) return; // an old one that took longer
    latest.current = next;
    setView(next);
    setOffset(next.now - Date.now());
    if (!old) return;
    const texts = newsOf(old, next, seat.id, day.current);
    if (texts.length > 0) audio.playPick(texts.length);
    tell(texts);
  }, [seat.id, tell]);

  useEffect(() => {
    let isOver = false;
    let line = new AbortController();
    let timer = 0;
    let wake = () => {};
    const rest = (ms: number) => new Promise<void>((done) => {
      wake = done;
      timer = window.setTimeout(done, ms);
    });
    const leave = (reason: string) => {
      isOver = true;
      forgetSeat(seat.code);
      gone.current(reason);
    };
    const run = async () => {
      for (let tries = 0; !isOver; tries++) {
        line = new AbortController();
        const status = await listenToRoom<HangoutMessage>(`/api/hangouts/${seat.code}/stream`, headersOf(seat), line, () => {
          tries = 0;
          setIsOnline(true);
        }, (message) => {
          if (isOver) return;
          if (message.type === 'room') take(message.view);
          else if (message.type === 'gone') leave(message.reason);
          else fly(message.reaction, latest.current?.friends.find((f) => f.id === message.from)?.name ?? '');
        }).catch(() => 0);
        if (isOver) return;
        setIsOnline(false);
        if (status === 404) return leave('This hangout is gone. Start a new one.');
        if (status === 401) return leave('You are not in this hangout any more. Join it again.');
        // Some networks hold streams back: asking once in a while still works there.
        if (tries > 1) {
          const { view: asked } = await ask(`/${seat.code}`, { seat });
          if (isOver) return;
          if (asked) take(asked);
        }
        await rest(RETRY_MS[tries] ?? POLL_MS);
      }
    };
    void run();
    // A phone that was asleep finds its line dead.
    const back = () => document.visibilityState === 'visible' && wake();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      isOver = true;
      line.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [seat, take, fly]);

  /** Answers whether it worked. The note says what was saved. */
  const act = useCallback(async (action: string, body: object = {}): Promise<{ ok: boolean; note?: string }> => {
    const { ok, view: next, note, message, code } = await ask(`/${seat.code}/do`, { seat, body: { action, dayKey: day.current, ...body } });
    if (next) take(next);
    if (!ok && code !== 'NOT_IN_HANGOUT') setError(message ?? OFFLINE.message!);
    else setError(null);
    return { ok, note };
  }, [seat, take]);

  /** Shows at once, and goes back if the server never hears of it. */
  const play = useCallback(async (game: ListedId, on: boolean) => {
    const old = latest.current;
    if (old) {
      const today = dayIn(old.days, day.current);
      const marks = { ...today.played[game] };
      if (on) marks[seat.id] = { at: Date.now() + offset };
      else delete marks[seat.id];
      latest.current = { ...old, days: { ...old.days, [day.current]: { ...today, played: { ...today.played, [game]: marks } } } };
      setView(latest.current);
    }
    const { ok } = await act('play', { game, on });
    if (!ok && old && latest.current?.rev === old.rev) {
      latest.current = old;
      setView(old);
    }
    return ok;
  }, [act, offset, seat.id]);

  const react = useCallback((reaction: Reaction) => void act('react', { reaction }), [act]);

  // The start screen ticks what was played in here.
  useEffect(() => {
    if (view) storePlayedToday((Object.entries(dayIn(view.days, dayKey).played) as [ListedId, object][]).filter(([, marks]) => Object.hasOwn(marks, seat.id)).map(([game]) => game));
  }, [view, dayKey, seat.id]);

  // The room's own tier list follows everybody's.
  const tiers = useTiers();
  const isLoaded = view !== null;
  useEffect(() => {
    const saved = findSeat(seat.code);
    if (!isLoaded || !saved || saved.sentTiers === keyOfTiers(tiers)) return;
    void act('tiers', { tiers }).then(({ ok }) => ok && storeSeat({ ...saved, sentTiers: keyOfTiers(tiers) }));
  }, [isLoaded, tiers, seat.code, act]);

  const roomName = view?.name;
  useEffect(() => {
    const saved = findSeat(seat.code);
    if (saved && roomName && saved.name !== roomName) storeSeat({ ...saved, name: roomName });
  }, [roomName, seat.code]);

  return { view, isOnline, error, setError, flying, fly, news, tell, offset, act, play, react };
}
export type HangoutActions = Omit<ReturnType<typeof useHangout>, 'view'>;
