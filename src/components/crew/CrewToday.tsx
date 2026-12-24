import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Check, Play, Stamp, Undo2 } from 'lucide-react';
import { gameInfo, isOwnGame, typedResult, type CrewView, type DayView, type GameId, type GameView } from '../../engine/crew';
import { getUtcDayKey } from '../../engine/daily';
import { STAMPS, type StampKind } from '../../types/multiplayer';
import { AtlasButton, FIELD } from '../AtlasControls';
import { Logo } from '../DailyGames';
import { BODY, HEADING, MUTED } from '../DailyView';
import { StampKeys } from '../StampKeys';
import { colorOf, friendsOf, nameOf, STRONG, Token } from './CrewParts';
import { listOf } from './useCrew';

const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** What friends pressed on a result: every word once, with a dot in the colour of each of them. */
function Stamps({ crew, me, stamps }: { crew: CrewView; me: string; stamps: Record<string, StampKind> }) {
  const isStill = useReducedMotion();
  return (
    <div className="flex w-0 min-w-full flex-wrap gap-1.5 px-2 pb-2 empty:hidden">
      <AnimatePresence initial={false}>
        {(Object.keys(STAMPS) as StampKind[]).map((kind, i) => {
          const from = Object.keys(stamps).filter((uid) => stamps[uid] === kind);
          return from.length === 0 ? null : (
            <motion.span
              key={kind}
              role="img"
              aria-label={`${STAMPS[kind]}, from ${listOf(from.map((uid) => nameOf(crew, uid, me)))}`}
              initial={isStill ? false : { opacity: 0, scale: 2, rotate: -20 }}
              animate={{ opacity: 1, scale: 1, rotate: i % 2 ? 3 : -4 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: 'spring', stiffness: 460, damping: 22 }}
              className="atlas-stamp inline-flex items-center gap-1 px-1.5 py-0.5 text-xs leading-none tracking-normal! text-[#A03D2A] dark:text-[#E5836B]"
            >
              {STAMPS[kind]}
              {from.length > 3 && `×${from.length}`}
              {from.length <= 3 && from.map((uid) => (
                <span key={uid} style={{ backgroundColor: colorOf(crew, uid) }} className="h-2 w-2 rounded-full border border-[#1F2922]/40 dark:border-white/30" />
              ))}
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

interface ResultCardProps {
  crew: CrewView;
  me: string;
  result: GameView['results'][number];
  isBest: boolean;
  onFriend: (uid: string) => void;
  /** Whether the five stamps are out for this card. */
  isStamping: boolean;
  onStamping: (opener: HTMLElement) => void;
}

/** One friend's result: a card in their colour, with the grid they shared. */
function ResultCard({ crew, me, result, isBest, onFriend, isStamping, onStamping }: ResultCardProps) {
  const { uid, text, grid, how, points, stamps } = result;
  const isStill = useReducedMotion();
  const name = nameOf(crew, uid, me);
  const color = colorOf(crew, uid);
  return (
    <motion.li
      layout={isStill ? false : 'position'}
      initial={isStill ? false : { opacity: 0, scale: 1.35, rotate: -7 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 13%, var(--atlas-paper))`, borderColor: `color-mix(in srgb, ${color} 55%, var(--atlas-paper))` }}
      className={`relative max-w-full rounded-lg border-[1.5px] ${Object.keys(stamps).length > 0 ? 'min-w-[8.5rem]' : 'min-w-[5.75rem]'}`}
    >
      <button type="button" onClick={() => onFriend(uid)} className="flex w-full flex-col rounded-lg px-2 pt-1.5 pb-2 text-left">
        <span className="flex w-full items-center gap-1.5">
          <Token crew={crew} uid={uid} className="h-6 w-6 text-[0.6875rem]" />
          <span className={`max-w-[6.5rem] min-w-0 flex-1 truncate text-xs ${STRONG}`}>{name}</span>
          <span
            title={isBest ? 'Best score' : undefined}
            className={`ml-auto rounded px-1 font-mono-tabular text-xs font-semibold ${isBest ? 'bg-[#E2B857] text-[#161F29] dark:bg-[#D9A744]' : 'text-[#434B3E] dark:text-[#B8B09E]'}`}
          >
            +{points}
          </span>
        </span>
        <span className={`mt-1 block font-mono-tabular text-lg leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2] ${uid === me ? '' : 'pr-8'}`}>
          {text}
          {how === 'typed' && <span className="ml-1.5 font-sans text-xs font-medium text-[#434B3E] dark:text-[#B8B09E]">typed</span>}
        </span>
        {grid && (
          <span role="img" aria-label={`The grid ${name === 'You' ? 'you' : name} shared`} className="mt-1 block w-full overflow-hidden text-[0.6875rem] leading-[1.2] whitespace-pre">
            {grid}
          </span>
        )}
      </button>
      {uid !== me && (
        <button
          type="button"
          onClick={(e) => onStamping(e.currentTarget)}
          aria-expanded={isStamping}
          aria-label={`Stamp ${name}\u2019s result`}
          title="Stamp it"
          className="absolute top-8 right-1 flex h-7 w-7 items-center justify-center rounded-md text-[#434B3E] transition-colors hover:text-[#A03D2A] aria-expanded:bg-[#1F2922] aria-expanded:text-[#FCF8EE] dark:text-[#B8B09E] dark:hover:text-[#E5836B] dark:aria-expanded:bg-[#EAE3D2] dark:aria-expanded:text-[#161F29]"
        >
          <Stamp className="h-4 w-4" />
        </button>
      )}
      <Stamps {...{ crew, me, stamps }} />
    </motion.li>
  );
}

/** For a score without a text to paste. */
function ScoreField({ game, isBusy, onSave }: { game: GameId; isBusy: boolean; onSave: (score: string) => void }) {
  const { name, ask, canFail, isTime } = gameInfo(game);
  const [score, setScore] = useState('');
  const [hasError, setHasError] = useState(false);
  const hint = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typedResult(game, score)) onSave(score);
    else setHasError(true);
  };
  return (
    <form onSubmit={submit} className="group/score min-w-0 flex-1">
      <div className="flex gap-2">
        <input
          value={score}
          onChange={(e) => {
            setScore(e.target.value);
            setHasError(false);
          }}
          required
          maxLength={12}
          autoComplete="off"
          inputMode={canFail || isTime ? 'text' : 'decimal'}
          placeholder="Type a score"
          aria-label={`Your ${name} score`}
          aria-describedby={hint}
          aria-invalid={hasError}
          className={`h-10 min-w-0 flex-1 placeholder:font-medium placeholder:text-[#66614F] dark:placeholder:text-[#8A96A3] ${FIELD}`}
        />
        {score.trim() && (
          <AtlasButton type="submit" variant="forest" disabled={isBusy} aria-label={`Save your ${name} score`} className="w-10 px-0!">
            <Check className="h-4 w-4" />
          </AtlasButton>
        )}
      </div>
      <p
        id={hint}
        role={hasError ? 'alert' : undefined}
        className={`mt-1 text-xs ${hasError ? 'font-semibold text-[#A03D2A] dark:text-[#E5836B]' : `sr-only group-focus-within/score:not-sr-only ${BODY}`}`}
      >
        {hasError ? `That is not a ${name} score. ${ask}.` : ask}
      </p>
    </form>
  );
}

interface CrewDayProps {
  crew: CrewView;
  day: DayView;
  title: string;
  isToday: boolean;
  me: string;
  isBusy: boolean;
  onPlayOwn: (game: GameId) => void;
  onType: (game: GameId, score: string) => void;
  onUndo: (game: GameId) => void;
  onFriend: (uid: string) => void;
  onStamp: (game: GameId, uid: string, stamp: StampKind | null) => void;
}

function GameRow({ crew, day, isToday, me, isBusy, onPlayOwn, onType, onUndo, onFriend, onStamp, view, now, number }: Omit<CrewDayProps, 'title'> & { view: GameView; now: number; number: number }) {
  const { game, slot, played, results, undoUntil } = view;
  const { name, url, about } = gameInfo(game);
  const [stamping, setStamping] = useState<string | null>(null);
  const opener = useRef<HTMLElement>(null); // gets the focus back when the stamps go away
  const target = results.find((r) => r.uid === stamping);
  const isOwn = isOwnGame(game);
  const isOpen = !played.includes(me) && !day.isClosed;
  // Meridian's own dailies change at midnight UTC, everybody else's at the player's own midnight.
  const opensAt = isOwn && day.dayKey > getUtcDayKey(new Date(now)) ? Date.parse(day.dayKey) : null;
  const missing = friendsOf(crew).filter((m) => m.uid !== me && !played.includes(m.uid));
  const play = { 'aria-label': `Play ${name}`, 'aria-keyshortcuts': String(number) };
  return (
    <article className="px-4 py-4 atlas-rule-b last:border-b-0! sm:px-5">
      <div className="flex items-center gap-3">
        <Logo game={game} />
        <div className="min-w-0 flex-1">
          <h3 className={`${HEADING} text-lg leading-tight`}>{name}</h3>
          {slot === 'wild' && isToday && <p className={`text-sm leading-snug ${MUTED}`}>{about}</p>}
        </div>
        {missing.length > 0 && (
          <div className="shrink-0">
            <span className="sr-only">Not played yet: {missing.map((m) => m.name).join(', ')}</span>
            <span className="flex -space-x-2">
              {missing.slice(0, 4).map((m) => (
                <span key={m.uid} title={`${m.name} has not played`}>
                  <Token crew={crew} uid={m.uid} isEmpty className="h-7 w-7 text-xs" />
                </span>
              ))}
            </span>
          </div>
        )}
        {undoUntil !== undefined && undoUntil > now && (
          <AtlasButton variant="ghost" size="sm" disabled={isBusy} onClick={() => onUndo(game)} aria-label={`Undo ${name}`}>
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </AtlasButton>
        )}
      </div>

      {isOpen && (
        <div className="mt-3 flex items-start gap-2.5">
          {isToday && opensAt !== null && <span className={`py-2 text-sm ${MUTED}`}>Opens at {time(opensAt)}</span>}
          {isToday && opensAt === null && isOwn && (
            <AtlasButton variant="mustard" onClick={() => onPlayOwn(game)} className="min-w-28" {...play}>
              <Play className="h-4 w-4" />
              Play
            </AtlasButton>
          )}
          {isToday && !isOwn && (
            <a href={url} target="_blank" rel="noopener noreferrer" {...play} aria-label={`Play ${name}, opens in a new tab`} className="atlas-btn atlas-btn-mustard h-10 min-w-28 px-4 text-sm">
              Play
              <ArrowUpRight className="h-4 w-4" />
            </a>
          )}
          {!isOwn && <ScoreField game={game} isBusy={isBusy} onSave={(score) => onType(game, score)} />}
        </div>
      )}

      <ul className={`flex flex-wrap gap-2 ${results.length > 0 ? 'mt-3' : ''}`}>
        {/* Only what comes in while the page is open is stamped on. */}
        <AnimatePresence initial={false}>
          {results.map((result) => (
            <ResultCard key={result.uid} {...{ crew, me, result, onFriend }} isBest={results.length > 1 && result.place === 1} isStamping={result === target} onStamping={(button) => {
                opener.current = button;
                setStamping(result === target ? null : result.uid);
              }} />
          ))}
        </AnimatePresence>
      </ul>
      {target && (
        <div className="mt-3">
          <StampKeys
            label={`Stamps for ${nameOf(crew, target.uid, me)}`}
            chosen={target.stamps[me] ?? null}
            onStamp={(stamp) => {
              setStamping(null);
              opener.current?.focus();
              onStamp(game, target.uid, target.stamps[me] === stamp ? null : stamp);
            }}
          />
        </div>
      )}
    </article>
  );
}

/** One day's three games with everybody's scores. */
export function CrewDay({ title, ...rest }: CrewDayProps) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  const { day, isToday } = rest;
  return (
    <section aria-label={title} className="atlas-plate rounded-xl">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-5">
        <h2 className={`${HEADING} text-xl`}>{title}</h2>
        {!day.isClosed && (
          <span className={`text-sm ${MUTED}`}>
            open until {isToday ? `${new Date(day.closesAt).toLocaleDateString(undefined, { weekday: 'long' })} ` : ''}{time(day.closesAt)}
          </span>
        )}
      </div>
      {day.games.map((view, i) => (
        <GameRow key={view.game} {...rest} {...{ view, now }} number={i + 1} />
      ))}
    </section>
  );
}
