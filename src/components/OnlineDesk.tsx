import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toPoints } from '../engine/auction';
import type { FieldNote } from '../engine/hidden';
import { FACTORS, type Player } from '../types/game';
import { STAMPS, type StampEvent, type StampKind } from '../types/multiplayer';
import { AtlasButton } from './AtlasControls';

/** The auction desk listens for Enter and Space on the window; keep them for the focused control here. */
const keepActivationKeys = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
};

interface BidLimitProps {
  limit: number | null;
  minBid: number;
  balance: number;
  onSetLimit: (limit: number | null) => void;
  /** On a sealed lot the limit is the player's only move. */
  sealed?: boolean;
  hotPotato?: boolean;
}

/**
 * "Bid for me up to $X"; the server does the bidding. On a normal lot it stays folded away, so Bid and Pass are the
 * only choices in view. On a sealed lot it is the player's only move.
 */
export function BidLimit({ limit, minBid, balance, onSetLimit, sealed = false, hotPotato = false }: BidLimitProps) {
  const [draft, setDraft] = useState('');

  if (limit !== null) {
    return (
      <div onKeyDown={keepActivationKeys} className="mt-4 flex items-center justify-between gap-3 pt-4 atlas-rule-t">
        <p role="status" className="text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
          {!sealed ? `Auto-${hotPotato ? 'pushing' : 'bidding'} up to $${limit}` : limit === 0 ? 'Passing this lot' : `Your envelope: $${limit}`}
        </p>
        <AtlasButton variant="ghost" size="sm" onClick={() => onSetLimit(null)}>
          {sealed ? 'Change' : 'Stop'}
        </AtlasButton>
      </div>
    );
  }

  const form = (
    <form
      onKeyDown={keepActivationKeys}
      onSubmit={(e) => {
        e.preventDefault();
        onSetLimit(Number(draft));
        setDraft('');
      }}
      className={sealed ? 'mt-4 pt-4 atlas-rule-t' : 'pt-3'}
    >
      <label htmlFor="bid-limit" className="text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
        {sealed ? 'Your secret maximum' : `${hotPotato ? 'Push' : 'Bid'} for me up to`}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <div className="flex h-9 min-w-0 flex-1 items-center rounded-lg border-[1.5px] border-[#1F2922]/55 dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] focus-within:ring-2 focus-within:ring-[#1F2922]/30 dark:focus-within:ring-[#D9A744]/40">
          <span className="pl-3 font-mono-tabular text-sm font-semibold text-[#66614F] dark:text-[#8A96A3]">$</span>
          <input
            id="bid-limit"
            type="number"
            inputMode="numeric"
            required
            min={Math.ceil(minBid / 10) * 10} // `step` counts from `min`, and a rival may have bid $25
            max={balance}
            step={10}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="h-full w-full min-w-0 bg-transparent px-1.5 font-mono-tabular text-base font-bold text-[#1F2922] dark:text-[#EAE3D2] focus:outline-none"
          />
        </div>
        <AtlasButton type="submit" variant="paper" size="sm">
          {sealed ? 'Seal it' : 'Set limit'}
        </AtlasButton>
        {sealed && (
          <AtlasButton variant="ghost" size="sm" onClick={() => onSetLimit(0)}>
            Pass
          </AtlasButton>
        )}
      </div>
    </form>
  );
  if (sealed) return form;
  return (
    <details onKeyDown={keepActivationKeys} className="mt-3 pt-3 atlas-rule-t">
      <summary className="cursor-pointer text-xs font-semibold text-[#434B3E] dark:text-[#B8B09E]">
        Auto-{hotPotato ? 'push' : 'bid'} for me
      </summary>
      {form}
    </details>
  );
}

/** One private factor score for the lot on the table. */
export function FieldNoteCard({ note }: { note: FieldNote }) {
  const factor = FACTORS.find((f) => f.key === note.factor)!;
  return (
    <p className="atlas-plate-soft flex flex-wrap items-baseline justify-between gap-x-4 rounded-lg px-4 py-2.5 text-sm text-[#434B3E] dark:text-[#B8B09E]">
      <span>
        <strong className="text-[#1F2922] dark:text-[#EAE3D2]">Your field note.</strong> {factor.label}:{' '}
        <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">{toPoints(note.score)}/10</strong>
      </span>
      <span className="text-xs text-[#66614F] dark:text-[#8A96A3]">Only you see this</span>
    </p>
  );
}

interface StampBarProps {
  stamp: StampEvent | null;
  players: Player[];
  onStamp: (stamp: StampKind) => void;
}

/** One-tap reactions, with the latest one shown beside its sender for two seconds. */
export function StampBar({ stamp, players, onStamp }: StampBarProps) {
  const [shown, setShown] = useState<StampEvent | null>(null);
  const lastSeqRef = useRef(stamp?.seq); // a stamp from before this screen opened is old news

  useEffect(() => {
    if (!stamp || stamp.seq === lastSeqRef.current) return;
    lastSeqRef.current = stamp.seq;
    setShown(stamp);
    const t = window.setTimeout(() => setShown(null), 2000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp?.seq]);

  const sender = players.find((p) => p.id === shown?.playerId);

  return (
    <div onKeyDown={keepActivationKeys} className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div role="group" aria-label="Reactions" className="flex flex-wrap gap-1.5">
        {(Object.keys(STAMPS) as StampKind[]).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => onStamp(kind)}
            className="min-h-9 rounded-lg border border-[#1F2922]/35 dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] px-2.5 text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] transition-colors hover:border-[#1F2922] dark:hover:border-[#D9A744]"
          >
            {STAMPS[kind]}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="min-h-9 flex items-center">
        <AnimatePresence mode="wait">
          {shown && sender && (
            <motion.div
              key={shown.seq}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex items-center gap-2 text-sm"
            >
              <span
                className="h-3 w-3 shrink-0 rounded-sm border border-[#1F2922]/50 dark:border-white/25"
                style={{ backgroundColor: sender.color }}
                aria-hidden="true"
              />
              <span className="max-w-[9rem] truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{sender.name}</span>
              <span
                className="atlas-stamp px-2 py-0.5 text-xs text-[#B84A35] dark:text-[#E5836B]"
                style={{ outline: 'none' }} // the stamp's inner line needs more padding than this size has
              >
                {STAMPS[shown.stamp]}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
