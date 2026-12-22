import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { formatClock, MODE_LABELS, quizTotal, raceQuiz, REGION_LABELS } from '../../engine/mapple';
import type { Racer, RoomSnapshot } from '../../types/multiplayer';
import { audio } from '../../utils/sound';
import { AtlasButton } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';
import { QuizPlay } from './QuizPlay';
import { QuizResult } from './QuizResult';

const RESEND_MS = 3000;

interface RaceViewProps {
  snapshot: RoomSnapshot;
  playerId: string | null;
  isHost: boolean;
  onAnswers: (answers: string[], done: boolean) => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

/** Everything about one race is thrown away when the next one starts. */
export function RaceView(props: RaceViewProps) {
  return <Race key={props.snapshot.race!.seed} {...props} />;
}

function Race({ snapshot, playerId, isHost, onAnswers, onPlayAgain, onBackToLobby }: RaceViewProps) {
  const race = snapshot.race!;
  const { mode, region } = snapshot.settings.quiz!;
  const quiz = useMemo(() => raceQuiz({ mode, region }, race.seed), [mode, region, race.seed]);
  /** The start by this device's clock, which may be minutes off the server's. */
  const [startedAt] = useState(() => race.startsAt - snapshot.serverTime + Date.now());
  const [initialAnswers] = useState(() => snapshot.myAnswers ?? []);
  const [finished, setFinished] = useState<{ answers: string[]; timeMs: number } | null>(null);
  const title = `Race · ${MODE_LABELS[mode]} · ${REGION_LABELS[region]}`;

  const me = race.racers.find((r) => r.id === playerId);
  const isDone = finished !== null || me?.timeMs != null || race.over;

  // The server has to hear that this player is done, or everyone waits for the clock.
  const mustReport = finished !== null && me?.timeMs == null && !race.over;
  useEffect(() => {
    if (!mustReport) return;
    const report = () => onAnswers(finished!.answers, true);
    report();
    const timer = window.setInterval(report, RESEND_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mustReport]);

  const standings = <Standings snapshot={snapshot} playerId={playerId} total={quizTotal(quiz)} />;

  if (isDone) {
    return (
      <QuizResult
        quiz={quiz}
        title={title}
        answers={finished?.answers ?? snapshot.myAnswers ?? []}
        timeMs={me?.timeMs ?? finished?.timeMs ?? quiz.limitMs!}
        headline={race.over ? placeOf(me, race.racers) : 'Done. Waiting for the others.'}
        actions={
          isHost ? (
            <>
              {race.over && <AtlasButton variant="forest" onClick={onPlayAgain} aria-keyshortcuts="N">Race again</AtlasButton>}
              <AtlasButton variant="paper" onClick={onBackToLobby}>{race.over ? 'Change the game' : 'End the race'}</AtlasButton>
            </>
          ) : (
            race.over && <span className={`self-center text-sm font-semibold ${BODY}`}>Waiting for host…</span>
          )
        }
        aside={standings}
      />
    );
  }

  return (
    <Countdown until={startedAt} title={title}>
      <QuizPlay
        quiz={quiz}
        title={title}
        startedAt={startedAt}
        initialAnswers={initialAnswers}
        onAnswer={(answers) => onAnswers(answers, false)}
        onFinish={(answers, timeMs) => setFinished({ answers, timeMs })}
        aside={<section className="atlas-plate rounded-xl p-4 sm:p-5">{standings}</section>}
      />
    </Countdown>
  );
}

function isAhead(a: Racer, b: Racer): boolean {
  return a.score > b.score || (a.score === b.score && (a.timeMs ?? 0) < (b.timeMs ?? 0));
}

function placeOf(me: Racer | undefined, racers: Racer[]): string {
  if (!me) return 'The race is over.';
  const place = 1 + racers.filter((r) => isAhead(r, me)).length;
  if (racers.length === 1) return 'You finished.';
  if (racers.some((r) => r !== me && !isAhead(r, me) && !isAhead(me, r))) return `Tied for ${ordinal(place)}.`;
  return place === 1 ? 'You won.' : `${ordinal(place)} of ${racers.length}.`;
}

function ordinal(n: number): string {
  return ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`;
}

function Countdown({ until, title, children }: { until: number; title: string; children: React.ReactNode }) {
  const [left, setLeft] = useState(() => Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    audio.playCountTick(1 - left / 4);
    const timer = window.setTimeout(() => setLeft(Math.ceil((until - Date.now()) / 1000)), Math.max(20, until - Date.now() - (left - 1) * 1000));
    return () => window.clearTimeout(timer);
  }, [left, until]);

  if (left <= 0) return children;
  return (
    <div className="flex min-h-[70svh] flex-col items-center justify-center gap-4 px-4 text-center">
      <p className={`text-base font-semibold ${BODY}`}>{title}</p>
      <motion.p
        key={left}
        initial={{ opacity: 0, scale: 1.5 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className={`${HEADING} text-8xl leading-none sm:text-9xl`}
      >
        {left}
      </motion.p>
      <p role="status" className={`text-sm ${MUTED}`}>Get ready</p>
    </div>
  );
}

function Standings({ snapshot, playerId, total }: { snapshot: RoomSnapshot; playerId: string | null; total: number }) {
  const race = snapshot.race!;
  return (
    <div>
      <h2 className={`${HEADING} text-xl`}>{race.over ? 'Final standings' : 'Standings'}</h2>
      <ol className="mt-2">
        {race.racers.map((racer) => {
          const member = snapshot.members.find((m) => m.id === racer.id);
          return (
            <motion.li key={racer.id} layout="position" transition={{ duration: 0.3 }} className="py-2 atlas-rule-b last:border-b-0">
              <div className="flex items-baseline gap-2.5 text-sm">
                <span aria-hidden="true" className="h-3 w-3 shrink-0 self-center rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: member?.color }} />
                <span className={`min-w-0 flex-1 truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2] ${member?.connected ? '' : 'opacity-60'}`}>
                  {member?.name}
                  {racer.id === playerId && <span className={`ml-1.5 text-xs font-medium ${MUTED}`}>You</span>}
                </span>
                {racer.timeMs !== null && <span className={`font-mono-tabular text-xs ${MUTED}`}>{formatClock(racer.timeMs)}</span>}
                <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {racer.score}/{total}
                </span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--atlas-track)]">
                <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(racer.answered / total) * 100}%`, backgroundColor: member?.color }} />
              </div>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
