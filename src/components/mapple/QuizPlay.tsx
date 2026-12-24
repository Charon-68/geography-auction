import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Flame, SkipForward, X } from 'lucide-react';
import { continuesName, exactCountry, guessCountry } from '../../engine/countryNames';
import { continentOf, countryName, formatClock, isComplete, isQuick, isRight, quizTotal, REGION_LABELS, scoreQuiz, type Quiz } from '../../engine/mapple';
import { promptOf, reasonOf } from '../../engine/quickGames';
import { isTextField, openDialog } from '../../utils/shortcuts';
import { audio } from '../../utils/sound';
import { AtlasButton } from '../AtlasControls';
import { CountryFlag } from '../CountryFlag';
import { BODY, HEADING, MUTED } from '../DailyView';
import { CountryList } from './CountryList';
import { Options } from './Options';
import { OrderBoard } from './OrderBoard';
import { mapSize, QuizMap, type Mark } from './QuizMap';

const REVEAL_MS = 1900;
/** Quick games give a reason after every answer, right or wrong. */
const REASON_MS = { right: 900, wrong: 2600 };
const FLASH_MS = 1100;

interface ClockProps {
  startedAt: number;
  limitMs: number | null;
  /** Set once the last answer is in. */
  stoppedAt: number | null;
  onExpire: () => void;
}

function Clock({ startedAt, limitMs, stoppedAt, onExpire }: ClockProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stoppedAt !== null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [stoppedAt]);

  const elapsed = Math.max(0, (stoppedAt ?? now) - startedAt);
  const expired = limitMs !== null && elapsed >= limitMs;
  useEffect(() => {
    if (expired) onExpire();
  }, [expired, onExpire]);

  // Rounded up, so the clock reads 0:00 only when the time is gone.
  const shown = limitMs === null ? elapsed : Math.ceil(Math.max(0, limitMs - elapsed) / 1000) * 1000;
  const isLow = limitMs !== null && shown <= 20_000;
  const lastSeconds = limitMs !== null && stoppedAt === null && shown <= 5000 ? shown / 1000 : 0;
  useEffect(() => {
    if (lastSeconds > 0) audio.playClock(lastSeconds);
  }, [lastSeconds]);
  return (
    <span
      role="timer"
      aria-label={limitMs === null ? 'Time so far' : 'Time left'}
      className={`font-mono-tabular text-2xl font-bold sm:text-3xl ${isLow ? 'text-[#A03D2A] dark:text-[#E5836B]' : 'text-[#1F2922] dark:text-[#EAE3D2]'}`}
    >
      {formatClock(shown)}
    </span>
  );
}

function streakOf(quiz: Quiz, answers: string[]): number {
  let streak = 0;
  for (let i = answers.length - 1; i >= 0 && quiz.questions && isRight(quiz.questions[i], answers[i]); i--) streak++;
  return streak;
}

interface QuizPlayProps {
  quiz: Quiz;
  title: string;
  /** When the clock started, by this device's clock. */
  startedAt: number;
  initialAnswers?: string[];
  onAnswer?: (answers: string[]) => void;
  /** Called once: everything is answered, the time is up, or the player gave up. */
  onFinish: (answers: string[], timeMs: number) => void;
  /** Shown beside the game, such as the standings of a race. */
  aside?: ReactNode;
}

export function QuizPlay({ quiz, title, startedAt, initialAnswers = [], onAnswer, onFinish, aside }: QuizPlayProps) {
  const { questions, limitMs } = quiz;
  const [answers, setAnswers] = useState(initialAnswers);
  /** The answered question still on show, with what was picked. */
  const [reveal, setReveal] = useState<{ index: number; given: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<{ id: number; text: string; bad?: boolean } | null>(null);
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const [isGivingUp, setIsGivingUp] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** An accepted name still in the box because it may grow into a longer one, as Niger into Nigeria. */
  const kept = useRef('');
  const ended = useRef(false);

  const index = reveal?.index ?? answers.length;
  const question = questions?.[index];
  const kind = question?.kind ?? 'all';
  const isTyped = kind === 'all' || kind === 'name' || kind === 'flag';
  const hasMap = kind === 'all' || kind === 'find' || kind === 'name' || kind === 'border';
  const total = quizTotal(quiz);
  const score = useMemo(() => scoreQuiz(quiz, answers), [quiz, answers]);
  const streak = streakOf(quiz, answers);

  const say = (message: string, bad = false) => setNotice((prev) => ({ id: (prev?.id ?? 0) + 1, text: message, bad }));

  const finish = useCallback(
    (final: string[], at: number) => {
      if (ended.current) return;
      ended.current = true;
      onFinish(final, Math.min(at - startedAt, limitMs ?? Infinity));
    },
    [onFinish, startedAt, limitMs]
  );

  const handleExpire = useCallback(() => finish(answers, Date.now()), [finish, answers]);

  const record = (code: string, right: boolean) => {
    const next = [...answers, code];
    setAnswers(next);
    onAnswer?.(next);
    if (right) audio.playBid(questions ? streak : 3);
    else audio.playPass();
    if (!isComplete(quiz, next)) return next;
    setStoppedAt(Date.now());
    if (right && !isQuick(kind)) finish(next, Date.now());
    return next;
  };

  const answer = (code: string) => {
    if (!question || reveal || ended.current) return;
    const right = isRight(question, code);
    setText('');
    record(code, right);
    if (isQuick(question.kind)) {
      setReveal({ index, given: code });
      say(reasonOf(question), !right);
    } else if (right) {
      setFlash(question.code);
      say(countryName(question.code));
    } else {
      setFlash(null);
      setReveal({ index, given: code });
      say(code ? `That was ${countryName(code)}.` : `It was ${countryName(question.code)}.`, true);
    }
  };

  const continueAfterReveal = useCallback(() => {
    setReveal(null);
    setNotice(null);
    if (stoppedAt !== null) finish(answers, stoppedAt);
  }, [answers, finish, stoppedAt]);

  useEffect(() => {
    if (!reveal) return;
    const asked = questions![reveal.index];
    const ms = !isQuick(asked.kind) ? REVEAL_MS : isRight(asked, reveal.given) ? REASON_MS.right : REASON_MS.wrong;
    const timer = window.setTimeout(continueAfterReveal, ms);
    return () => window.clearTimeout(timer);
  }, [reveal, questions, continueAfterReveal]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash, answers.length]);

  useEffect(() => {
    if (!isGivingUp) return;
    const timer = window.setTimeout(() => setIsGivingUp(false), 3500);
    return () => window.clearTimeout(timer);
  }, [isGivingUp]);

  useEffect(() => {
    if (isTyped && !reveal) inputRef.current?.focus({ preventScroll: true });
  }, [isTyped, index, reveal]);

  useEffect(() => {
    if (!isTyped) return;
    // Typing always goes to the answer, wherever the focus went. Runs before the shortcuts, which leave text fields alone.
    const onKey = (e: KeyboardEvent) => {
      if (/^\p{L}$/u.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && !openDialog() && !isTextField(document.activeElement)) {
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isTyped]);

  /** Takes a country in "Name them all", or says why not. */
  const claim = (code: string) => {
    if (!quiz.codes.includes(code)) return say(`${countryName(code)} is in ${REGION_LABELS[continentOf(code)]}.`, true);
    if (answers.includes(code)) return say(`You already have ${countryName(code)}.`);
    record(code, true);
    setFlash(code);
    say(countryName(code));
  };

  const handleType = (raw: string) => {
    let value = raw;
    const keptCode = kept.current && raw.startsWith(kept.current) ? exactCountry(kept.current) : null;
    // "Niger" then "p": the player has moved on to Peru.
    if (keptCode && !continuesName(raw) && !exactCountry(raw)) value = raw.slice(kept.current.length).trimStart();
    if (!keptCode || value !== raw) kept.current = '';
    setText(value);

    const code = exactCountry(value);
    if (!code) return;
    if (question) {
      if (isRight(question, code)) answer(code);
      return;
    }
    const canGrow = continuesName(value);
    if (code !== keptCode && !(canGrow && answers.includes(code))) claim(code);
    if (canGrow) kept.current = value;
    else setText(''); // "Bosnia" counted already, and now the full name is finished
  };

  const handleEnter = () => {
    if (reveal) return continueAfterReveal();
    if (!text.trim()) return;
    const code = guessCountry(text);
    const isKept = kept.current !== '' && text === kept.current;
    kept.current = '';
    if (isKept) return setText('');
    if (!code) return say(`No country is called “${text.trim()}”.`, true);
    if (!question) {
      claim(code);
      return setText('');
    }
    if (isRight(question, code)) return answer(code);
    say(`It is not ${countryName(code)}.`, true);
    inputRef.current?.select();
  };

  const marks = useMemo(() => {
    const out: Record<string, Mark> = {};
    if (!questions) {
      for (const code of answers) if (code) out[code] = 'right';
      return out;
    }
    if (question?.kind === 'border') {
      out[question.of!] = 'target';
      if (reveal?.given) out[reveal.given] = 'missed';
      if (reveal) out[question.code] = 'right';
      return out;
    }
    questions.slice(0, reveal ? reveal.index : answers.length).forEach((q, i) => {
      if (q.kind === kind || kind === 'find' || kind === 'name') out[q.code] = isRight(q, answers[i]) ? 'right' : 'missed';
    });
    if (reveal?.given) out[reveal.given] = 'missed';
    if (question && (reveal || question.kind === 'name')) out[question.code] = 'target';
    return out;
  }, [questions, answers, reveal, question, kind]);

  const callouts: { code: string; mark: Mark }[] = kind === 'border'
    ? reveal ? [{ code: question!.code, mark: 'right' }] : []
    : reveal
    ? [...(reveal.given ? [{ code: reveal.given, mark: 'missed' as const }] : []), { code: question!.code, mark: 'target' }]
    : flash
      ? [{ code: flash, mark: 'right' }]
      : [];

  const prompt =
    kind === 'all'
      ? `Type any country in ${quiz.region === 'world' ? 'the world' : REGION_LABELS[quiz.region]}`
      : kind === 'name'
        ? 'Which country is lit up?'
        : kind === 'flag'
          ? 'Whose flag is this?'
          : null;
  const skip = question && <SkipButton isRevealing={reveal !== null} onSkip={() => answer('')} onNext={continueAfterReveal} />;
  const status = (
    <p role="status" className="min-h-6 text-sm font-semibold">
      {notice && (
        <motion.span
          key={notice.id}
          initial={{ opacity: 0, x: notice.bad ? -6 : 0, y: notice.bad ? 0 : 4 }}
          animate={{ opacity: 1, x: 0, y: 0 }}
          transition={{ duration: 0.18 }}
          className={`inline-flex items-center gap-1.5 ${notice.bad ? 'text-[#A03D2A] dark:text-[#E5836B]' : 'text-[#2E5A3E] dark:text-[#6EC292]'}`}
        >
          {notice.bad ? <X aria-hidden="true" className="h-4 w-4" strokeWidth={2.6} /> : <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.6} />}
          {notice.text}
        </motion.span>
      )}
    </p>
  );
  const game = kind === 'order' ? (
    <OrderBoard question={question!} given={reveal && reveal.given} onPlace={answer} skip={skip} status={status} />
  ) : (
    <>
      <div className="atlas-plate rounded-xl p-4 sm:p-5">
        {isTyped ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleEnter();
            }}
          >
            <label htmlFor="mapple-answer" className="block text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              {prompt}
            </label>
            <div className="mt-2 flex gap-2.5">
              <input
                ref={inputRef}
                id="mapple-answer"
                type="text"
                value={text}
                readOnly={reveal !== null}
                onChange={(e) => handleType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' || !text) return;
                  e.preventDefault(); // the first Esc clears the box, the next one asks to leave
                  kept.current = '';
                  setText('');
                }}
                data-esc="leave"
                placeholder="Country name"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="words"
                spellCheck={false}
                enterKeyHint="done"
                maxLength={60}
                className="h-12 w-full min-w-0 rounded-lg border-[1.5px] border-[#1F2922] bg-[#FCF8EE] px-4 text-lg font-semibold text-[#1F2922] placeholder-[#8F7F63] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2922]/25 dark:border-[#39485A] dark:bg-[#1C2733] dark:text-[#EAE3D2] dark:placeholder-[#6B7987] dark:focus-visible:ring-[#D9A744]/40"
              />
              {skip}
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <h2 className={`${HEADING} min-w-0 text-2xl leading-tight sm:text-3xl`}>
              {isQuick(kind) ? (
                promptOf(question!)
              ) : (
                <>
                  <span className={`block font-sans text-sm font-semibold ${BODY}`}>{kind === 'find' ? 'Tap this country' : 'Pick the flag of'}</span>
                  {countryName(question!.code)}
                </>
              )}
            </h2>
            {skip}
          </div>
        )}
        <div className="mt-2">{status}</div>
      </div>

      {hasMap && (
        <QuizMap
          region={quiz.region}
          marks={marks}
          callouts={callouts}
          focus={kind === 'border' ? question!.of : kind === 'name' || reveal ? question?.code : undefined}
          isClose={kind === 'border'}
          onPick={kind === 'find' ? (reveal ? continueAfterReveal : answer) : undefined}
          className={
            kind === 'border'
              ? 'mt-3 aspect-[2/1] min-h-[200px] max-h-[max(200px,calc(100svh-450px))] max-sm:aspect-auto max-sm:h-[calc(100svh-460px)] sm:mt-4' // the choices go below
              : `mt-4 max-sm:aspect-auto max-sm:h-[calc(100svh-400px)] ${mapSize(quiz.region)}` // on a phone, room to zoom matters more than the shape
          }
        />
      )}

      {kind === 'flag' && (
        <motion.div
          key={index}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          className="atlas-plate mx-auto mt-4 w-full max-w-[min(36rem,max(280px,calc(150svh-620px)))] rounded-xl p-3 sm:p-4"
        >
          <CountryFlag
            country={countryName(question!.code)}
            isoCode={question!.code}
            label={reveal ? undefined : 'Flag to name'}
            className="aspect-[3/2] h-auto w-full"
          />
          {reveal && <p className={`${HEADING} mt-3 text-center text-2xl`}>{countryName(question!.code)}</p>}
        </motion.div>
      )}

      {question?.options && (
        <motion.div
          key={index}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
        >
          <Options question={question} given={reveal && reveal.given} onPick={answer} onNext={continueAfterReveal} />
        </motion.div>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
        <div className="min-w-0">
          <h1 className={`${HEADING} text-lg leading-tight sm:text-2xl`}>{title}</h1>
          <p className={`font-mono-tabular text-sm ${BODY}`}>
            {questions ? (
              <>
                {Math.min(index + 1, total)} of {total}
                <span className={MUTED}> · {score} right</span>
              </>
            ) : (
              <>
                {score} of {total}
              </>
            )}
            {streak >= 3 && (
              <span className="ml-2 inline-flex items-center gap-1 font-bold text-[#8B5A2B] dark:text-[#E5B85B]">
                <Flame aria-hidden="true" className="h-3.5 w-3.5" />
                {streak} in a row
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          <Clock startedAt={startedAt} limitMs={limitMs} stoppedAt={stoppedAt} onExpire={handleExpire} />
          <AtlasButton
            variant={isGivingUp ? 'terracotta' : 'paper'}
            size="sm"
            onClick={() => (isGivingUp ? finish(answers, Date.now()) : setIsGivingUp(true))}
          >
            {isGivingUp ? 'End now?' : 'Give up'}
          </AtlasButton>
        </div>
      </div>
      <div aria-hidden="true" className="mb-4 h-1.5 overflow-hidden rounded-full bg-[var(--atlas-track)]">
        <div
          className="h-full rounded-full bg-[var(--atlas-forest)] transition-[width] duration-300"
          style={{ width: `${((questions ? answers.length : score) / total) * 100}%` }}
        />
      </div>

      {aside || !questions ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">{game}</div>
          <div className="space-y-5 lg:col-span-4">
            {aside}
            {!questions && <CountryList quiz={quiz} answers={answers} className="lg:max-h-[78svh] lg:overflow-y-auto" />}
          </div>
        </div>
      ) : (
        game
      )}
    </div>
  );
}

function SkipButton({ isRevealing, onSkip, onNext }: { isRevealing: boolean; onSkip: () => void; onNext: () => void }) {
  return (
    <AtlasButton variant={isRevealing ? 'forest' : 'paper'} size="lg" silent className="px-4!" aria-keyshortcuts={isRevealing ? 'Enter Space S' : 'S'} onClick={isRevealing ? onNext : onSkip}>
      {isRevealing ? <ArrowRight className="h-4 w-4" /> : <SkipForward className="h-4 w-4" />}
      <span>{isRevealing ? 'Next' : 'Skip'}</span>
    </AtlasButton>
  );
}
