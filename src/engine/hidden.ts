import { shuffle } from './auction';
import { FACTORS, FOOTBALL_FACTORS, type FactorMeta, type City, type FactorKey, type FootballFactorKey } from '../types/game';

/** One lot in every block of this many is sealed, at a random place in the block. */
export const SEALED_EVERY = 6;

export interface FieldNote {
  factor: FactorKey | FootballFactorKey;
  score: number;
}

/** The other four track a lot's total too closely to give away. */
const NOTE_KEYS: FactorKey[] = ['beauty', 'safety', 'culture', 'tourism', 'influence', 'climate'];
const FOOTBALL_NOTE_KEYS: FootballFactorKey[] = ['technique', 'athleticism', 'bigGames', 'consistency', 'trophies', 'flair'];

/** One factor score per player. Notes only repeat once there are more than six players. */
export function dealFieldNotes(city: City, playerIds: string[]): Map<string, FieldNote> {
  const factors = shuffle<FactorMeta>(
    city.kind === 'footballer' ? FOOTBALL_FACTORS.filter((f) => FOOTBALL_NOTE_KEYS.includes(f.key)) : FACTORS.filter((f) => NOTE_KEYS.includes(f.key))
  );
  return new Map(
    playerIds.map((id, i) => {
      const { key, index } = factors[i % factors.length];
      return [id, { factor: key, score: city.scores[index] }];
    })
  );
}
