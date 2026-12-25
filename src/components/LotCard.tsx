import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AuctionGameState, City } from '../types/game';
import { audio } from '../utils/sound';
import { WORDS } from '../utils/words';
import { LocationPostcard } from './LocationPostcard';

/** The place on the table, or the one that was just settled. */
export function lotOnShow(state: AuctionGameState): City | null {
  if (state.phase === 'SOLD_BANNER' && state.lastSold) return state.lastSold.city;
  if (state.phase === 'UNSOLD_BANNER' && state.lastUnsold) return state.lastUnsold;
  return state.currentCity;
}

/** The lot as a postcard, and the stamp that settles it. */
export function LotCard({ state, lot, aspectClass }: { state: AuctionGameState; lot: City | null; aspectClass: string }) {
  const { hotPotato } = state;
  const words = WORDS[state.mode];
  const [soldShake, setSoldShake] = useState(false);

  // Heartbeat hold + micro-shake when the SOLD stamp lands
  useEffect(() => {
    if (state.phase !== 'SOLD_BANNER') {
      setSoldShake(false);
      return;
    }
    audio.playFinalHoldBeat();
    const t = window.setTimeout(() => setSoldShake(true), 120);
    return () => window.clearTimeout(t);
  }, [state.phase, state.lastSold?.lotNumber]);

  return (
    <AnimatePresence mode="wait">
      {lot && (
        <motion.div
          key={`lot-card-${lot.id}-${
            state.phase === 'SOLD_BANNER'
              ? 'sold'
              : state.phase === 'UNSOLD_BANNER'
                ? 'unsold'
                : 'live'
          }`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className={`flex-1 flex flex-col ${soldShake ? 'atlas-stamp-shake' : ''}`}
        >
          <LocationPostcard
            name={lot.name}
            country={lot.country}
            region={lot.region}
            isoCode={lot.isoCode}
            kind={words.kind}
            aspectClass={aspectClass}
            showCaption={false}
            overlayTitle
            className="h-full flex flex-col justify-center"
          >
            {/* Rubber Stamp for SOLD / UNSOLD */}
            {state.phase === 'SOLD_BANNER' && state.lastSold && (
              <motion.div
                initial={{ scale: 2.05, opacity: 0, rotate: -18 }}
                animate={{ scale: 1, opacity: 1, rotate: -7 }}
                transition={{ delay: 0.14, type: 'spring', stiffness: 400, damping: 18 }}
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#A03D2A] dark:text-[#E5836B] shadow-md"
              >
                {!hotPotato ? `Sold · $${state.lastSold.price}` : state.currentBid > 0 ? 'Stuck!' : 'Kept'}
              </motion.div>
            )}

            {state.phase === 'UNSOLD_BANNER' && (
              <motion.div
                initial={{ scale: 1.7, opacity: 0, rotate: 12 }}
                animate={{ scale: 1, opacity: 1, rotate: 5 }}
                transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#434B3E] dark:text-[#B8B09E]"
              >
                Passed
              </motion.div>
            )}
          </LocationPostcard>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
