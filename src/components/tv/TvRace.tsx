import { useState } from 'react';
import { motion } from 'framer-motion';
import { formatClock, quizTotal, raceQuiz, titleOf } from '../../engine/mapple';
import type { RoomSnapshot } from '../../types/multiplayer';
import { HEADING, MUTED } from '../DailyView';
import { Countdown } from '../mapple/RaceView';
import { PlayerArt } from '../Tabletop';
import { useTicking, useTimeLeft } from './clock';

/** Everyone answers on their own phone at their own speed, so the TV shows who is ahead. */
export function TvRace({ snapshot, night }: { snapshot: RoomSnapshot; night: boolean }) {
  const race = snapshot.race!;
  const pick = snapshot.settings.quiz!;
  const total = quizTotal(raceQuiz(pick, race.seed));
  const [startedAt] = useState(() => race.startsAt - snapshot.serverTime + Date.now());
  const left = useTimeLeft(race.over ? null : race.endsAt, snapshot.serverTime);
  useTicking(left);
  const [first, second] = race.racers;
  const isTied = second && second.score === first.score && second.timeMs === first.timeMs;
  const nameOf = (id?: string) => snapshot.members.find((m) => m.id === id)?.name ?? '';

  return (
    <Countdown until={startedAt} title={titleOf(pick)}>
      <div className="m-auto w-full max-w-[64rem]">
        <div className="flex items-baseline justify-between gap-8">
          <h1 className={`${HEADING} truncate text-5xl leading-tight`}>
            {!race.over ? titleOf(pick) : !first?.score ? 'Nobody scored' : isTied ? 'A tie!' : `${nameOf(first.id)} wins!`}
          </h1>
          {left !== null && <p className={`font-mono-tabular text-5xl font-bold ${left <= 10_000 ? 'text-[#A03D2A] dark:text-[#E56A54]' : 'text-[#1F2922] dark:text-[#EAE3D2]'}`}>{formatClock(left)}</p>}
        </div>
        <ol className="mt-6">
          {race.racers.map((racer) => {
            const member = snapshot.members.find((m) => m.id === racer.id);
            return (
              <motion.li key={racer.id} layout="position" transition={{ duration: 0.35 }} className="atlas-rule-b flex items-center gap-4 py-1.5 last:border-b-0">
                <PlayerArt players={[{ place: 1, color: member?.color ?? '#66614F' }]} night={night} className="h-14 w-13 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2] ${member?.connected ? '' : 'opacity-60'}`}>{member?.name}</p>
                  <div aria-hidden="true" className="mt-1 h-2.5 overflow-hidden rounded-full bg-[var(--atlas-track)]">
                    <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(racer.answered / total) * 100}%`, backgroundColor: member?.color }} />
                  </div>
                </div>
                <p className={`font-mono-tabular w-20 text-right text-xl font-semibold ${MUTED}`}>{racer.timeMs !== null && formatClock(racer.timeMs)}</p>
                <p className="font-mono-tabular w-28 text-right text-4xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {racer.score}
                  <span className={`text-xl font-semibold ${MUTED}`}>/{total}</span>
                </p>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </Countdown>
  );
}
