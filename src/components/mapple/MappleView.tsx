import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Compass } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  boardOf, buildQuiz, dailyBoard, DAILY_QUESTIONS, formatClock, isQuick, missedCodes, practiceQuiz, quizForBoard, quizTotal, REGION_LABELS, scoreQuiz, titleOf,
  type Quiz, type QuizMode, type QuizPick, type QuizRegion,
} from '../../engine/mapple';
import { finishRankedQuiz, saveChallenge, startRankedQuiz } from '../../services/mapple';
import { loadBest, loadDailyRun, recordBest, storeChallengeRun, storeDailyRun, type MappleRun } from '../../utils/mappleSave';
import { countPlay } from '../../utils/notes';
import { loadSettings, storeSettings } from '../../utils/settings';
import { audio } from '../../utils/sound';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { BODY, formatDay, HEADING, hoursUntilNextDaily, MUTED, useDailyPlayer } from '../DailyView';
import { challengeUrl } from './ChallengeView';
import { QuizBoard } from './QuizBoard';
import { mapSize, QuizMap } from './QuizMap';
import { QuizPicker } from './QuizPicker';
import { QuizPlay } from './QuizPlay';
import { QuizResult } from './QuizResult';

export { ChallengeView } from './ChallengeView';
export { LearnView } from './LearnView'; // same download as the rest of Mapple
export { RaceView } from './RaceView';

type Format = 'solo' | 'daily' | 'race';
/** What leaving would interrupt: nothing on the home screen, and a running solo game cannot be continued. */
export type MapplePhase = 'home' | 'playing' | 'open';

type Screen =
  | { kind: 'home' }
  | { kind: 'ranked'; round: number }
  | { kind: 'practice'; round: number; quiz: Quiz; title: string; startedAt: number; end?: { answers: string[]; timeMs: number } };

const dayOf = (board: string) => board.slice('daily_'.length);

interface MappleViewProps {
  onPhase: (phase: MapplePhase) => void;
  /** Opens on the daily, for a crew that plays it. */
  startsDaily: boolean;
  /** Goes back to the list of games whenever this changes. */
  homeSignal: number;
  region: QuizRegion;
  onRegionChange: (region: QuizRegion) => void;
  onLearn: () => void;
  onOpenCloud: () => void;
  onClearError: () => void;
  /** The form that opens or joins a room, for the chosen game. */
  renderRace: (pick: QuizPick) => ReactNode;
}

export function MappleView({ onPhase, startsDaily, homeSignal, region, onRegionChange, onLearn, onOpenCloud, onClearError, renderRace }: MappleViewProps) {
  const { user } = useAuth();
  const player = useDailyPlayer();
  const [format, setFormat] = useState<Format>(startsDaily ? 'daily' : 'solo');
  const [mode, setMode] = useState<QuizMode>('all');
  const pick: QuizPick = { mode, region };
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });
  const [run, setRun] = useState<MappleRun | null>(null);
  const [isBest, setIsBest] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [guestName, setGuestName] = useState(() => loadSettings().onlineName);

  const isDaily = run?.board.startsWith('daily_') ?? false;
  const quiz = useMemo(() => (run ? quizForBoard(run.board, run.seed) : null), [run?.board, run?.seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const phase: MapplePhase =
    screen.kind === 'home' ? 'home' : screen.kind === 'ranked' && !isDaily && run?.timeMs === null ? 'playing' : 'open';
  useEffect(() => onPhase(phase), [phase, onPhase]);
  useEffect(() => setScreen({ kind: 'home' }), [homeSignal]);

  const update = (next: MappleRun) => {
    setRun(next);
    if (next.board.startsWith('daily_')) storeDailyRun(next);
  };

  const open = (next: Screen) => {
    setScreen(next);
    window.scrollTo({ top: 0 });
  };

  // Another player has their own daily, or takes a guest's along.
  useEffect(() => {
    if (!isDaily || screen.kind === 'home') return;
    const saved = loadDailyRun(player);
    if (saved) update(saved);
    else setRun(null);
    if (saved?.startedAt !== run?.startedAt) setScreen(saved ? { kind: 'ranked', round: Date.now() } : { kind: 'home' });
  }, [player]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (board: string) => {
    const saved = board.startsWith('daily_') ? loadDailyRun(player) : null;
    if (saved) {
      update(saved);
      open({ kind: 'ranked', round: Date.now() });
      return;
    }
    setIsStarting(true);
    const ranked = await startRankedQuiz(board);
    setIsStarting(false);
    setIsBest(false);
    update({ board, seed: ranked?.seed ?? String(Math.random()), ticket: ranked?.ticket ?? null, startedAt: Date.now(), answers: [], timeMs: null, uid: board.startsWith('daily_') ? user?.uid : undefined });
    countPlay(board.startsWith('daily_') ? 'quizDaily' : 'quiz');
    audio.playReveal();
    open({ kind: 'ranked', round: Date.now() });
  };

  const practise = (from: Quiz, answers: string[]) => {
    const missed = new Set(missedCodes(from, answers));
    // "Name them all" has no questions of its own, so its gaps come back lit up on the map.
    const questions = from.questions?.filter((q) => missed.has(q.code)) ?? buildQuiz('name', from.region, String(Math.random())).questions!.filter((q) => missed.has(q.code));
    audio.playReveal();
    open({ kind: 'practice', round: Date.now(), quiz: practiceQuiz(questions, from.region), title: `Practice · ${REGION_LABELS[from.region]}`, startedAt: Date.now() });
  };

  const goHome = () => open({ kind: 'home' });

  const practiseButton = (from: Quiz, answers: string[]) => {
    const count = missedCodes(from, answers).length;
    return (
      count > 0 && (
        <AtlasButton variant="ocean" onClick={() => practise(from, answers)}>
          Practise {count === 1 ? 'the one' : `the ${count}`} you missed
        </AtlasButton>
      )
    );
  };

  if (screen.kind === 'practice') {
    const { quiz: practice, title, startedAt, end, round } = screen;
    return end ? (
      <QuizResult
        key={round}
        quiz={practice}
        title={title}
        answers={end.answers}
        timeMs={end.timeMs}
        actions={
          <>
            {practiseButton(practice, end.answers)}
            <AtlasButton variant="paper" onClick={goHome}>All games</AtlasButton>
          </>
        }
      />
    ) : (
      <QuizPlay
        key={round}
        quiz={practice}
        title={title}
        startedAt={startedAt}
        onFinish={(answers, timeMs) => {
          audio.playVictory();
          setScreen({ ...screen, end: { answers, timeMs } });
        }}
      />
    );
  }

  if (screen.kind === 'ranked' && run && quiz) {
    const title = isDaily ? `Daily · ${formatDay(dayOf(run.board))}` : titleOf(pick);
    if (run.timeMs === null) {
      return (
        <QuizPlay
          key={screen.round}
          quiz={quiz}
          title={title}
          startedAt={run.startedAt}
          initialAnswers={run.answers}
          onAnswer={(answers) => update({ ...run, answers })}
          onFinish={(answers, timeMs) => {
            audio.playVictory();
            countPlay(isDaily ? 'quizDaily' : 'quiz', 'finish');
            setIsBest(!isDaily && recordBest(run.board, { score: scoreQuiz(quiz, answers), timeMs }));
            update({ ...run, answers, timeMs });
          }}
        />
      );
    }
    return (
      <QuizResult
        key={screen.round}
        quiz={quiz}
        title={title}
        answers={run.answers}
        timeMs={run.timeMs}
        isBest={isBest}
        challenge={
          run.challenge
            ? {
                url: challengeUrl(run.challenge),
                onName: user || guestName ? undefined : (name) => {
                  storeSettings({ onlineName: name });
                  setGuestName(name);
                },
                save: async () => {
                  const rowId = await saveChallenge(user, run.signed!, loadSettings().onlineName);
                  if (rowId) storeChallengeRun(run.challenge!, { ...run, rowId });
                  return rowId !== null;
                },
              }
            : undefined
        }
        actions={
          <>
            {!isDaily && (
              <AtlasButton variant="forest" disabled={isStarting} onClick={() => void start(run.board)} aria-keyshortcuts="N">Play again</AtlasButton>
            )}
            {practiseButton(quiz, run.answers)}
            <AtlasButton variant="paper" onClick={goHome}>All games</AtlasButton>
          </>
        }
        aside={<RankedBoard run={run} onUpdate={update} onOpenCloud={onOpenCloud} />}
      />
    );
  }

  const shownRegion = format === 'daily' ? 'world' : pick.region;
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-8 lg:px-10 lg:py-12">
      <div className="grid grid-cols-1 items-start gap-5 sm:gap-8 lg:grid-cols-12 lg:gap-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-4">
            <h1 className={`${HEADING} leading-[1.03] tracking-tight`} style={{ fontSize: 'clamp(2.5rem, 4.9vw, 4.15rem)' }}>
              Mapple.
            </h1>
            <AtlasButton variant="ocean" silent onClick={onLearn}>
              <Compass className="h-[18px] w-[18px]" />
              Learn
            </AtlasButton>
          </div>
          <AtlasSegmented<Format>
            value={format}
            onChange={(next) => {
              onClearError();
              setFormat(next);
            }}
            options={[
              { value: 'solo', label: 'Solo' },
              { value: 'daily', label: 'Daily' },
              { value: 'race', label: 'Race friends' },
            ]}
            className="mt-4 sm:mt-6 max-sm:flex max-sm:[&>button]:grow max-sm:[&>button]:justify-center max-sm:[&>button]:px-2"
          />
          {format !== 'daily' && (
            <div className="mt-4 sm:mt-5">
              <QuizPicker
                value={pick}
                onChange={(next) => {
                  setMode(next.mode);
                  onRegionChange(next.region);
                }}
              />
            </div>
          )}
          <QuizMap region={shownRegion} marks={{}} className={`mt-6 max-lg:hidden ${mapSize(shownRegion)}`} />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="atlas-plate rounded-xl p-5 sm:p-8 lg:sticky lg:top-24 lg:col-span-5"
        >
          {format === 'race' ? (
            renderRace(pick)
          ) : (
            <StartPanel
              key={format}
              board={format === 'daily' ? dailyBoard() : boardOf(pick)}
              title={format === 'daily' ? formatDay(dayOf(dailyBoard())) : titleOf(pick)}
              dailyRun={format === 'daily' ? loadDailyRun(player) : null}
              isStarting={isStarting}
              onStart={(board) => void start(board)}
            />
          )}
        </motion.div>
      </div>
    </section>
  );
}

interface StartPanelProps {
  board: string;
  title: string;
  /** Today's daily, once it has been started. */
  dailyRun: MappleRun | null;
  isStarting: boolean;
  onStart: (board: string) => void;
}

function StartPanel({ board, title, dailyRun, isStarting, onStart }: StartPanelProps) {
  const isDaily = board.startsWith('daily_');
  const quiz = quizForBoard(board, '')!;
  const best = isDaily ? null : loadBest(board);
  return (
    <>
      <div className="flex items-baseline justify-between gap-4 pb-3 sm:pb-4 atlas-rule-b">
        <h2 className={`${HEADING} text-xl sm:text-2xl`}>{title}</h2>
        <span className={`font-mono-tabular text-sm font-semibold whitespace-nowrap ${MUTED}`}>{formatClock(quiz.limitMs!)}</span>
      </div>
      <p className={`mt-3 text-base leading-relaxed sm:mt-4 ${BODY}`}>
        {isDaily
          ? `${DAILY_QUESTIONS} questions about maps and flags, the same for everyone today. You get one try, and leaving does not stop the clock.`
          : `${quizTotal(quiz)} ${quiz.questions && isQuick(quiz.questions[0].kind) ? 'questions' : 'countries'}.${best ? ` Your best: ${best.score} in ${formatClock(best.timeMs)}.` : ''}`}
      </p>
      {dailyRun?.timeMs != null && (
        <p className={`mt-2 text-sm font-semibold ${BODY}`}>
          You got {scoreQuiz(quizForBoard(dailyRun.board, '')!, dailyRun.answers)} of {DAILY_QUESTIONS}. New questions in {hoursUntilNextDaily()}.
        </p>
      )}
      <AtlasButton variant="forest" size="lg" className="mt-4 w-full text-base sm:mt-5" disabled={isStarting} aria-keyshortcuts="Enter" onClick={() => onStart(board)}>
        <span>{isStarting ? 'Starting…' : dailyRun ? (dailyRun.timeMs === null ? 'Continue the daily' : 'See your result') : isDaily ? 'Play the daily' : 'Start'}</span>
        <ArrowRight className="h-4 w-4" />
      </AtlasButton>
      <div className="mt-6 pt-5 atlas-rule-t">
        <QuizBoard board={board} mine={dailyRun?.entry} />
      </div>
    </>
  );
}

/** Sends the finished run, says what became of it, and shows the board. */
function RankedBoard({ run, onUpdate, onOpenCloud }: { run: MappleRun; onUpdate: (run: MappleRun) => void; onOpenCloud: () => void }) {
  const { user } = useAuth();
  const [error, setError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { ticket, answers, timeMs, signed, entry } = run;
  const isDaily = run.board.startsWith('daily_');

  const save = useCallback(() => {
    const proof = signed ? { signed } : ticket ? { ticket, answers, timeMs: timeMs! } : null;
    return proof && finishRankedQuiz(user, proof);
  }, [user, signed, ticket, answers, timeMs]);

  useEffect(() => {
    if (entry || (signed && !user) || (isDaily && run.uid !== user?.uid)) return;
    let active = true;
    setError(null);
    void save()?.then((res) => {
      if (!active) return;
      if ('message' in res) setError(res);
      else if ('signed' in res) onUpdate({ ...run, signed: res.signed, challenge: res.challenge, ...('entry' in res && { entry: res.entry, uid: user?.uid }) });
    });
    return () => {
      active = false;
    };
    // One attempt per account and per press of "Try again"; the run itself is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, run.uid, entry, attempt]);

  // The server allows for the network, so its time can differ a little.
  const isMyRun = entry && Math.abs(entry.timeMs - timeMs!) < 5000 && entry.score === scoreQuiz(quizForBoard(run.board, run.seed)!, answers);
  return (
    <>
      <div role="status" className={`mb-4 text-sm ${BODY}`}>
        {entry
          ? isMyRun
            ? 'Your score is in.'
            : `Your ${isDaily ? 'first try today counts' : 'best here is still'}: ${entry.score} in ${formatClock(entry.timeMs)}.`
          : !ticket
            ? 'The server could not be reached when you started, so this game is not ranked.'
            : error
              ? error.message
              : user
                ? 'Saving your score…'
                : 'Sign in to put this score on the leaderboard.'}
      </div>
      {!user && !entry && ticket && !error && (
        <AtlasButton variant="ocean" size="sm" className="mb-5" onClick={onOpenCloud}>Sign in</AtlasButton>
      )}
      {error?.canRetry && (
        <AtlasButton variant="paper" size="sm" className="mb-5" onClick={() => setAttempt((n) => n + 1)}>Try again</AtlasButton>
      )}
      <QuizBoard board={run.board} mine={entry} />
    </>
  );
}
