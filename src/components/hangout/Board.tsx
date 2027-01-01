import { useState, type FormEvent } from 'react';
import { Check, ChevronDown, Circle, Hand, Pencil, Timer } from 'lucide-react';
import { crownsOf, isRoundOpen } from '../../engine/hangout';
import { listedGame, TIERS, type ListedId, type Tier } from '../../engine/tierList';
import { audio } from '../../utils/sound';
import { useTiers } from '../../utils/tierSave';
import { AtlasButton, FIELD } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';
import { Logo } from '../GameLogo';
import { TIER_COLORS } from '../tiers/TierRows';
import { PlayedBy, type OnOpen, type RoomProps } from './parts';

const FILTERS = { all: 'All', open: 'Not played yet', nobody: 'Nobody yet', wanted: 'Wanted' } as const;
type Filter = keyof typeof FILTERS;
/** Open from the start. The others wait behind their letter, or the page never ends. */
const OPEN_TIERS: Tier[] = ['S', 'A'];

/** All games of the day, and who has played which. */
export function Board({ onOpen, ...room }: RoomProps & { onOpen: OnOpen }) {
  const { view, me, day } = room;
  const mine = useTiers();
  const [filter, setFilter] = useState<Filter>('all');
  const [isShared, setIsShared] = useState(false);
  const [open, setOpen] = useState<Tier[]>(OPEN_TIERS);
  const tiers = isShared ? view.shared.tiers : mine;

  const isShown = (game: ListedId) => {
    const marks = day.played[game] ?? {};
    if (filter === 'open') return !marks[me];
    if (filter === 'nobody') return Object.keys(marks).length === 0;
    if (filter === 'wanted') return (day.wants[game]?.length ?? 0) > 0;
    return true;
  };
  const rows = TIERS.map((tier) => ({ tier, all: tiers[tier], shown: tiers[tier].filter(isShown) })).filter(({ shown }) => filter === 'all' || shown.length > 0);

  return (
    <section aria-labelledby="board">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <h2 id="board" className={`${HEADING} text-2xl`}>Today’s games</h2>
        <div role="group" aria-label="Order" className="flex gap-1.5">
          {([[false, 'My tiers'], [true, 'Our tiers']] as const).map(([shared, label]) => (
            <Pill key={label} isOn={isShared === shared} onClick={() => setIsShared(shared)}>{label}</Pill>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Show" className="mt-3 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {(Object.keys(FILTERS) as Filter[]).map((id) => (
          <Pill key={id} isOn={filter === id} onClick={() => setFilter(id)}>{FILTERS[id]}</Pill>
        ))}
      </div>

      {rows.length === 0 && (
        <p className={`mt-4 rounded-xl px-4 py-6 text-center text-base atlas-rule-dash ${BODY}`}>
          {filter === 'wanted' ? 'Nobody has asked for a game yet. Tap the hand next to one you would like to play together.' : filter === 'open' ? 'You have played every game there is today.' : 'Every game has been played by somebody.'}
        </p>
      )}
      <div className="mt-3 grid grid-cols-1 gap-3">
        {rows.map(({ tier, all, shown }) => {
          const isOpen = filter !== 'all' || open.includes(tier);
          const played = all.filter((game) => day.played[game]?.[me]).length;
          const [ground, ink] = TIER_COLORS[tier];
          return (
            <section key={tier} aria-label={`Tier ${tier}`} className="atlas-plate overflow-hidden rounded-xl">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  disabled={filter !== 'all'}
                  onClick={() => {
                    audio.playClick();
                    setOpen(isOpen ? open.filter((t) => t !== tier) : [...open, tier]);
                  }}
                  className="flex w-full items-stretch text-left disabled:cursor-default"
                >
                  <span style={{ backgroundColor: ground, color: ink }} className="flex w-12 items-center justify-center py-1.5 font-display-soft text-2xl font-bold">{tier}</span>
                  <span className={`flex flex-1 items-center justify-between gap-3 px-3.5 text-sm font-semibold ${BODY}`}>
                    You played {played} of {all.length}
                    {filter === 'all' && <ChevronDown aria-hidden="true" className={`h-5 w-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
                  </span>
                </button>
              </h3>
              {isOpen && (
                <ul className="grid grid-cols-1 border-t-[1.5px] border-[#383226] md:grid-cols-2 dark:border-[#2E3B4A]">
                  {shown.map((game) => <GameRow key={game} game={game} onOpen={onOpen} {...room} />)}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function Pill({ isOn, onClick, children }: { isOn: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={() => {
        audio.playClick();
        onClick();
      }}
      className={`h-9 shrink-0 rounded-full border-[1.5px] px-3.5 text-sm font-semibold whitespace-nowrap ${
        isOn ? 'border-[#1F2922] bg-[#1F2922] text-[#FAF4E6] dark:border-[#EAE3D2] dark:bg-[#EAE3D2] dark:text-[#0E141B]' : 'border-[#BFA988] text-[#434B3E] hover:border-[#1F2922] dark:border-[#39485A] dark:text-[#B8B09E] dark:hover:border-[#EAE3D2]'
      }`}
    >
      {children}
    </button>
  );
}

const ICON_BUTTON = 'inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]';

function GameRow({ game, onOpen, ...room }: RoomProps & { game: ListedId; onOpen: OnOpen }) {
  const { view, me, day, friends, play, act, offset } = room;
  const { name, url, about } = listedGame(game);
  const marks = day.played[game];
  const mine = marks?.[me];
  const wants = day.wants[game] ?? [];
  const isWanted = wants.includes(me);
  const [isTyping, setIsTyping] = useState(false);
  const isRacing = isRoundOpen(view.round, Date.now() + offset);
  return (
    <li className={`min-w-0 border-[#E5D7BA] px-3 py-2.5 not-last:border-b md:odd:border-r md:[&:nth-last-child(2):nth-child(odd)]:border-b-0 dark:border-[#263240] ${mine ? 'bg-[#EAF0DF] dark:bg-[#17261F]' : ''}`}>
      <div className="flex items-center gap-2.5">
        <a href={url} target="_blank" rel="noopener noreferrer" title={about} onClick={() => onOpen(game)} className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-lg">
          <Logo game={game} className="h-10 w-10" />
          <span className="min-w-0 text-[0.95rem] leading-tight font-bold text-[#1F2922] group-hover:underline dark:text-[#EAE3D2]">
            {name}
            <span className="sr-only">, opens in a new tab</span>
          </span>
        </a>
        <PlayedButton isPlayed={Boolean(mine)} name={name} onChange={(on) => void play(game, on)} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <PlayedBy friends={friends} marks={marks} crowns={crownsOf(marks)} me={me} />
        <div className={`flex shrink-0 items-center ${MUTED}`}>
          {mine ? (
            <button type="button" aria-expanded={isTyping} aria-label={`${mine.text ? 'Change' : 'Add'} my result in ${name}`} title={mine.text ? 'Change my result' : 'Add my result'} onClick={() => setIsTyping(!isTyping)} className={ICON_BUTTON}>
              <Pencil className="h-4 w-4" />
              {!mine.text && <span aria-hidden="true">Result</span>}
            </button>
          ) : (
            <button
              type="button"
              aria-pressed={isWanted}
              aria-label={`I want to play ${name}${wants.length > 0 ? `, ${wants.length} so far` : ''}`}
              title={wants.length > 0 ? `Wanted by ${wants.map((id) => friends.find((f) => f.id === id)?.name).filter(Boolean).join(', ')}` : 'I want to play this'}
              onClick={() => {
                audio.playToggle(!isWanted);
                void act('want', { game, on: !isWanted });
              }}
              className={`${ICON_BUTTON} ${isWanted ? 'bg-[#E2B857]! text-[#161F29]!' : ''}`}
            >
              <Hand className="h-4 w-4" />
              {wants.length > 0 && <span aria-hidden="true">{wants.length}</span>}
            </button>
          )}
          <button type="button" disabled={isRacing} aria-label={`Race: start ${name} together`} title="Start together" onClick={() => void act('round', { game })} className={`${ICON_BUTTON} disabled:opacity-40`}>
            <Timer className="h-4 w-4" />
          </button>
        </div>
      </div>
      {isTyping && mine && <ResultForm game={game} act={act} onDone={() => setIsTyping(false)} />}
    </li>
  );
}

/** The one button that matters: it always says how things are. */
export function PlayedButton({ isPlayed, name, onChange }: { isPlayed: boolean; name: string; onChange: (isPlayed: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        if (isPlayed) audio.playToggle(false);
        else audio.playStampSlam(false);
        onChange(!isPlayed);
      }}
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] pr-3.5 pl-2.5 text-sm font-bold whitespace-nowrap transition-colors ${
        isPlayed
          ? 'border-[#1F2922] bg-[#2E5A3E] text-[#FCF8EE] dark:border-[#05080B] dark:bg-[#3E7C58]'
          : 'border-[#8F7F63] bg-[#FCF8EE] text-[#434B3E] hover:border-[#2E5A3E] hover:text-[#2E5A3E] dark:border-[#5A6B7D] dark:bg-[#0E141B] dark:text-[#B8B09E] dark:hover:border-[#6EC292] dark:hover:text-[#6EC292]'
      }`}
    >
      {isPlayed ? <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} /> : <Circle aria-hidden="true" className="h-4 w-4" />}
      <span>
        <span className="sr-only">{name}: </span>
        {isPlayed ? 'Played' : 'Not played yet'}
      </span>
    </button>
  );
}

/** A result for one game, typed or pasted as it comes from the game. */
export function ResultForm({ game, act, onDone }: { game: ListedId; act: RoomProps['act']; onDone: () => void }) {
  const [text, setText] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ((await act('result', { game, text })).ok) onDone();
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-2.5 flex gap-2">
      <input
        value={text}
        required
        autoFocus
        data-esc="leave"
        maxLength={2000}
        autoComplete="off"
        aria-label={`My result in ${listedGame(game).name}`}
        placeholder="4/6, 1200, or paste it"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          onDone();
        }}
        className={`h-10 min-w-0 flex-1 ${FIELD}`}
      />
      <AtlasButton type="submit" variant="forest">Save</AtlasButton>
    </form>
  );
}
