import { City, CommissionId, FACTORS, FactorKey, FactorMeta } from '../types/game';

const pick = (...keys: FactorKey[]): FactorMeta[] => FACTORS.filter((f) => keys.includes(f.key));

/** Who the table is bidding for. Only the listed factors count towards a lot's score. */
export const COMMISSIONS: Record<CommissionId, { label: string; factors: FactorMeta[] }> = {
  classic: { label: 'Classic', factors: FACTORS },
  heritage: { label: 'Heritage', factors: pick('beauty', 'culture', 'tourism') },
  escape: { label: 'Escape', factors: pick('beauty', 'tourism', 'climate') },
  refuge: { label: 'Refuge', factors: pick('qol', 'safety', 'climate') },
};

export const COMMISSION_IDS = Object.keys(COMMISSIONS) as CommissionId[];

export function isCommissionId(raw: unknown): raw is CommissionId {
  return COMMISSION_IDS.includes(raw as CommissionId);
}

/** " · Hot Potato · Heritage" after a match's deck; nothing for a Classic auction or for older records. */
export function matchTag({ commission = 'classic', hotPotato }: { commission?: CommissionId; hotPotato?: boolean }): string {
  return `${hotPotato ? ' · Hot Potato' : ''}${commission === 'classic' ? '' : ` · ${COMMISSIONS[commission].label}`}`;
}

/** Rescores the pool out of 500 on the client's factors and re-tiers it (top 25% high, bottom 30% low). */
export function applyCommission(cities: City[], id: CommissionId): City[] {
  if (id === 'classic') return cities;
  const { factors } = COMMISSIONS[id];
  const totals = cities.map((c) =>
    Math.round((factors.reduce((sum, f) => sum + c.scores[f.index], 0) * FACTORS.length) / factors.length)
  );
  const sorted = [...totals].sort((a, b) => a - b);
  const lowCutoff = sorted[Math.floor(sorted.length * 0.3)];
  const highCutoff = sorted[Math.floor(sorted.length * 0.75)];
  return cities.map((c, i) => ({
    ...c,
    total: totals[i],
    tier: totals[i] >= highCutoff ? 'high' : totals[i] <= lowCutoff ? 'low' : 'medium',
  }));
}
