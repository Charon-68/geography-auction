import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { computeGameAnalytics, formatPoints } from '../../engine/auction';
import type { AuctionGameState } from '../../types/game';
import { BODY, HEADING, MUTED } from '../DailyView';
import { PlayerArt } from '../Tabletop';

/** The end of the evening: the winners on their podium. The tables and charts are on every phone. */
export function TvResults({ state, night }: { state: AuctionGameState; night: boolean }) {
  const { standings, allValuations } = useMemo(() => computeGameAnalytics(state.players, state.citiesPerPlayer, state.startingBudget), [state]);
  const [first, second] = standings;
  const best = [...allValuations].sort((a, b) => b.city.total - a.city.total)[0];
  const bargain = state.hotPotato ? undefined : [...allValuations].filter((v) => !v.isFreeAutoAward).sort((a, b) => b.valueGap - a.valueGap)[0];
  return (
    <div className="m-auto grid w-full max-w-[72rem] items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
      <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
        <PlayerArt players={standings.slice(0, 3).map((s) => ({ place: s.rank, color: s.player.color }))} night={night} className="aspect-[1.05/1] w-full" />
      </motion.div>
      <div>
        <h1 className={`${HEADING} text-6xl leading-tight`}>{second && second.rank === 1 ? 'A tie!' : `${first.player.name} wins!`}</h1>
        <ol className="mt-5">
          {standings.map(({ player, rank, totalScore }) => (
            <li key={player.id} className="atlas-rule-b flex items-center gap-4 py-2 text-2xl last:border-b-0">
              <span className={`font-mono-tabular w-8 font-semibold ${MUTED}`}>{rank}</span>
              <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: player.color }} />
              <span className="min-w-0 flex-1 truncate font-bold text-[#1F2922] dark:text-[#EAE3D2]">{player.name}</span>
              <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">{formatPoints(totalScore)}</span>
            </li>
          ))}
        </ol>
        <dl className={`mt-5 grid gap-x-8 gap-y-2 text-lg sm:grid-cols-2 ${BODY}`}>
          {best && <Fact label={state.mode === 'footballers' ? 'Best footballer' : 'Best place'} name={best.city.name} detail={`${best.ownerName}, ${formatPoints(best.city.total)} points`} />}
          {bargain && bargain.valueGap > 0 && <Fact label="Biggest steal" name={bargain.city.name} detail={`${bargain.ownerName}, for $${bargain.price}`} />}
        </dl>
      </div>
    </div>
  );
}

function Fact({ label, name, detail }: { label: string; name: string; detail: string }) {
  return (
    <div className="min-w-0">
      <dt>{label}</dt>
      <dd className="min-w-0">
        <strong className={`${HEADING} block truncate text-2xl`}>{name}</strong>
        <span className="block truncate">{detail}</span>
      </dd>
    </div>
  );
}
