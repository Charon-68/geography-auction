import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowUpRight, Check, ChevronDown, Copy, Share2, X } from 'lucide-react';
import { GAME_IDS, GAMES, gameInfo, isOwnGame, typedResult, type CrewView, type GameId, type Share, type Slot } from '../../engine/crew';
import type { RoomSettings } from '../../types/multiplayer';
import { localDay } from '../../utils/crewSave';
import { copyText, shareText } from '../../utils/share';
import { moveChoice } from '../../utils/shortcuts';
import { AtlasButton } from '../AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { Modal } from '../Modal';
import { friendsOf, NoteLine } from './CrewToday';
import type { Note } from './useCrew';

const FIELD =
  'w-full rounded-lg border-[1.5px] border-[#BFA988] bg-[#FAF4E6] px-3.5 text-base font-semibold text-[#1F2922] focus:border-[#1F2922] focus:outline-none dark:border-[#39485A] dark:bg-[#0E141B] dark:text-[#EAE3D2] dark:focus:border-[#D9A744]';

export function Field({ label, ...input }: { label: string; 'data-autofocus'?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
      {label}
      <input {...input} className={`mt-1.5 h-12 ${FIELD}`} />
    </label>
  );
}

export function CrewDialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal open={open} onClose={onClose} label={title} className="max-w-md p-6">
      <div className="flex items-start justify-between gap-4">
        <h2 className={`${HEADING} text-2xl`}>{title}</h2>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      {children}
    </Modal>
  );
}

export function InviteDialog({ crew, open, onClose }: { crew: CrewView; open: boolean; onClose: () => void }) {
  const [isCopied, setIsCopied] = useState(false);
  const link = `${window.location.origin}/crew?join=${crew.code}`;
  const showCopied = () => {
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 2000);
  };
  return (
    <CrewDialog open={open} onClose={onClose} title="Invite friends">
      <p className={`mt-2 text-base ${BODY}`}>Anyone with this link can join {crew.name}. They need a free account, with Google or email.</p>
      <div className="mt-5 flex items-center gap-4">
        {/* Dark on light in both themes: many phone cameras cannot read an inverted code */}
        <QRCodeSVG value={link} size={132} level="M" marginSize={4} bgColor="#FCF8EE" fgColor="#1F2922" title={`QR code to join ${crew.name}`} className="shrink-0 rounded-lg border border-[#CBBBA0] dark:border-[#263240]" />
        <p className={`text-sm ${BODY}`}>
          In the same room? Scan this with a phone camera.
          <span className={`mt-2 block ${MUTED}`}>Or type the code</span>
          <span className="font-mono-tabular text-lg font-bold text-[#1F2922] dark:text-[#EAE3D2]">{crew.code}</span>
        </p>
      </div>
      <div className="mt-6 flex gap-2.5">
        <AtlasButton
          variant="forest"
          className="flex-1"
          onClick={() => void shareText(`Join ${crew.name} on Meridian. Three daily games, one table.\n${link}`).then((how) => how === 'copied' && showCopied())}
        >
          <Share2 className="h-4 w-4" />
          Share the invite
        </AtlasButton>
        <AtlasButton variant="paper" onClick={() => void copyText(link).then((ok) => ok && showCopied())}>
          {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {isCopied ? 'Copied' : 'Copy link'}
        </AtlasButton>
        <span role="status" className="sr-only">{isCopied && 'Link copied'}</span>
      </div>
    </CrewDialog>
  );
}

/** Asks before saving what another app shared. */
export function SharedDialog({ results, onClose, onSave }: { results: Share[]; onClose: () => void; onSave: () => void }) {
  return (
    <CrewDialog open={results.length > 0} onClose={onClose} title={results.length === 1 ? 'Save this result?' : 'Save these results?'}>
      <ul className="mt-4">
        {results.map(({ game, dayKey, text }) => (
          <li key={`${game} ${dayKey}`} className="flex items-baseline justify-between gap-3 py-2 text-base atlas-rule-b">
            <span className="font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{gameInfo(game).name}</span>
            <span className={`flex-1 text-sm ${MUTED}`}>{dayKey === localDay() ? 'today' : formatDay(dayKey)}</span>
            <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">{text}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2.5">
        <AtlasButton variant="forest" size="lg" className="flex-1" data-autofocus onClick={onSave}>
          Save
        </AtlasButton>
        <AtlasButton variant="paper" size="lg" onClick={onClose}>
          Not now
        </AtlasButton>
      </div>
    </CrewDialog>
  );
}

const NIGHT_GAMES: { name: string; hint: string; settings: Partial<RoomSettings> }[] = [
  { name: 'Auction', hint: 'Bid on places, and find out at the end what they are worth.', settings: { hotPotato: false } },
  { name: 'Hot Potato', hint: 'Weak places only. Pay to push them away.', settings: { hotPotato: true } },
  { name: 'Mapple race', hint: 'The same quiz for everyone, at the same time.', settings: { quiz: { mode: 'find', region: 'world' } } },
];

interface NightDialogProps {
  open: boolean;
  isOpening: boolean;
  error: string | null;
  onClose: () => void;
  onStart: (settings: Partial<RoomSettings>) => void;
}

export function NightDialog({ open, isOpening, error, onClose, onStart }: NightDialogProps) {
  return (
    <CrewDialog open={open} onClose={onClose} title="Start a game night">
      <p className={`mt-2 text-base ${BODY}`}>This opens a room for up to eight. Send its link to your friends, then start.</p>
      <ul className="mt-4">
        {NIGHT_GAMES.map(({ name, hint, settings }) => (
          <li key={name} className="flex items-center gap-3 py-2.5 atlas-rule-b last:border-b-0!">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{name}</span>
              <span className={`text-sm ${MUTED}`}>{hint}</span>
            </span>
            <AtlasButton variant="forest" disabled={isOpening} onClick={() => onStart(settings)} aria-label={`Open a room for ${name}`}>
              Open
            </AtlasButton>
          </li>
        ))}
      </ul>
      <p role="status" className={`mt-3 text-sm font-semibold ${error && !isOpening ? 'text-[#A03D2A] dark:text-[#E5836B]' : BODY}`}>
        {isOpening ? 'Opening the room…' : error}
      </p>
    </CrewDialog>
  );
}

/** Opens a game, so nobody has to choose one unseen. Our own have nothing to open here. */
function GameLink({ game, text, className = '' }: { game: GameId; text: string; className?: string }) {
  const { name, url } = gameInfo(game);
  const look = `font-semibold text-[#1F2922] dark:text-[#EAE3D2] ${className}`;
  if (isOwnGame(game)) return <span className={look}>{name}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Try ${name}, opens in a new tab`} className={`inline-flex items-center gap-1 underline decoration-[#BFA988] underline-offset-3 dark:decoration-[#39485A] ${look}`}>
      {text}
      <ArrowUpRight className="h-4 w-4 shrink-0" />
    </a>
  );
}

interface WildcardDialogProps {
  crew: CrewView;
  open: boolean;
  isBusy: boolean;
  onClose: () => void;
  onChoose: (game: GameId) => void;
}

export function WildcardDialog({ crew, open, isBusy, onClose, onChoose }: WildcardDialogProps) {
  const current = crew.next.games[2];
  return (
    <CrewDialog open={open} onClose={onClose} title="Choose the next wildcard">
      <p className={`mt-2 text-base ${BODY}`}>
        Everyone plays it from Monday, {formatDay(crew.next.week)}. If you do not choose, it is {gameInfo(current).name}. Tap a name to try the game first.
      </p>
      <ul className="mt-4">
        {gamesFor('wild').map(({ value, label }) => (
          <li key={value} className="flex items-center gap-3 py-2.5 atlas-rule-b last:border-b-0!">
            <span className="min-w-0 flex-1">
              <GameLink game={value} text={label} className="text-base" />
              <span className={`block text-sm ${BODY}`}>{gameInfo(value).about}</span>
            </span>
            <AtlasButton variant={value === current ? 'forest' : 'paper'} disabled={isBusy} onClick={() => onChoose(value)} aria-label={`Choose ${label}`}>
              Choose
            </AtlasButton>
          </li>
        ))}
      </ul>
    </CrewDialog>
  );
}

/** For browsers that do not let a page read the clipboard. */
export function PasteDialog({ open, onClose, onPaste }: { open: boolean; onClose: () => void; onPaste: (text: string) => void }) {
  return (
    <CrewDialog open={open} onClose={onClose} title="Paste your result here">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPaste(String(new FormData(e.currentTarget).get('text')));
        }}
      >
        <textarea name="text" required data-autofocus rows={6} aria-label="Your result" placeholder={'Wordle 2,014 4/6\n…'} className={`mt-4 py-3 ${FIELD}`} />
        <p className={`mt-2 text-sm ${BODY}`}>Several games at once are fine.</p>
        <AtlasButton type="submit" variant="forest" size="lg" className="mt-4 w-full">
          Save
        </AtlasButton>
      </form>
    </CrewDialog>
  );
}

interface TypeDialogProps {
  /** The games still open for this player. Null while the dialog is closed. */
  games: GameId[] | null;
  /** Set when a paste brought us here. */
  isUnread: boolean;
  onClose: () => void;
  onType: (game: GameId, score: string) => void;
}

export function TypeDialog({ games, isUnread, onClose, onType }: TypeDialogProps) {
  return (
    <CrewDialog open={games !== null} onClose={onClose} title={isUnread ? 'I can\u2019t read this one yet' : 'Type your score'}>
      {games && <TypeForm games={games} isUnread={isUnread} onType={onType} />}
    </CrewDialog>
  );
}

function TypeForm({ games, isUnread, onType }: { games: GameId[]; isUnread: boolean; onType: (game: GameId, score: string) => void }) {
  const [game, setGame] = useState(games[0]);
  const [score, setScore] = useState('');
  const [hasError, setHasError] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typedResult(game, score)) onType(game, score);
    else setHasError(true);
  };
  return (
    <form onSubmit={submit}>
      <p className={`mt-2 mb-4 text-base ${BODY}`}>{isUnread ? 'Which game was it, and what did you get?' : 'Friends see that it was typed.'}</p>
      <div role="radiogroup" aria-label="Game" onKeyDown={moveChoice} className="flex flex-wrap gap-2">
        {games.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === game}
            tabIndex={id === game ? 0 : -1}
            onClick={() => {
              setGame(id);
              setHasError(false);
            }}
            className={`rounded-lg border-[1.5px] px-4 py-2.5 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2] ${
              id === game ? 'border-[#1F2922] bg-[#FFF5D6] dark:border-[#D9A744] dark:bg-[#2E2514]' : 'border-[#CBBBA0] bg-[#FAF4E6] dark:border-[#263240] dark:bg-[#121A22]'
            }`}
          >
            {gameInfo(id).name}
          </button>
        ))}
      </div>
      <div className="mt-4">
        <Field
          label={gameInfo(game).ask}
          value={score}
          data-autofocus
          autoComplete="off"
          inputMode={gameInfo(game).canFail || gameInfo(game).isTime ? 'text' : 'decimal'}
          maxLength={12}
          aria-invalid={hasError}
          onChange={(e) => {
            setScore(e.target.value);
            setHasError(false);
          }}
        />
      </div>
      <p role="alert" className="mt-2 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">
        {hasError && `That is not a ${gameInfo(game).name} score.`}
      </p>
      <AtlasButton type="submit" variant="forest" size="lg" className="mt-4 w-full">
        Save
      </AtlasButton>
    </form>
  );
}

const gamesFor = (slot: Slot) => GAME_IDS.filter((id) => GAMES[id].slot === slot).map((id) => ({ value: id, label: GAMES[id].name }));

function GameSelect({ label, slot, value, onChange }: { label: string; slot: Slot; value: GameId; onChange: (game: GameId) => void }) {
  return (
    <div className="mt-4">
      <label className="block text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
        {label}
        <span className="relative mt-1.5 block">
          <select value={value} onChange={(e) => onChange(e.target.value as GameId)} className={`h-12 cursor-pointer appearance-none pr-10 ${FIELD}`}>
            {gamesFor(slot).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2" />
        </span>
      </label>
      <p className={`mt-1.5 text-sm ${BODY}`}>
        {gameInfo(value).about}. {!isOwnGame(value) && <GameLink game={value} text={`Try ${gameInfo(value).name}`} />}
      </p>
    </div>
  );
}

interface SettingsDialogProps {
  crew: CrewView;
  me: string;
  open: boolean;
  isBusy: boolean;
  onClose: () => void;
  /** What the last change did. */
  note: Note | null;
  onChange: (change: object, done: string) => Promise<unknown>;
  onLeave: (eraseMine: boolean) => void;
  /** Opens the form for one more crew. Missing when the player is in as many as allowed. */
  onAnother?: () => void;
}

export function SettingsDialog({ crew, me, open, isBusy, note, onClose, onChange, onLeave, onAnother }: SettingsDialogProps) {
  const [name, setName] = useState(crew.name);
  const [asks, setAsks] = useState<string | null>(null);
  const [eraseMine, setEraseMine] = useState(false);
  const isOwner = crew.ownerUid === me;
  const friends = friendsOf(crew);
  const [word, map] = crew.next.games;
  const isLast = friends.length === 1;
  const head = `${HEADING} text-lg`;
  return (
    <CrewDialog open={open} onClose={onClose} title="Crew settings">
      <NoteLine note={note} />
      {isOwner && (
        <>
          <form
            className="mt-4 flex items-end gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              void onChange({ name }, 'Name changed.');
            }}
          >
            <div className="flex-1">
              <Field label="Name" value={name} required maxLength={30} onChange={(e) => setName(e.target.value)} />
            </div>
            <AtlasButton type="submit" variant="paper" size="lg" disabled={isBusy || name.trim() === crew.name}>
              Save
            </AtlasButton>
          </form>
          <section className="mt-6 pt-5 atlas-rule-t">
            <h3 className={head}>Games from Monday, {formatDay(crew.next.week)}</h3>
            <p className={`mt-1 mb-3 text-sm ${BODY}`}>A week that has started keeps its games.</p>
            <GameSelect label="Word game" slot="word" value={word} onChange={(next) => void onChange({ word: next }, 'Games changed for next week.')} />
            <GameSelect label="Map game" slot="map" value={map} onChange={(next) => void onChange({ map: next }, 'Games changed for next week.')} />
          </section>
        </>
      )}
      <section className={isOwner ? 'mt-6 pt-5 atlas-rule-t' : 'mt-4'}>
        <h3 className={head}>
          Friends <span className={`font-mono-tabular text-sm font-medium ${MUTED}`}>{friends.length} of 12</span>
        </h3>
        <ul className="mt-1">
          {friends.map((m) => (
            <li key={m.uid} className="flex min-h-11 items-center gap-3 text-base atlas-rule-b last:border-b-0!">
              <span className="min-w-0 flex-1 truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{m.uid === me ? `${m.name} (you)` : m.name}</span>
              {m.uid === crew.ownerUid && <span className={`text-sm ${MUTED}`}>Owner</span>}
              {isOwner && m.uid !== me && (
                <AtlasButton
                  variant={asks === m.uid ? 'terracotta' : 'ghost'}
                  size="sm"
                  disabled={isBusy}
                  aria-label={asks === m.uid ? `Yes, remove ${m.name}` : `Remove ${m.name}`}
                  onClick={() => {
                    if (asks !== m.uid) setAsks(m.uid);
                    else void onChange({ remove: m.uid }, `${m.name} was removed, and the invite link is new.`).then(() => setAsks(null));
                  }}
                >
                  {asks === m.uid ? 'Yes, remove' : 'Remove'}
                </AtlasButton>
              )}
            </li>
          ))}
        </ul>
        {isOwner && (
          <AtlasButton variant="ghost" size="sm" disabled={isBusy} className="mt-2 -ml-3" onClick={() => void onChange({ newLink: true }, 'The invite link is new. The old one no longer works.')}>
            Make a new invite link
          </AtlasButton>
        )}
      </section>
      <section className="mt-6 pt-5 atlas-rule-t">
        {onAnother && asks !== 'leave' && (
          <AtlasButton variant="paper" className="mr-2.5" onClick={onAnother}>
            Start or join another
          </AtlasButton>
        )}
        {asks !== 'leave' ? (
          <AtlasButton variant="ghost" onClick={() => setAsks('leave')}>
            Leave this crew
          </AtlasButton>
        ) : (
          <>
            <h3 className={head}>Leave {crew.name}?</h3>
            <p className={`mt-1 text-sm ${BODY}`}>
              {isLast ? 'You are the last one here, so this deletes the crew and all its results for good.' : 'You can come back with an invite link.'}
              {!isLast && isOwner && ' The friend who joined after you becomes the owner.'}
            </p>
            {!isLast && (
              <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                <input type="checkbox" checked={eraseMine} onChange={(e) => setEraseMine(e.target.checked)} className="h-5 w-5 accent-[#2E5A3E] dark:accent-[#D9A744]" />
                Also delete all my results here
              </label>
            )}
            <div className="mt-4 flex justify-end gap-2.5">
              <AtlasButton variant="paper" onClick={() => setAsks(null)}>
                Stay
              </AtlasButton>
              <AtlasButton variant="terracotta" disabled={isBusy} onClick={() => onLeave(eraseMine)}>
                {isLast ? 'Delete the crew' : 'Leave'}
              </AtlasButton>
            </div>
          </>
        )}
      </section>
    </CrewDialog>
  );
}
