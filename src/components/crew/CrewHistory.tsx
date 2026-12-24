import { useEffect, useRef, useState } from 'react';
import { Anchor, Crown, Image as ImageIcon, TrendingUp, type LucideIcon } from 'lucide-react';
import { gameInfo, type CrewView } from '../../engine/crew';
import type { CrewHistory, FriendStats } from '../../engine/crewHistory';
import { AtlasButton } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { CrewDialog } from './CrewDialogs';
import { nameOf, STRONG, Token } from './CrewParts';
import { lastDayOf, SeasonCard } from './SeasonCard';

const NUMBER = 'py-2 text-right font-mono-tabular text-sm';
/** How full a day is, from none to all three games. */
const DAY_FILL = ['', 'bg-[#2E5A3E]/35 dark:bg-[#52A875]/35', 'bg-[#2E5A3E]/65 dark:bg-[#52A875]/65', 'bg-[#2E5A3E] dark:bg-[#52A875]'];

interface HistoryProps {
  /** What was read, why it could not be, or null while it is on its way. */
  history: CrewHistory | string | null;
  onRetry: () => void;
}

function Missing({ history, onRetry }: { history: string | null; onRetry: () => void }) {
  return (
    <div className="mt-5">
      <p role="status" className={`text-sm ${BODY}`}>{history ?? 'Looking through the old tables\u2026'}</p>
      {history !== null && <AtlasButton variant="paper" size="sm" className="mt-3" onClick={onRetry}>Try again</AtlasButton>}
    </div>
  );
}

interface TrophyProps {
  icon: LucideIcon;
  name: string;
  /** Missing while nobody has won it. */
  winners?: { uid: string; name: string }[];
  why: string;
}

function Trophy({ crew, icon: Icon, name, winners = [], why }: TrophyProps & { crew: CrewView }) {
  const isWon = winners.length > 0;
  return (
    <li className={`flex items-center gap-3 rounded-xl border-[1.5px] p-3 ${isWon ? 'border-[#1F2922] bg-[#FFF5D6] dark:border-[#D9A744] dark:bg-[#2E2514]' : 'border-dashed border-[#BFA988] dark:border-[#39485A]'}`}>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[1.5px] ${isWon ? 'border-[#1F2922] bg-[#E2B857] text-[#161F29] dark:bg-[#D9A744]' : `border-[#BFA988] dark:border-[#39485A] ${MUTED}`}`}>
        <Icon aria-hidden="true" className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-base leading-tight ${STRONG}`}>{name}</span>
        <span className={`block text-sm leading-snug ${BODY}`}>{why}</span>
        {isWon && (
          <span className={`mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm ${STRONG}`}>
            {winners.map((w) => (
              <span key={w.uid} className="flex items-center gap-1.5">
                <Token crew={crew} uid={w.uid} className="h-5 w-5 text-[0.625rem]" />
                {w.name}
              </span>
            ))}
          </span>
        )}
      </span>
    </li>
  );
}

interface TrophiesProps extends HistoryProps {
  crew: CrewView;
  me: string;
  /** Called once, when the shelf comes into view: the server reads every week of the crew for it. */
  onSeen: () => void;
  onFriend: (uid: string) => void;
}

/** Last week's titles, and what everybody has won so far. */
export function Trophies({ crew, me, history, onRetry, onSeen, onFriend }: TrophiesProps) {
  const shelf = useRef<HTMLElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      onSeen();
    });
    watch.observe(shelf.current!);
    return () => watch.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const read = history !== null && typeof history !== 'string' ? history : undefined;
  const titles = read?.titles;
  const named = (uids?: string[]) => uids?.map((uid) => ({ uid, name: nameOf(crew, uid, me) }));
  const [chosen, setChosen] = useState<number | null>(null);
  const shown = read?.seasons.find((s) => s.number === chosen) ?? read?.seasons[0] ?? read?.running;
  const card = useRef<HTMLDivElement>(null);
  const choose = (number: number) => {
    setChosen(number);
    card.current?.scrollIntoView({ block: 'nearest' });
  };
  const won = read?.records.filter((r) => r.seasons + r.weeks + r.nights > 0) ?? [];
  return (
    <section ref={shelf} aria-labelledby="trophies" className="atlas-plate rounded-xl px-4 pt-4 pb-5 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="trophies" className={`${HEADING} text-xl`}>Trophies</h2>
        <span className={`text-sm ${MUTED}`}>{titles ? `week of ${formatDay(titles.monday)}` : 'given out every Monday'}</span>
      </div>
      {typeof history === 'string' && <Missing {...{ history, onRetry }} />}
      <ul className="mt-3 grid gap-2.5 md:grid-cols-3">
        <Trophy crew={crew} icon={Crown} name="Crown" winners={named(titles?.crown)} why={titles?.crown.length ? `Most points: ${titles.points}` : 'Most points'} />
        <Trophy crew={crew} icon={Anchor} name="Every Port" winners={named(titles?.everyPort)} why="Played all 21 games" />
        <Trophy crew={crew} icon={TrendingUp} name="Climber" winners={named(titles?.climber)} why={titles?.climb ? `${titles.climb} points above their own average` : 'Furthest above their own average'} />
      </ul>

      <div className="grid items-start gap-x-8 md:grid-cols-2 md:grid-rows-[auto_1fr]">
        {shown && (
          <div ref={card} className="mt-5 scroll-my-20 md:col-start-2 md:row-span-2 md:row-start-1">
            <SeasonCard crew={crew} season={shown} isRunning={shown === read?.running} />
          </div>
        )}
        {won.length > 0 && (
          <table className="mt-5 h-fit w-full">
            <caption className={`pb-1 text-left ${HEADING} text-lg`}>Won so far</caption>
            <thead className={`text-xs ${MUTED}`}>
              <tr>
                <th scope="col" className="text-left font-medium">Friend</th>
                {['Seasons', 'Weeks', 'Nights'].map((label) => (
                  <th key={label} scope="col" className="w-16 text-right font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {won.map((r) => (
                <tr key={r.uid} className="atlas-rule-t">
                  <th scope="row" className="max-w-0 text-left">
                    <button type="button" onClick={() => onFriend(r.uid)} className={`flex w-full items-center gap-2 py-2 text-left ${STRONG}`}>
                      <Token crew={crew} uid={r.uid} className="h-7 w-7 text-xs" />
                      <span className="truncate">{nameOf(crew, r.uid, me)}</span>
                    </button>
                  </th>
                  {[r.seasons, r.weeks, r.nights].map((n, i) => (
                    <td key={i} className={`${NUMBER} pr-1 ${n > 0 ? STRONG : MUTED}`}>{n}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {read && read.seasons.length > 0 && (
          <div className="mt-5">
            <h3 className={`${HEADING} text-lg`}>Past seasons</h3>
            {read.seasons.map((season) => (
              <div key={season.number} className="py-2 atlas-rule-b last:border-b-0!">
                <div className="flex items-center justify-between gap-3">
                  <p className={`text-sm ${MUTED}`}>Season {season.number}, {formatDay(season.weeks[0])} to {lastDayOf(season.weeks.at(-1)!)}</p>
                  {read.seasons.length > 1 && (
                    <AtlasButton variant={season === shown ? 'mustard' : 'paper'} size="sm" aria-pressed={season === shown} aria-label={`Picture of season ${season.number}`} onClick={() => choose(season.number)}>
                      <ImageIcon className="h-4 w-4" />
                    </AtlasButton>
                  )}
                </div>
                <ol className={`mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm ${STRONG}`}>
                  {season.rows.map((row) => (
                    <li key={row.uid} className="flex items-center gap-1.5">
                      <Token crew={crew} uid={row.uid} className="h-6 w-6 text-[0.6875rem]" />
                      {nameOf(crew, row.uid, me)}
                      <span className={`font-mono-tabular font-medium ${BODY}`}>{row.points}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

interface FriendDialogProps extends HistoryProps {
  crew: CrewView;
  me: string;
  /** Whose page is open. */
  uid: string | null;
  onClose: () => void;
}

export function FriendDialog({ crew, me, uid, history, onRetry, onClose }: FriendDialogProps) {
  const name = nameOf(crew, uid ?? me, me);
  const stats = history !== null && typeof history !== 'string' ? history.friends.find((f) => f.uid === uid) : undefined;
  return (
    <CrewDialog open={uid !== null} onClose={onClose} title={name === 'You' ? 'How you play' : name}>
      {stats ? <Friend stats={stats} name={name} /> : <Missing history={typeof history === 'string' ? history : null} onRetry={onRetry} />}
    </CrewDialog>
  );
}

function Friend({ stats: { recent, streak, games, versus }, name }: { stats: FriendStats; name: string }) {
  const daysPlayed = recent.filter((d) => d.played > 0).length;
  const hasMet = versus && versus.won + versus.lost + versus.tied > 0;
  return (
    <>
      <div className="mt-4 flex items-baseline justify-between gap-3 text-sm">
        <span className={BODY}>Last 14 days</span>
        <span className={streak > 0 ? STRONG : MUTED}>{streak === 0 ? 'No streak now' : streak === 1 ? '1 day played' : `${streak} days in a row`}</span>
      </div>
      <div role="img" aria-label={`Played on ${daysPlayed} of the last 14 days`} className="mt-1.5 grid grid-cols-14 gap-1">
        {recent.map(({ dayKey, played }) => (
          <span key={dayKey} title={`${formatDay(dayKey)}: ${played} of 3`} className={`h-6 rounded-sm border border-[#BFA988] dark:border-[#324152] ${DAY_FILL[Math.min(3, played)]}`} />
        ))}
      </div>

      {hasMet && (
        <p className={`mt-4 text-base ${BODY}`}>
          You beat {name} <strong className={STRONG}>{times(versus.won)}</strong>, {name} beat you <strong className={STRONG}>{times(versus.lost)}</strong>
          {versus.tied > 0 && `, ${versus.tied} ${versus.tied === 1 ? 'tie' : 'ties'}`}.
        </p>
      )}

      {games.length > 0 ? (
        <table className="mt-4 w-full">
          <thead className={`text-xs ${MUTED}`}>
            <tr>
              <th scope="col" className="text-left font-medium">Game</th>
              {['Played', 'Average', 'Best'].map((label) => (
                <th key={label} scope="col" className="w-16 text-right font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {games.map(({ game, played, average, best }) => (
              <tr key={game} className="atlas-rule-t">
                <th scope="row" className={`py-2 text-left text-sm ${STRONG}`}>{gameInfo(game).name}</th>
                {[played, average ?? '\u2013', best ?? '\u2013'].map((cell, i) => (
                  <td key={i} className={`${NUMBER} ${BODY}`}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={`mt-4 text-sm ${BODY}`}>No games yet.</p>
      )}
      {games.some((g) => g.failed > 0) && <p className={`mt-2 text-xs ${MUTED}`}>Averages leave out failed puzzles.</p>}
    </>
  );
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
