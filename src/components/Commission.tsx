import type { CommissionId } from '../types/game';
import { COMMISSION_IDS, COMMISSIONS } from '../engine/commissions';
import { AtlasSegmented } from './AtlasControls';

function countingFactors(id: CommissionId): string {
  return new Intl.ListFormat('en-GB').format(COMMISSIONS[id].factors.map((f) => f.shortLabel));
}

function describe(id: CommissionId): string {
  return id === 'classic' ? 'All ten factors count.' : `Only ${countingFactors(id)} count.`;
}

interface CommissionPickerProps {
  value: CommissionId;
  accent: 'forest' | 'ocean';
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (id: CommissionId) => void;
}

export function CommissionPicker({ value, accent, onChange }: CommissionPickerProps) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Commission</div>
      {onChange ? (
        <AtlasSegmented<CommissionId>
          value={value}
          onChange={onChange}
          accent={accent}
          className="max-w-full flex-wrap [&>button]:px-2 xl:[&>button]:px-3"
          options={COMMISSION_IDS.map((id) => ({ value: id, label: COMMISSIONS[id].label }))}
        />
      ) : (
        <div className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
          {COMMISSIONS[value].label}
        </div>
      )}
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">
        {describe(value)}
      </p>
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
