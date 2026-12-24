import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Gavel } from 'lucide-react';
import type { CrewView } from '../../engine/crew';
import { nextPair, TAPS_NEEDED } from '../../engine/taste';
import { FACTORS, type City } from '../../types/game';
import { fetchLocationPhoto } from '../../utils/locationPhoto';
import { audio } from '../../utils/sound';
import { AtlasButton } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';
import { LocationPostcard } from '../LocationPostcard';
import { STRONG } from './CrewParts';
import { listOf } from './useCrew';

const SAVE_AFTER_MS = 900;
const SHOW_CHOICE_MS = 260;

interface CrewTasteProps {
  crew: CrewView;
  isOpening: boolean;
  /** Keeps taps, the winner first. Answers whether that worked. */
  onTaps: (taps: string[][]) => Promise<boolean>;
  onAuction: () => void;
}

/** Two places, one tap. Together the taps say what this crew travels for, and an auction can count just that. */
export function CrewTaste({ crew, isOpening, onTaps, onAuction }: CrewTasteProps) {
  const { taps, mine, factors } = crew.taste;
  const isStill = useReducedMotion();
  const [pairs, setPairs] = useState(() => [nextPair(mine), nextPair(mine + 1)]);
  const [chosen, setChosen] = useState<City | null>(null);
  const [unsent, setUnsent] = useState<string[][]>([]);
  const turn = useRef(mine + 1);
  /** How many of the first `unsent` are on their way. */
  const sending = useRef(0);
  const [failures, setFailures] = useState(0);
  const waiting = useRef(unsent);
  waiting.current = unsent;
  const [pair, next] = pairs;
  const count = taps + unsent.length;

  // The next two photos load while the player looks at these.
  useEffect(() => {
    for (const { name, country, kind } of next) {
      void fetchLocationPhoto(name, country, kind).then((photo) => {
        if (photo) new Image().src = photo.url;
      });
    }
  }, [next]);

  // Taps come quickly, so they are saved in small bundles.
  useEffect(() => {
    if (unsent.length === 0 || sending.current > 0) return;
    const timer = window.setTimeout(async () => {
      sending.current = unsent.length;
      const isSaved = await onTaps(unsent);
      sending.current = 0;
      setFailures(isSaved ? 0 : failures + 1);
      if (isSaved) setUnsent((all) => all.slice(unsent.length));
    }, SAVE_AFTER_MS * 2 ** Math.min(failures, 6));
    return () => window.clearTimeout(timer);
  }, [unsent, failures]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the page does not wait for the timer.
  useEffect(
    () => () => {
      const left = waiting.current.slice(sending.current);
      if (left.length > 0) void onTaps(left);
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const choose = (place: City) => {
    if (chosen) return;
    audio.playPick(pair.indexOf(place));
    setChosen(place);
    window.setTimeout(() => {
      setUnsent((all) => [...all, [place.id, pair.find((p) => p !== place)!.id]].slice(-40));
      setPairs([next, nextPair(++turn.current)]);
      setChosen(null);
    }, SHOW_CHOICE_MS);
  };

  return (
    <section className="atlas-plate rounded-xl px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-xl`}>Where would you rather go?</h2>
        {factors.length === 0 && (
          <span aria-live="polite" className={`shrink-0 font-mono-tabular text-sm ${MUTED}`}>
            {Math.min(count, TAPS_NEEDED)} of {TAPS_NEEDED}
          </span>
        )}
      </div>

      <div role="group" aria-label="Two places" className="relative mt-3 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={pair.map((p) => p.id).join()}
            initial={isStill ? false : { opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={isStill ? undefined : { opacity: 0, x: -40 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-2 gap-2.5 pb-1"
          >
            {pair.map((place) => (
              <div key={place.id} className={`group relative transition duration-200 motion-reduce:transition-none ${chosen && chosen !== place ? 'opacity-35' : chosen ? '-translate-y-0.5' : ''}`}>
                <LocationPostcard {...place} aspectClass="aspect-[4/5] sm:aspect-square" showCaption={false} className="p-1.5!">
                  <div aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#161D18]/90 to-transparent px-2.5 pt-10 pb-2 text-[#FAF4E6]">
                    <span className="block font-display-soft text-lg leading-tight font-bold [overflow-wrap:anywhere]">{place.name}</span>
                    {place.kind !== 'country' && <span className="block text-xs text-[#EFE6D2]">{place.country}</span>}
                  </div>
                </LocationPostcard>
                <button
                  type="button"
                  onClick={() => choose(place)}
                  aria-label={place.kind === 'country' ? place.name : `${place.name}, ${place.country}`}
                  className="absolute inset-0 rounded-md"
                />
              </div>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
      <p className={`mt-1 text-xs ${MUTED}`}>Photos: Wikimedia Commons</p>

      {factors.length > 0 ? (
        <>
          <p className={`mt-3 text-sm ${BODY}`}>
            Your crew travels for <strong className={STRONG}>{listOf(factors.map((key) => FACTORS.find((f) => f.key === key)!.shortLabel))}</strong>.
          </p>
          <AtlasButton variant="mustard" disabled={isOpening} onClick={onAuction} className="mt-3 w-full">
            <Gavel className="h-4 w-4" />
            Auction with our taste
          </AtlasButton>
        </>
      ) : (
        <>
          <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--atlas-track)]">
            <div className="h-full rounded-full bg-[#C6922C] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.min(100, (100 * count) / TAPS_NEEDED)}%` }} />
          </div>
          <p className={`mt-2 text-sm ${BODY}`}>{TAPS_NEEDED} taps from all of you open an auction by your own taste.</p>
        </>
      )}
    </section>
  );
}
