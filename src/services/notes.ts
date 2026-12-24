import type { User } from 'firebase/auth';
import type { Notes } from '../types/notes';

export type NotesAnswer = Notes | { code: string; message: string };

/** Reads the notes, after putting one away if `forget` names it. */
export async function loadNotes(user: User, forget?: string): Promise<NotesAnswer> {
  try {
    const res = await fetch(`/api/notes${forget ? '/forget' : ''}`, {
      method: forget ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: forget && JSON.stringify({ id: forget }),
    });
    return (await res.json()) as NotesAnswer;
  } catch {
    return { code: 'OFFLINE', message: 'Could not reach the server.' };
  }
}
