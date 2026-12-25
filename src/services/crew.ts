import type { User } from 'firebase/auth';
import type { CrewView, LeftCrew, SavedShare } from '../engine/crew';
import type { CrewHistory } from '../engine/crewHistory';
import { localDay } from '../utils/crewSave';

export type CrewAnswer = { crews: CrewView[]; left?: LeftCrew[]; results?: SavedShare[]; history?: CrewHistory } | { code: string; message: string };

/** Every call answers with the player's crews, and those that still have results of theirs. Without `body` it only reads. `displayName` is the one from the profile, once that is known. */
export async function callCrew(user: User, displayName: string | undefined, path = '', body?: object): Promise<CrewAnswer> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch(`/api/crew${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: body && JSON.stringify({ ...body, displayName, today: localDay() }),
    });
    return (await res.json()) as CrewAnswer;
  } catch {
    return { code: 'OFFLINE', message: 'Could not reach the server.' };
  }
}
