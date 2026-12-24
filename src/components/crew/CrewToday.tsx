import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, ClipboardPaste, Pencil, Undo2 } from 'lucide-react';
import { gameInfo, isOwnGame, type CrewView, type DayView, type GameId, type GameView, type NightView, type Slot } from '../../engine/crew';
import { getUtcDayKey } from '../../engine/daily';
import { answerInstall, useInstallOffer } from '../../utils/install';
import { shareText } from '../../utils/share';
import { AtlasButton } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { listOf, type Note } from './useCrew';

const SLOT_LABELS: Record<Slot, string> = { word: 'Word game', map: 'Map game', wild: 'Wildcard this week' };
const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function NoteLine({ note }: { note: Note | null }) {
  return (
    <p role="status" className={`text-sm font-semibold ${note?.isGood ? 'text-[#2E5A3E] dark:text-[#6EC292]' : 'text-[#A03D2A] dark:text-[#E5836B]'} ${note ? 'mb-3' : ''}`}>
      {note?.text}
    </p>
  );
}

/** Members in the crew now. */
export const friendsOf = (crew: CrewView) => crew.members.filter((m) => !m.left);
export const nameOf = (crew: CrewView, uid: string, me: string) => (uid === me ? 'You' : crew.members.find((m) => m.uid === uid)?.name ?? 'Someone');

/** The edge of a wax seal: nearly round, as if pressed by hand. */
const WAX = `M${Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * 2 * Math.PI;
  const r = 15.7 + 1.1 * Math.sin(5 * a) + 0.7 * Math.cos(3 * a + 1);
  return `${(18 + r * Math.cos(a)).toFixed(1)} ${(18 + r * Math.sin(a)).toFixed(1)}`;
}).join('L')}Z`;

/** A friend has played, but their score stays closed. */
function Seal({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 text-[#B84A35] dark:text-[#B94D37]">
        <path d={WAX} fill="currentColor" />
        <circle cx="18" cy="18" r="11.5" fill="none" stroke="#FAF4E6" strokeOpacity="0.5" />
      </svg>
      <span className="relative font-display-soft text-sm font-bold text-[#FAF4E6]">{[...name][0]?.toUpperCase()}</span>
    </span>
  );
}

function SealedScores({ names, isFirst }: { names: string[]; isFirst: boolean }) {
  if (names.length === 0) return <p className={`mt-2 text-sm ${MUTED}`}>Nobody has played yet. Go first.</p>;
  return (
    <div className="mt-3 flex items-center gap-3">
      <div className="flex -space-x-1.5">
        {names.slice(0, 5).map((name, i) => (
          <Seal key={i} name={name} />
        ))}
      </div>
      <p className={`text-sm ${BODY}`}>
        <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{listOf(names)}</strong> {names.length === 1 ? 'has' : 'have'} played.
        {isFirst && ' Post yours to break the seal.'}
      </p>
    </div>
  );
}

function Scores({ crew, view, me }: { crew: CrewView; view: GameView; me: string }) {
  // Seals break only in front of the player, not each time the page opens.
  const wasSealed = useRef(!view.results).current;
  const isReduced = useReducedMotion();
  return (
    <ol className="mt-3">
      {view.results!.map((r, i) => {
        const name = nameOf(crew, r.uid, me);
        const line = (
          <span className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className={`w-4 font-mono-tabular text-sm ${MUTED}`}>{r.place}</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              {name}
              {r.grid && <ChevronDown aria-hidden="true" className={`ml-1 inline h-4 w-4 transition-transform group-open:rotate-180 ${MUTED}`} />}
            </span>
            {r.how === 'typed' && <span className={`text-xs ${MUTED}`}>typed</span>}
            <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">{r.text}</span>
            <span className={`w-10 text-right font-mono-tabular text-sm ${MUTED}`}>
              <span className="sr-only">earns </span>+{r.points}
            </span>
          </span>
        );
        return (
          <motion.li
            key={r.uid}
            initial={wasSealed && !isReduced ? { opacity: 0, scale: 0.96 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.28, delay: i * 0.08 }}
            className={`-mx-2 rounded-md px-2 py-1.5 text-base ${r.uid === me ? 'bg-[#FFF5D6] dark:bg-[#2E2514]' : ''}`}
          >
            {r.grid ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center rounded [&::-webkit-details-marker]:hidden" title="Show the grid">
                  {line}
                </summary>
                <p role="img" aria-label={`The grid ${name === 'You' ? 'you' : name} shared`} className="py-2 pl-7 text-sm leading-tight whitespace-pre-line">
                  {r.grid}
                </p>
              </details>
            ) : (
              <div className="flex">{line}</div>
            )}
          </motion.li>
        );
      })}
    </ol>
  );
}

interface GameRowProps {
  crew: CrewView;
  day: DayView;
  view: GameView;
  me: string;
  now: number;
  /** Number of the row, which is also its key. */
  number: number;
  isToday: boolean;
  isFirstSealed: boolean;
  isBusy: boolean;
  onPlayOwn: (game: GameId) => void;
  onUndo: (game: GameId) => void;
}

function GameRow({ crew, day, view, me, now, number, isToday, isFirstSealed, isBusy, onPlayOwn, onUndo }: GameRowProps) {
  const { game, slot, played, results, undoUntil } = view;
  const { name, url, about } = gameInfo(game);
  const hasPlayed = played.includes(me);
  // Meridian's own dailies change at midnight UTC, everybody else's at the player's own midnight.
  const opensAt = isOwnGame(game) && day.dayKey > getUtcDayKey(new Date(now)) ? Date.parse(day.dayKey) : null;
  const isOpen = isToday && !hasPlayed && !day.isClosed;
  const label = `Play ${name}`;
  return (
    <article className="px-4 py-4 atlas-rule-b last:border-b-0! sm:px-6 sm:py-5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className={`${HEADING} text-xl leading-tight`}>{name}</h2>
          <p className={`text-sm ${MUTED}`}>{!isOpen ? SLOT_LABELS[slot] : slot === 'wild' ? `Wildcard: ${about}` : about}</p>
        </div>
        {undoUntil !== undefined && undoUntil > now && (
          <AtlasButton variant="ghost" size="sm" disabled={isBusy} onClick={() => onUndo(game)} aria-label={`Undo ${name}`}>
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </AtlasButton>
        )}
        {isOpen && opensAt !== null && <span className={`text-sm ${MUTED}`}>Opens at {time(opensAt)}</span>}
        {isOpen && opensAt === null && isOwnGame(game) && (
          <AtlasButton variant="mustard" onClick={() => onPlayOwn(game)} aria-label={label} aria-keyshortcuts={String(number)}>
            Play
          </AtlasButton>
        )}
        {isOpen && !isOwnGame(game) && (
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${label}, opens in a new tab`} aria-keyshortcuts={String(number)} className="atlas-btn atlas-btn-mustard h-10 px-4 text-sm">
            Play
            <ArrowUpRight className="h-4 w-4" />
          </a>
        )}
        {!hasPlayed && day.isClosed && <span className={`text-sm ${MUTED}`}>Not played</span>}
      </div>
      {results?.length ? (
        <Scores crew={crew} view={view} me={me} />
      ) : day.isClosed ? (
        <p className={`mt-2 text-sm ${MUTED}`}>Nobody played this one.</p>
      ) : (
        <SealedScores names={played.map((uid) => nameOf(crew, uid, me))} isFirst={isFirstSealed} />
      )}
    </article>
  );
}

/** "Tuesday, Auction: Ada won" */
export function nightLine(crew: CrewView, { at, name, winners }: NightView, me: string): string {
  const names = winners.map((uid) => nameOf(crew, uid, me));
  return `${new Date(at).toLocaleDateString('en-GB', { weekday: 'long' })}, ${name}: ${names.length > 1 ? `${listOf(names)} tied` : `${names[0] ?? 'Someone'} won`}`;
}

interface CrewDayProps {
  crew: CrewView;
  day: DayView;
  isToday: boolean;
  me: string;
  isBusy: boolean;
  note: Note | null;
  onPlayOwn: (game: GameId) => void;
  onPaste: () => void;
  onType: () => void;
  onUndo: (game: GameId) => void;
  onChooseWildcard: () => void;
  onStartNight: () => void;
}

/** One day's three games, the paste button, and who is still missing. */
export function CrewDay({ crew, day, isToday, me, isBusy, note, onPlayOwn, onPaste, onType, onUndo, onChooseWildcard, onStartNight }: CrewDayProps) {
  const [now, setNow] = useState(Date.now);
  const [isNudged, setIsNudged] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  const left = day.games.filter((g) => !g.played.includes(me)).length;
  const waiting = friendsOf(crew).filter((m) => m.uid !== me && day.games.some((g) => !g.played.includes(m.uid)));
  const firstSealed = day.games.findIndex((g) => !g.results && g.played.length > 0);
  const canInstall = useInstallOffer();
  const { week, games: nextGames, pickerUid } = crew.next;
  const [night] = crew.week.nights;
  const nudge = async () => {
    const text = `${crew.name} is waiting on ${listOf(waiting.map((m) => m.name))}. ${isToday ? 'Today' : 'Still open'}: ${listOf(day.games.map((g) => gameInfo(g.game).name))}.\n${window.location.origin}/crew`;
    if ((await shareText(text)) === 'copied') {
      setIsNudged(true);
      window.setTimeout(() => setIsNudged(false), 2500);
    }
  };

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
      <section aria-label="Games" className="atlas-plate rounded-xl lg:col-span-7">
        {day.games.map((view, i) => (
          <GameRow
            key={`${day.dayKey} ${view.game}`}
            {...{ crew, day, view, me, now, isToday, isBusy, onPlayOwn, onUndo }}
            number={i + 1}
            isFirstSealed={i === firstSealed}
          />
        ))}
      </section>

      {/* On a phone its parts join the column above, so the buttons can stay in reach of the thumb. */}
      <div className="max-lg:contents lg:sticky lg:top-24 lg:col-span-5">
        {!day.isClosed && (
          <div className="max-lg:hidden">
            <h2 className={`${HEADING} text-2xl`}>{left === 0 ? 'You have played all three' : `${left} to play`}</h2>
            <p className={`mt-1 mb-4 text-base ${BODY}`}>
              {left === 0 ? 'Come back when the day closes to see who won it.' : 'Finish a game, tap its own Share or Copy button, then come back here and paste.'}
            </p>
          </div>
        )}
        <div className={left > 0 && !day.isClosed ? 'z-10 max-lg:sticky max-lg:bottom-0 max-lg:-mx-4 max-lg:bg-[#F2E9D5] max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.9rem,env(safe-area-inset-bottom))] max-lg:dark:bg-[#0E141B]' : ''}>
          <NoteLine note={note} />
          {!day.isClosed && (
            <div className="flex gap-2.5">
              <AtlasButton variant={left > 0 ? 'forest' : 'paper'} size="lg" disabled={isBusy} onClick={onPaste} aria-keyshortcuts="P" className="flex-1 text-base">
                <ClipboardPaste className="h-5 w-5" />
                {isBusy ? 'Saving…' : 'Paste my result'}
              </AtlasButton>
              {left > 0 && (
                <AtlasButton variant="paper" size="lg" disabled={isBusy} onClick={onType} className="px-4!">
                  <Pencil className="h-4 w-4" />
                  Type it
                </AtlasButton>
              )}
            </div>
          )}
        </div>
        <div className={`space-y-1.5 text-sm lg:mt-5 ${BODY}`}>
          {waiting.length > 0 && !day.isClosed && (
            <div className="flex items-center justify-between gap-3">
              <p>
                Waiting on <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{listOf(waiting.map((m) => m.name))}</strong>
              </p>
              <AtlasButton variant="paper" size="sm" onClick={() => void nudge()} className="shrink-0">
                {isNudged ? 'Copied' : 'Nudge'}
              </AtlasButton>
            </div>
          )}
          <p>
            {day.isClosed ? 'This day is closed. Its points are in the table.' : `Closes ${new Date(day.closesAt).toLocaleDateString(undefined, { weekday: 'long' })} at ${time(day.closesAt)}.`}
          </p>
          {isToday && (
            <div className="flex items-center justify-between gap-3">
              <p>
                From {formatDay(week)}: {listOf(nextGames.map((g) => gameInfo(g).name))}.
                {pickerUid !== me && ` ${nameOf(crew, pickerUid ?? '', me)} can change the wildcard.`}
              </p>
              {pickerUid === me && (
                <AtlasButton variant="mustard" size="sm" onClick={onChooseWildcard} className="shrink-0">
                  Choose the wildcard
                </AtlasButton>
              )}
            </div>
          )}
        </div>
        {isToday && (
          <section className="flex items-center justify-between gap-4 pt-4 atlas-rule-t lg:mt-5">
            <div>
              <h2 className={`${HEADING} text-lg`}>Game night</h2>
              <p className={`text-sm ${BODY}`}>
                {night ? `${nightLine(crew, night, me)}. The next one is just for fun.` : 'Play a match together. The first one of the week counts double.'}
              </p>
            </div>
            <AtlasButton variant="paper" onClick={onStartNight} className="shrink-0">
              Start one
            </AtlasButton>
          </section>
        )}
        {canInstall && (
          <section className="rounded-lg border-[1.5px] border-[#CBBBA0] p-4 lg:mt-5 dark:border-[#263240]">
            <h2 className={`${HEADING} text-lg`}>Share straight from a game</h2>
            <p className={`mt-1 text-sm ${BODY}`}>Install Meridian, and it appears in the Share menu of every game. No copying, no pasting.</p>
            <div className="mt-3 flex gap-2.5">
              <AtlasButton variant="forest" size="sm" onClick={() => void answerInstall(true)}>
                Install
              </AtlasButton>
              <AtlasButton variant="ghost" size="sm" onClick={() => void answerInstall(false)}>
                No thanks
              </AtlasButton>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
