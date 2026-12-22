import { shuffle } from './auction';
import { FACTORS, type City, type FactorKey } from '../types/game';

/** One lot in every block of this many is sealed, at a random place in the block. */
export const SEALED_EVERY = 6;

export interface FieldNote {
  factor: FactorKey;
  score: number;
}

/** The other four track a lot's total too closely to give away. */
const NOTE_KEYS: FactorKey[] = ['beauty', 'safety', 'culture', 'tourism', 'influence', 'climate'];

/** One factor score per player. Notes only repeat once there are more than six players. */
export function dealFieldNotes(city: City, playerIds: string[]): Map<string, FieldNote> {
  const factors = shuffle(FACTORS.filter((f) => NOTE_KEYS.includes(f.key)));
  return new Map(
    playerIds.map((id, i) => {
      const { key, index } = factors[i % factors.length];
      return [id, { factor: key, score: city.scores[index] }];
    })
  );
}
