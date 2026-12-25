import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { FastForward, Play, RotateCcw, Trophy } from 'lucide-react';
import { playCup, type Cup, type CupMatch } from '../../engine/cup';
import type { Player } from '../../types/game';
import { playerInk } from '../../utils/ink';
import { audio } from '../../utils/sound';
import { AtlasButton } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';

const STRONG = 'text-[#1F2922] dark:text-[#EAE3D2]';
/** The final runs at this many minutes a tick. */
const MINUTES = 3;
const TICK_MS = 160;

/** The squads play it out: a bonus after the auction, with a table and a final to watch. */
export function CupView({ players, size }: { players: Player[]; size: number }) {
  const [round, setRound] = useState(0);
  const cup = useMemo(() => playCup(players, size, round), [players, size, round]);
  /** The minute of the final on show, or null before it starts. */
  const [minute, setMinute] = useState<number | null>(null);
  const reducedMotion = useReducedMotion();
  const end = !cup ? 0 : cup.final.penalties || cup.final.goals.some((g) => g.minute > 90) ? 120 : 90;
  const isRunning = minute !== null && minute < end;
  const isOver = minute !== null && minute >= end;

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setMinute((m) => Math.min(end, (m ?? 0) + MINUTES)), TICK_MS);
    return () => window.clearInterval(id);
  }, [isRunning, end]);

  const goalsSoFar = cup && minute !== null ? cup.final.goals.filter((g) => g.minute <= minute).length : 0;
  useEffect(() => {
    if (goalsSoFar > 0) audio.playBid(goalsSoFar);
  }, [goalsSoFar]);
  useEffect(() => {
    if (isOver) audio.playVictory();
  }, [isOver]);

  if (!cup) return null;
  const nameOf = (id: string) => players.find((p) => p.id === id);
  const winner = nameOf(cup.winnerId)!;

  return (
    <section className="mt-8" aria-labelledby="squadle-cup">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="squadle-cup" className={`${HEADING} text-2xl`}>The Squadle Cup</h2>
        <p className={`text-sm ${MUTED}`}>A bonus. The auction is already won.</p>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className={`atlas-plate rounded-xl p-5 sm:p-6 ${cup.table.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          <h3 className={`${HEADING} text-xl`}>The final</h3>
          <Scoreboard match={cup.final} nameOf={nameOf} minute={minute} isOver={isOver} />
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {minute === null ? (
              <AtlasButton variant="forest" onClick={() => setMinute(reducedMotion ? end : 0)}>
                <Play className="h-4 w-4" />
                <span>Kick off</span>
              </AtlasButton>
            ) : isRunning ? (
              <AtlasButton variant="paper" onClick={() => setMinute(end)}>
                <FastForward className="h-4 w-4" />
                <span>Final whistle</span>
              </AtlasButton>
            ) : (
              <AtlasButton
                variant="paper"
                onClick={() => {
                  setMinute(null);
                  setRound((r) => r + 1);
                }}
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play another cup</span>
              </AtlasButton>
            )}
            <p role="status" className={`flex items-center gap-2 text-sm font-semibold ${STRONG}`}>
              {isOver && (
                <>
                  <Trophy aria-hidden="true" className="h-4 w-4 text-[#8B5A2B] dark:text-[#E5B85B]" />
                  {winner.name} wins the cup.
                </>
              )}
            </p>
          </div>
          {isOver && cup.topScorer && (
            <p className={`mt-3 text-sm ${BODY}`}>
              Top scorer: <strong className={STRONG}>{cup.topScorer.name}</strong>, {cup.topScorer.goals} {cup.topScorer.goals === 1 ? 'goal' : 'goals'} for {nameOf(cup.topScorer.playerId)?.name}.
            </p>
          )}
        </div>
        {cup.table.length > 0 && <League cup={cup} nameOf={nameOf} />}
      </div>
    </section>
  );
}

type NameOf = (id: string) => Player | undefined;

function Scoreboard({ match, nameOf, minute, isOver }: { match: CupMatch; nameOf: NameOf; minute: number | null; isOver: boolean }) {
  const shown = match.goals.filter((g) => minute !== null && g.minute <= minute);
  const sides = [match.homeId, match.awayId];
  return (
    <>
      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
        {sides.map((id, i) => {
          const player = nameOf(id)!;
          return (
            <p key={id} className={`${HEADING} min-w-0 truncate text-xl sm:text-3xl ${i === 0 ? 'text-right' : 'order-last'}`} style={{ color: playerInk(player.color) }}>
              {player.name}
            </p>
          );
        })}
        <div className="text-center">
          <p className={`font-mono-tabular text-3xl font-bold whitespace-nowrap sm:text-5xl ${STRONG}`}>
            {minute === null ? '– : –' : sides.map((id) => shown.filter((g) => g.playerId === id).length).join(' : ')}
          </p>
          <p className={`mt-1 font-mono-tabular text-xs font-semibold ${MUTED}`}>
            {minute === null ? 'Kick-off next' : isOver ? (match.penalties ? `${match.penalties.join(' : ')} on penalties` : minute > 90 ? 'After extra time' : 'Full time') : `${minute}′`}
          </p>
        </div>
      </div>
      <ol className="mt-4 min-h-24 space-y-1.5 text-sm">
        {shown.map((goal, i) => {
          const player = nameOf(goal.playerId)!;
          return (
            <motion.li key={i} initial={{ opacity: 0, x: goal.playerId === match.homeId ? -8 : 8 }} animate={{ opacity: 1, x: 0 }} className={`flex items-baseline gap-2.5 ${BODY}`}>
              <span className="w-9 shrink-0 text-right font-mono-tabular font-semibold">{goal.minute}′</span>
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: player.color }} />
              <span>
                <strong className={STRONG}>{goal.scorer}</strong>
                {goal.assist && `, set up by ${goal.assist}`}
                <span className="sr-only">, for {player.name}</span>
              </span>
            </motion.li>
          );
        })}
        {isOver && shown.length === 0 && <li className={BODY}>Not one goal. The goalkeepers had their day.</li>}
      </ol>
    </>
  );
}

const CELL = 'px-1.5 py-2 text-right font-mono-tabular';

function League({ cup: { table, league }, nameOf }: { cup: Cup; nameOf: NameOf }) {
  return (
    <div className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-5">
      <h3 className={`${HEADING} text-xl`}>League phase</h3>
      <table className={`mt-3 w-full text-left text-sm ${BODY}`}>
        <thead className="text-xs font-semibold atlas-rule-b">
          <tr>
            <th scope="col" className="py-2">Squad</th>
            <th scope="col" className={CELL}><abbr title="Won, drawn, lost" className="no-underline">W-D-L</abbr></th>
            <th scope="col" className={CELL}>Goals</th>
            <th scope="col" className={CELL}>Points</th>
          </tr>
        </thead>
        <tbody>
          {table.map((row, i) => {
            const player = nameOf(row.playerId)!;
            return (
              <tr key={row.playerId} className="atlas-rule-b">
                <th scope="row" className={`max-w-32 truncate py-2 ${i < 2 ? `font-bold ${STRONG}` : 'font-medium'}`}>
                  <span aria-hidden="true" className="mr-2 inline-block h-2.5 w-2.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: player.color }} />
                  {player.name}
                </th>
                <td className={CELL}>{row.won}-{row.drawn}-{row.lost}</td>
                <td className={CELL}>{row.scored}:{row.conceded}</td>
                <td className={`${CELL} font-bold ${STRONG}`}>{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <details className={`mt-3 text-sm ${BODY}`}>
        <summary className="min-h-9 cursor-pointer py-1.5 font-semibold">All {league.length} matches</summary>
        <ul className="mt-1 space-y-1">
          {league.map((m) => (
            <li key={`${m.homeId}-${m.awayId}`} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{nameOf(m.homeId)?.name} – {nameOf(m.awayId)?.name}</span>
              <span className="font-mono-tabular font-semibold">{m.score.join(':')}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
