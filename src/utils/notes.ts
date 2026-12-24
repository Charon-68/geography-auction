import type { Counted, PlayStep } from '../types/notes';

function send(path: 'count' | 'crash', note: object): void {
  // Nobody waits for this, and a lost note is no loss.
  void fetch(`/api/notes/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(note), keepalive: true }).catch(() => {});
}

/** Tells the owner that something was played. It says nothing about who. */
export const countPlay = (game: Counted, step: PlayStep = 'start') => send('count', { game, step });

const MAX_REPORTS = 5;
/** Lost connections, files of an older build, and things browsers say when nothing is wrong. */
const HARMLESS = /ResizeObserver loop|^Script error|Failed to fetch|Load failed|NetworkError|network connection|dynamically imported module|preload CSS|AbortError/i;
const reported = new Set<string>();

export function reportCrash(error: unknown): void {
  const { name, message, stack = '' } = error instanceof Error ? error : { name: 'Error', message: String(error) };
  const text = `${name}: ${message}`;
  if (reported.has(text) || reported.size >= MAX_REPORTS || HARMLESS.test(text) || stack.includes('-extension://')) return;
  reported.add(text);
  send('crash', { message: text, stack, at: window.location.pathname });
}
