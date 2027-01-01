import { useEffect, useRef, useState, type RefObject } from 'react';
import { ArrowUp, ArrowUpRight, Check, Dices, Flag, Pencil, Timer, UserRound, X } from 'lucide-react';
import { calledIt, CALLS_CLOSE_MS, isRoundOpen, nextGames, SPIN_MS, type Round, type Spin } from '../../engine/hangout';
import { listedGame, TIERS, type ListedId } from '../../engine/tierList';
import { audio } from '../../utils/sound';
import { AtlasButton } from '../AtlasControls';
import { listOf } from '../crew/useCrew';
import { BODY, HEADING, MUTED } from '../DailyView';
import { Logo } from '../GameLogo';
import { ResultForm } from './Board';
import { nameIn, Seal, useServerTime, type OnOpen, type RoomProps } from './parts';
import { Wheel } from './Wheel';

const WHEEL_SIZE = 10;
/** An old spin or round is no news to somebody who comes in later. */
const FRESH_MS = 30 * 60_000;
const orderOf = (view: RoomProps['view']) => TIERS.flatMap((tier) => view.shared.tiers[tier]);
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** The one thing the whole call looks at: a round, the wheel, or what to play next. */
export function Stage({ onOpen, stage, ...room }: RoomProps & { onOpen: OnOpen; stage: RefObject<HTMLElement | null> }) {
  const { view, offset } = room;
  const [closed, setClosed] = useState<string[]>([]);
  const now = Date.now() + offset;
  const { round, spin } = view;
  const isOpen = isRoundOpen(round, now);
  const isRoundNews = round !== null && now - round.startsAt < FRESH_MS && (!spin || spin.at < round.startsAt);
  const showRound = round !== null && !closed.includes(round.id) && (isOpen || isRoundNews);
  const showSpin = !showRound && spin !== null && !closed.includes(spin.id) && now - spin.at < FRESH_MS;
  const close = (id: string) => setClosed([...closed, id]);
  return (
    <section ref={stage} aria-label="Play together" className="scroll-mt-20 atlas-slab rounded-2xl px-4 pt-4 pb-5 sm:px-6 sm:pt-5">
      {showRound ? <RoundPanel key={round.id} round={round} onClose={() => close(round.id)} onOpen={onOpen} {...room} />
        : showSpin ? <SpinPanel key={spin.id} spin={spin} onClose={() => close(spin.id)} {...room} />
        : <Next {...room} />}
    </section>
  );
}

/** For everybody who is further down the page when a friend starts something. Whoever started it is taken there. */
export function StageCall({ stage, view, me, offset }: RoomProps & { stage: RefObject<HTMLElement | null> }) {
  const [isInView, setIsInView] = useState(true);
  useEffect(() => {
    if (!stage.current) return;
    const watch = new IntersectionObserver(([entry]) => setIsInView(entry.isIntersecting), { rootMargin: '-100px 0px -140px' });
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, [stage]);
  const isOpen = isRoundOpen(view.round, Date.now() + offset);
  const now = useServerTime(offset, !isInView);
  const { round, spin } = view;
  const isSpin = spin !== null && now < spin.at + SPIN_MS + 8000 && (!round || spin.at > round.startsAt);
  const go = () => stage.current?.scrollIntoView({ block: 'start' });

  const latest = isOpen ? round : isSpin ? spin : null;
  const seen = useRef(latest?.id);
  useEffect(() => {
    if (!latest || seen.current === latest.id) return;
    seen.current = latest.id;
    if (latest.by === me) stage.current?.scrollIntoView({ block: 'start' });
  }, [latest, me, stage]);

  if (isInView || !latest) return null;
  const toGo = round ? Math.ceil((round.startsAt - now) / 1000) : 0;
  const text = !round || !isOpen ? `${nameIn(view, spin!.by, me)} spun the wheel` : toGo > 0 ? `${listedGame(round.game).name} starts in ${toGo}` : `Playing ${listedGame(round.game).name}`;
  return (
    <AtlasButton variant="mustard" size="lg" onClick={go} className="pointer-events-auto text-base">
      {text}
      <ArrowUp className="h-5 w-5" />
    </AtlasButton>
  );
}

function Next(room: RoomProps) {
  const { view, day, friends, act } = room;
  const here = friends.filter((f) => f.isHere);
  const ids = (here.length > 0 ? here : friends).map((f) => f.id);
  const ideas = nextGames(orderOf(view), day, ids, 3);
  return (
    <>
      <h2 className={`${HEADING} text-2xl`}>What are we playing?</h2>
      <p className={`mt-1 text-base ${BODY}`}>Start one together: everybody gets the same countdown.</p>
      <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {ideas.map((game) => {
          const wants = day.wants[game]?.length ?? 0;
          const left = ids.filter((id) => !day.played[game]?.[id]).length;
          return (
            <li key={game}>
              <button type="button" onClick={() => void act('round', { game })} className="atlas-tile group flex h-full w-full items-center gap-3 rounded-xl bg-[#FFF5D6] p-3 text-left sm:flex-col sm:items-start dark:bg-[#2E2514]">
                <Logo game={game} />
                <span className="min-w-0">
                  <span className={`${HEADING} block text-lg leading-tight`}><span className="sr-only">Start </span>{listedGame(game).name}</span>
                  <span className={`mt-0.5 block text-sm ${BODY}`}>{wants > 0 ? `${wants} want${wants === 1 ? 's' : ''} to play it` : left === ids.length ? 'Nobody has played it' : `${left} still to play`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Spinners {...room} />
    </>
  );
}

function Spinners({ view, day, friends, act }: RoomProps) {
  const here = friends.filter((f) => f.isHere);
  const people = here.length > 1 ? here : friends;
  const games = nextGames(orderOf(view), day, people.map((f) => f.id), WHEEL_SIZE);
  return (
    <div className="mt-5 flex flex-wrap gap-2.5">
      <AtlasButton variant="mustard" disabled={games.length < 2} onClick={() => void act('spin', { kind: 'game', options: games })} aria-keyshortcuts="W">
        <Dices className="h-4 w-4" />
        Spin for a game
      </AtlasButton>
      <AtlasButton variant="paper" disabled={people.length < 2} onClick={() => void act('spin', { kind: 'friend', options: people.map((f) => f.id) })}>
        <UserRound className="h-4 w-4" />
        Spin for a friend
      </AtlasButton>
    </div>
  );
}

const CloseButton = ({ onClose, label }: { onClose: () => void; label: string }) => (
  <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label={label} className="-mr-2 h-9 w-9 shrink-0 px-0!">
    <X className="h-4 w-4" />
  </AtlasButton>
);

function SpinPanel({ spin, onClose, ...room }: RoomProps & { spin: Spin; onClose: () => void }) {
  const { view, me, offset, act } = room;
  const [isDone, setIsDone] = useState(() => Date.now() + offset > spin.at + SPIN_MS);
  const wasDone = useRef(isDone);
  const winner = spin.options[spin.pick];
  const name = spin.kind === 'game' ? listedGame(winner as ListedId).name : nameIn(view, winner, me);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h2 className={`${HEADING} text-2xl`}>{nameIn(view, spin.by, me)} spun the wheel</h2>
        <CloseButton onClose={onClose} label="Put the wheel away" />
      </div>
      <div className="mt-3 grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
        <Wheel spin={spin} view={view} offset={offset} onStop={() => {
          setIsDone(true);
          if (!wasDone.current) audio.playTierReveal(450);
          wasDone.current = true;
        }} />
        <div role="status" className="min-h-28 text-center sm:text-left">
          {isDone && (
            <>
              <p className={`text-base ${BODY}`}>{spin.kind === 'game' ? 'We are playing' : 'It is up to'}</p>
              <p className={`${HEADING} text-4xl leading-tight [overflow-wrap:anywhere]`}>{name}</p>
              {spin.kind === 'game' && (
                <AtlasButton variant="forest" size="lg" className="mt-4" onClick={() => void act('round', { game: winner })} aria-keyshortcuts="Enter">
                  <Timer className="h-5 w-5" />
                  Start together
                </AtlasButton>
              )}
            </>
          )}
        </div>
      </div>
      {isDone && <Spinners {...room} />}
    </>
  );
}

function RoundPanel({ round, onClose, onOpen, ...room }: RoomProps & { round: Round; onClose: () => void; onOpen: OnOpen }) {
  const { view, me, friends, act, offset, day } = room;
  const isOpen = isRoundOpen(round, Date.now() + offset);
  const now = useServerTime(offset, isOpen);
  const { name, url } = listedGame(round.game);
  const toGo = Math.ceil((round.startsAt - now) / 1000);
  const order = Object.entries(round.done).sort((a, b) => a[1] - b[1]);
  const isDone = Boolean(round.done[me]);
  const canCall = isOpen && order.length === 0 && now < round.startsAt + CALLS_CLOSE_MS && friends.length > 1;
  const right = round.over ? calledIt(round) : [];
  const mark = day.played[round.game]?.[me];
  const [isTyping, setIsTyping] = useState(false);

  // Once a second before the start, then the start itself, then the finish.
  const heard = useRef<number | null>(null);
  useEffect(() => {
    if (!isOpen || toGo === heard.current) return;
    if (toGo > 0) audio.playCountTick(1 - toGo / 6);
    else if (heard.current !== null && heard.current > 0) audio.playTurnChime(true);
    heard.current = Math.max(0, toGo);
  }, [isOpen, toGo]);
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (wasOpen.current && round.over && order.length > 1) audio.playVictory();
    wasOpen.current = isOpen;
  }, [isOpen, round.over, order.length]);

  return (
    <>
      <div className="flex items-center gap-3.5">
        <Logo game={round.game} className="h-14 w-14" />
        <div className="min-w-0 flex-1">
          <h2 className={`${HEADING} text-2xl leading-tight sm:text-3xl`}>{name}</h2>
          <p className={`text-sm ${MUTED}`}>{round.over ? 'Round over' : `Started by ${nameIn(view, round.by, me)}`}</p>
        </div>
        {isOpen ? (
          <p role="timer" aria-label={toGo > 0 ? `Starts in ${toGo}` : 'Time played'} className={`font-display font-bold tabular-nums ${toGo > 0 ? 'text-6xl text-[#B84A35] dark:text-[#E5836B]' : 'text-3xl text-[#1F2922] dark:text-[#EAE3D2]'}`}>
            {toGo > 0 ? toGo : clock(now - round.startsAt)}
          </p>
        ) : <CloseButton onClose={onClose} label="Put the round away" />}
      </div>

      {isOpen && (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => onOpen(round.game)} className={`atlas-btn h-12 px-6 text-base max-sm:flex-1 ${isDone ? 'atlas-btn-paper' : 'atlas-btn-forest'}`}>
            {toGo > 0 ? 'Get it ready' : `Play ${name}`}
            <ArrowUpRight className="h-5 w-5" />
            <span className="sr-only">, opens in a new tab</span>
          </a>
          {!isDone && (
            <AtlasButton variant="mustard" size="lg" disabled={toGo > 0} onClick={() => void act('done', { round: round.id })} aria-keyshortcuts="Enter" className="text-base max-sm:flex-1">
              <Flag className="h-5 w-5" />
              I’m done
            </AtlasButton>
          )}
          <AtlasButton variant="ghost" size="lg" onClick={() => void act('end', { round: round.id })}>End the round</AtlasButton>
        </div>
      )}

      {canCall && (
        <div className="mt-5">
          <h3 className="text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">Who will be done first?</h3>
          <div role="group" aria-label="Who will be done first?" className="mt-2 flex flex-wrap gap-2">
            {friends.map((friend) => {
              const isMine = round.calls[me] === friend.id;
              return (
                <button key={friend.id} type="button" aria-pressed={isMine} onClick={() => {
                  audio.playPick(friend.color);
                  void act('call', { friend: friend.id, round: round.id });
                }} className={`inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] pr-4 pl-1.5 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2] ${isMine ? 'border-[#1F2922] bg-[#F3DFA9] dark:border-[#D9A744] dark:bg-[#4A3A1A]' : 'border-[#BFA988] bg-[#FCF8EE] dark:border-[#39485A] dark:bg-[#0E141B]'}`}>
                  <Seal friend={friend} />
                  {friend.id === me ? 'Me' : friend.name}
                </button>
              );
            })}
          </div>
          <p className={`mt-2 text-sm ${BODY}`}>A right call is worth a point.</p>
        </div>
      )}

      {order.length > 0 && (
        <ol className="mt-4 grid gap-1">
          {order.map(([id, at], i) => {
            const friend = friends.find((f) => f.id === id);
            const text = day.played[round.game]?.[id]?.text;
            return friend && (
              <li key={id} className="flex items-center gap-3 py-1.5 atlas-rule-b">
                <span className={`${HEADING} w-6 text-center text-xl`}>{i + 1}</span>
                <Seal friend={friend} />
                <span className="flex-1 truncate text-base font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{nameIn(view, id, me)}</span>
                {text && <span className="font-mono-tabular text-sm font-bold text-[#2E5A3E] dark:text-[#6EC292]">{text}</span>}
                <span className={`font-mono-tabular text-sm ${BODY}`}>{clock(at - round.startsAt)}</span>
              </li>
            );
          })}
        </ol>
      )}
      {isOpen && order.length > 0 && (
        <p role="status" className={`mt-3 text-sm ${BODY}`}>
          {isDone ? `Waiting for ${listOf(friends.filter((f) => f.isHere && !round.done[f.id]).map((f) => f.name)) || 'nobody'}.` : `${nameIn(view, order[0][0], me)} ${order[0][0] === me ? 'are' : 'is'} done.`}
        </p>
      )}
      {right.length > 0 && <p role="status" className="mt-3 text-base font-semibold text-[#2E5A3E] dark:text-[#6EC292]">{listOf(right.map((id) => nameIn(view, id, me)))} called it. One point each.</p>}
      {round.over && order.length === 0 && <p className={`mt-4 text-base ${BODY}`}>Nobody finished this one.</p>}

      {isDone && !mark?.text && (
        isTyping ? <ResultForm game={round.game} act={act} onDone={() => setIsTyping(false)} /> : (
          <AtlasButton variant="paper" className="mt-4" onClick={() => setIsTyping(true)}>
            <Pencil className="h-4 w-4" />
            Add my result
          </AtlasButton>
        )
      )}
      {isDone && mark?.text && <p className={`mt-3 flex items-center gap-1.5 text-sm ${BODY}`}><Check className="h-4 w-4" />Your result: {mark.text}</p>}
      {round.over && <Spinners {...room} />}
    </>
  );
}
