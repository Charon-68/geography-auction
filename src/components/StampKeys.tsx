import { STAMPS, type StampKind } from '../types/multiplayer';

/** The five words friends press on each other's play. `chosen` is the one already there. */
export function StampKeys({ label, chosen, onStamp }: { label: string; chosen?: StampKind | null; onStamp: (stamp: StampKind) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {(Object.keys(STAMPS) as StampKind[]).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={chosen === undefined ? undefined : chosen === kind}
          onClick={() => onStamp(kind)}
          className="min-h-9 rounded-lg border border-[#1F2922]/35 dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] px-2.5 text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] transition-colors hover:border-[#1F2922] dark:hover:border-[#D9A744] aria-pressed:border-[#A03D2A] aria-pressed:text-[#A03D2A] dark:aria-pressed:border-[#E5836B] dark:aria-pressed:text-[#E5836B]"
        >
          {STAMPS[kind]}
        </button>
      ))}
    </div>
  );
}
