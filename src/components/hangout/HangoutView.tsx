import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ClipboardPaste, Copy, LogOut, Settings, Share2, Smartphone, UserMinus, UserPlus, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { readShares } from '../../engine/crew';
import { dayIn, MAX_FRIEND_NAME, MAX_ROOM_NAME, readPaste, REACTIONS, type HangoutPeek } from '../../engine/hangout';
import { listedGame, type ListedId } from '../../engine/tierList';
import { findSeat, forgetSeat, loadSeats, seatLink, type Seat } from '../../utils/hangoutSave';
import { loadSettings, storeSettings } from '../../utils/settings';
import { copyText, shareText } from '../../utils/share';
import { useAwake } from '../../hooks/useAwake';
import { AtlasButton } from '../AtlasControls';
import { CrewDialog, Field, PasteDialog } from '../crew/CrewDialogs';
import { listOf } from '../crew/useCrew';
import { BODY, HEADING, MUTED } from '../DailyView';
import { PieceArt } from '../Tabletop';
import { Board } from './Board';
import { Seal, useToday, type RoomProps } from './parts';
import { BingoCard, Table, Taste } from './Side';
import { Stage, StageCall } from './Stage';
import { enterHangout, peekHangout, useHangout } from './useHangout';

const BAD = 'text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]';

interface HangoutViewProps {
  /** The room in the address, or null for the page before it. */
  code: string | null;
  onGo: (code: string | null) => void;
  isDark: boolean;
}

/** Friends on a call, and everything they have played today. */
export function HangoutView({ code, onGo, isDark }: HangoutViewProps) {
  /** Goes up when a seat was taken or lost, so that the browser's list is read again. */
  const [turn, setTurn] = useState(0);
  const [farewell, setFarewell] = useState('');
  const seat = useMemo(() => (code ? findSeat(code) : undefined), [code, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const enter = (next: string) => {
    setFarewell('');
    setTurn(turn + 1);
    onGo(next);
  };
  if (!code) return <Start key={turn} isDark={isDark} farewell={farewell} onEnter={enter} />;
  if (!seat) return <Join key={code} code={code} farewell={farewell} onEnter={enter} onBack={() => onGo(null)} />;
  return (
    <Room key={code} seat={seat} onGone={(reason) => {
      setFarewell(reason);
      setTurn((n) => n + 1);
      if (!reason) onGo(null);
    }} />
  );
}

/** The name this browser used last. */
const lastName = () => loadSettings().onlineName.slice(0, MAX_FRIEND_NAME);

function useEnter(onEnter: (code: string) => void) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async (path: string, body: { name?: string; playerName: string }) => {
    setIsBusy(true);
    storeSettings({ onlineName: body.playerName.trim() });
    const answer = await enterHangout(path, body);
    setIsBusy(false);
    if ('code' in answer) onEnter(answer.code);
    else setError(answer.error);
  };
  return { isBusy, error, setError, go };
}

function Start({ isDark, farewell, onEnter }: { isDark: boolean; farewell: string; onEnter: (code: string) => void }) {
  const isStill = useReducedMotion() ?? false;
  const seats = loadSeats();
  const [playerName, setPlayerName] = useState(lastName);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { isBusy, error, go } = useEnter(onEnter);
  return (
    <section className="mx-auto max-w-[980px] px-4 py-5 sm:px-6 sm:py-10">
      <div className="flex items-center gap-3 sm:gap-5">
        <PieceArt piece="signpost" look={{ night: isDark, still: isStill || loadSettings().stillTable }} className="h-24 w-24 shrink-0 sm:h-36 sm:w-36" />
        <div>
          <h1 className={`${HEADING} text-4xl sm:text-6xl`}>Hangout</h1>
          <p className={`mt-1.5 max-w-md text-base leading-snug sm:text-lg ${BODY}`}>A room for your call. See who has played what today, race each other and keep score.</p>
        </div>
      </div>
      {farewell && <p role="status" className={`mt-5 ${BAD}`}>{farewell}</p>}

      {seats.length > 0 && (
        <section aria-labelledby="mine" className="mt-7">
          <h2 id="mine" className={`${HEADING} text-2xl`}>Go back in</h2>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {seats.map((seat, i) => (
              <li key={seat.code}>
                <button type="button" onClick={() => onEnter(seat.code)} aria-keyshortcuts={i === 0 ? 'Enter' : undefined} className="atlas-tile flex w-full items-center justify-between gap-3 rounded-xl bg-[#FAF4E6] px-4 py-3.5 text-left dark:bg-[#161F29]">
                  <span className="min-w-0">
                    <span className={`${HEADING} block truncate text-xl`}>{seat.name}</span>
                    <span className={`font-mono-tabular text-sm ${MUTED}`}>{seat.code}</span>
                  </span>
                  <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-6">
        <form className="atlas-plate rounded-xl px-5 pt-5 pb-6" onSubmit={(e) => {
          e.preventDefault();
          void go('', { name, playerName });
        }}>
          <h2 className={`${HEADING} text-2xl`}>Start a new one</h2>
          <div className="mt-4 grid gap-4">
            <Field label="Your name" value={playerName} required maxLength={MAX_FRIEND_NAME} autoComplete="nickname" onChange={(e) => setPlayerName(e.target.value)} />
            <Field label="Name of the hangout" value={name} maxLength={MAX_ROOM_NAME} placeholder="Friday call" onChange={(e) => setName(e.target.value)} />
            <AtlasButton type="submit" variant="forest" size="lg" disabled={isBusy} className="text-base">{isBusy ? 'Opening…' : 'Open the hangout'}</AtlasButton>
          </div>
          <p className={`mt-3 text-sm ${BODY}`}>Free, without an account. Up to 12 friends.</p>
        </form>
        <form className="atlas-plate-soft rounded-xl px-5 pt-5 pb-6" onSubmit={(e) => {
          e.preventDefault();
          onEnter(code);
        }}>
          <h2 className={`${HEADING} text-2xl`}>Join your friends</h2>
          <div className="mt-4 grid gap-4">
            <Field label="Code" value={code} required minLength={6} maxLength={6} pattern="[A-Z0-9]{6}" autoComplete="off" autoCapitalize="characters" placeholder="K7PQ2X" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <AtlasButton type="submit" variant="ocean" size="lg" className="text-base">Next</AtlasButton>
          </div>
        </form>
      </div>
      <p role="status" className={`mt-4 ${BAD}`}>{error}</p>
    </section>
  );
}

function Join({ code, farewell, onEnter, onBack }: { code: string; farewell: string; onEnter: (code: string) => void; onBack: () => void }) {
  const [peek, setPeek] = useState<HangoutPeek | null>(null);
  const [playerName, setPlayerName] = useState(lastName);
  const { isBusy, error, setError, go } = useEnter(onEnter);
  useEffect(() => {
    let isCurrent = true;
    void peekHangout(code).then((found) => {
      if (!isCurrent) return;
      if ('error' in found) setError(found.error);
      else setPeek(found);
    });
    return () => {
      isCurrent = false;
    };
  }, [code, setError]);
  return (
    <section className="mx-auto max-w-xl px-4 py-8 sm:py-14">
      {peek ? (
        <>
          <h1 className={`${HEADING} text-4xl [overflow-wrap:anywhere] sm:text-5xl`}>{peek.name}</h1>
          <p className={`mt-3 text-lg ${BODY}`}>{listOf(peek.friends)} {peek.friends.length === 1 ? 'is' : 'are'} in here.</p>
          {peek.isFull ? <p role="status" className={`mt-5 ${BAD}`}>All 12 places are taken.</p> : (
            <form className="atlas-plate mt-6 grid gap-4 rounded-xl p-5" onSubmit={(e) => {
              e.preventDefault();
              void go(`/${code}/join`, { playerName });
            }}>
              <Field label="Your name" value={playerName} required maxLength={MAX_FRIEND_NAME} autoComplete="nickname" data-autofocus onChange={(e) => setPlayerName(e.target.value)} />
              <AtlasButton type="submit" variant="forest" size="lg" disabled={isBusy} className="text-base">
                {isBusy ? 'Joining…' : 'Join'}
                <ArrowRight className="h-4 w-4" />
              </AtlasButton>
            </form>
          )}
        </>
      ) : (
        <>
          <h1 className={`${HEADING} text-4xl sm:text-5xl`}>Hangout {code}</h1>
          {!error && <p role="status" className={`atlas-late mt-3 text-base ${BODY}`}>Looking for it. The server may need up to a minute to wake.</p>}
        </>
      )}
      <p role="status" className={`mt-4 ${BAD}`}>{error || farewell}</p>
      <AtlasButton variant="ghost" className="mt-3 -ml-3" onClick={onBack}>Another hangout</AtlasButton>
    </section>
  );
}

type Dialog = 'invite' | 'settings' | 'paste' | null;

function Room({ seat, onGone }: { seat: Seat; onGone: (reason: string) => void }) {
  const dayKey = useToday();
  const { view, ...actions } = useHangout(seat, dayKey, onGone);
  const { error, setError, act, play, react, flying, news, isOnline, tell } = actions;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [opened, setOpened] = useState<ListedId[]>([]);
  const stage = useRef<HTMLElement>(null);
  useAwake(Boolean(view?.round && !view.round.over));
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [error, setError]);

  if (!view) return <p role="status" className={`atlas-late py-24 text-center text-sm ${BODY}`}>Opening the hangout. The server may need up to a minute to wake.</p>;

  const day = dayIn(view.days, dayKey);
  const friends = [...view.friends].sort((a, b) => Number(b.id === seat.id) - Number(a.id === seat.id));
  const room: RoomProps = { ...actions, view, me: seat.id, dayKey, day, friends };
  const onOpen = (game: ListedId) => setOpened((all) => [game, ...all.filter((g) => g !== game)].slice(0, 5));
  const unmarked = opened.find((game) => !day.played[game]?.[seat.id] && !(view.round && !view.round.over && view.round.game === game));
  const paste = async (text: string) => {
    setDialog(null);
    if (readPaste(text, dayKey, Date.now()).length === 0) {
      setError(readShares(text, Date.now()).length > 0 ? 'That result is from another day.' : 'I can\u2019t read that one. Mark the game as played below, then type your result next to it.');
      return;
    }
    const { note } = await act('paste', { text });
    if (note) tell([note]);
  };
  const pasteFromClipboard = async () => {
    const text = await navigator.clipboard?.readText().catch(() => null);
    if (text?.trim()) void paste(text);
    else setDialog('paste');
  };

  return (
    <div className="mx-auto max-w-[1240px] px-3 pt-5 pb-40 sm:px-6 sm:pt-7">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className={`${HEADING} text-3xl leading-tight [overflow-wrap:anywhere] sm:text-5xl`}>{view.name}</h1>
          {!isOnline && <p role="status" className={`atlas-late mt-1 ${BAD}`}>Connection lost. Trying again…</p>}
        </div>
        <div className="flex gap-2.5">
          <AtlasButton variant={view.friends.length === 1 ? 'mustard' : 'paper'} onClick={() => setDialog('invite')} className="h-11!">
            <UserPlus className="h-4 w-4" />
            Invite
          </AtlasButton>
          <AtlasButton variant="paper" onClick={() => setDialog('settings')} aria-label="Settings of the hangout" title="Settings of the hangout" className="h-11! w-11 px-0!">
            <Settings className="h-4 w-4" />
          </AtlasButton>
        </div>
      </header>
      <ul aria-label="Friends in this hangout" className="mt-3.5 flex flex-wrap gap-2">
        {friends.map((friend) => {
          const count = Object.values(day.played).filter((marks) => marks[friend.id]).length;
          return (
            <li key={friend.id} className={`inline-flex items-center gap-2 rounded-full border-[1.5px] py-1 pr-3.5 pl-1 text-sm font-semibold ${friend.isHere ? 'border-[#1F2922] bg-[#FAF4E6] text-[#1F2922] dark:border-[#5A6B7D] dark:bg-[#161F29] dark:text-[#EAE3D2]' : 'border-[#CBBBA0] text-[#66614F] dark:border-[#263240] dark:text-[#8A96A3]'}`}>
              <span className="relative">
                <Seal friend={friend} className="h-8 w-8 text-sm" />
                {friend.isHere && <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#FAF4E6] bg-[#4B9A65] dark:border-[#161F29]" />}
              </span>
              {friend.id === seat.id ? 'You' : friend.name}
              <span className="sr-only">, {friend.isHere ? 'here now' : 'away'},</span>
              <span className="font-mono-tabular font-medium">{count}<span className="sr-only"> played today</span></span>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-6">
        <div className="grid min-w-0 grid-cols-1 gap-7">
          <Stage stage={stage} onOpen={onOpen} {...room} />
          <div className="lg:hidden"><Table {...room} /></div>
          <Board onOpen={onOpen} {...room} />
        </div>
        <aside className="grid min-w-0 grid-cols-1 gap-5">
          <div className="max-lg:hidden"><Table {...room} /></div>
          <BingoCard onOpen={onOpen} {...room} />
          <Taste seat={seat} {...room} />
        </aside>
      </div>

      {/* Reactions rise from the bar. They say nothing that a screen reader would miss. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {flying.map(({ id, emoji, name, left }) => (
          <span key={id} style={{ left: `${left}%` }} className="hangout-fly absolute bottom-16 flex flex-col items-center text-4xl">
            {emoji}
            {name && <span className="rounded-full bg-[#1F2922] px-2 py-0.5 text-xs font-semibold text-[#FAF4E6]">{name}</span>}
          </span>
        ))}
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        <div role="status" className="flex flex-col items-center gap-1.5">
          {news.map(({ id, text }) => (
            <p key={id} className="rounded-full border-[1.5px] border-[#1F2922] bg-[#FFF5D6] px-4 py-1.5 text-center text-sm font-semibold text-[#1F2922] dark:border-[#D9A744] dark:bg-[#2E2514] dark:text-[#EAE3D2]">{text}</p>
          ))}
        </div>
        <StageCall stage={stage} {...room} />
        {error && <p role="alert" className="pointer-events-auto max-w-lg rounded-lg border border-[#B84A35] bg-[#FBE7DF] px-3.5 py-2 text-sm font-semibold text-[#8E3321] dark:bg-[#3A1D17] dark:text-[#F0A08C]">{error}</p>}
        {unmarked && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-4 py-2.5 shadow-[2px_3px_0_rgba(31,41,34,0.2)] dark:border-[#39485A] dark:bg-[#161F29]">
            <p className="text-sm font-bold text-[#1F2922] dark:text-[#EAE3D2]">Done with {listedGame(unmarked).name}?</p>
            <AtlasButton variant="forest" size="sm" onClick={() => void play(unmarked, true)}>
              <Check className="h-4 w-4" />
              Played
            </AtlasButton>
            <AtlasButton variant="ghost" size="sm" aria-label="Not yet" onClick={() => setOpened(opened.filter((g) => g !== unmarked))} className="w-9 px-0!">
              <X className="h-4 w-4" />
            </AtlasButton>
          </div>
        )}
        <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border-[1.5px] border-[#1F2922] bg-[#FAF4E6] py-1.5 pr-3 pl-1.5 shadow-[2px_3px_0_rgba(31,41,34,0.25)] dark:border-[#39485A] dark:bg-[#161F29]">
          <AtlasButton variant="forest" onClick={() => void pasteFromClipboard()} aria-keyshortcuts="P" aria-label="Paste my result" className="mr-1 rounded-full! shadow-none!">
            <ClipboardPaste className="h-4 w-4" />
            <span className="max-sm:hidden">Paste my result</span>
            <span className="sm:hidden">Paste</span>
          </AtlasButton>
          <div role="group" aria-label="React" className="flex min-w-0 overflow-x-auto">
            {REACTIONS.map((reaction) => (
              <button key={reaction} type="button" aria-label={`React with ${reaction}`} onClick={() => react(reaction)} className="h-10 w-9 shrink-0 rounded-full text-xl transition-transform hover:scale-125 sm:w-10">{reaction}</button>
            ))}
          </div>
        </div>
      </div>

      <CrewDialog open={dialog === 'invite'} onClose={() => setDialog(null)} title="Invite your friends"><Invite code={view.code} name={view.name} /></CrewDialog>
      <CrewDialog open={dialog === 'settings'} onClose={() => setDialog(null)} title="This hangout"><RoomSettings seat={seat} onGone={onGone} {...room} /></CrewDialog>
      <PasteDialog open={dialog === 'paste'} onClose={() => setDialog(null)} onPaste={(text) => void paste(text)} />
    </div>
  );
}

function CopyButton({ text, children }: { text: string; children: string }) {
  const [isCopied, setIsCopied] = useState(false);
  return (
    <AtlasButton variant="paper" onClick={() => void copyText(text).then((ok) => {
      if (!ok) return;
      setIsCopied(true);
      window.setTimeout(() => setIsCopied(false), 2000);
    })}>
      {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      {isCopied ? 'Copied' : children}
    </AtlasButton>
  );
}

function Invite({ code, name }: { code: string; name: string }) {
  const link = `${window.location.origin}/h/${code}`;
  return (
    <>
      <p className={`mt-3 text-base ${BODY}`}>Drop the link in your call’s chat. It works every day, so pin it.</p>
      <div className="mt-4 flex items-center gap-4">
        {/* Dark on light in both themes: many phone cameras cannot read an inverted code */}
        <QRCodeSVG value={link} size={132} level="M" marginSize={4} bgColor="#FCF8EE" fgColor="#1F2922" title={`QR code to join ${name}`} className="shrink-0 rounded-lg border border-[#CBBBA0] dark:border-[#263240]" />
        <p className={`text-sm ${BODY}`}>
          Or the code
          <span className="mt-1 block font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{code}</span>
        </p>
      </div>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <CopyButton text={link}>Copy link</CopyButton>
        <AtlasButton variant="forest" className="flex-1" onClick={() => void shareText(`Join ${name} on Huhdle: today\u2019s games, together.\n${link}`)}>
          <Share2 className="h-4 w-4" />
          Share
        </AtlasButton>
      </div>
    </>
  );
}

function RoomSettings({ seat, onGone, view, me, friends, act }: RoomProps & { seat: Seat; onGone: (reason: string) => void }) {
  const isHost = view.hostId === me;
  const [name, setName] = useState(view.name);
  const [asks, setAsks] = useState<string | null>(null);
  const others = friends.filter((f) => f.id !== me);
  const rename = (e: FormEvent) => {
    e.preventDefault();
    void act('rename', { name });
  };
  const leave = async () => {
    if (!(await act('leave')).ok) return;
    forgetSeat(seat.code);
    onGone('');
  };
  return (
    <div className="mt-4 grid grid-cols-1 gap-6">
      {isHost && (
        <form onSubmit={rename} className="flex items-end gap-2.5">
          <div className="flex-1"><Field label="Name" value={name} required maxLength={MAX_ROOM_NAME} onChange={(e) => setName(e.target.value)} /></div>
          <AtlasButton type="submit" variant="forest" size="lg" disabled={name.trim() === view.name}>Save</AtlasButton>
        </form>
      )}
      {isHost && others.length > 0 && (
        <section>
          <h3 className="text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">Friends</h3>
          <ul className="mt-1">
            {others.map((friend) => (
              <li key={friend.id} className="flex items-center gap-2.5 py-2 atlas-rule-b">
                <Seal friend={friend} />
                <span className="flex-1 truncate text-base font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{friend.name}</span>
                <AtlasButton variant={asks === friend.id ? 'terracotta' : 'ghost'} size="sm" onClick={() => (asks === friend.id ? void act('remove', { friend: friend.id }) : setAsks(friend.id))}>
                  <UserMinus className="h-4 w-4" />
                  {asks === friend.id ? 'Really remove?' : 'Remove'}
                  <span className="sr-only"> {friend.name}</span>
                </AtlasButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="flex items-center gap-1.5 text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]"><Smartphone aria-hidden="true" className="h-4 w-4" />Your phone, too</h3>
        <p className={`mt-1 mb-3 text-sm ${BODY}`}>Open this link on another device to be yourself there. Keep it to yourself: whoever has it can play as you.</p>
        <CopyButton text={seatLink(seat)}>Copy my own link</CopyButton>
      </section>
      <section className="pt-5 atlas-rule-t">
        <AtlasButton variant={asks === me ? 'terracotta' : 'paper'} onClick={() => (asks === me ? void leave() : setAsks(me))}>
          <LogOut className="h-4 w-4" />
          {asks === me ? 'Leave and delete what I played?' : 'Leave for good'}
        </AtlasButton>
      </section>
    </div>
  );
}
