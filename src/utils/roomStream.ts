import type { ServerMessage } from '../types/multiplayer';

/** The server pings every 15 seconds. */
const SILENCE_MS = 35_000;

/**
 * Listens to a room until the line ends. Answers with the status the server gave: anything but 200 means that it knows
 * no such room or seat. Throws when the line breaks or `line` is cut.
 */
export async function listenToRoom<Message = ServerMessage>(
  path: string,
  headers: Record<string, string>,
  line: AbortController,
  onOpen: () => void,
  onMessage: (message: Message) => void
): Promise<number> {
  // A device that changes network gets no error, only silence.
  const cut = () => line.abort();
  let silence = window.setTimeout(cut, SILENCE_MS);
  window.addEventListener('offline', cut);
  try {
    const res = await fetch(path, { headers: { ...headers, Accept: 'text/event-stream' }, cache: 'no-store', signal: line.signal });
    if ([401, 404, 409].includes(res.status)) return res.status;
    if (!res.ok || !res.body) throw new Error(`Stream HTTP ${res.status}`);
    onOpen();

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return res.status;
      window.clearTimeout(silence);
      silence = window.setTimeout(cut, SILENCE_MS);
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop()!;
      for (const text of blocks.flatMap((block) => block.split('\n'))) {
        if (!text.startsWith('data:')) continue;
        try {
          onMessage(JSON.parse(text.slice(5)) as Message);
        } catch {
          // ignore malformed chunk
        }
      }
    }
  } finally {
    window.clearTimeout(silence);
    window.removeEventListener('offline', cut);
  }
}
