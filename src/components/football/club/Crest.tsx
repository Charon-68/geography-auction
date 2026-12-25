import { Anchor, Bird, Castle, Crown, Flame, Gem, Rocket, Star, TreePine, Trophy, Volleyball, Zap, type LucideIcon } from 'lucide-react';
import type { Look } from '../../../engine/club';

export const BADGE_ICONS: Record<string, LucideIcon> = {
  ball: Volleyball, star: Star, tree: TreePine, anchor: Anchor, bolt: Zap, bird: Bird, castle: Castle, flame: Flame, crown: Crown, gem: Gem, rocket: Rocket, trophy: Trophy,
};

/** The club's shield, in its colour, with its sign. */
export function Crest({ look: { badge, color }, className = 'h-16 w-14' }: { look: Pick<Look, 'badge' | 'color'>; className?: string }) {
  const Icon = BADGE_ICONS[badge] ?? Volleyball;
  return (
    <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      <svg viewBox="0 0 56 64" className="absolute inset-0 h-full w-full overflow-visible">
        <path d="M28 2C36 7 45 8 53 7V32C53 47 42 56 28 62C14 56 3 47 3 32V7C11 8 20 7 28 2Z" fill={color} className="stroke-[#1F2922] dark:stroke-[#0B1117]" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M28 2C36 7 45 8 53 7V32C53 47 42 56 28 62Z" fill="#000" fillOpacity="0.16" />
        <path d="M28 7.5C35 11.5 42 12.6 48.5 12.2V32C48.5 44 40 51.5 28 56.8C16 51.5 7.5 44 7.5 32V12.2C14 12.6 21 11.5 28 7.5Z" fill="none" stroke="#F2E3B8" strokeWidth="1.4" />
      </svg>
      <Icon className="relative -mt-[6%] h-[44%] w-[44%] text-[#FFF7E0]" strokeWidth={2.1} />
    </span>
  );
}
