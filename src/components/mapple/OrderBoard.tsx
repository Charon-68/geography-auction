import { useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { GripVertical } from 'lucide-react';
import { countryName, type Question } from '../../engine/mapple';
import { figureOf } from '../../engine/quickGames';
import { CountryFlag } from '../CountryFlag';
import { BODY, HEADING, MUTED } from '../DailyView';

/** Height of a row and the gap under it, in pixels: `h-11` and `h-8`. */
const STEP_PX = 76;
/** A card let go this far outside the list still counts as dropped on it. */
const REACH_PX = 24;

interface OrderBoardProps {
  question: Question;
  /** The gap that was picked, once an answer is in. */
  given: string | null;
  /** The country just below the chosen gap, or the card's own code for the bottom one. */
  onPlace: (answer: string) => void;
  skip: ReactNode;
  status: ReactNode;
}

export function OrderBoard({ question: { code, by = 'size', placed = [], answer = code }, given, onPlace, skip, status }: OrderBoardProps) {
  const reducedMotion = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [aimed, setAimed] = useState<string | null>(null);
  const isOver = given !== null;
  /** Every gap goes by the country below it, the bottom one by the card itself. */
  const gaps = [...placed, code];
  const right = gaps.indexOf(answer);
  /** The gaps say what they are for once per round; six times over it is noise. */
  const isFirst = placed.length === 1;
  const chosen = given ? gaps.indexOf(given) : right;

  /** The gap the card is held over, or null when it is not over the list. */
  const gapUnderCard = (): string | null => {
    const list = listRef.current!.getBoundingClientRect();
    const card = cardRef.current!.getBoundingClientRect();
    const [x, y] = [card.left + card.width / 2, card.top + card.height / 2];
    if (x < list.left - REACH_PX || x > list.right + REACH_PX || y < list.top - REACH_PX || y > list.bottom + REACH_PX) return null;
    const middles = [...listRef.current!.querySelectorAll('[data-gap]')].map((gap) => {
      const box = gap.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - y);
    });
    return gaps[middles.indexOf(Math.min(...middles))];
  };

  const row = (country: string, isNew = false) => (
    <motion.li
      key={country}
      layout={reducedMotion ? false : 'position'}
      // A wrong card shows up where it was put, then moves to where it belongs.
      initial={isNew && !reducedMotion ? { y: (chosen - right) * STEP_PX, opacity: 0.6 } : false}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32, ...(isNew && chosen !== right && { y: { type: 'spring', stiffness: 170, damping: 24, delay: 0.4 } }) }}
      className={`flex h-11 items-center gap-3 rounded-lg border-[1.5px] px-3 ${
        isNew
          ? `relative z-10 border-[#1F2922] text-[#FAF4E6] ${chosen === right && given ? 'bg-[var(--atlas-forest)]' : 'bg-[var(--atlas-terracotta-btn)]'}`
          : 'border-[#CBBBA0] bg-[#FCF8EE] text-[#1F2922] dark:border-[#263240] dark:bg-[#1C2733] dark:text-[#EAE3D2]'
      }`}
    >
      <CountryFlag country="" isoCode={country} label="" className="h-6 w-9 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">{countryName(country)}</span>
      <span className="shrink-0 font-mono-tabular text-xs sm:text-sm">{figureOf(country, by)}</span>
    </motion.li>
  );

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="atlas-plate relative z-20 rounded-xl p-4 sm:p-5">
        <h2 className="sr-only">Where does {countryName(code)} go?</h2>
        <div className="grid *:col-start-1 *:row-start-1">
          <p className={`text-sm font-semibold ${BODY} ${isOver ? 'invisible' : ''}`}>
            {by === 'size' ? 'Order by size, biggest at the top' : 'Order by people, most at the top'}
          </p>
          {status}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <motion.div
            // A new element per question and per answer, so a dropped card never flies back.
            key={`${code} ${isOver}`}
            ref={cardRef}
            drag={!isOver}
            dragSnapToOrigin
            dragMomentum={false}
            whileDrag={reducedMotion ? undefined : { scale: 1.03 }}
            onDrag={() => setAimed(gapUnderCard())}
            onDragEnd={() => {
              const gap = gapUnderCard();
              setAimed(null);
              if (gap) onPlace(gap);
            }}
            style={{ touchAction: 'none' }}
            className={`flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg border-[1.5px] px-3 py-1.5 select-none ${
              isOver
                ? 'border-dashed border-[var(--atlas-border-dash)]' // its place stays, empty
                : 'cursor-grab border-[#1F2922] bg-[#FFF5D6] dark:border-[#D9A744] dark:bg-[#2E2514] shadow-[2px_3px_0_rgba(31,41,34,0.22)] active:cursor-grabbing dark:shadow-[2px_3px_0_rgba(0,0,0,0.45)]'
            }`}
          >
            <CountryFlag country="" isoCode={code} label="" className={`h-7 w-[42px] shrink-0 ${isOver ? 'opacity-45' : ''}`} />
            <span aria-hidden="true" className={`${HEADING} min-w-0 flex-1 text-lg leading-tight text-balance sm:text-2xl`}>{countryName(code)}</span>
            <GripVertical aria-hidden="true" className={`h-5 w-5 shrink-0 ${MUTED} ${isOver ? 'invisible' : ''}`} />
          </motion.div>
          {skip}
        </div>
      </div>

      <ol ref={listRef} className="mt-3">
        {gaps.flatMap((below, i) => {
          const isLast = i === placed.length;
          const slot =
            isOver && i === right ? (
              row(code, true)
            ) : (
              <li key={`gap ${i}`} data-gap className="flex h-8 items-center">
                {!isOver ? (
                  <button
                    type="button"
                    aria-label={`Put it here, ${isLast ? 'at the bottom' : `above ${countryName(below)}`}`}
                    aria-keyshortcuts={String(i + 1)}
                    onClick={() => onPlace(below)}
                    className={`h-[26px] w-full rounded-md border-[1.5px] border-dashed text-xs font-semibold transition-colors ${
                      aimed === below
                        ? 'border-[var(--atlas-forest)] bg-[var(--atlas-forest)] text-[#FAF4E6]'
                        : `border-[var(--atlas-border-dash)] hover:border-[var(--atlas-forest)] hover:bg-[var(--atlas-recessed)] ${BODY}`
                    }`}
                  >
                    {(isFirst || aimed === below) && 'Put it here'}
                  </button>
                ) : (
                  below === given && (
                    <p className="w-full rounded-md border-[1.5px] border-dashed border-[var(--atlas-terracotta-btn)] py-0.5 text-center text-xs font-semibold text-[#A03D2A] dark:text-[#E5836B]">
                      You put it here
                    </p>
                  )
                )}
              </li>
            );
          return isLast ? [slot] : [slot, row(below)];
        })}
      </ol>
      <p className={`mt-2 text-xs ${MUTED}`}>
        Figures: GeoNames,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          CC BY 4.0
        </a>
      </p>
    </div>
  );
}
