import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatPoints, scoreInsight } from '../../engine/auction';
import type { AcquiredCity, AuctionGameState, Player } from '../../types/game';
import type { RoomSnapshot } from '../../types/multiplayer';
import { portfolioScore } from '../../engine/football';
import { WORDS } from '../../utils/words';
import { playerInk } from '../../utils/ink';
import { BODY, HEADING, MUTED } from '../DailyView';
import { LocationPostcard } from '../LocationPostcard';
import { useCountUp } from '../RevealCeremony';

const INK = 'text-[#1F2922] dark:text-[#EAE3D2]';

/** The scores come out one by one: the place and its number, and what that does to the table. */
export function TvReveal({ snapshot }: { snapshot: RoomSnapshot }) {
  const state = snapshot.gameState!;
  const { players, hotPotato, revealedCityIds } = state;
  const sync = snapshot.revealSync;
  const lots = useMemo(() => new Map(players.flatMap((owner) => owner.cities.map((lot) => [lot.city.id, { lot, owner }] as const))), [players]);
  const open = new Set(revealedCityIds);
  const isDone = revealedCityIds.length >= lots.size;
  const active = sync?.activeRevealId ? lots.get(sync.activeRevealId) : undefined;
  const shown = active ?? lots.get((!isDone && sync?.nextRevealId) || revealedCityIds.at(-1) || '') ?? [...lots.values()][0];
  const isOpen = open.has(shown.lot.city.id);

  const rows = players
    .map((player) => ({ player, score: portfolioScore(player.cities.flatMap(({ city }) => (open.has(city.id) ? [city] : [])), state.citiesPerPlayer), left: player.cities.filter(({ city }) => !open.has(city.id)).length }))
    .sort((a, b) => b.score - a.score);
  const best = Math.max(rows[0].score, 1);

  return (
    <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[1.22fr_1fr]">
      <h1 className="sr-only">{isDone && !active ? 'Final scores' : 'The scores'}</h1>
      <div className="tv-postcard flex min-h-72 flex-col">
        <AnimatePresence mode="wait">
          <motion.div key={shown.lot.city.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="flex-1">
            <LocationPostcard
              name={shown.lot.city.name}
              country={shown.lot.city.country}
              region={shown.lot.city.region}
              isoCode={shown.lot.city.isoCode}
              kind={WORDS[state.mode].kind}
              aspectClass="h-full"
              showCaption={false}
              overlayTitle
              overlayEyebrow={<OwnerTag player={shown.owner} />}
              className="h-full"
            />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="flex min-h-0 flex-col gap-4">
        <section
          className="atlas-plate flex min-h-44 flex-col justify-center rounded-xl px-6 py-4 transition-colors duration-300"
          style={{ backgroundColor: `color-mix(in srgb, ${shown.owner.color} 13%, var(--atlas-plate))`, borderColor: shown.owner.color }}
        >
          {isOpen ? (
            <Verdict key={shown.lot.city.id} {...shown} state={state} gap={sync?.revealedValueGaps?.[shown.lot.city.id] ?? 0} isFast={sync?.paceMode === 'fast'} isCounting={Boolean(active)} isJudged={!active || sync?.beat === 'verdict'} />
          ) : (
            <div className="flex items-baseline justify-between gap-6">
              <p className={`${HEADING} text-4xl`}>Next</p>
              {!hotPotato && <Paid lot={shown.lot} />}
            </div>
          )}
        </section>
        <ol className="flex min-h-0 flex-1 flex-col">
          {rows.map(({ player, score, left }) => (
            <motion.li key={player.id} layout="position" transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="flex max-h-20 min-h-10 flex-1 flex-col justify-center">
              <div className="flex items-baseline gap-3">
                <span className={`min-w-0 flex-1 truncate text-xl font-bold ${INK}`}>{player.name}</span>
                <span className={`text-base font-semibold ${MUTED}`}>{left > 0 && `${left} left`}</span>
                <span className={`font-mono-tabular w-20 text-right text-2xl leading-none font-bold ${INK}`}>{formatPoints(score)}</span>
              </div>
              <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--atlas-track)]">
                <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${(score / best) * 100}%`, backgroundColor: player.color }} />
              </div>
            </motion.li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function OwnerTag({ player }: { player: Player }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-2xl font-bold text-[#FAF4E6]">
      <span aria-hidden="true" className="h-5 w-5 rounded-sm border border-[#FAF4E6]" style={{ backgroundColor: player.color }} />
      {player.name}
    </span>
  );
}

const Paid = ({ lot }: { lot: AcquiredCity }) => <p className={`font-mono-tabular text-2xl font-bold ${INK}`}>Paid ${lot.isFreeAutoAward ? 0 : lot.price}</p>;

interface VerdictProps {
  lot: AcquiredCity;
  owner: Player;
  state: AuctionGameState;
  /** Fair value less the price, from the server. */
  gap: number;
  isFast: boolean;
  isCounting: boolean;
  isJudged: boolean;
}

function Verdict({ lot, owner, state, gap, isFast, isCounting, isJudged }: VerdictProps) {
  const score = useCountUp(lot.city.total, isFast ? 350 : 500, lot.city.id, isCounting);
  return (
    <>
      <div className="flex items-end justify-between gap-6">
        <p className="font-mono-tabular text-8xl leading-none font-bold" style={{ color: playerInk(owner.color) }}>
          {formatPoints(score)}
        </p>
        {!state.hotPotato && (
          <div className="text-right">
            <Paid lot={lot} />
            <p className={`font-mono-tabular text-2xl font-bold transition-opacity duration-300 ${isJudged ? '' : 'opacity-0'} ${gap > 0 ? 'text-[#2E5A3E] dark:text-[#6EC292]' : gap < 0 ? 'text-[#A03D2A] dark:text-[#E5836B]' : MUTED}`}>
              {gap >= 0 ? `+$${gap} steal` : `−$${-gap} overpaid`}
            </p>
          </div>
        )}
      </div>
      <p className={`mt-3 text-lg leading-snug transition-opacity duration-300 ${isJudged ? '' : 'opacity-0'} ${BODY}`}>{scoreInsight(lot.city, state.commission, state.taste)}</p>
    </>
  );
}

/** The last places are handed out for nothing, one envelope at a time. */
export function TvFreePicks({ snapshot }: { snapshot: RoomSnapshot }) {
  const state = snapshot.gameState!;
  const { playerId, playerName, cities } = state.autoAwardQueue!;
  const sync = snapshot.autoAwardSync;
  const owner = state.players.find((p) => p.id === playerId);
  const latest = cities.find((city) => city.id === sync?.latestCityId);
  const columns = cities.length < 4 ? cities.length : cities.length === 4 ? 2 : cities.length < 7 ? 3 : 4;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <div>
        <p className="flex items-center gap-2.5 text-2xl font-bold" style={{ color: owner && playerInk(owner.color) }}>
          <span aria-hidden="true" className="h-5 w-5 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: owner?.color }} />
          {playerName}
        </p>
        <h1 className={`${HEADING} truncate text-5xl leading-tight`}>{latest ? `${latest.name}, for free` : cities.length === 1 ? 'One free pick' : `${cities.length} free picks`}</h1>
      </div>
      <ul className={`min-h-0 flex-1 gap-4 ${cities.length === 1 ? 'tv-postcard mx-auto w-2/3' : 'tv-cards'} grid auto-rows-fr`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {cities.map((city, i) => {
          const isSpinning = sync?.rouletteIdx === i;
          return sync?.revealedIds.includes(city.id) ? (
            <motion.li key={city.id} initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 280, damping: 22 }} className="min-h-0">
              <LocationPostcard name={city.name} country={city.country} region={city.region} isoCode={city.isoCode} kind={WORDS[state.mode].kind} aspectClass="h-full" showCaption={false} overlayTitle className="h-full" />
            </motion.li>
          ) : (
            <li
              key={`sealed-${city.id}`}
              className={`atlas-postcard-frame flex min-h-0 items-center justify-center rounded-md p-4 text-center ${isSpinning ? 'bg-[#FFF5D6] dark:bg-[#2A2315]' : 'atlas-crosshatch bg-[#EDE2CA] dark:bg-[#161F29]'} ${isSpinning && sync?.rouletteHolding ? 'atlas-stamp-shake' : ''}`}
            >
              <span className={`${HEADING} text-3xl`}>{isSpinning ? sync?.rouletteLabel : i + 1}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
