import { House, Landmark, Palmtree, Scale, type LucideIcon } from 'lucide-react';
import type { CommissionId } from '../types/game';
import { COMMISSION_IDS, COMMISSIONS } from '../engine/commissions';
import { AtlasTiles, TileIcon } from './AtlasControls';

function countingFactors(id: CommissionId): string {
  return new Intl.ListFormat('en-GB').format(COMMISSIONS[id].factors.map((f) => f.shortLabel));
}

function describe(id: CommissionId): string {
  return id === 'classic' ? 'All ten factors count.' : `Only ${countingFactors(id)} count.`;
}

const ICONS: Record<CommissionId, LucideIcon> = { classic: Scale, heritage: Landmark, escape: Palmtree, refuge: House };

interface CommissionPickerProps {
  value: CommissionId;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (id: CommissionId) => void;
}

/** Who the table bids for, which decides what counts. */
export function CommissionPicker({ value, onChange }: CommissionPickerProps) {
  if (!onChange) {
    return (
      <div className="flex items-center gap-3">
        <TileIcon icon={ICONS[value]} isActive />
        <div>
          <p className="font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">{COMMISSIONS[value].label}</p>
          <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">{describe(value)}</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <AtlasTiles<CommissionId>
        label="Commission"
        value={value}
        onChange={onChange}
        options={COMMISSION_IDS.map((id) => ({ value: id, label: COMMISSIONS[id].label, icon: ICONS[id] }))}
        className="grid-cols-4 max-[349px]:[&_span]:text-[0.6875rem]"
      />
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">{describe(value)}</p>
    </div>
  );
}

/** Reminder of what counts. Classic needs none. */
export function CommissionNote({ id, className = '' }: { id: CommissionId; className?: string }) {
  if (id === 'classic') return null;
  return (
    <p
      className={`atlas-plate-soft rounded-lg px-4 py-2.5 text-sm text-[#434B3E] dark:text-[#B8B09E] ${className}`}
    >
      <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{COMMISSIONS[id].label} commission.</strong>{' '}
      {describe(id)}
    </p>
  );
}
