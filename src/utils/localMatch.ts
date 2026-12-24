import type { AuctionGameState, Player, PlayerStanding } from '../types/game';

/** The Pass & Play match in progress, kept in this browser so a refresh or a closed tab does not end it. */
interface MatchSave {
  savedAt: number;
  state: AuctionGameState;
}

const STORAGE_KEY = 'meridian_pass_and_play_v1';
const MAX_AGE_MS = 7 * 86_400_000;

export const isUnfinished = ({ phase }: AuctionGameState): boolean => phase !== 'SETUP' && phase !== 'RESULTS';

/** The result that counts for the signed-in account: the first seat with a person in it. The others are friends. */
export function ownStanding(players: Player[], standings: PlayerStanding[]): PlayerStanding {
  const own = players.find((p) => !p.bot);
  return standings.find((s) => s.player.id === own?.id) ?? standings[0];
}

export function parseLocalMatch(raw: string | null, now = Date.now()): AuctionGameState | null {
  try {
    const save = JSON.parse(raw ?? 'null') as Partial<MatchSave> | null;
    const state = save?.state;
    if (!state || typeof save.savedAt !== 'number' || now - save.savedAt > MAX_AGE_MS) return null;
    const isWhole =
      isUnfinished(state) &&
      Array.isArray(state.deck) &&
      Array.isArray(state.reserveDeck) &&
      Array.isArray(state.lotUndoStack) &&
      Array.isArray(state.players) &&
      state.players.length >= 2 &&
      state.players.every((p) => typeof p.balance === 'number' && Array.isArray(p.cities));
    return isWhole ? state : null;
  } catch {
    return null;
  }
}

export function loadLocalMatch(): AuctionGameState | null {
  try {
    return parseLocalMatch(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function storeLocalMatch(state: AuctionGameState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), state } satisfies MatchSave));
  } catch {
    // Private mode or full storage: the match still works, it just cannot be resumed.
  }
}

export function clearLocalMatch(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing was stored
  }
}
