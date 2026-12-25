import { Dumbbell, Heart, House, Landmark, Palmtree, Scale, Sparkles, Trophy, type LucideIcon } from 'lucide-react';
import type { CommissionId, FactorKey, GameMode } from '../types/game';
import { BRIEF_IDS, commissionIdsOf, commissionOf } from '../engine/commissions';
import { AtlasTiles, TileIcon } from './AtlasControls';

type Taste = FactorKey[] | undefined;

function describe(id: CommissionId, taste: Taste): string {
  if (id === 'classic') return 'All ten factors count.';
  const counting = new Intl.ListFormat('en-GB').format(commissionOf(id, taste).factors.map((f) => f.shortLabel));
  return `Only ${counting} count${id === 'crew' ? ', and places that won your taps score a little more' : ''}.`;
}

const ICONS: Record<CommissionId, LucideIcon> = { classic: Scale, heritage: Landmark, escape: Palmtree, refuge: House, crew: Heart, showtime: Sparkles, silverware: Trophy, grafters: Dumbbell };

interface CommissionPickerProps {
  value: CommissionId;
  /** What is up for sale, which decides what there is to choose. */
  mode?: GameMode;
  /** What the crew of this room cares for. Adds their own commission to the choice. */
  taste?: FactorKey[];
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (id: CommissionId) => void;
}

/** Who the table bids for, which decides what counts. */
export function CommissionPicker({ value, mode = 'cities', taste, onChange }: CommissionPickerProps) {
  if (!onChange) {
    return (
      <div className="flex items-center gap-3">
        <TileIcon icon={ICONS[value]} isActive />
        <div>
          <p className="font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">{commissionOf(value).label}</p>
          <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">{describe(value, taste)}</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <AtlasTiles<CommissionId>
        label={mode === 'footballers' ? 'Brief' : 'Commission'}
        value={value}
        onChange={onChange}
        options={[...(taste && mode !== 'footballers' ? (['crew'] as const) : []), ...commissionIdsOf(mode)].map((id) => ({ value: id, label: commissionOf(id).label, icon: ICONS[id] }))}
        className={`${taste && mode !== 'footballers' ? 'grid-cols-3' : 'grid-cols-4'} max-[349px]:[&_span]:text-[0.6875rem]`}
      />
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">{describe(value, taste)}</p>
    </div>
  );
}

/** Reminder of what counts. Classic needs none. */
export function CommissionNote({ id, taste, className = '' }: { id: CommissionId; taste?: FactorKey[]; className?: string }) {
  if (id === 'classic') return null;
  return (
    <p
      className={`atlas-plate-soft rounded-lg px-4 py-2.5 text-sm text-[#434B3E] dark:text-[#B8B09E] ${className}`}
    >
      <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{id === 'crew' ? 'Your crew\u2019s taste.' : `${commissionOf(id).label} ${BRIEF_IDS.includes(id) ? 'brief' : 'commission'}.`}</strong>{' '}
      {describe(id, taste)}
    </p>
  );
}
