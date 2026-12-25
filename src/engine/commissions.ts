import { City, CommissionId, FACTORS, factorsOf, FactorKey, FactorMeta, FOOTBALL_FACTORS, FootballFactorKey, GameMode } from '../types/game';
import type { TasteRules } from './taste';

const pick = (...keys: FactorKey[]): FactorMeta[] => FACTORS.filter((f) => keys.includes(f.key));
const pickFootball = (...keys: FootballFactorKey[]): FactorMeta[] => FOOTBALL_FACTORS.filter((f) => keys.includes(f.key));

/** Who the table is bidding for. Only the listed factors count towards a lot's score. */
export const COMMISSIONS: Record<CommissionId, { label: string; factors: FactorMeta[] }> = {
  classic: { label: 'Classic', factors: FACTORS },
  heritage: { label: 'Heritage', factors: pick('beauty', 'culture', 'tourism') },
  escape: { label: 'Escape', factors: pick('beauty', 'tourism', 'climate') },
  refuge: { label: 'Refuge', factors: pick('qol', 'safety', 'climate') },
  crew: { label: 'Crew taste', factors: FACTORS },
  showtime: { label: 'Showtime', factors: pickFootball('technique', 'output', 'flair') },
  silverware: { label: 'Silverware', factors: pickFootball('bigGames', 'trophies', 'honours') },
  grafters: { label: 'Grafters', factors: pickFootball('vision', 'athleticism', 'consistency') },
};

/** The ones anybody can choose. */
export const COMMISSION_IDS: CommissionId[] = ['classic', 'heritage', 'escape', 'refuge'];
/** The same for Squadle, where they are called briefs. */
export const BRIEF_IDS: CommissionId[] = ['classic', 'showtime', 'silverware', 'grafters'];
export const commissionIdsOf = (mode: GameMode): CommissionId[] => (mode === 'footballers' ? BRIEF_IDS : COMMISSION_IDS);

/** A commission with what counts in this match. */
export function commissionOf(id: CommissionId, taste?: FactorKey[], mode: GameMode = 'cities'): { label: string; factors: FactorMeta[] } {
  if (id === 'classic') return { ...COMMISSIONS.classic, factors: factorsOf(mode) };
  return id === 'crew' && taste ? { ...COMMISSIONS.crew, factors: pick(...taste) } : COMMISSIONS[id];
}

export function isCommissionId(raw: unknown): raw is CommissionId {
  return COMMISSION_IDS.includes(raw as CommissionId) || BRIEF_IDS.includes(raw as CommissionId);
}

/** The commission, if lots of this kind can have it, or else Classic. */
export const commissionFor = (mode: GameMode, id: CommissionId): CommissionId => (id === 'crew' ? mode !== 'footballers' : commissionIdsOf(mode).includes(id)) ? id : 'classic';

/** Only Classic auctions of places are on the leaderboard. */
export const isRankedMatch = ({ mode, commission, hotPotato }: { mode: GameMode; commission: CommissionId; hotPotato?: boolean }): boolean =>
  mode !== 'footballers' && commission === 'classic' && !hotPotato;

/** " · Hot Potato · Heritage" after a match's deck; nothing for a Classic auction or for older records. */
export function matchTag({ commission = 'classic', hotPotato }: { commission?: CommissionId; hotPotato?: boolean }): string {
  return `${hotPotato ? ' · Hot Potato' : ''}${commission === 'classic' ? '' : ` · ${COMMISSIONS[commission].label}`}`;
}

/** Rescores the pool out of 500 on the client's factors and re-tiers it (top 25% high, bottom 30% low). */
export function applyCommission(cities: City[], id: CommissionId, taste?: TasteRules): City[] {
  if (id === 'classic') return cities;
  const { factors } = commissionOf(id, taste?.factors);
  const favours = (id === 'crew' && taste?.favours) || {};
  const totals = cities.map((c) =>
    Math.max(0, Math.min(500, Math.round((factors.reduce((sum, f) => sum + c.scores[f.index], 0) * FACTORS.length) / factors.length) + (favours[c.id] ?? 0)))
  );
  const sorted = [...totals].sort((a, b) => a - b);
  const lowCutoff = sorted[Math.floor(sorted.length * 0.3)];
  const highCutoff = sorted[Math.floor(sorted.length * 0.75)];
  return cities.map((c, i) => ({
    ...c,
    total: totals[i],
    ...(favours[c.id] && { favour: favours[c.id] }),
    tier: totals[i] >= highCutoff ? 'high' : totals[i] <= lowCutoff ? 'low' : 'medium',
  }));
}
