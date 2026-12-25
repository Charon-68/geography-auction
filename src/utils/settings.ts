import { commissionFor, isCommissionId } from '../engine/commissions';
import { isEra, isSquadSize, type SquadSize } from '../engine/football';
import { DEFAULT_SOUND, type SoundSettings } from './sound';
import { CITIES_PER_PLAYER, STARTING_BUDGET, type CommissionId, type Era, type GameMode } from '../types/game';

/** What this browser chose last time, so nobody types the same names twice. */
export interface Settings extends SoundSettings {
  names: string[];
  /** Which seats the computer plays, in the order of `names`. */
  bots: boolean[];
  mode: GameMode;
  commission: CommissionId;
  hotPotato: boolean;
  budget: number;
  picks: number;
  /** The same choices for Squadle, which is set up on a page of its own. */
  brief: CommissionId;
  footballPotato: boolean;
  era: Era;
  squadSize: SquadSize;
  /** The name used in online rooms, or empty before the first one. */
  onlineName: string;
  /** The table behind the start screen stands still. */
  stillTable: boolean;
}

const STORAGE_KEY = 'meridian_settings_v1';

const DEFAULTS: Settings = {
  names: ['Aarav', 'Maya', 'Julian', 'Sora'],
  bots: [false, false, false, false],
  mode: 'cities',
  commission: 'classic',
  hotPotato: false,
  budget: STARTING_BUDGET,
  picks: CITIES_PER_PLAYER,
  brief: 'classic',
  footballPotato: false,
  era: 'all',
  squadSize: 5,
  ...DEFAULT_SOUND,
  onlineName: '',
  stillTable: false,
};

const whole = (raw: unknown, min: number, max: number, fallback: number) =>
  Number.isInteger(raw) && (raw as number) >= min && (raw as number) <= max ? (raw as number) : fallback;

const volume = (raw: unknown, fallback: number) => (typeof raw === 'number' && raw >= 0 && raw <= 1 ? raw : fallback);

/** Reads stored settings field by field: an older or damaged one falls back without losing the rest. */
export function parseSettings(raw: string | null): Settings {
  let s: Partial<Record<keyof Settings | 'music', unknown>> = {};
  try {
    s = (JSON.parse(raw ?? '{}') as typeof s | null) ?? {};
  } catch {
    // keep the defaults
  }
  const names =
    Array.isArray(s.names) && s.names.length >= 2 && s.names.length <= 8 && s.names.every((n) => typeof n === 'string')
      ? (s.names as string[]).map((n) => n.slice(0, 22))
      : DEFAULTS.names;
  const bots = names.map((_, i) => Array.isArray(s.bots) && s.bots[i] === true);
  return {
    names,
    bots: bots.every(Boolean) ? names.map(() => false) : bots,
    mode: s.mode === 'countries' ? 'countries' : 'cities',
    commission: isCommissionId(s.commission) ? commissionFor('cities', s.commission) : DEFAULTS.commission,
    hotPotato: s.hotPotato === true,
    budget: whole(s.budget, 50, 50_000, DEFAULTS.budget),
    picks: whole(s.picks, 2, 12, DEFAULTS.picks),
    brief: isCommissionId(s.brief) ? commissionFor('footballers', s.brief) : DEFAULTS.brief,
    footballPotato: s.footballPotato === true,
    era: isEra(s.era) ? s.era : DEFAULTS.era,
    squadSize: isSquadSize(s.squadSize as number) ? (s.squadSize as SquadSize) : DEFAULTS.squadSize,
    soundEnabled: s.soundEnabled !== false,
    voiceEnabled: s.voiceEnabled !== false,
    // `music` held the first default, 0.5, whether or not the player chose it. Any other number was a choice.
    musicVolume: volume(s.musicVolume, s.music === 0.5 ? DEFAULTS.musicVolume : volume(s.music, DEFAULTS.musicVolume)),
    effects: volume(s.effects, DEFAULTS.effects),
    haptics: s.haptics !== false,
    onlineName: typeof s.onlineName === 'string' ? s.onlineName.slice(0, 22) : '',
    stillTable: s.stillTable === true,
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULTS;
  }
}

export function storeSettings(patch: Partial<Settings>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadSettings(), ...patch }));
  } catch {
    // Private mode or full storage: the choices last until the tab closes.
  }
}
