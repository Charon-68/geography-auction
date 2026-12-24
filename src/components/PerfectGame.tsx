import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { formatPoints } from '../engine/auction';
import { reviewSteps, type DailyReview } from '../engine/bestDaily';
import { playDaily } from '../engine/daily';
import type { GameMode } from '../types/game';
import { CountryFlag } from './CountryFlag';
import { BODY, HEADING, MUTED } from './DailyView';

interface PerfectGameProps {
  seed: string;
  mode: GameMode;
  /** What the player bid, lot by lot. */
  limits: number[];
  score: number;
}

/** The best game this day allowed, and the one bid that cost the player most. */
export function PerfectGame({ seed, mode, limits, score }: PerfectGameProps) {
  const [review, setReview] = useState<DailyReview | null>(null);
  useEffect(() => {
    const steps = reviewSteps(seed, mode, limits);
    let timer = 0;
    const step = () => {
      const { done, value } = steps.next();
      if (done) setReview(value);
      else timer = window.setTimeout(step);
    };
    timer = window.setTimeout(step, 300); // the page comes first
    return () => window.clearTimeout(timer);
  }, [seed, mode, limits]);

  return (
    <section className="atlas-plate min-h-52 rounded-xl p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-xl`}>Your perfect game</h2>
        {review && <span className={`${HEADING} font-mono-tabular text-xl`}>{formatPoints(review.score)}</span>}
      </div>
      {!review ? (
        <p role="status" className={`atlas-late mt-3 text-sm ${BODY}`}>Playing every bid again…</p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--atlas-track)]">
            <motion.div
              className="h-full rounded-full bg-[#D9A438]"
              initial={{ width: 0 }}
              animate={{ width: `${(score / review.score) * 100}%` }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <ul className={`mt-4 space-y-1 text-sm ${BODY}`}>
            {playDaily(seed, mode, review.limits).players[0].cities.map(({ city, price }) => (
              <li key={city.id} className="flex items-center gap-2">
                <CountryFlag country={city.country} isoCode={city.isoCode} className="h-3 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{city.name}</span>
                <span className={`font-mono-tabular text-xs ${MUTED}`}>{price === 0 ? 'free' : `$${price}`}</span>
                <span className="w-9 text-right font-mono-tabular font-semibold">{formatPoints(city.total)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 pt-4 text-sm leading-relaxed font-semibold atlas-rule-t">
            {review.costliest ? describeCostliest(seed, mode, limits, review.costliest) : 'And you played it.'}
          </p>
        </>
      )}
    </section>
  );
}

function describeCostliest(seed: string, mode: GameMode, limits: number[], { lot, points, limits: better }: NonNullable<DailyReview['costliest']>): string {
  const { players, lots } = playDaily(seed, mode, limits);
  const [sold, instead] = [lots[lot], playDaily(seed, mode, better).lots[lot]];
  const [me] = players;
  const place = sold.city.name;
  const cost = points === 5 ? '1 point' : `${formatPoints(points)} points`;
  if (instead.winnerId === me.id && sold.winnerId !== me.id) return `Letting ${place} go for $${sold.price} cost you ${cost}. $${instead.price} would have won it.`;
  if (sold.winnerId === me.id) return `Buying ${place} for $${sold.price} cost you ${cost}. The money was worth more later.`;
  const rival = players.find((p) => p.id === sold.winnerId)!.name;
  return instead.price > sold.price
    ? `${rival} got ${place} for $${sold.price}. Bidding up to $${better[lot]} would have drained ${rival}, worth ${cost} to you later.`
    : `Your $${limits[lot]} on ${place} only made ${rival} pay more. Passing was worth ${cost} later.`;
}
