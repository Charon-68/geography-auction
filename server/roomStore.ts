import crypto from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Firestore } from 'firebase-admin/firestore';

/** As long as a browser remembers its seat. */
const KEEP_MS = 3 * 60 * 60_000;
const HANDOVER_TRIES = 12;
const HANDOVER_STEP_MS = 250;
/** Of the 20,000 writes a day that the free database allows, rooms get half: this many at once, and this many more an hour. */
const SAVES = 5000;
const SAVES_PER_HOUR = 200;

/**
 * Running rooms, kept so that a new server can carry on with them. During an update the old and the new server run side by
 * side for a minute, so every room names its holder: the new server writes "wanted by me", and the old one lets go.
 * Without a database nothing is kept.
 */
export class RoomStore {
  private readonly me = crypto.randomUUID();
  private isWatching = false;
  private countedAt = Date.now();

  constructor(private readonly db: Firestore | null, private savesLeft = SAVES) {}

  /** Answers false once another server holds the room. The last save lets go of it, and is the only one without a budget. */
  async save(code: string, room: object, isLast: boolean): Promise<boolean> {
    if (!this.db || !(this.maySave() || isLast)) return true;
    const ref = this.db.collection('savedRooms').doc(code);
    return this.db.runTransaction(async (tx) => {
      const holder = (await tx.get(ref)).get('holder');
      if (holder && holder !== this.me) return false;
      tx.set(ref, { state: gzipSync(JSON.stringify(room)), savedAt: Date.now(), ...(isLast ? { holder: null, wantedBy: null } : { holder: this.me }) }, { merge: true });
      return true;
    });
  }

  private maySave(): boolean {
    const hours = (Date.now() - this.countedAt) / 3_600_000;
    this.countedAt = Date.now();
    this.savesLeft = Math.min(SAVES, this.savesLeft + hours * SAVES_PER_HOUR);
    if (this.savesLeft < 1) return false;
    this.savesLeft--;
    return true;
  }

  /** Takes a room over, from a server that is gone or from one that is still running. Null if there is no such room. */
  async take(code: string): Promise<unknown> {
    if (!this.db) return null;
    const ref = this.db.collection('savedRooms').doc(code);
    const found = await ref.get();
    if (!found.exists || Number(found.get('savedAt')) < Date.now() - KEEP_MS) return null;
    if (found.get('holder')) {
      await ref.update({ wantedBy: this.me });
      // One that does not answer has crashed: its last save counts.
      for (let i = 0; i < HANDOVER_TRIES && (await ref.get()).get('holder'); i++) await new Promise((r) => setTimeout(r, HANDOVER_STEP_MS));
    }
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      tx.update(ref, { holder: this.me, wantedBy: null });
      return JSON.parse(gunzipSync(snap.get('state') as Buffer).toString()) as unknown;
    });
  }

  /** Calls back with every room of this server that another one wants, or already has. */
  watch(onWanted: (code: string) => void): void {
    if (!this.db || this.isWatching) return;
    this.isWatching = true;
    this.db.collection('savedRooms').where('holder', '==', this.me).onSnapshot(
      (rooms) => {
        for (const { type, doc } of rooms.docChanges()) if (type === 'removed' || doc.get('wantedBy')) onWanted(doc.id);
      },
      (err) => {
        this.isWatching = false;
        console.warn('Rooms are no longer watched:', err.message);
      }
    );
  }

  async forget(code: string): Promise<void> {
    await this.db?.collection('savedRooms').doc(code).delete();
  }

  /** Rooms nobody came back to. */
  async sweep(): Promise<void> {
    const old = await this.db?.collection('savedRooms').where('savedAt', '<', Date.now() - KEEP_MS).limit(200).get();
    await Promise.all(old?.docs.map(({ ref }) => ref.delete()) ?? []);
  }
}
