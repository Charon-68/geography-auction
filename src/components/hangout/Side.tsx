import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardList, Crown, Flame, Scale } from 'lucide-react';
import { bingoCard, bingoOf, recapText, streakOf, tableOf, totalsOf } from '../../engine/hangout';
import { listedGame, TIERS, tierOf, type Tiers } from '../../engine/tierList';
import { copyText } from '../../utils/share';
import { audio } from '../../utils/sound';
import type { Seat } from '../../utils/hangoutSave';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { CrewDialog } from '../crew/CrewDialogs';
import { BODY, HEADING, MUTED } from '../DailyView';
import { Logo } from '../GameLogo';
import { TIER_COLORS } from '../tiers/TierRows';
import { nameIn, Seal, type OnOpen, type RoomProps } from './parts';
import { loadTierLists } from './useHangout';

const SPANS = { day: 'Today', week: 'Week', ever: 'All time' } as const;
type Span = keyof typeof SPANS;

/** Who is ahead, and the day as a message for the chat. */
export function Table({ view, me, day, dayKey, friends }: RoomProps) {
  const [span, setSpan] = useState<Span>('day');
  const [isCopied, setIsCopied] = useState(false);
  const rows = tableOf(friends.map((f) => f.id), span === 'day' ? totalsOf([day]) : view[span]);
  const streak = streakOf(view.together, dayKey);
  const copy = async () => {
    if (!(await copyText(recapText(view, day, dayKey, `${window.location.origin}/h/${view.code}`)))) return;
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 2500);
  };
  return (
    <section aria-labelledby="table" className="atlas-plate rounded-xl px-4 pt-4 pb-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 id="table" className={`${HEADING} text-xl`}>The table</h2>
        {streak > 1 && (
          <p className="flex items-center gap-1 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">
            <Flame aria-hidden="true" className="h-4 w-4" />
            {streak} days together
          </p>
        )}
      </div>
      <AtlasSegmented value={span} onChange={setSpan} options={(Object.keys(SPANS) as Span[]).map((value) => ({ value, label: SPANS[value] }))} className="mt-3" />
      <ol className="mt-3">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2.5 py-2 atlas-rule-b">
            <span className={`${HEADING} w-5 text-center text-lg`}>{row.points > 0 ? row.place : ''}</span>
            <Seal friend={friends.find((f) => f.id === row.id)!} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base leading-tight font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{nameIn(view, row.id, me)}</span>
              <span className={`text-sm ${MUTED}`}>{row.played} played</span>
            </span>
            {row.crowns > 0 && (
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                <Crown aria-hidden="true" className="h-4 w-4 fill-[#E2B857] text-[#1F2922] dark:text-[#0B1117]" />
                {row.crowns}
                <span className="sr-only"> best results</span>
              </span>
            )}
            <span className={`${HEADING} w-10 text-right text-xl tabular-nums`}>
              {row.points}
              <span className="sr-only"> points</span>
            </span>
          </li>
        ))}
      </ol>
      <AtlasButton variant="paper" className="mt-4 w-full" onClick={() => void copy()}>
        {isCopied ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}
        {isCopied ? 'Copied. Paste it into Discord' : 'Copy today for Discord'}
      </AtlasButton>
    </section>
  );
}

/** Nine games that the room fills together. */
export function BingoCard({ view, day, dayKey, fly, tell, onOpen }: RoomProps & { onOpen: OnOpen }) {
  const { squares, needed, lines } = bingoOf(bingoCard(view.code, dayKey), day, view.friends.length);
  const inLine = new Set(lines.flat());
  const known = useRef({ dayKey, lines: lines.length });
  useEffect(() => {
    const had = known.current;
    known.current = { dayKey, lines: lines.length };
    if (had.dayKey !== dayKey || lines.length <= had.lines) return;
    audio.playTierReveal(500);
    fly('\u{1F389}', '', 18);
    tell([lines.length === 8 ? 'Full card. All nine games!' : 'Bingo! A whole line is full.']);
  }, [dayKey, lines.length, fly, tell]);
  return (
    <section aria-labelledby="bingo" className="atlas-plate rounded-xl px-4 pt-4 pb-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="bingo" className={`${HEADING} text-xl`}>Today’s bingo</h2>
        <p className={`text-sm font-semibold ${BODY}`}>{lines.length === 0 ? `${squares.filter((s) => s.isFull).length} of 9` : `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`}</p>
      </div>
      <p className={`mt-1 text-sm ${BODY}`}>{needed === 1 ? 'Play a game to fill its square.' : 'A square is full once two of you have played it.'}</p>
      <ul className="mt-3 grid grid-cols-3 gap-1.5">
        {squares.map(({ game, count, isFull }, i) => {
          const { name, url } = listedGame(game);
          return (
            <li key={game}>
              <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => onOpen(game)} className={`group relative flex h-full flex-col items-center gap-1.5 rounded-lg border-[1.5px] px-1 pt-2.5 pb-2 text-center ${
                inLine.has(i) ? 'border-[#1F2922] bg-[#E2B857] dark:bg-[#D9A744]' : isFull ? 'border-[#1F2922] bg-[#CFE0C0] dark:border-[#3E7C58] dark:bg-[#1D3328]' : 'border-dashed border-[#A69577] dark:border-[#39485A]'
              }`}>
                <Logo game={game} className="h-10 w-10" />
                <span className={`text-xs leading-tight font-semibold [overflow-wrap:anywhere] ${inLine.has(i) ? 'text-[#161F29]' : 'text-[#1F2922] dark:text-[#EAE3D2]'}`}>{name}</span>
                {isFull ? <Check aria-hidden="true" className={`absolute top-1 right-1 h-4 w-4 ${inLine.has(i) ? 'text-[#161F29]' : 'text-[#2E5A3E] dark:text-[#6EC292]'}`} strokeWidth={3.5} /> : count > 0 && <span aria-hidden="true" className={`absolute top-1 right-1.5 text-xs font-bold ${BODY}`}>{count}/{needed}</span>}
                <span className="sr-only">, {isFull ? 'full' : `${count} of ${needed}`}, opens in a new tab</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the friends disagree on, and the way to see it all. */
export function Taste({ view, me, friends, seat }: RoomProps & { seat: Seat }) {
  const { argument } = view.shared;
  const [lists, setLists] = useState<{ id: string; tiers: Tiers }[] | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  if (friends.length < 2) return null;
  const open = () => {
    setIsOpen(true);
    void loadTierLists(seat).then(setLists);
  };
  return (
    <section aria-labelledby="taste" className="atlas-plate rounded-xl px-4 pt-4 pb-5">
      <h2 id="taste" className={`${HEADING} text-xl`}>{argument ? 'Argue about this' : 'Same taste'}</h2>
      {argument ? (
        <div className="mt-3 flex items-center gap-3">
          <Logo game={argument.game} />
          <p className={`text-base leading-snug ${BODY}`}>
            {nameIn(view, argument.high.id, me)} put <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{listedGame(argument.game).name}</strong> in {argument.high.tier}, {argument.low.id === me ? 'you' : nameIn(view, argument.low.id, me)} put it in {argument.low.tier}.
          </p>
        </div>
      ) : (
        <p className={`mt-2 text-base ${BODY}`}>Your tier lists agree so far. Rearrange yours and see who objects.</p>
      )}
      <AtlasButton variant="paper" className="mt-4 w-full" onClick={open}>
        <Scale className="h-4 w-4" />
        Compare tier lists
      </AtlasButton>
      {/* In a new tab: the room stays open, and hears of every change */}
      <a href="/tiers" target="_blank" rel="noopener" className="atlas-btn atlas-btn-ghost mt-1 h-10 w-full px-4 text-sm">
        Rearrange mine
        <span className="sr-only">, opens in a new tab</span>
      </a>
      <CrewDialog open={isOpen} onClose={() => setIsOpen(false)} title="Who put it where">
        {lists ? <Compare lists={lists} friends={friends} me={me} /> : <p role="status" className={`mt-4 text-base ${BODY}`}>One moment…</p>}
      </CrewDialog>
    </section>
  );
}

function Compare({ lists, friends, me }: { lists: { id: string; tiers: Tiers }[]; friends: RoomProps['friends']; me: string }) {
  const people = friends.flatMap((friend) => {
    const list = lists.find((l) => l.id === friend.id);
    return list ? [{ friend, tiers: list.tiers }] : [];
  });
  const rows = TIERS.flatMap((tier) => people[0]?.tiers[tier] ?? []).map((game) => {
    const tiers = people.map((p) => tierOf(p.tiers, game));
    const places = tiers.map((t) => TIERS.indexOf(t));
    return { game, tiers, gap: Math.max(...places) - Math.min(...places) };
  }).sort((a, b) => b.gap - a.gap);
  return (
    <div className="mt-4 max-h-[60dvh] overflow-auto" tabIndex={0} role="region" aria-label="Tier lists side by side">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-[#FAF4E6] dark:bg-[#161F29]">
          <tr>
            <th scope="col" className="py-2 text-left font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Game</th>
            {people.map(({ friend }) => (
              <th key={friend.id} scope="col" className="px-1 py-2 text-center">
                <Seal friend={friend} />
                <span className="sr-only">{friend.id === me ? 'You' : friend.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ game, tiers }) => (
            <tr key={game} className="atlas-rule-t">
              <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{listedGame(game).name}</th>
              {tiers.map((tier, i) => (
                <td key={people[i].friend.id} className="px-1 py-1 text-center">
                  <span style={{ backgroundColor: TIER_COLORS[tier][0], color: TIER_COLORS[tier][1] }} className="inline-flex h-7 w-7 items-center justify-center rounded-md font-bold">{tier}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
