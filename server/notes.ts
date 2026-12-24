import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getUtcDayKey } from '../src/engine/daily';
import { envValue } from '../src/lib/envValue';
import { COUNTED, type Counted, type CrashNote, type DayCounts, type Notes, type PlayStep } from '../src/types/notes';
import type { VerifiedFirebaseUser } from './firebaseAdmin';

const DAYS = 14;
const FLUSH_MS = 5 * 60_000;
const MAX_CRASHES = 50;
/** Between two flushes. Anybody can send a crash note, so they may only cost so much of the free database. */
const MAX_CRASH_WRITES = 10;

/** Counts and crash notes. Counts are added up here and written now and then; without a database they stay here. */
export class NoteStore {
  /** By "2026-12-24 quiz.start". */
  private readonly waiting = new Map<string, number>();
  private readonly crashesHere = new Map<string, CrashNote>();
  private crashWrites = 0;

  constructor(private readonly db: Firestore | null) {}

  count(game: Counted, step: PlayStep = 'start'): void {
    const key = `${getUtcDayKey()} ${game}.${step}`;
    this.waiting.set(key, (this.waiting.get(key) ?? 0) + 1);
  }

  async flush(): Promise<void> {
    this.crashWrites = 0;
    if (!this.db || this.waiting.size === 0) return;
    const taken = [...this.waiting];
    this.waiting.clear();
    const byDay: Record<string, Record<string, FieldValue>> = {};
    for (const [key, n] of taken) (byDay[key.slice(0, 10)] ??= {})[key.slice(11)] = FieldValue.increment(n);
    try {
      await Promise.all(Object.entries(byDay).map(([dayKey, counts]) => this.db!.collection('playCounts').doc(dayKey).set({ counts }, { merge: true })));
    } catch (err) {
      for (const [key, n] of taken) this.waiting.set(key, (this.waiting.get(key) ?? 0) + n);
      throw err;
    }
  }

  async crash(note: Pick<CrashNote, 'message' | 'stack' | 'page' | 'browser'>): Promise<void> {
    const id = crypto.createHash('sha256').update(note.message.replace(/\d+/g, '#')).digest('hex').slice(0, 20);
    const now = Date.now();
    if (++this.crashWrites > MAX_CRASH_WRITES) return;
    if (!this.db) {
      const old = this.crashesHere.get(id);
      this.crashesHere.set(id, { ...note, id, times: (old?.times ?? 0) + 1, firstAt: old?.firstAt ?? now, lastAt: now });
      return;
    }
    const ref = this.db.collection('crashNotes').doc(id);
    await this.db.runTransaction(async (tx) => {
      const old = await tx.get(ref);
      tx.set(ref, { ...note, id, times: Number(old.get('times') ?? 0) + 1, firstAt: old.get('firstAt') ?? now, lastAt: now });
    });
  }

  async read(): Promise<Notes> {
    await this.flush();
    const dayKeys = Array.from({ length: DAYS }, (_, i) => getUtcDayKey(new Date(Date.now() - (DAYS - 1 - i) * 86_400_000)));
    const [stored, crashes] = this.db
      ? await Promise.all([
          this.db.getAll(...dayKeys.map((dayKey) => this.db!.collection('playCounts').doc(dayKey))),
          this.db.collection('crashNotes').orderBy('lastAt', 'desc').limit(MAX_CRASHES).get(),
        ])
      : [[], null];
    const days: DayCounts[] = dayKeys.map((dayKey, i) => ({
      dayKey,
      counts: { ...stored[i]?.get('counts'), ...Object.fromEntries([...this.waiting].filter(([key]) => key.startsWith(dayKey)).map(([key, n]) => [key.slice(11), n])) },
    }));
    return { days, crashes: crashes?.docs.map((doc) => doc.data() as CrashNote) ?? [...this.crashesHere.values()] };
  }

  async forget(id: string): Promise<void> {
    this.crashesHere.delete(id);
    await this.db?.collection('crashNotes').doc(id).delete();
  }
}

/** "Chrome 143, Android": enough to find the fault, too little to find the person. */
function browserOf(agent: string): string {
  const [, name, version] = /(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome|Version)[a-zA-Z]*\/(\d+)/.exec(agent.replace(/Chrome(?=.*(Edg|OPR|SamsungBrowser))/, '')) ?? [];
  const system = /iPhone|iPad|Android|Windows|Mac|CrOS|Linux/.exec(agent.replace('Linux; Android', 'Android'))?.[0] ?? 'unknown';
  return `${{ Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung Internet', FxiOS: 'Firefox', CriOS: 'Chrome', Version: 'Safari' }[name] ?? name ?? 'Unknown browser'} ${version ?? ''}, ${system}`;
}

interface NoteDeps {
  store: NoteStore;
  whoIs: (req: Request) => Promise<VerifiedFirebaseUser | null | 'invalid'>;
}

/** What gets played and what breaks, on our own server instead of somebody else's. */
export function mountNotes(app: Express, { store, whoIs }: NoteDeps): void {
  const owner = envValue(process.env.OWNER_UID);
  setInterval(() => void store.flush().catch(() => {}), FLUSH_MS).unref();

  app.post('/api/notes/count', (req, res) => {
    const { game, step } = req.body ?? {};
    const isKnown = typeof game === 'string' && Object.hasOwn(COUNTED, game) && (step === 'start' || step === 'finish');
    if (isKnown) store.count(game as Counted, step);
    res.status(isKnown ? 200 : 400).json({ ok: isKnown });
  });

  app.post('/api/notes/crash', async (req, res) => {
    const text = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.slice(0, max) : '');
    const { message, stack, at } = req.body ?? {};
    if (!text(message, 300)) return void res.status(400).json({ ok: false });
    await store.crash({ message: text(message, 300), stack: text(stack, 2000), page: /^\/[a-z]*/.exec(text(at, 100))?.[0] ?? '/', browser: browserOf(text(req.headers['user-agent'], 400)) }).catch(() => {});
    res.json({ ok: true });
  });

  const forOwner = (act: (body: Record<string, unknown>) => Promise<unknown>) => async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = await whoIs(req);
    if (!user || user === 'invalid') return void res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Sign in first.' });
    if (!owner || user.uid !== owner) return void res.status(403).json({ ok: false, code: 'NOT_THE_OWNER', message: 'This page is private.' });
    try {
      await act(req.body ?? {});
      res.json({ ok: true, ...(await store.read()) });
    } catch (err) {
      console.error('Notes failed:', err instanceof Error ? err.message : 'unknown error');
      res.status(503).json({ ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Could not read the notes right now.' });
    }
  };
  app.get('/api/notes', forOwner(async () => {}));
  app.post('/api/notes/forget', forOwner(async ({ id }) => {
    if (typeof id === 'string' && /^[a-f0-9]{20}$/.test(id)) await store.forget(id);
  }));
}
