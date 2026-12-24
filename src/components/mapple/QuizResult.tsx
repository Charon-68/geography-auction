import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Share2 } from 'lucide-react';
import { countryName, formatClock, isQuick, isRight, missedCodes, quizTotal, scoreQuiz, type Quiz } from '../../engine/mapple';
import { figureOf, reasonOf } from '../../engine/quickGames';
import { buildMappleShareText, shareText } from '../../utils/share';
import { AtlasButton, FIELD } from '../AtlasControls';
import { CountryFlag } from '../CountryFlag';
import { BODY, HEADING, MUTED } from '../DailyView';
import { Modal } from '../Modal';
import { CountryList } from './CountryList';
import { mapSize, QuizMap, type Mark } from './QuizMap';

function longestStreak(quiz: Quiz, answers: string[]): number {
  let [best, run] = [0, 0];
  quiz.questions?.forEach((q, i) => {
    run = isRight(q, answers[i]) ? run + 1 : 0;
    best = Math.max(best, run);
  });
  return best;
}

interface QuizResultProps {
  quiz: Quiz;
  title: string;
  answers: string[];
  timeMs: number;
  /** Replaces "48 of 54.", such as a place in a race. */
  headline?: string;
  isBest?: boolean;
  /** Makes Share send these very questions. `save` keeps them on the server, and says whether that worked. */
  challenge?: { url: string; save?: () => Promise<boolean>; /** For a guest who has not given a name yet. */ onName?: (name: string) => void };
  /** Buttons after Share. */
  actions: ReactNode;
  /** Shown beside the missed countries: a leaderboard or the standings. */
  aside?: ReactNode;
}

export function QuizResult({ quiz, title, answers, timeMs, headline, isBest = false, challenge, actions, aside }: QuizResultProps) {
  const reducedMotion = useReducedMotion();
  const shareName = challenge ? 'Challenge a friend' : 'Share';
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [isNaming, setIsNaming] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const total = quizTotal(quiz);
  const score = scoreQuiz(quiz, answers);
  const missed = missedCodes(quiz, answers);
  const streak = longestStreak(quiz, answers);

  const marks = useMemo(() => {
    const missedSet = new Set(missedCodes(quiz, answers));
    const asked = quiz.questions?.map((q) => q.code) ?? quiz.codes;
    return Object.fromEntries(asked.map((code): [string, Mark] => [code, missedSet.has(code) ? 'missed' : 'right']));
  }, [quiz, answers]);

  // The control that had focus is gone, so move on to the result.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  const handleShare = async () => {
    const saving = challenge?.save?.(); // not awaited yet: Safari opens the share sheet only right after the tap
    const outcome = await shareText(buildMappleShareText(title, quiz, answers, timeMs, challenge?.url ?? window.location.origin, challenge !== undefined));
    const isSaved = (await saving) ?? true;
    if (isSaved && outcome === 'shared') return;
    setShareNote(!isSaved ? 'Not saved. Try again' : outcome === 'copied' ? (challenge ? 'Link copied' : 'Copied') : 'Could not share');
    window.setTimeout(() => setShareNote(null), isSaved ? 1800 : 4000);
  };

  const stamp = score === total ? 'All right' : isBest ? 'New best' : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className={`text-sm font-medium ${MUTED}`}>{title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
            <h1 ref={headingRef} tabIndex={-1} className={`${HEADING} text-4xl focus:outline-none sm:text-5xl`}>
              {headline ?? `${score} of ${total}.`}
            </h1>
            {stamp && (
              <motion.span
                initial={reducedMotion ? false : { scale: 2.05, opacity: 0, rotate: -18 }}
                animate={{ scale: 1, opacity: 1, rotate: -5 }}
                transition={{ type: 'spring', stiffness: 400, damping: 18, delay: 0.2 }}
                className="atlas-stamp px-4 py-1.5 text-base text-[#A03D2A] sm:text-lg dark:text-[#E5836B]"
              >
                {stamp}
              </motion.span>
            )}
          </div>
          <p className={`mt-2 font-mono-tabular text-base ${BODY}`}>
            {headline && `${score} of ${total} · `}
            {formatClock(timeMs)} · {Math.round((score / total) * 100)}%{streak >= 3 && ` · ${streak} in a row`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <AtlasButton variant="mustard" onClick={() => (challenge?.onName ? setIsNaming(true) : void handleShare())}>
            <Share2 className="h-4 w-4" />
            <span aria-live="polite">{shareNote ?? shareName}</span>
          </AtlasButton>
          {actions}
        </div>
      </div>

      <Modal open={isNaming} onClose={() => setIsNaming(false)} label="Challenge a friend" className="max-w-md p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            challenge?.onName?.(String(new FormData(e.currentTarget).get('name')).trim());
            setIsNaming(false);
            void handleShare();
          }}
        >
          <h2 className={`${HEADING} text-2xl`}>Who is asking?</h2>
          <label className="mt-4 block text-sm font-semibold">
            Your name
            <input name="name" required maxLength={22} pattern=".*\S.*" autoComplete="nickname" data-autofocus className={`mt-1.5 h-12 ${FIELD}`} />
          </label>
          <AtlasButton type="submit" variant="mustard" size="lg" className="mt-5 w-full">
            <Share2 className="h-4 w-4" />
            Send the link
          </AtlasButton>
        </form>
      </Modal>

      <QuizMap region={quiz.region} marks={marks} className={`mt-6 ${mapSize(quiz.region)}`} />
      <p className={`mt-2 text-xs ${MUTED}`}>Green is right, red is missed. Tap a country to see its name.</p>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className={aside ? 'lg:col-span-7' : 'lg:col-span-12'}>
          {quiz.questions ? (
            <section className="atlas-plate rounded-xl p-5 sm:p-6">
              <h2 className={`${HEADING} text-xl`}>{missed.length === 0 ? 'Nothing missed' : `Missed (${missed.length})`}</h2>
              {missed.length > 0 && (
                <ul className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                  {quiz.questions.map((q, i) =>
                    isRight(q, answers[i]) ? null : (
                      <li key={q.code} className="flex items-center gap-3 py-2 atlas-rule-t">
                        <CountryFlag country={countryName(q.code)} isoCode={q.code} label="" className="h-6 w-9 shrink-0" />
                        <span className="min-w-0 text-sm">
                          <strong className="block truncate text-[#1F2922] dark:text-[#EAE3D2]">{countryName(q.code)}</strong>
                          {(isQuick(q.kind) || answers[i]) && (
                            <span className={`block truncate text-xs ${MUTED}`}>{q.kind === 'order' ? figureOf(q.code, q.by!) : isQuick(q.kind) ? reasonOf(q) : `You picked ${countryName(answers[i])}`}</span>
                          )}
                        </span>
                      </li>
                    )
                  )}
                </ul>
              )}
            </section>
          ) : (
            <CountryList quiz={quiz} answers={answers} showMissed />
          )}
        </div>
        {aside && <section className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-5">{aside}</section>}
      </div>
    </motion.div>
  );
}
