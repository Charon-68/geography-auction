import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { ChallengeRow } from '../../engine/challenge';
import { formatClock, quizForBoard, quizTotal, titleOf, type QuizPick } from '../../engine/mapple';
import { finishRankedQuiz, loadChallenge, startChallenge } from '../../services/mapple';
import { loadChallengeRun, storeChallengeRun, type ChallengeRun } from '../../utils/mappleSave';
import { countPlay } from '../../utils/notes';
import { loadSettings, storeSettings } from '../../utils/settings';
import { audio } from '../../utils/sound';
import { AtlasButton, FIELD } from '../AtlasControls';
import { BODY, HEADING, MUTED } from '../DailyView';
import type { MapplePhase } from './MappleView';
import { mapSize, QuizMap } from './QuizMap';
import { QuizPlay } from './QuizPlay';
import { QuizResult } from './QuizResult';

export const challengeUrl = (code: string) => `${window.location.origin}/c/${code}`;
const titleOfBoard = (board: string) => {
  const [mode, region] = board.split('_');
  return titleOf({ mode, region } as QuizPick);
};

interface ChallengeViewProps {
  code: string;
  onPhase: (phase: MapplePhase) => void;
  onAllGames: () => void;
}

/** A friend's finished quiz, opened from a link: the same questions, one go, one table. */
export function ChallengeView({ code, onPhase, onAllGames }: ChallengeViewProps) {
  const { user, authReady } = useAuth();
  const [board, setBoard] = useState<string | null>(null);
  const [rows, setRows] = useState<ChallengeRow[]>([]);
  const [run, setRun] = useState<ChallengeRun | null>(() => loadChallengeRun(code));
  const [isPlaying, setIsPlaying] = useState(false);
  const [name, setName] = useState(() => loadSettings().onlineName);
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const quiz = useMemo(() => (run ? quizForBoard(run.board, run.seed) : board ? quizForBoard(board, '') : null), [run?.board, run?.seed, board]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onPhase(isPlaying ? 'open' : 'home'), [isPlaying, onPhase]);

  const update = (next: ChallengeRun) => {
    setRun(next);
    storeChallengeRun(code, next);
  };

  useEffect(() => {
    let active = true;
    setMessage(null);
    void loadChallenge(code).then((answer) => {
      if (!active) return;
      if ('message' in answer) return setMessage(answer.message);
      setBoard(answer.board);
      setRows((had) => (had.length > answer.rows.length ? had : answer.rows)); // our own go may have arrived meanwhile
    });
    return () => {
      active = false;
    };
  }, [code, attempt]);

  const send = async (done: ChallengeRun) => {
    setMessage(null);
    const answer = await finishRankedQuiz(user, { ticket: done.ticket!, answers: done.answers, timeMs: done.timeMs! }, name);
    if ('rows' in answer) {
      setRows(answer.rows);
      update({ ...done, rowId: answer.rowId });
    } else if ('message' in answer) setMessage(answer.message);
  };

  // A go that never reached the server is sent on the next visit.
  useEffect(() => {
    if (authReady && run?.ticket && run.timeMs !== null && !run.rowId) void send(run);
  }, [authReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    if (!user) storeSettings({ onlineName: name.trim() });
    if (!run) {
      setIsBusy(true);
      setMessage(null);
      const opened = await startChallenge(code);
      setIsBusy(false);
      if ('message' in opened) return setMessage(opened.message);
      update({ ...opened, startedAt: Date.now(), answers: [], timeMs: null });
      countPlay('challenge');
    }
    audio.playReveal();
    setIsPlaying(true);
    window.scrollTo({ top: 0 });
  };

  if (run && quiz && isPlaying && run.timeMs === null) {
    return (
      <QuizPlay
        quiz={quiz}
        title={titleOfBoard(run.board)}
        startedAt={run.startedAt}
        initialAnswers={run.answers}
        onAnswer={(answers) => update({ ...run, answers })}
        onFinish={(answers, timeMs) => {
          audio.playVictory();
          countPlay('challenge', 'finish');
          const done = { ...run, answers, timeMs };
          update(done);
          setIsPlaying(false);
          void send(done);
        }}
      />
    );
  }

  if (run?.timeMs != null && quiz) {
    const place = rows.findIndex((r) => r.id === run.rowId);
    const rival = rows[place === 0 ? 1 : 0];
    return (
      <QuizResult
        quiz={quiz}
        title={titleOfBoard(run.board)}
        answers={run.answers}
        timeMs={run.timeMs}
        headline={place < 0 || !rival ? undefined : place === 0 ? `You beat ${rival.displayName}.` : `${rival.displayName} is still ahead.`}
        challenge={{ url: challengeUrl(code) }}
        actions={<AtlasButton variant="paper" onClick={onAllGames}>All games</AtlasButton>}
        aside={
          <>
            {message && (
              <div role="status" className={`mb-4 text-sm ${BODY}`}>
                <p>{message}</p>
                {!run.rowId && run.ticket && <AtlasButton variant="paper" size="sm" className="mt-3" onClick={() => void send(run)}>Try again</AtlasButton>}
              </div>
            )}
            <ChallengeTable rows={rows} mine={run.rowId} />
          </>
        }
      />
    );
  }

  const [first] = rows;
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-8 lg:px-10 lg:py-12">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
        {quiz && <QuizMap region={quiz.region} marks={{}} className={`max-lg:hidden lg:col-span-7 ${mapSize(quiz.region)}`} />}
        <motion.form
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className={`atlas-plate rounded-xl p-5 sm:p-8 ${quiz ? 'lg:col-span-5' : 'lg:col-span-6 lg:col-start-4'}`}
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          {first && quiz ? (
            <>
              <p className={`text-sm font-medium ${MUTED}`}>{titleOfBoard(run?.board ?? board!)}</p>
              <h1 className={`${HEADING} mt-1 text-3xl leading-tight text-balance break-words sm:text-4xl`}>
                {first.displayName} got {first.score} of {first.total}.
              </h1>
              <p className={`mt-3 text-base leading-relaxed ${BODY}`}>
                In {formatClock(first.timeMs)}. You get the same {quizTotal(quiz)} {quiz.questions ? 'questions' : 'countries'}, one try and {formatClock(quiz.limitMs!)}.
              </p>
              {!user && !run && (
                <label className="mt-5 block text-sm font-semibold">
                  Your name
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={22} required autoComplete="nickname" className={`mt-1.5 h-12 ${FIELD}`} />
                </label>
              )}
              <AtlasButton type="submit" variant="forest" size="lg" disabled={isBusy} aria-keyshortcuts="Enter" className="mt-5 w-full text-base">
                <span>{isBusy ? 'Starting…' : run ? 'Carry on' : 'Beat that'}</span>
                <ArrowRight className="h-4 w-4" />
              </AtlasButton>
              {message && <p role="alert" className={`mt-3 text-sm ${BODY}`}>{message}</p>}
              {rows.length > 1 && (
                <div className="mt-6 pt-5 atlas-rule-t">
                  <ChallengeTable rows={rows} />
                </div>
              )}
            </>
          ) : message ? (
            <div role="alert">
              <h1 className={`${HEADING} text-2xl`}>No challenge here</h1>
              <p className={`mt-2 text-base ${BODY}`}>{message}</p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <AtlasButton variant="paper" onClick={() => setAttempt((n) => n + 1)}>Try again</AtlasButton>
                <AtlasButton variant="forest" onClick={onAllGames}>All games</AtlasButton>
              </div>
            </div>
          ) : (
            <p role="status" className={`atlas-late py-10 text-center text-sm ${BODY}`}>Fetching the challenge. The server may need up to a minute to wake.</p>
          )}
        </motion.form>
      </div>
    </section>
  );
}

function ChallengeTable({ rows, mine }: { rows: ChallengeRow[]; mine?: string }) {
  return (
    <>
      <h2 className={`${HEADING} text-xl`}>The table</h2>
      <ol className="mt-2">
        {rows.map((row, i) => (
          <li key={row.id} className={`flex items-baseline gap-3 py-2 text-sm atlas-rule-b last:border-b-0 ${row.id === mine ? 'rounded-md bg-[#FFF5D6] px-2 dark:bg-[#2E2514]' : ''}`}>
            <span className={`w-5 font-mono-tabular ${MUTED}`}>{i + 1}</span>
            <span className="min-w-0 flex-1 truncate font-semibold">{row.displayName}</span>
            <span className={`font-mono-tabular text-xs ${MUTED}`}>{formatClock(row.timeMs)}</span>
            <span className="font-mono-tabular font-bold">
              {row.score}/{row.total}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
