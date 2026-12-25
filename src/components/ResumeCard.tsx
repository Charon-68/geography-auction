import { RotateCw } from 'lucide-react';
import type { AuctionGameState } from '../types/game';
import { WORDS } from '../utils/words';
import { AtlasButton } from './AtlasControls';

interface ResumeCardProps {
  title: string;
  detail: string;
  action: string;
  onResume: () => void;
  onDiscard: () => void;
}

/** Something the player was in the middle of. */
export function ResumeCard({ title, detail, action, onResume, onDiscard }: ResumeCardProps) {
  return (
    <section
      aria-label={title}
      className="atlas-plate mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-3.5 sm:px-5"
    >
      <RotateCw aria-hidden="true" className="h-5 w-5 shrink-0 text-[#8B5A2B] dark:text-[#E5B85B]" strokeWidth={2.2} />
      <div className="min-w-[12rem] flex-1">
        <h2 className="font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">{title}</h2>
        <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">{detail}</p>
      </div>
      <div className="flex gap-2.5">
        <AtlasButton variant="paper" size="sm" onClick={onDiscard}>
          Discard
        </AtlasButton>
        <AtlasButton variant="forest" size="sm" onClick={onResume}>
          {action}
        </AtlasButton>
      </div>
    </section>
  );
}

export function describeMatch({ players, phase, soldCount, totalTargetLots, mode, hotPotato }: AuctionGameState): string {
  const names = players.map((p) => p.name).join(', ');
  const kind = `${WORDS[mode].Many}${hotPotato ? ', Hot Potato' : ''}`;
  const progress = phase === 'REVEAL_CEREMONY' ? 'at the reveal' : `${soldCount} of ${totalTargetLots} lots sold`;
  return `${names} · ${kind} · ${progress}`;
}
