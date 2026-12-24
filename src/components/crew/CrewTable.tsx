import { useState } from 'react';
import { Moon, Share2 } from 'lucide-react';
import type { CrewView, WeekRow } from '../../engine/crew';
import type { CrewHistory } from '../../engine/crewHistory';
import { buildCrewText, shareText } from '../../utils/share';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { FriendCell, Records } from './CrewHistory';
import { nightLine } from './CrewToday';
import { listOf } from './useCrew';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CELL = 'py-2.5 text-center font-mono-tabular text-sm';

/** The points of one day: solid when it counts, hollow when five better days push it out. */
function DayCell({ points, counts }: { points: number; counts: boolean }) {
  return (
    <td className={CELL}>
      {points > 0 ? (
        <span
          className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.5px] border-[#2E5A3E] sm:h-7 sm:w-7 dark:border-[#52A875] ${
            counts ? 'bg-[#2E5A3E] text-[#FAF4E6] dark:bg-[#3E7C58]' : 'text-[#434B3E] dark:text-[#B8B09E]'
          }`}
        >
          <span className="text-xs max-sm:sr-only">{points}</span>
          {!counts && <span className="sr-only"> not counted</span>}
        </span>
      ) : (
        <span className={MUTED} aria-label="none">
          ·
        </span>
      )}
    </td>
  );
}

const winners = (rows: WeekRow[]) => rows.filter((r) => r.place === 1 && r.points > 0);

interface CrewTableProps {
  crew: CrewView;
  me: string;
  history: CrewHistory | string | null;
  /** Reads the history again. */
  onHistory: () => void;
  onFriend: (uid: string) => void;
}

export function CrewTable({ crew, me, history, onHistory, onFriend }: CrewTableProps) {
  const [span, setSpan] = useState<'week' | 'season' | 'records'>('week');
  const { week, lastWeek, season } = crew;
  const rows = span === 'week' ? week.rows : season.rows;
  const hasNight = span === 'week' && week.nights.length > 0;
  const best = lastWeek ? winners(lastWeek.rows) : [];
  const [isCopied, setIsCopied] = useState(false);
  const share = async () => {
    const title = span === 'week' ? `Week of ${formatDay(week.monday)}` : `Season ${season.number}`;
    if ((await shareText(buildCrewText(crew.name, title, rows, `${window.location.origin}/crew`))) !== 'copied') return;
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 2000);
  };
  return (
    <section className="atlas-plate max-w-3xl rounded-xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={`${HEADING} text-2xl`}>{span === 'week' ? `Week of ${formatDay(week.monday)}` : span === 'season' ? `Season ${season.number}` : 'Records'}</h2>
        <AtlasSegmented
          value={span}
          onChange={(next) => {
            setSpan(next);
            if (next === 'records') onHistory();
          }}
          options={[
            { value: 'week', label: 'This week' },
            { value: 'season', label: 'Season' },
            { value: 'records', label: 'Records' },
          ]}
        />
      </div>
      {span === 'records' ? (
        <Records {...{ crew, me, history, onFriend }} onRetry={onHistory} />
      ) : (
        <>
          <table className="mt-4 w-full">
            <thead className={`text-xs ${MUTED}`}>
              <tr>
                <th scope="col" className="w-6 text-left font-medium"><span className="sr-only">Place</span></th>
                <th scope="col" className="pl-1 text-left font-medium">Friend</th>
                {span === 'week'
                  ? DAY_LETTERS.map((letter, i) => (
                      <th key={i} scope="col" className="w-5 font-medium sm:w-10">
                        <span aria-hidden="true">{letter}</span>
                        <span className="sr-only">{DAY_NAMES[i]}</span>
                      </th>
                    ))
                  : season.weeks.map((monday, i) => (
                      <th key={monday} scope="col" title={`Week of ${formatDay(monday)}`} className="w-10 font-medium sm:w-14">W{i + 1}</th>
                    ))}
                {hasNight && (
                  <th scope="col" title="Game night" className="w-5 font-medium sm:w-10">
                    <Moon aria-hidden="true" className="mx-auto h-3 w-3" />
                    <span className="sr-only">Game night</span>
                  </th>
                )}
                <th scope="col" className="w-12 text-right font-medium sm:w-14">Points</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.uid} className={`atlas-rule-t ${row.uid === me ? 'bg-[#FFF5D6] dark:bg-[#2E2514]' : ''}`}>
                  <td className={`py-2.5 pl-1 font-mono-tabular text-sm ${MUTED}`}>{row.points > 0 && row.place}</td>
                  <FriendCell name={row.uid === me ? 'You' : row.name} onOpen={() => onFriend(row.uid)} />
                  {'days' in row
                    ? row.days.map((points, i) => <DayCell key={i} points={points} counts={row.counts[i]} />)
                    : row.weeks.map((points, i) => <td key={i} className={`${CELL} ${points ? '' : MUTED}`}>{points || '·'}</td>)}
                  {hasNight && 'night' in row && <DayCell points={row.night} counts />}
                  <td className="py-2.5 pr-1 text-right font-mono-tabular text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={`mt-4 text-sm ${BODY}`}>
            {span === 'week' ? 'Your best five days count, and one game night on top. A day joins the table when it closes, or once everybody has played.' : `Four weeks, until ${formatDay(new Date(Date.parse(season.weeks[3]) + 6 * 86_400_000).toISOString())}. The next season starts by itself.`}
          </p>
          {hasNight && (
            <ul className={`mt-1.5 text-sm ${BODY}`}>
              {week.nights.map((night, i) => (
                <li key={night.at}>
                  {nightLine(crew, night, me)}{i === 0 ? ', and it counts double.' : ', for fun.'}
                </li>
              ))}
            </ul>
          )}
          {best.length > 0 && (
            <p className={`mt-1.5 text-sm ${BODY}`}>
              Last week&rsquo;s winner: <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{listOf(best.map((r) => (r.uid === me ? 'you' : r.name)))}</strong>, {best[0].points} points.
            </p>
          )}
          {rows.some((row) => row.points > 0) && (
            <AtlasButton variant="paper" size="sm" className="mt-4" onClick={() => void share()}>
              <Share2 className="h-3.5 w-3.5" />
              {isCopied ? 'Copied' : span === 'week' ? 'Share the week' : 'Share the season'}
            </AtlasButton>
          )}
        </>
      )}
    </section>
  );
}
