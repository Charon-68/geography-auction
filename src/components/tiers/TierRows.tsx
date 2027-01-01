import type { ReactNode } from 'react';
import { TIERS, type Tier, type Tiers } from '../../engine/tierList';

/** The ground of each letter, and a colour that can be read on it. */
export const TIER_COLORS: Record<Tier, readonly [ground: string, ink: string]> = {
  S: ['#B84A35', '#FCF8EE'],
  A: ['#D9A438', '#161F29'],
  B: ['#2E5A3E', '#FCF8EE'],
  C: ['#1E4D6B', '#FCF8EE'],
  D: ['#6E4C6A', '#FCF8EE'],
};

export function TierLetter({ tier, className = '' }: { tier: Tier; className?: string }) {
  const [ground, ink] = TIER_COLORS[tier];
  return (
    <h2 style={{ backgroundColor: ground, color: ink }} className={`flex items-center justify-center font-display-soft font-bold ${className}`}>
      <span className="sr-only">Tier </span>
      {tier}
    </h2>
  );
}

interface TierRowsProps {
  tiers: Tiers;
  /** The games of one row. */
  children: (tier: Tier) => ReactNode;
}

/** The sheet of a tier list: a coloured letter in front of every row. */
export function TierRows({ tiers, children }: TierRowsProps) {
  return (
    <div className="overflow-hidden rounded-xl border-[1.5px] border-[#1F2922] bg-[#FCF8EE] dark:border-[#39485A] dark:bg-[#121A22]">
      {TIERS.map((tier) => (
        <section key={tier} data-tier={tier} aria-label={`Tier ${tier}, ${tiers[tier].length} games`} className="flex border-[#1F2922] not-last:border-b-[1.5px] dark:border-[#39485A]">
          <TierLetter tier={tier} className="w-6 shrink-0 text-lg min-[420px]:w-10 min-[420px]:text-2xl sm:w-14 sm:text-3xl" />
          {children(tier)}
        </section>
      ))}
    </div>
  );
}
/** The columns of a row, the same on the start screen and where it is rearranged. */
export const TIER_GRID = 'grid min-h-[4.5rem] min-w-0 flex-1 grid-cols-3 content-start min-[350px]:grid-cols-4 sm:grid-cols-6 md:grid-cols-8 p-0.5 sm:p-1';
export const TILE_NAME = 'text-[0.7rem] leading-tight font-semibold tracking-tight text-[#1F2922] sm:text-xs dark:text-[#EAE3D2]';
