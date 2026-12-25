import type { User } from 'firebase/auth';
import { parseClub, type Club } from '../engine/club';

/** Adds this device's club to the account's, and answers with all of it. Null if that did not work. */
export async function syncClub(user: User, club: Club): Promise<Club | null> {
  try {
    const res = await fetch('/api/football/club', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ club }),
      keepalive: true, // the tab may be closing
    });
    return res.ok ? parseClub(((await res.json()) as { club: unknown }).club) : null;
  } catch {
    return null;
  }
}
