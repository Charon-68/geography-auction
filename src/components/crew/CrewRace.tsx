import { useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Moon, Share2 } from 'lucide-react';
import type { CrewView } from '../../engine/crew';
import { buildCrewText, shareText } from '../../utils/share';
import { AtlasButton } from '../AtlasControls';
import { formatDay, HEADING } from '../DailyView';
import { colorOf, inkOn, nameOf, STRONG, Token } from './CrewParts';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface Leg {
  label: ReactNode;
  /** What the points are from, in words. */
  from: string;
  points: number;
}
interface Racer {
  uid: string;
  name: string;
  place: number;
  points: number;
  legs: Leg[];
}

interface RaceProps {
  crew: CrewView;
  me: string;
  title: string;
  /** Of the text that is shared. */
  shareTitle: string;
  racers: Racer[];
  crowned?: string[];
  onFriend: (uid: string) => void;
}

/** The table as a race: each friend's seal travels as far as their points go, one stretch for every day or week. */
function Race({ crew, me, title, shareTitle, racers, crowned = [], onFriend }: RaceProps) {
  const isStill = useReducedMotion() ?? false;
  const [isCopied, setIsCopied] = useState(false);
  const best = Math.max(1, ...racers.map((r) => r.points));
  const share = async () => {
    if ((await shareText(buildCrewText(crew.name, shareTitle, racers, `${window.location.origin}/crew`))) !== 'copied') return;
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 2000);
  };
  return (
    <section className="atlas-plate rounded-xl px-3 pt-4 pb-3 sm:px-5">
      <div className="flex min-h-9 items-center justify-between gap-3 px-1">
        <h2 className={`${HEADING} text-xl`}>{title}</h2>
        {racers.some((r) => r.points > 0) && (
          <AtlasButton variant="ghost" size="sm" onClick={() => void share()} aria-label={`Share ${title.toLowerCase()}`} title="Share" className="w-9 px-0!">
            {isCopied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
            <span role="status" className="sr-only">{isCopied && 'Copied'}</span>
          </AtlasButton>
        )}
      </div>
      <ol className="mt-1">
        {racers.map(({ uid, place, points, legs }, i) => {
          const color = colorOf(crew, uid);
          const name = nameOf(crew, uid, me);
          return (
            <motion.li key={uid} layout={isStill ? false : 'position'} transition={{ type: 'spring', stiffness: 260, damping: 30 }}>
              <button
                type="button"
                onClick={() => onFriend(uid)}
                title={name === 'You' ? 'How you play' : `How ${name} plays`}
                className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]"
              >
                <span className="min-w-0 flex-1">
                  {points > 0 && <span className="sr-only">Place {place}: </span>}
                  <span className={`block truncate text-sm leading-tight ${STRONG}`}>{name}</span>
                  <span className="relative block pr-8">
                    <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t-2 border-dotted border-[#BFA988] dark:border-[#39485A]" />
                    <motion.span
                      aria-hidden="true"
                      className="relative flex h-9 items-center gap-px"
                      initial={isStill ? false : { width: '0%' }}
                      animate={{ width: `${(points / best) * 100}%` }}
                      transition={isStill ? { duration: 0 } : { type: 'spring', stiffness: 70, damping: 16, delay: 0.15 + i * 0.07 }}
                    >
                      {legs.filter((leg) => leg.points > 0).map((leg) => (
                        <span
                          key={leg.from}
                          title={`${leg.from}: ${leg.points}`}
                          style={{ flex: `${leg.points} 1 0`, backgroundColor: color, color: inkOn(color) }}
                          className="flex h-4 min-w-0 items-center justify-center overflow-hidden text-[0.6875rem] leading-none font-semibold first:rounded-l-full"
                        >
                          {leg.label}
                        </span>
                      ))}
                      <Token crew={crew} uid={uid} hasCrown={crowned.includes(uid)} className="absolute! left-full -ml-1 h-9 w-9 text-sm" />
                    </motion.span>
                  </span>
                </span>
                <span className={`w-10 shrink-0 text-right font-mono-tabular text-lg ${STRONG}`}>
                  {points}
                  <span className="sr-only">
                    {' '}points{crowned.includes(uid) && ', last week\u2019s winner'}{legs.filter((leg) => leg.points > 0).map((leg) => `, ${leg.from} ${leg.points}`)}
                  </span>
                </span>
              </button>
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}

/** This week, and the season once it is more than this week. */
export function CrewRaces({ crew, me, onFriend }: Pick<RaceProps, 'crew' | 'me' | 'onFriend'>) {
  const { week, season, champions } = crew;
  return (
    <>
      <Race
        {...{ crew, me, onFriend }}
        title="This week"
        shareTitle={`Week of ${formatDay(week.monday)}`}
        crowned={champions}
        racers={week.rows.map((row) => ({
          ...row,
          legs: [
            // Only the five best days take a friend forward.
            ...row.days.map((points, i) => ({ label: DAYS[i][0], from: DAYS[i], points: row.counts[i] ? points : 0 })),
            { label: <Moon className="h-3 w-3" />, from: 'Game night', points: row.night },
          ],
        }))}
      />
      {week.monday !== season.weeks[0] && (
        <Race
          {...{ crew, me, onFriend }}
          title={`Season ${season.number}`}
          shareTitle={`Season ${season.number}`}
          racers={season.rows.map((row) => ({ ...row, legs: row.weeks.map((points, i) => ({ label: i + 1, from: `Week ${i + 1}`, points })) }))}
        />
      )}
    </>
  );
}
