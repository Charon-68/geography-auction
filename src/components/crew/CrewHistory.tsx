import { Anchor, Crown, TrendingUp, type LucideIcon } from 'lucide-react';
import { gameInfo, type CrewView } from '../../engine/crew';
import type { CrewHistory, FriendStats } from '../../engine/crewHistory';
import { AtlasButton } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { CrewDialog } from './CrewDialogs';
import { nameOf } from './CrewToday';
import { listOf } from './useCrew';

const STRONG = 'font-semibold text-[#1F2922] dark:text-[#EAE3D2]';
const NUMBER = 'py-2 text-right font-mono-tabular text-sm';
/** How full a day is, from none to all three games. */
const DAY_FILL = ['', 'bg-[#2E5A3E]/35 dark:bg-[#52A875]/35', 'bg-[#2E5A3E]/65 dark:bg-[#52A875]/65', 'bg-[#2E5A3E] dark:bg-[#52A875]'];
const lastDayOf = (monday: string) => formatDay(new Date(Date.parse(monday) + 6 * 86_400_000).toISOString());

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

function Title({ icon: Icon, name, winners, why }: { icon: LucideIcon; name: string; winners: string[]; why: string }) {
  return (
    <li className="flex items-center gap-3 py-2 atlas-rule-b last:border-b-0!">
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#8B5A2B] dark:text-[#E5B85B]" />
      <span className="min-w-0 flex-1">
        <span className={`block ${STRONG}`}>{winners.length > 0 ? listOf(winners) : 'Nobody'}</span>
        <span className={`text-sm ${BODY}`}>{name}: {why}</span>
      </span>
    </li>
  );
}

/** Last week's titles, who has won what, and the finished seasons. */
export function Records({ crew, me, history, onRetry, onFriend }: HistoryProps & { crew: CrewView; me: string; onFriend: (uid: string) => void }) {
  if (history === null || typeof history === 'string') return <Missing {...{ history, onRetry }} />;
  const { titles, records, seasons } = history;
  const names = (uids: string[]) => uids.map((uid) => nameOf(crew, uid, me));
  return (
    <>
      {titles ? (
        <>
          <h3 className={`mt-5 ${HEADING} text-lg`}>Titles of the week of {formatDay(titles.monday)}</h3>
          <ul className="mt-1">
            <Title icon={Crown} name="Crown" winners={names(titles.crown)} why={titles.crown.length > 0 ? `most points, ${titles.points}` : 'most points'} />
            <Title icon={Anchor} name="Every Port" winners={names(titles.everyPort)} why="played all 21 games" />
            <Title icon={TrendingUp} name="Climber" winners={names(titles.climber)} why={titles.climb > 0 ? `${titles.climb} points above their own average` : 'furthest above their own average'} />
          </ul>
        </>
      ) : (
        <p className={`mt-5 text-sm ${BODY}`}>The first titles are given out when this week closes.</p>
      )}

      <h3 className={`mt-6 ${HEADING} text-lg`}>Won so far</h3>
      <table className="mt-2 w-full">
        <thead className={`text-xs ${MUTED}`}>
          <tr>
            <th scope="col" className="text-left font-medium">Friend</th>
            {['Seasons', 'Weeks', 'Nights'].map((label) => (
              <th key={label} scope="col" className="w-16 text-right font-medium sm:w-20">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.uid} className={`atlas-rule-t ${r.uid === me ? 'bg-[#FFF5D6] dark:bg-[#2E2514]' : ''}`}>
              <FriendCell name={nameOf(crew, r.uid, me)} onOpen={() => onFriend(r.uid)} />
              {[r.seasons, r.weeks, r.nights].map((n, i) => (
                <td key={i} className={`${NUMBER} pr-1 ${n > 0 ? STRONG : MUTED}`}>{n}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {seasons.map((season) => (
        <div key={season.number} className="mt-6">
          <h3 className={`${HEADING} text-lg`}>Season {season.number}</h3>
          <p className={`text-sm ${MUTED}`}>{formatDay(season.weeks[0])} to {lastDayOf(season.weeks.at(-1)!)}</p>
          <ol className="mt-1">
            {season.rows.map((row) => (
              <li key={row.uid} className="flex items-baseline gap-3 py-1.5 text-base">
                <span className={`w-4 font-mono-tabular text-sm ${MUTED}`}>{row.place}</span>
                <span className={`min-w-0 flex-1 truncate ${STRONG}`}>{nameOf(crew, row.uid, me)}</span>
                <span className={`pr-1 font-mono-tabular text-sm ${BODY}`}>{row.points}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </>
  );
}

/** A name in a table that opens how that friend plays. */
export function FriendCell({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <th scope="row" className="max-w-0 text-left">
      <button type="button" onClick={onOpen} title={`How ${name === 'You' ? 'you play' : `${name} plays`}`} className={`block w-full truncate py-2.5 pl-1 text-left underline decoration-[#BFA988] decoration-dotted underline-offset-4 hover:decoration-solid dark:decoration-[#5B6B7C] ${STRONG}`}>
        {name}
      </button>
    </th>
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
        <p className={`mt-4 text-sm ${BODY}`}>Nothing to show yet. Sealed results join in when the seal is broken.</p>
      )}
      {games.some((g) => g.failed > 0) && <p className={`mt-2 text-xs ${MUTED}`}>Averages leave out failed puzzles.</p>}
    </>
  );
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
