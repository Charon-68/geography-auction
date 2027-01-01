import type { Firestore } from 'firebase-admin/firestore';
import type { Change, Hangout } from '../src/engine/hangout';

/** Changes of a few seconds go into one write. */
const GATHER_MS = 1500;
const RETRY_MS = 30_000;
/** Of the 20,000 writes a day that the free database allows: this many at once, and this many more an hour. */
const WRITES = 3000;
const WRITES_PER_HOUR = 150;
/** A room nobody opened for this long is deleted. */
const KEEP_MS = 90 * 24 * 60 * 60_000;
/** Rooms without a database live only here. */
const MAX_IN_MEMORY = 500;

interface Entry {
  /** With every change in it, also those that are not written yet. */
  room: Hangout;
  waiting: Change[];
  timer?: NodeJS.Timeout;
  writing?: Promise<void>;
}

/**
 * Rooms in the memory of this server, written down a moment later. During an update two servers run side by side, so a
 * write never puts a whole room over another one: it reads what is there and makes the waiting changes again.
 */
export class HangoutStore {
  private readonly entries = new Map<string, Entry>();
  private countedAt = Date.now();

  constructor(private readonly db: Firestore | null, private writesLeft = WRITES) {}

  private ref(code: string) {
    return this.db!.collection('hangouts').doc(code);
  }

  /** `isFresh` asks the database again, for changes another server may have made. */
  async load(code: string, isFresh = false): Promise<Hangout | null> {
    const entry = this.entries.get(code);
    if (entry && (!this.db || !isFresh)) return entry.room;
    if (!this.db) return null;
    const state = (await this.ref(code).get()).get('state') as string | undefined;
    const now = this.entries.get(code);
    if (!state) return now?.room ?? null;
    const waiting = now?.waiting ?? [];
    const room = redo(JSON.parse(state) as Hangout, waiting);
    if (now) now.room = room;
    else this.entries.set(code, { room, waiting });
    return room;
  }

  /** False if the code is taken. */
  async create(room: Hangout): Promise<boolean> {
    if (this.entries.has(room.code)) return false;
    if (this.db) {
      if (!this.mayWrite()) throw new Error('No writes left for new hangouts');
      const isNew = await this.ref(room.code).create({ state: JSON.stringify(room), lastAt: room.lastAt }).then(() => true, (err: { code?: number }) => {
        if (err.code === 6) return false; // ALREADY_EXISTS
        throw err;
      });
      if (!isNew) return false;
    } else if (this.entries.size >= MAX_IN_MEMORY) {
      const [oldest] = [...this.entries.values()].sort((a, b) => a.room.lastAt - b.room.lastAt);
      this.entries.delete(oldest.room.code);
    }
    this.entries.set(room.code, { room, waiting: [] });
    return true;
  }

  /** Changes a loaded room at once. Null if there was nothing to change. */
  change(code: string, change: Change, now: number): Hangout | null {
    const entry = this.entries.get(code);
    const next = entry && change(entry.room);
    if (!entry || !next) return null;
    entry.room = { ...next, lastAt: now };
    if (this.db) {
      entry.waiting.push((room) => {
        const again = change(room);
        return again && { ...again, lastAt: now };
      });
      this.writeSoon(code, entry, GATHER_MS);
    }
    return entry.room;
  }

  private writeSoon(code: string, entry: Entry, ms: number): void {
    entry.timer ??= setTimeout(() => {
      entry.timer = undefined;
      if (this.mayWrite()) void this.write(code);
      else this.writeSoon(code, entry, RETRY_MS);
    }, ms);
    entry.timer.unref();
  }

  /** Writes what is waiting. */
  async write(code: string): Promise<void> {
    const entry = this.entries.get(code);
    if (!entry || !this.db) return;
    while (entry.writing) await entry.writing;
    if (entry.waiting.length === 0) return;
    const taken = entry.waiting;
    entry.writing = this.db
      .runTransaction(async (tx) => {
        const state = (await tx.get(this.ref(code))).get('state') as string | undefined;
        if (!state) return null;
        const room = redo(JSON.parse(state) as Hangout, taken);
        if (room.friends.length === 0) tx.delete(this.ref(code));
        else tx.set(this.ref(code), { state: JSON.stringify(room), lastAt: room.lastAt });
        return room;
      })
      .then(
        (room) => {
          // Changes made meanwhile were only added at the end.
          entry.waiting = entry.waiting.slice(taken.length);
          if (room) entry.room = redo(room, entry.waiting);
          else this.entries.delete(code); // another server saw the last friend leave
        },
        (err: Error) => {
          console.warn('A hangout was not saved yet:', err.message);
          this.writeSoon(code, entry, RETRY_MS);
        }
      )
      .finally(() => {
        entry.writing = undefined;
      });
    // The list that is being written must stay as it is.
    entry.waiting = [...taken];
    await entry.writing;
  }

  private mayWrite(): boolean {
    const hours = (Date.now() - this.countedAt) / 3_600_000;
    this.countedAt = Date.now();
    this.writesLeft = Math.min(WRITES, this.writesLeft + hours * WRITES_PER_HOUR);
    if (this.writesLeft < 1) return false;
    this.writesLeft--;
    return true;
  }

  /** Lets go of a room that nobody looks at. Without a database this is the only copy, so it stays. */
  async close(code: string): Promise<void> {
    if (!this.db) {
      if (this.entries.get(code)?.room.friends.length === 0) this.entries.delete(code);
      return;
    }
    const entry = this.entries.get(code);
    if (!entry) return;
    await this.write(code);
    if (entry.waiting.length > 0) return;
    clearTimeout(entry.timer);
    this.entries.delete(code);
  }

  /** Everything that is waiting, when the server stops. */
  async flush(): Promise<void> {
    await Promise.all([...this.entries.keys()].map((code) => this.write(code)));
  }

  async sweep(): Promise<void> {
    const old = await this.db?.collection('hangouts').where('lastAt', '<', Date.now() - KEEP_MS).limit(200).get();
    await Promise.all(old?.docs.map(({ ref }) => ref.delete()) ?? []);
  }
}

const redo = (room: Hangout, changes: Change[]) => changes.reduce((now, change) => change(now) ?? now, room);
