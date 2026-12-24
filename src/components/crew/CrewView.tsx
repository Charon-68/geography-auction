import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import { ArrowRight, Settings, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { addDays, GAME_IDS, gameInfo, MAX_CREWS, readShares, type CrewView as Board, type GameId } from '../../engine/crew';
import type { CrewHistory } from '../../engine/crewHistory';
import type { RoomSettings } from '../../types/multiplayer';
import { localDay } from '../../utils/crewSave';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { HowToPlay } from '../HowToPlay';
import { Field, InviteDialog, NightDialog, PasteDialog, SettingsDialog, SharedDialog, TypeDialog, WildcardDialog } from './CrewDialogs';
import { FriendDialog } from './CrewHistory';
import { CrewTable } from './CrewTable';
import { CrewDay, friendsOf } from './CrewToday';
import { useCrew, type CrewActions } from './useCrew';

interface CrewViewProps {
  /** The code of an invite link, until it is used or put away. */
  joinCode: string;
  onJoinDone: () => void;
  /** A result that came through the phone's Share menu, until it is saved or put away. */
  sharedText: string;
  onSharedDone: () => void;
  onPlayOwn: (game: GameId) => void;
  night: NightRoom;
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
  return (
    <section className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      {user ? (
        <SignedInCrew key={user.uid} user={user} {...props} />
      ) : authReady ? (
        <Welcome isInvited={props.joinCode !== ''} onOpenCloud={props.onOpenCloud} />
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

function Welcome({ isInvited, onOpenCloud }: { isInvited: boolean; onOpenCloud: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mx-auto max-w-xl">
      <h1 className={`${HEADING} text-4xl sm:text-5xl`}>{isInvited ? 'You are invited to a crew' : 'Crew'}</h1>
      <p className={`mt-3 text-lg leading-relaxed ${BODY}`}>
        You and your friends play the same three daily games, such as Wordle and MapTap, picked from {GAME_IDS.length}. Paste your results here, and one table keeps score for a four-week season.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <AtlasButton variant="forest" size="lg" onClick={onOpenCloud} aria-keyshortcuts="Enter" className="text-base">
          {isInvited ? 'Sign in to join' : 'Sign in to start'}
          <ArrowRight className="h-4 w-4" />
        </AtlasButton>
        <HowToPlay guide="crew" />
      </div>
      <p className={`mt-4 text-sm ${MUTED}`}>Free, with Google or email. Your account keeps your history on every device.</p>
    </motion.div>
  );
}

function SignedInCrew({ user, joinCode, onJoinDone, sharedText, onSharedDone, onPlayOwn, night }: CrewViewProps & { user: User }) {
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
        <p className={`mt-3 text-lg leading-relaxed ${BODY}`}>Your friends there will see your name and the daily results you post.</p>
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

  if (crews.length === 0 || isAdding) {
    return <NewCrew isBusy={isBusy} error={error} onBack={isAdding ? () => setIsAdding(false) : undefined} onStart={(name) => void enter('', { name })} onJoin={(code) => void join(code)} />;
  }

  const crew = crews.find((c) => c.id === openId) ?? crews[0];
  return (
    <>
      {crews.length > 1 && (
        <AtlasSegmented value={crew.id} onChange={setOpenId} options={crews.map((c) => ({ value: c.id, label: c.name }))} className="mb-5 max-w-full overflow-x-auto" />
      )}
      <CrewBoard key={crew.id} crew={crew} me={user.uid} {...{ actions, sharedText, onSharedDone, onPlayOwn, night }} onAnother={crews.length < MAX_CREWS ? () => setIsAdding(true) : undefined} />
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
      <p className={`mt-3 text-lg leading-relaxed ${BODY}`}>Give it a name, then send your friends the link. Up to twelve of you play the same three games every day.</p>
      <div className="mt-4">
        <HowToPlay guide="crew" />
      </div>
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

type Tab = 'today' | 'yesterday' | 'table';
type Dialog = 'invite' | 'settings' | 'paste' | 'type' | 'unread' | 'wildcard' | 'night';

interface CrewBoardProps {
  crew: Board;
  me: string;
  actions: CrewActions;
  sharedText: string;
  onSharedDone: () => void;
  onPlayOwn: (game: GameId) => void;
  night: NightRoom;
  onAnother?: () => void;
}

function CrewBoard({ crew, me, actions, sharedText, onSharedDone, onPlayOwn, night, onAnother }: CrewBoardProps) {
  const { isBusy, note, setNote, act, send } = actions;
  const [tab, setTab] = useState<Tab>('today');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => {
    if (dialog === 'settings') setNote(null); // it was shown there
    setDialog(null);
  };
  const today = localDay();
  const days = { today: crew.days.find((d) => d.dayKey === today), yesterday: crew.days.find((d) => d.dayKey === addDays(today, -1)) };
  const day = tab === 'table' ? undefined : days[tab];
  const isAlone = friendsOf(crew).length === 1;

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

  const toType = day?.games.filter((g) => !g.played.includes(me)).map((g) => g.game) ?? [];
  const paste = (text: string) => {
    const isReadable = readShares(text, Date.now()).length > 0;
    setDialog(isReadable || toType.length === 0 ? null : 'unread');
    if (isReadable) void send({ text });
    else if (toType.length === 0) setNote({ isGood: false, text: 'I can\u2019t read this one, and all three games are in already.' });
  };
  // Anyone can send a link with a text in it, so a shared result is saved only after a yes.
  const shared = useMemo(() => readShares(sharedText, Date.now()), [sharedText]);
  useEffect(() => {
    if (!sharedText || shared.length > 0) return;
    setDialog('unread');
    onSharedDone();
  }, [sharedText, shared, onSharedDone]);
  /** Browsers ask the player first, and some do not allow it at all: then there is a box to paste into. */
  const pasteFromClipboard = async () => {
    const text = await navigator.clipboard?.readText().catch(() => null);
    if (text?.trim()) paste(text);
    else setDialog('paste');
  };

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className={`${HEADING} text-2xl leading-tight [overflow-wrap:anywhere] sm:text-4xl`}>{crew.name}</h1>
          <p className={`mt-0.5 text-sm ${BODY}`}>{formatDay(today)}, season {crew.season.number}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <AtlasButton variant={isAlone ? 'mustard' : 'paper'} onClick={() => setDialog('invite')}>
            <UserPlus className="h-4 w-4" />
            Invite
          </AtlasButton>
          <AtlasButton variant="paper" onClick={() => {
              setNote(null);
              setDialog('settings');
            }} aria-label="Crew settings" title="Crew settings" className="w-10 px-0!">
            <Settings className="h-4 w-4" />
          </AtlasButton>
        </div>
      </div>

      {isAlone && <p className={`mt-4 text-base ${BODY}`}>You are the only one here so far. Send your friends the invite, then beat them.</p>}

      <div className="mt-5 mb-5 flex flex-wrap items-center justify-between gap-3">
        <AtlasSegmented<Tab>
          value={tab}
          onChange={(next) => {
            setNote(null);
            setTab(next);
          }}
          options={[{ value: 'today', label: 'Today' }, ...(days.yesterday ? [{ value: 'yesterday' as const, label: 'Yesterday' }] : []), { value: 'table', label: 'Table' }]}
        />
        <HowToPlay guide="crew" className="max-sm:hidden!" />
      </div>

      {tab === 'table' ? (
        <CrewTable {...{ crew, me, history }} onHistory={readHistory} onFriend={openFriend} />
      ) : day ? (
        <CrewDay
          key={day.dayKey}
          {...{ crew, day, me, isBusy, onPlayOwn }}
          note={dialog === 'settings' ? null : note}
          isToday={tab === 'today'}
          onPaste={() => void pasteFromClipboard()}
          onType={() => setDialog('type')}
          onChooseWildcard={() => setDialog('wildcard')}
          onStartNight={() => setDialog('night')}
          onUndo={(game) => void act('/undo', { game, dayKey: day.dayKey }, 'Taken back. You can post it again.')}
        />
      ) : (
        <Loading>Getting today&rsquo;s games…</Loading>
      )}

      <HowToPlay guide="crew" className="mt-8 sm:hidden!" />

      <FriendDialog {...{ crew, me, history }} uid={friend} onRetry={readHistory} onClose={() => setFriend(null)} />
      <InviteDialog crew={crew} open={dialog === 'invite'} onClose={close} />
      <PasteDialog open={dialog === 'paste'} onClose={close} onPaste={paste} />
      <SharedDialog
        results={shared}
        onClose={onSharedDone}
        onSave={() => {
          onSharedDone();
          void send({ text: sharedText });
        }}
      />
      <NightDialog
        open={dialog === 'night'}
        isOpening={night.isOpening}
        error={night.error}
        onClose={close}
        onStart={(settings) => night.onStart(crew.id, crew.members.find((m) => m.uid === me)?.name ?? '', settings)}
      />
      <WildcardDialog
        crew={crew}
        open={dialog === 'wildcard'}
        isBusy={isBusy}
        onClose={close}
        onChoose={(wild) => void act('/settings', { crewId: crew.id, wild }, `${gameInfo(wild).name} is the next wildcard.`).then(close)}
      />
      <TypeDialog
        games={dialog === 'type' || dialog === 'unread' ? toType : null}
        isUnread={dialog === 'unread'}
        onClose={close}
        onType={(game, score) => {
          close();
          if (day) void send({ game, dayKey: day.dayKey, score });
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
    </>
  );
}
