import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { User } from 'firebase/auth';
import { ArrowRight, Bell, Check, ClipboardPaste, Settings, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { addDays, gameInfo, MAX_CREWS, openGames, readShares, type CrewView as Board, type DayView, type GameId } from '../../engine/crew';
import type { CrewHistory } from '../../engine/crewHistory';
import type { RoomSettings } from '../../types/multiplayer';
import type { PieceName } from '../../tabletop/pieces';
import type { Look } from '../../tabletop/scene';
import { localDay } from '../../utils/crewSave';
import { answerInstall, useInstallOffer } from '../../utils/install';
import { loadSettings } from '../../utils/settings';
import { shareText } from '../../utils/share';
import { audio } from '../../utils/sound';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';
import { PieceArt } from '../Tabletop';
import { GameNight, NextWeek } from './CrewAhead';
import { CrewDialog, Field, Invite, PasteDialog, SettingsDialog, SharedDialog, TypeDialog } from './CrewDialogs';
import { FriendDialog, Trophies } from './CrewHistory';
import { friendsOf, NoteLine } from './CrewParts';
import { CrewRaces } from './CrewRace';
import { CrewTaste } from './CrewTaste';
import { LeftCrews } from './LeftCrews';
import { CrewDay } from './CrewToday';
import { listOf, useCrew, type CrewActions } from './useCrew';

interface CrewViewProps {
  /** The code of an invite link, until it is used or put away. */
  joinCode: string;
  onJoinDone: () => void;
  /** A result that came through the phone's Share menu, until it is saved or put away. */
  sharedText: string;
  onSharedDone: () => void;
  onPlayOwn: (game: GameId) => void;
  night: NightRoom;
  isDark: boolean;
  onOpenCloud: () => void;
}

/** Opening a room for a game night. Once it is open, the room takes the place of this page. */
interface NightRoom {
  isOpening: boolean;
  error: string | null;
  onStart: (crewId: string, playerName: string, settings: Partial<RoomSettings>) => void;
}

/** Friends, three daily games, one table. */
export function CrewView(props: CrewViewProps) {
  const { user, authReady } = useAuth();
  const isStill = useReducedMotion() ?? false;
  const look: Look = { night: props.isDark, still: isStill || loadSettings().stillTable };
  return (
    <section className="mx-auto max-w-[1160px] px-4 py-5 sm:px-6 sm:py-8 lg:px-10">
      {user ? (
        <SignedInCrew key={user.uid} user={user} look={look} {...props} />
      ) : authReady ? (
        <Welcome look={look} isInvited={props.joinCode !== ''} onOpenCloud={props.onOpenCloud} />
      ) : (
        <Loading />
      )}
    </section>
  );
}

const Loading = ({ children = 'Opening your crew…' }: { children?: string }) => (
  <p role="status" className={`atlas-late py-24 text-center text-sm ${BODY}`}>
    {children}
  </p>
);

const STEPS: { piece: PieceName; title: string; text: string }[] = [
  { piece: 'departures', title: 'Play', text: 'Three daily games, the same for all of you' },
  { piece: 'stamp', title: 'Post', text: 'Paste your results on one board' },
  { piece: 'podium', title: 'Win', text: 'Most points after four weeks' },
];

function Welcome({ look, isInvited, onOpenCloud }: { look: Look; isInvited: boolean; onOpenCloud: () => void }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h1 className={`${HEADING} text-4xl sm:text-5xl`}>{isInvited ? 'You are invited to a crew' : 'Crew'}</h1>
      <ol className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-4">
        {STEPS.map(({ piece, title, text }) => (
          <li key={title} className="atlas-plate rounded-xl px-2 pt-2 pb-4 sm:px-4">
            <PieceArt piece={piece} look={look} className="mx-auto h-20 w-20 sm:h-28 sm:w-28" />
            <h2 className={`${HEADING} text-xl`}>{title}</h2>
            <p className={`mt-1 text-sm leading-snug ${BODY}`}>{text}</p>
          </li>
        ))}
      </ol>
      <AtlasButton variant="forest" size="lg" onClick={onOpenCloud} aria-keyshortcuts="Enter" className="mt-7 text-base">
        {isInvited ? 'Sign in to join' : 'Sign in to start'}
        <ArrowRight className="h-4 w-4" />
      </AtlasButton>
      <p className={`mt-3 text-sm ${MUTED}`}>Free, with Google or email</p>
    </div>
  );
}

function SignedInCrew({ user, joinCode, onJoinDone, sharedText, onSharedDone, onPlayOwn, night, look }: CrewViewProps & { user: User; look: Look }) {
  const { profile } = useAuth();
  const actions = useCrew(user, profile?.displayName);
  const { crews, isLoading, isBusy, note, act } = actions;
  const [openId, setOpenId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  // A member who opens the invite link again wants the board, so the link in the group chat always works.
  const invited = joinCode ? crews?.find((c) => c.code === joinCode)?.id : undefined;
  useEffect(() => {
    if (!invited) return;
    setOpenId(invited);
    onJoinDone();
  }, [invited, onJoinDone]);

  if (!crews) {
    if (isLoading) return <Loading>{isSlow ? 'The server is waking up. This can take a minute.' : undefined}</Loading>;
    return (
      <div className="py-24 text-center">
        <p role="status" className={`text-sm ${BODY}`}>{note?.text}</p>
        <AtlasButton variant="forest" className="mt-5" onClick={() => void actions.refresh()}>Try again</AtlasButton>
      </div>
    );
  }

  const error = note?.isGood ? undefined : note?.text;
  /** Starts or joins a crew, and shows that one. */
  const enter = async (path: string, body: object) => {
    const next = await act(path, body);
    if (!next) return false;
    setIsAdding(false);
    setOpenId(next.find((c) => !crews.some((old) => old.id === c.id))?.id ?? openId);
    return true;
  };
  const join = async (code: string) => {
    if (await enter('/join', { code })) onJoinDone();
  };

  if (joinCode) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className={`${HEADING} text-4xl sm:text-5xl`}>You are invited to a crew</h1>
        <p className={`mt-3 text-lg leading-relaxed ${BODY}`}>Everybody there sees your name and the results you post.</p>
        <p role="status" className="mt-3 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">{error}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <AtlasButton variant="forest" size="lg" disabled={isBusy} onClick={() => void join(joinCode)} aria-keyshortcuts="Enter" className="text-base">
            {isBusy ? 'Joining…' : 'Join the crew'}
            <ArrowRight className="h-4 w-4" />
          </AtlasButton>
          <AtlasButton variant="paper" size="lg" onClick={onJoinDone}>
            Not now
          </AtlasButton>
        </div>
      </div>
    );
  }

  const leftCrews = <LeftCrews crews={actions.left} isBusy={isBusy} onErase={async (crewId) => (await act('/leave', { crewId, eraseMine: true })) !== null} />;
  if (crews.length === 0 || isAdding) {
    return (
      <>
        <NewCrew isBusy={isBusy} error={error} onBack={isAdding ? () => setIsAdding(false) : undefined} onStart={(name) => void enter('', { name })} onJoin={(code) => void join(code)} />
        {leftCrews}
      </>
    );
  }

  const crew = crews.find((c) => c.id === openId) ?? crews[0];
  return (
    <>
      {crews.length > 1 && (
        <AtlasSegmented value={crew.id} onChange={setOpenId} options={crews.map((c) => ({ value: c.id, label: c.name }))} className="mb-5 max-w-full overflow-x-auto" />
      )}
      <CrewBoard key={crew.id} crew={crew} me={user.uid} {...{ actions, sharedText, onSharedDone, onPlayOwn, night, look }} onAnother={crews.length < MAX_CREWS ? () => setIsAdding(true) : undefined} />
      {leftCrews}
    </>
  );
}

interface NewCrewProps {
  isBusy: boolean;
  error?: string;
  onBack?: () => void;
  onStart: (name: string) => void;
  onJoin: (code: string) => void;
}

function NewCrew({ isBusy, error, onBack, onStart, onJoin }: NewCrewProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const submit = (action: () => void) => (e: FormEvent) => {
    e.preventDefault();
    action();
  };
  return (
    <div className="mx-auto max-w-xl">
      <h1 className={`${HEADING} text-4xl sm:text-5xl`}>Start your crew</h1>
      <p role="status" className="mt-3 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">{error}</p>
      <form onSubmit={submit(() => onStart(name))} className="mt-4 flex items-end gap-2.5">
        <div className="flex-1">
          <Field label="Name of the crew" value={name} required maxLength={30} placeholder="The Atlas Club" onChange={(e) => setName(e.target.value)} />
        </div>
        <AtlasButton type="submit" variant="forest" size="lg" disabled={isBusy}>
          Start
        </AtlasButton>
      </form>
      <form onSubmit={submit(() => onJoin(code))} className="mt-8 flex items-end gap-2.5 pt-6 atlas-rule-t">
        <div className="flex-1">
          <Field
            label="Or join one with its code"
            value={code}
            required
            minLength={8}
            maxLength={8}
            autoComplete="off"
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
        </div>
        <AtlasButton type="submit" variant="paper" size="lg" disabled={isBusy}>
          Join
        </AtlasButton>
      </form>
      {onBack && (
        <AtlasButton variant="ghost" className="mt-6 -ml-3" onClick={onBack}>
          Back to the board
        </AtlasButton>
      )}
    </div>
  );
}

/** Only what happens now and then opens in a dialog. */
type Dialog = 'invite' | 'settings' | 'paste' | 'unread';
/** Next to what the player just did. */
type NotePlace = 'top' | 'next' | 'settings';

interface CrewBoardProps {
  crew: Board;
  me: string;
  actions: CrewActions;
  sharedText: string;
  onSharedDone: () => void;
  onPlayOwn: (game: GameId) => void;
  night: NightRoom;
  look: Look;
  onAnother?: () => void;
}

/** Everything about the crew on one page: the games of the day, the race, and what comes next. */
function CrewBoard({ crew, me, actions, sharedText, onSharedDone, onPlayOwn, night, look, onAnother }: CrewBoardProps) {
  const { isBusy, note, setNote, act, save, send } = actions;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notePlace, setNotePlace] = useState<NotePlace>('top');
  const close = () => {
    if (dialog === 'settings') {
      setNote(null); // it was shown there
      setNotePlace('top');
    }
    setDialog(null);
  };
  // Good news leaves by itself: on a phone it covers the bottom of the page.
  useEffect(() => {
    if (!note?.isGood) return;
    const timer = window.setTimeout(() => setNote(null), 6000);
    return () => window.clearTimeout(timer);
  }, [note, setNote]);

  const dayKey = localDay();
  const today = crew.days.find((d) => d.dayKey === dayKey);
  const yesterday = crew.days.find((d) => d.dayKey === addDays(dayKey, -1));
  const friends = friendsOf(crew);
  const isAlone = friends.length === 1;
  const toPost = (day?: DayView) => (day ? openGames(day, me) : []);
  /** The day a score without a date belongs to. */
  const openDay = [today, yesterday].find((day) => toPost(day).length > 0);

  // Read when somebody asks for it, and again each time; the last answer stays on screen meanwhile.
  const [history, setHistory] = useState<CrewHistory | string | null>(null);
  const [friend, setFriend] = useState<string | null>(null);
  const readHistory = () => {
    setHistory((old) => (typeof old === 'string' ? null : old));
    void actions.loadHistory(crew.id).then((next) => setHistory((old) => (typeof next === 'string' && old !== null ? old : next)));
  };
  const openFriend = (uid: string) => {
    setFriend(uid);
    readHistory();
  };

  const post = (body: Parameters<typeof send>[0]) => {
    setNotePlace('top');
    void send(body);
  };
  const cannotRead = () => {
    setNotePlace('top');
    if (openDay) setDialog('unread');
    else setNote({ isGood: false, text: 'I can\u2019t read this one, and all your games are in already.' });
  };
  const paste = (text: string) => {
    setDialog(null);
    if (readShares(text, Date.now()).length > 0) post({ text });
    else cannotRead();
  };
  // Anyone can send a link with a text in it, so a shared result is saved only after a yes.
  const shared = useMemo(() => readShares(sharedText, Date.now()), [sharedText]);
  useEffect(() => {
    if (!sharedText || shared.length > 0) return;
    cannotRead();
    onSharedDone();
  }, [sharedText, shared, onSharedDone]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Browsers ask the player first, and some do not allow it at all: then there is a box to paste into. */
  const pasteFromClipboard = async () => {
    const text = await navigator.clipboard?.readText().catch(() => null);
    if (text?.trim()) paste(text);
    else setDialog('paste');
  };

  const waiting = today && !today.isClosed ? friends.filter((m) => m.uid !== me && today.games.some((g) => !g.played.includes(m.uid))) : [];
  const [isNudged, setIsNudged] = useState(false);
  const nudge = async () => {
    const text = `${crew.name} is waiting on ${listOf(waiting.map((m) => m.name))}. Today: ${listOf(today!.games.map((g) => gameInfo(g.game).name))}.\n${window.location.origin}/crew`;
    if ((await shareText(text)) !== 'copied') return;
    setIsNudged(true);
    window.setTimeout(() => setIsNudged(false), 2500);
  };

  const openNight = (settings: Partial<RoomSettings>) => night.onStart(crew.id, crew.members.find((m) => m.uid === me)?.name ?? '', settings);
  const canInstall = useInstallOffer();
  const topNote = notePlace === 'top' ? note : null;
  const isNew = !crew.season.rows.some((r) => r.uid === me && r.points > 0);
  const renderDay = (day: DayView, title: string) => (
    <CrewDay
      key={day.dayKey}
      {...{ crew, me, isBusy, onPlayOwn, day, title }}
      isToday={day === today}
      onFriend={openFriend}
      onType={(game, score) => post({ game, dayKey: day.dayKey, score })}
      onStamp={async (game, uid, stamp) => {
        setNotePlace('top');
        if ((await act('/stamp', { crewId: crew.id, game, dayKey: day.dayKey, uid, stamp })) && stamp) audio.playStampSlam(false);
      }}
      onUndo={(game) => {
        setNotePlace('top');
        void act('/undo', { game, dayKey: day.dayKey }, 'Taken back. You can post it again.');
      }}
    />
  );

  return (
    <div className={openDay ? 'max-lg:pb-20' : ''}>
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <h1 className={`${HEADING} text-2xl leading-tight [overflow-wrap:anywhere] sm:text-4xl`}>{crew.name}</h1>
          <p className={`text-sm ${MUTED}`}>Season {crew.season.number}, week {crew.season.weeks.indexOf(crew.week.monday) + 1} of 4</p>
        </div>
        {/* On a phone it stays in reach of the thumb. */}
        {(openDay || topNote) && (
          <div className="flex items-center gap-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:flex-col max-lg:items-stretch max-lg:gap-2 max-lg:border-t-[1.5px] max-lg:border-[#CBBBA0] max-lg:bg-[#F2E9D5] max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.9rem,env(safe-area-inset-bottom))] max-lg:dark:border-[#263240] max-lg:dark:bg-[#0E141B]">
            <NoteLine note={topNote} className="lg:max-w-xs lg:text-right" />
            {openDay && (
              <AtlasButton variant="forest" size="lg" disabled={isBusy} onClick={() => void pasteFromClipboard()} aria-keyshortcuts="P" className="text-base">
                <ClipboardPaste className="h-5 w-5" />
                {isBusy ? 'Saving…' : 'Paste my result'}
              </AtlasButton>
            )}
          </div>
        )}
        {!isAlone && (
          <AtlasButton variant="paper" onClick={() => setDialog('invite')} title="Invite friends" className="h-11! max-sm:w-11 max-sm:px-0!">
            <UserPlus className="h-4 w-4" />
            <span className="max-sm:sr-only">Invite</span>
          </AtlasButton>
        )}
        <AtlasButton
          variant="paper"
          onClick={() => {
            setNote(null);
            setNotePlace('settings');
            setDialog('settings');
          }}
          aria-label="Crew settings"
          title="Crew settings"
          className="h-11! w-11 px-0!"
        >
          <Settings className="h-4 w-4" />
        </AtlasButton>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-6">
        <div className="min-w-0 lg:col-span-7">
          {isAlone && (
            <section className="atlas-plate mb-4 rounded-xl px-4 pt-4 pb-5 sm:px-5">
              <h2 className={`${HEADING} text-xl`}>Invite your friends</h2>
              <Invite crew={crew} />
            </section>
          )}
          {today ? renderDay(today, 'Today') : <Loading>Getting today&rsquo;s games…</Loading>}
          {isNew && <p className={`mt-3 px-1 text-sm ${BODY}`}>Finish a game, tap its Share button, then paste the result here.</p>}
          {waiting.length > 0 && (
            <AtlasButton variant="paper" onClick={() => void nudge()} className="mt-3 h-auto! min-h-10 w-full py-2 whitespace-normal!">
              {isNudged ? <Check className="h-4 w-4 shrink-0" /> : <Bell className="h-4 w-4 shrink-0" />}
              {isNudged ? 'Copied, now send it' : `Nudge ${listOf(waiting.map((m) => m.name))}`}
            </AtlasButton>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-4 lg:col-span-5 lg:row-span-2 lg:gap-6">
          <CrewRaces {...{ crew, me }} onFriend={openFriend} />
          <GameNight {...{ crew, me, look }} isOpening={night.isOpening} error={night.error} onStart={openNight} />
          <CrewTaste crew={crew} isOpening={night.isOpening} onTaps={(taps) => save('/taste', { crewId: crew.id, taps })} onAuction={() => openNight({ commission: 'crew', hotPotato: false })} />
          <NextWeek
            {...{ crew, me, isBusy }}
            note={notePlace === 'next' ? note : null}
            onChoose={(wild) => {
              setNotePlace('next');
              void act('/settings', { crewId: crew.id, wild }, `${gameInfo(wild).name} is the next wildcard.`);
            }}
          />
          {canInstall && (
            <section className="atlas-plate rounded-xl px-4 py-4 sm:px-5">
              <h2 className={`${HEADING} text-xl`}>Share straight from a game</h2>
              <p className={`mt-1 text-sm ${BODY}`}>Install Huhdle, and it appears in the Share menu of every game.</p>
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

        {yesterday?.games.some((g) => g.played.length > 0) && <div className="min-w-0 lg:col-span-7">{renderDay(yesterday, 'Yesterday')}</div>}
      </div>

      <div className="mt-4 lg:mt-6">
        <Trophies {...{ crew, me, history }} onRetry={readHistory} onSeen={readHistory} onFriend={openFriend} />
      </div>

      <FriendDialog {...{ crew, me, history }} uid={friend} onRetry={readHistory} onClose={() => setFriend(null)} />
      <CrewDialog open={dialog === 'invite'} onClose={close} title="Invite friends">
        <Invite crew={crew} />
      </CrewDialog>
      <PasteDialog open={dialog === 'paste'} onClose={close} onPaste={paste} />
      <SharedDialog
        results={shared}
        onClose={onSharedDone}
        onSave={() => {
          onSharedDone();
          post({ text: sharedText });
        }}
      />
      <TypeDialog
        games={dialog === 'unread' ? toPost(openDay) : null}
        onClose={close}
        onType={(game, score) => {
          close();
          if (openDay) post({ game, dayKey: openDay.dayKey, score });
        }}
      />
      <SettingsDialog
        key={crew.name}
        crew={crew}
        me={me}
        open={dialog === 'settings'}
        isBusy={isBusy}
        note={note}
        onClose={close}
        onChange={(change, done) => act('/settings', { crewId: crew.id, ...change }, done)}
        onLeave={(eraseMine) => void act('/leave', { crewId: crew.id, eraseMine }).then((ok) => ok && close())}
        onAnother={onAnother}
      />
    </div>
  );
}
