import type { ReactNode } from 'react';
import { Check, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { formatPoints } from '../../../engine/auction';
import { footballer, levelOf, nextUnlock, rankOf, UNLOCKS, xpOf, type Reward } from '../../../engine/club';
import type { City } from '../../../types/game';
import { useClub } from '../../../utils/clubStore';
import { CountryFlag } from '../../CountryFlag';
import { BODY, HEADING, MUTED } from '../../DailyView';

export const STRONG = 'text-[#1F2922] dark:text-[#EAE3D2]';
export const GOOD = 'text-[#2E5A3E] dark:text-[#6EC292]';
export const BAD = 'text-[#A03D2A] dark:text-[#E5836B]';

/** How far something is. The numbers stand beside it, so it is only a picture. */
export function Meter({ share, className = '', color = '#C6922C' }: { share: number; className?: string; color?: string }) {
  return (
    <div aria-hidden="true" className={`h-2.5 overflow-hidden rounded-full border border-[#1F2922]/25 bg-[var(--atlas-track)] dark:border-white/10 ${className}`}>
      <motion.div className="h-full rounded-full" style={{ backgroundColor: color }} initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }} />
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h1 className={`${HEADING} text-3xl sm:text-4xl`}>{title}</h1>
      {children}
    </div>
  );
}

export const PAGE = 'mx-auto w-full max-w-[1080px] px-4 py-6 sm:px-6 lg:py-9';

/** One footballer in a line: flag, name and rating. */
export function Named({ card, isNew = false }: { card: City; isNew?: boolean }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[#CBBBA0] bg-[#FCF8EE] px-2 py-1 text-sm dark:border-[#263240] dark:bg-[#1C2733]">
      <CountryFlag country={card.country} isoCode={card.isoCode} label="" className="h-3 w-4 shrink-0" />
      <strong className={`min-w-0 truncate font-semibold ${STRONG}`}>{card.name}</strong>
      <span className={`font-mono-tabular text-xs ${MUTED}`}>{formatPoints(card.total)}</span>
      {isNew && <span className="rounded-sm bg-[#E2B857] px-1 text-[0.6875rem] font-bold text-[#161F29]">New</span>}
    </span>
  );
}

/** What a finished game brought. It says for what, every time. */
export function RewardCard({ reward, signed, className = '' }: { reward: Reward | null; signed: string[]; className?: string }) {
  const club = useClub();
  if (!reward) return null;
  const { level, into, of } = levelOf(xpOf(club));
  const unlocked = reward.levelUp ? UNLOCKS.filter((u) => u.level === reward.levelUp) : [];
  const next = nextUnlock(level);
  const cards = signed.flatMap((id) => footballer(id) ?? []);
  return (
    <motion.section
      aria-label="For your club"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className={`atlas-plate rounded-xl p-5 text-left ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-xl`}>{reward.levelUp ? `Level ${reward.levelUp}: ${rankOf(reward.levelUp)}` : reward.isHatTrick ? 'Hat-trick!' : 'For your club'}</h2>
        <span className={`font-mono-tabular text-xl font-bold ${GOOD}`}>+{reward.xp}</span>
      </div>
      <ul className={`mt-2 text-sm ${BODY}`}>
        {reward.lines.map((line) => (
          <li key={line.text} className="flex justify-between gap-3 py-1 atlas-rule-b">
            <span>{line.text}</span>
            <span className="font-mono-tabular font-semibold">+{line.xp}</span>
          </li>
        ))}
      </ul>
      <Meter share={into / of} className="mt-3.5" />
      <p className={`mt-1.5 text-xs ${MUTED}`}>
        Level {level}, {into} of {of}.{next && ` Level ${next.level} brings a new ${next.kind}: ${next.name}.`}
      </p>
      {unlocked.length > 0 && <p className={`mt-2 text-sm font-semibold ${STRONG}`}>New for your club: {unlocked.map((u) => `${u.name} (${u.kind})`).join(', ')}.</p>}
      {cards.length > 0 && (
        <>
          <h3 className={`mt-4 text-sm font-semibold ${STRONG}`}>In your album</h3>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {cards.map((card) => (
              <li key={card.id} className="max-w-full"><Named card={card} isNew={reward.newCards.includes(card.id)} /></li>
            ))}
          </ul>
        </>
      )}
      {reward.trophies.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {reward.trophies.map((t) => (
            <li key={t.id} className="rounded-lg bg-[#FFF5D6] px-3 py-2 text-sm text-[#434B3E] dark:bg-[#2E2514] dark:text-[#EAE3D2]">
              <strong className={STRONG}>Trophy: {t.name}.</strong> {t.text}
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}

export const DoneMark = ({ label }: { label: string }) => (
  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2E5A3E] text-[#FAF4E6] dark:bg-[#3E7C58]">
    <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />
    <span className="sr-only">{label}</span>
  </span>
);
export const LockMark = () => <Lock aria-hidden="true" className="h-3.5 w-3.5" />;
