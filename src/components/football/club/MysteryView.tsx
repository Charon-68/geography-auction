import { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, Minus, Search, Share2, Shuffle } from 'lucide-react';
import { formatPoints } from '../../../engine/auction';
import { getUtcDayKey } from '../../../engine/daily';
import { byId, CLUES, compare, findFootballers, GUESSES, HINT_AFTER, mysteryOf, mysteryShareText, randomMystery, statusOf, type Clues, type Verdict } from '../../../engine/mystery';
import type { City } from '../../../types/game';
import { creditClub, loadMystery, storeMystery, useReward } from '../../../utils/clubStore';
import { countPlay } from '../../../utils/notes';
import { shareText } from '../../../utils/share';
import { audio } from '../../../utils/sound';
import { AtlasButton, FIELD } from '../../AtlasControls';
import { CountryFlag } from '../../CountryFlag';
import { BODY, formatDay, HEADING, hoursUntilNextDaily, MUTED } from '../../DailyView';
import { LocationPostcard } from '../../LocationPostcard';
import { PAGE, PageHead, RewardCard, STRONG } from './parts';

const TONES: Record<Verdict, string> = {
  yes: 'border-[#1F2922]/60 bg-[#2E5A3E] text-[#FFFFFF] dark:border-white/20',
  near: 'border-[#1F2922]/60 bg-[#E2B857] text-[#161F29] dark:border-white/20',
  no: 'border-[#CBBBA0] bg-[#EDE2CA] text-[#434B3E] dark:border-[#263240] dark:bg-[#1C2733] dark:text-[#B8B09E]',
  up: 'border-[#CBBBA0] bg-[#EDE2CA] text-[#434B3E] dark:border-[#263240] dark:bg-[#1C2733] dark:text-[#B8B09E]',
  down: 'border-[#CBBBA0] bg-[#EDE2CA] text-[#434B3E] dark:border-[#263240] dark:bg-[#1C2733] dark:text-[#B8B09E]',
};
const SAID: Record<Verdict, string> = { yes: 'right', near: 'close', no: 'wrong', up: 'higher', down: 'lower' };
const HEADS: Record<keyof Clues, string> = { country: 'Country', position: 'Position', club: 'Club', era: 'Era', rating: 'Rating' };

const valueOf = (card: City, clue: keyof Clues): string =>
  ({ country: card.country, position: card.position!, club: card.clubs![0], era: card.era === 'legends' ? 'Legend' : 'Modern', rating: formatPoints(card.total) })[clue];

/** The footballer of the day, and after that as many as somebody likes. */
export function MysteryView() {
  const [dayKey] = useState(getUtcDayKey);
  const [practice, setPractice] = useState<City | null>(null);
  const [practiceGuesses, setPracticeGuesses] = useState<string[]>([]);
  const [dailyGuesses, setDailyGuesses] = useState(() => loadMystery(dayKey));
  const isDaily = practice === null;
  const answer = practice ?? mysteryOf(dayKey);
  const guesses = isDaily ? dailyGuesses : practiceGuesses;
  const status = statusOf(guesses, answer);
  const reward = useReward(`mystery:${dayKey}`);
  const [shareLabel, setShareLabel] = useState('Share');

  const guess = (card: City) => {
    if (status !== 'open') return;
    const next = [...guesses, card.id];
    if (isDaily) {
      if (next.length === 1) countPlay('mystery');
      setDailyGuesses(next);
      storeMystery(dayKey, next);
    } else setPracticeGuesses(next);
    const now = statusOf(next, answer);
    if (now === 'found') audio.playVictory();
    else if (now === 'lost') audio.playUnsold();
    else audio.playPlace(card.id);
    if (now === 'open') return;
    if (isDaily) countPlay('mystery', 'finish');
    creditClub({ type: 'mystery', isDaily, found: now === 'found', tries: next.length, signed: isDaily && now === 'found' ? [answer.id] : [] }, isDaily ? `mystery:${dayKey}` : `practice:${crypto.randomUUID()}`);
  };

  const practise = () => {
    setPractice(randomMystery());
    setPracticeGuesses([]);
    window.scrollTo({ top: 0 });
  };
  const share = async () => {
    const outcome = await shareText(mysteryShareText(guesses, answer, dayKey, `${window.location.origin}/football/mystery`));
    if (outcome === 'shared') return;
    setShareLabel(outcome === 'copied' ? 'Copied' : 'Could not share');
    window.setTimeout(() => setShareLabel('Share'), 1800);
  };

  return (
    <div className={PAGE}>
      <PageHead title="Mystery footballer">
        <p className={`text-sm font-semibold ${MUTED}`}>{isDaily ? formatDay(dayKey) : 'Practice'}</p>
      </PageHead>
      {status === 'open' ? (
        <>
          <GuessBox key={answer.id} without={guesses} onGuess={guess} left={GUESSES - guesses.length} />
          {guesses.length >= HINT_AFTER && (
            <p className="mt-3 rounded-lg bg-[#FFF5D6] px-4 py-2.5 text-sm text-[#434B3E] dark:bg-[#2E2514] dark:text-[#EAE3D2]">
              A hint: the name starts with <strong className={STRONG}>{answer.name[0]}</strong>.
            </p>
          )}
        </>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <LocationPostcard name={answer.name} country={answer.country} region={answer.region} isoCode={answer.isoCode} kind="footballer" aspectClass="aspect-[16/10]" showCaption={false} overlayTitle />
            <p role="status" className={`${HEADING} mt-4 text-2xl`}>
              {status === 'found' ? (guesses.length === 1 ? 'First guess! Did you peek?' : `Found in ${guesses.length}.`) : `It was ${answer.name}.`}
            </p>
            <p className={`mt-1 text-sm ${BODY}`}>
              Rated {formatPoints(answer.total)}. {isDaily ? `The next one comes in ${hoursUntilNextDaily()}.` : ''}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {isDaily && (
                <AtlasButton variant="mustard" onClick={() => void share()}>
                  <Share2 className="h-4 w-4" /> <span aria-live="polite">{shareLabel}</span>
                </AtlasButton>
              )}
              <AtlasButton variant={isDaily ? 'paper' : 'forest'} onClick={practise} aria-keyshortcuts="Enter N">
                <Shuffle className="h-4 w-4" /> {isDaily ? 'Practise' : 'Another one'}
              </AtlasButton>
            </div>
          </div>
          {isDaily && <RewardCard reward={reward} signed={status === 'found' ? [answer.id] : []} className="self-start" />}
        </div>
      )}
      <ol aria-label="Your guesses" className="mt-5 space-y-3">
        {guesses.map((id) => byId(id)!).reverse().map((card) => <GuessRow key={card.id} card={card} clues={compare(card, answer)} />)}
      </ol>
      {guesses.length === 0 && (
        <p className={`mt-6 max-w-prose text-sm leading-relaxed ${BODY}`}>
          Name any footballer. Green is right. Yellow is close: the same continent, a second position, or a club they share. The arrow says whether the mystery rating is higher or lower.
        </p>
      )}
    </div>
  );
}

function GuessRow({ card, clues }: { card: City; clues: Clues }) {
  return (
    <motion.li initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="atlas-plate-soft rounded-xl p-3">
      <p className={`flex items-center gap-2 text-base font-semibold ${STRONG}`}>
        <CountryFlag country={card.country} isoCode={card.isoCode} label="" className="h-3.5 w-5" />
        {card.name}
      </p>
      <dl className="mt-2 grid grid-cols-5 gap-1.5">
        {CLUES.map((clue, i) => {
          const verdict = clues[clue];
          const Icon = { yes: Check, near: Minus, no: null, up: ArrowUp, down: ArrowDown }[verdict];
          return (
            <motion.div key={clue} initial={{ rotateX: 90 }} animate={{ rotateX: 0 }} transition={{ delay: 0.08 * i, duration: 0.25 }} className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-lg border px-0.5 py-1 text-center ${TONES[verdict]}`}>
              <dt className="text-[0.625rem] leading-tight sm:text-xs">{HEADS[clue]}</dt>
              <dd className={`w-full leading-tight font-bold break-words sm:text-sm ${valueOf(card, clue).split(' ').some((word) => word.length > 8) ? 'text-[0.59375rem] tracking-tight' : 'text-[0.6875rem]'}`}>
                {valueOf(card, clue)}
                {Icon && <Icon aria-hidden="true" className="mx-auto h-3.5 w-3.5" strokeWidth={3} />}
                <span className="sr-only">, {SAID[verdict]}</span>
              </dd>
            </motion.div>
          );
        })}
      </dl>
    </motion.li>
  );
}

function GuessBox({ without, left, onGuess }: { without: string[]; left: number; onGuess: (card: City) => void }) {
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const found = findFootballers(typed, without);
  useEffect(() => setActive(0), [typed]);
  const take = (card: City | undefined) => {
    if (!card) return;
    onGuess(card);
    setTyped('');
  };
  return (
    <div className="relative mt-4">
      <label htmlFor={`${listId}-box`} className={`text-sm font-semibold ${STRONG}`}>
        Who is it? {left} {left === 1 ? 'guess' : 'guesses'} left
      </label>
      <div className="relative mt-1.5">
        <Search aria-hidden="true" className={`absolute top-3.5 left-3.5 h-5 w-5 ${MUTED}`} />
        <input
          id={`${listId}-box`}
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={listId}
          aria-activedescendant={found.length > 0 ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          placeholder="Type a name"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => (found.length ? (i + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              take(found[active]);
            }
          }}
          className={`${FIELD} h-12 pl-11! placeholder-[#7A6D53] dark:placeholder-[#8A96A3]`}
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Footballers" className={`atlas-plate absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg ${found.length === 0 ? 'hidden' : ''}`}>
        {found.map((card, i) => (
          <li
            key={card.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault()} // the box keeps the focus
            onClick={() => take(card)}
            className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3.5 text-sm font-semibold ${STRONG} ${i === active ? 'bg-[#E8DCC2] dark:bg-[#1C2733]' : ''}`}
          >
            <CountryFlag country={card.country} isoCode={card.isoCode} label="" className="h-3.5 w-5 shrink-0" />
            {card.name}
          </li>
        ))}
      </ul>
      {typed.trim() && found.length === 0 && <p role="status" className={`mt-2 text-sm ${BODY}`}>Nobody by that name plays in Squadle.</p>}
    </div>
  );
}
