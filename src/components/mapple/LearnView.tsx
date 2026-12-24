import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Compass, Pause, Play, RotateCcw, Volume2, X } from 'lucide-react';
import {
  afterAnswer, dealRound, GAP_DAYS, gradeCard, lookAlikes, pairLookAlikes, statusOf, tourOrder, TRACKS, type LearnRecord, type Track,
} from '../../engine/learn';
import { shuffle } from '../../engine/auction';
import { continentOf, countryName, QUIZ_REGIONS, REGION_LABELS, regionCodes, type QuizRegion } from '../../engine/mapple';
import { COUNTRY_FACTS } from '../../data/countryFacts';
import type { LabelLook } from '../../utils/mapLabels';
import { loadLearn, storeLearn } from '../../utils/mappleSave';
import { countPlay } from '../../utils/notes';
import { isTextField, openDialog } from '../../utils/shortcuts';
import { audio } from '../../utils/sound';
import { AtlasButton, AtlasSegmented } from '../AtlasControls';
import { CountryFlag } from '../CountryFlag';
import { BODY, HEADING, MUTED } from '../DailyView';
import { LearnMap, type Aim } from './LearnMap';
import { LearnSearch } from './LearnSearch';
import type { Mark } from './WorldMap';
import { placeOf } from './worldData';

const LOOKS: { value: LabelLook; label: string }[] = [
  { value: 'names', label: 'Names' },
  { value: 'flags', label: 'Flags' },
  { value: 'both', label: 'Both' },
  { value: 'none', label: 'Hide' },
];
const TRACK_LABELS: Record<Track, string> = { place: 'Places', flag: 'Flags' };
const TRACK_KEYS: Record<Track, string> = { place: 'P', flag: 'G' };
/** How long the tour stays, the flight there included. */
const TOUR_STOP_MS = 4200;
const NO_MARKS: Record<string, Mark> = {};

type Stage =
  | { kind: 'explore'; code: string | null }
  | { kind: 'practice'; track: Track; queue: string[]; isShown: boolean; total: number; missed: string[] }
  | { kind: 'summary'; track: Track; total: number; missed: string[] }
  | { kind: 'tour'; order: string[]; at: number; isPlaying: boolean };

const EXPLORE: Stage = { kind: 'explore', code: null };

interface LearnViewProps {
  region: QuizRegion;
  onRegionChange: (region: QuizRegion) => void;
  /** Whether the voice is switched on. */
  canSpeak: boolean;
  /** Opens the quizzes with this region chosen. */
  onQuiz: () => void;
}

/** A map to wander around on, with nothing on it but names or flags, and practice that remembers what you know. */
export function LearnView({ region, onRegionChange, canSpeak, onQuiz }: LearnViewProps) {
  const [look, setLook] = useState<LabelLook>('names');
  const [stage, setStage] = useState<Stage>(EXPLORE);
  const [aim, setAim] = useState<Aim>({ region });
  const [record, setRecord] = useState<LearnRecord>(loadLearn);
  const codes = regionCodes(region);

  const say = (code: string) => audio.speak(countryName(code), 0.94);
  useEffect(() => () => audio.cancelSpeech(), []);

  const visit = (code: string) => {
    setStage({ kind: 'explore', code });
    setAim({ code });
  };

  const goToRegion = (next: QuizRegion) => {
    onRegionChange(next);
    setStage(EXPLORE);
    setAim({ region: next });
  };

  const stop = () => {
    audio.cancelSpeech();
    setStage(EXPLORE);
    if (stage.kind !== 'explore') setAim({ region });
  };

  const practise = (track: Track) => {
    const mixed = shuffle([...codes]);
    const queue = dealRound(record[track], track === 'flag' ? pairLookAlikes(mixed) : mixed, Date.now());
    countPlay('learn');
    audio.playReveal();
    setStage({ kind: 'practice', track, queue, isShown: false, total: queue.length, missed: [] });
    setAim(track === 'place' ? { code: queue[0] } : { region });
  };

  const showAnswer = () => {
    if (stage.kind !== 'practice') return;
    setStage({ ...stage, isShown: true });
    if (stage.track === 'flag') setAim({ code: stage.queue[0] });
    say(stage.queue[0]);
  };

  const answer = (knew: boolean) => {
    if (stage.kind !== 'practice') return;
    const { track, queue, total } = stage;
    const next = { ...record, [track]: gradeCard(record[track], queue[0], knew, Date.now()) };
    setRecord(next);
    storeLearn(next);
    const missed = knew || stage.missed.includes(queue[0]) ? stage.missed : [...stage.missed, queue[0]];
    const rest = afterAnswer(queue, knew);
    if (knew) audio.playBid(total - rest.length);
    else audio.playPass();
    if (rest.length === 0) {
      audio.playVictory();
      setStage({ kind: 'summary', track, total, missed });
      setAim({ region });
    } else {
      setStage({ ...stage, queue: rest, isShown: false, missed });
      if (track === 'place') setAim({ code: rest[0] });
    }
  };

  const tourTo = (order: string[], at: number, isPlaying: boolean) => {
    setStage({ kind: 'tour', order, at, isPlaying });
    setAim({ code: order[at] });
    say(order[at]);
  };
  const startTour = () => tourTo(tourOrder(codes.map(placeOf)), 0, true);

  useEffect(() => {
    if (stage.kind !== 'tour' || !stage.isPlaying) return;
    const timer = window.setInterval(() => {
      if (openDialog()) return; // waits behind a dialog
      const { order, at } = stage;
      if (at + 1 < order.length) tourTo(order, at + 1, true);
      else stop();
    }, TOUR_STOP_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // Esc closes what is open here first. In the capture phase, so the page's own Esc comes after this one.
  const isOpen = stage.kind !== 'explore' || stage.code !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || openDialog() || isTextField(document.activeElement)) return;
      e.preventDefault();
      stop();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const tintTrack: Track = look === 'flags' ? 'flag' : 'place';
  const tints = useMemo(() => {
    const cards = record[tintTrack];
    return Object.fromEntries(Object.keys(cards).map((code) => [code, statusOf(cards, code) === 'known' ? 'known' : 'learning'])) as Record<string, Mark>;
  }, [record, tintTrack]);

  const question = stage.kind === 'practice' ? stage.queue[0] : null;
  const chosen =
    stage.kind === 'explore' ? stage.code : stage.kind === 'tour' ? stage.order[stage.at] : stage.kind === 'practice' && stage.isShown ? question : null;
  const target = stage.kind === 'practice' && stage.track === 'place' ? question : chosen;
  const isGuided = stage.kind === 'practice' || stage.kind === 'tour';
  const marks = useMemo(() => {
    const base = isGuided ? NO_MARKS : tints;
    return target ? { ...base, [target]: 'target' as const } : base;
  }, [isGuided, tints, target]);

  return (
    <section aria-label="Learn the map" className="relative h-[calc(100svh-4rem)] min-h-[34rem] overflow-hidden">
      <h1 className="sr-only">Learn the map</h1>
      <LearnMap
        look={stage.kind === 'practice' ? 'none' : look}
        marks={marks}
        chosen={chosen}
        aim={aim}
        isGuided={isGuided}
        onTap={(code) => !isGuided && setStage({ kind: 'explore', code })}
      />

      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col gap-2.5 p-3 lg:gap-3 lg:p-5">
        {!isGuided && (
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="lg:w-[22.5rem] lg:shrink-0">
              <LearnSearch region={region} record={record} onPick={visit} />
            </div>
            <div className="pointer-events-auto -mx-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] lg:mx-0 lg:min-w-0 [&::-webkit-scrollbar]:hidden">
              <AtlasSegmented<QuizRegion>
                value={region}
                onChange={goToRegion}
                options={QUIZ_REGIONS.map((r) => ({ value: r, label: REGION_LABELS[r] }))}
              />
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-col items-start gap-2.5 max-lg:mt-auto lg:w-[22.5rem]">
          {!isGuided && (
            <div className="pointer-events-auto lg:absolute lg:right-20 lg:bottom-5">
              <AtlasSegmented<LabelLook> value={look} onChange={setLook} options={LOOKS} accent="ocean" />
            </div>
          )}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={stage.kind === 'explore' ? `explore-${stage.code ?? ''}` : stage.kind}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto min-h-0 w-full overflow-y-auto rounded-xl p-4 atlas-plate sm:p-5"
            >
              {stage.kind === 'explore' && stage.code && (
                <CountryCard code={stage.code} record={record} onVisit={visit} onSay={canSpeak ? say : undefined} onClose={stop} />
              )}
              {stage.kind === 'explore' && !stage.code && (
                <RegionPanel region={region} record={record} onPractise={practise} onTour={startTour} onQuiz={onQuiz} />
              )}
              {stage.kind === 'practice' && <PracticeCard stage={stage} onShow={showAnswer} onAnswer={answer} onStop={stop} />}
              {stage.kind === 'summary' && <SummaryCard stage={stage} onVisit={visit} onAgain={() => practise(stage.track)} onStop={stop} />}
              {stage.kind === 'tour' && (
                <TourCard
                  stage={stage}
                  region={region}
                  onGo={(at) => tourTo(stage.order, at, stage.isPlaying)}
                  onToggle={() => setStage({ ...stage, isPlaying: !stage.isPlaying })}
                  onStop={stop}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function Meter({ value, max, className = '' }: { value: number; max: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`h-2 overflow-hidden rounded-full bg-[#E5D7BA] dark:bg-[#222F3D] ${className}`}>
      <motion.div className="h-full rounded-full bg-[#2E5A3E] dark:bg-[#4E9A6E]" initial={false} animate={{ width: `${(value / max) * 100}%` }} transition={{ duration: 0.4 }} />
    </div>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <AtlasButton variant="ghost" size="sm" onClick={onClick} aria-label={label} title={`${label} (Esc)`} className="-mt-1 -mr-1.5 h-9 w-9 shrink-0 px-0!">
      <X className="h-4 w-4" />
    </AtlasButton>
  );
}

function BigFlag({ code, label, className = '' }: { code: string; label?: string; className?: string }) {
  return (
    <CountryFlag
      country={countryName(code)}
      isoCode={code}
      label={label}
      className={`block shrink-0 ${className}`}
    />
  );
}

interface RegionPanelProps {
  region: QuizRegion;
  record: LearnRecord;
  onPractise: (track: Track) => void;
  onTour: () => void;
  onQuiz: () => void;
}

function RegionPanel({ region, record, onPractise, onTour, onQuiz }: RegionPanelProps) {
  const codes = regionCodes(region);
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-2xl`}>{REGION_LABELS[region]}</h2>
        <span className={`text-sm font-semibold ${MUTED}`}>{codes.length} countries</span>
      </div>
      {TRACKS.map((track) => {
        const known = codes.filter((code) => statusOf(record[track], code) === 'known').length;
        return (
          <div key={track} className="mt-3 flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className={`flex justify-between gap-2 text-sm font-semibold ${BODY}`}>
                <span>{TRACK_LABELS[track]}</span>
                <span className="font-mono-tabular text-xs">
                  {known} / {codes.length} known
                </span>
              </p>
              <Meter value={known} max={codes.length} className="mt-1.5" />
            </div>
            <AtlasButton variant="forest" size="sm" silent aria-label={`Practise ${TRACK_LABELS[track].toLowerCase()}`} aria-keyshortcuts={TRACK_KEYS[track]} onClick={() => onPractise(track)}>
              Practise
            </AtlasButton>
          </div>
        );
      })}
      <div className="mt-4 flex gap-2.5 pt-4 atlas-rule-t">
        <AtlasButton variant="paper" size="sm" onClick={onTour} className="flex-1">
          <Compass className="h-4 w-4" /> Take the tour
        </AtlasButton>
        <AtlasButton variant="paper" size="sm" onClick={onQuiz} className="flex-1">
          Quiz me <ArrowRight className="h-4 w-4" />
        </AtlasButton>
      </div>
    </>
  );
}

function CountryChips({ title, codes, onVisit }: { title: string; codes: readonly string[]; onVisit: (code: string) => void }) {
  if (codes.length === 0) return null;
  return (
    <div className="mt-3.5">
      <h3 className={`text-sm font-semibold ${BODY}`}>{title}</h3>
      <div className="-mx-4 mt-1.5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-5 sm:px-5 lg:flex-wrap [&::-webkit-scrollbar]:hidden">
        {codes.map((code) => (
          <button
            key={code}
            type="button"
            onClick={() => {
              audio.playClick();
              onVisit(code);
            }}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border-[1.5px] border-[#CBBBA0] bg-[#FCF8EE] px-2.5 text-sm font-semibold whitespace-nowrap text-[#1F2922] transition-colors hover:border-[#1F2922] dark:border-[#324152] dark:bg-[#1C2733] dark:text-[#EAE3D2] dark:hover:border-[#8A96A3]"
          >
            <CountryFlag country={countryName(code)} isoCode={code} label="" className="h-4 w-6" />
            {countryName(code)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface CountryCardProps {
  code: string;
  record: LearnRecord;
  onVisit: (code: string) => void;
  onSay?: (code: string) => void;
  onClose: () => void;
}

function CountryCard({ code, record, onVisit, onSay, onClose }: CountryCardProps) {
  const known = TRACKS.filter((track) => statusOf(record[track], code) === 'known').map((track) => TRACK_LABELS[track].slice(0, -1).toLowerCase());
  return (
    <>
      <div className="flex items-start gap-4">
        <BigFlag code={code} className="mt-1 h-14 w-[84px]" />
        <div className="min-w-0 flex-1" aria-live="polite">
          <h2 className={`${HEADING} text-2xl leading-tight text-balance`}>{countryName(code)}</h2>
          <p className={`mt-0.5 text-sm ${BODY}`}>
            {REGION_LABELS[continentOf(code)]}
            {known.length > 0 && `, ${known.join(' and ')} known`}
          </p>
        </div>
        <div className="flex shrink-0">
          {onSay && (
            <AtlasButton variant="ghost" size="sm" silent onClick={() => onSay(code)} aria-label="Say the name" title="Say the name (S)" aria-keyshortcuts="S" className="-mt-1 h-9 w-9 px-0!">
              <Volume2 className="h-[18px] w-[18px]" />
            </AtlasButton>
          )}
          <CloseButton label="Close" onClick={onClose} />
        </div>
      </div>
      <CountryChips title="Next to" codes={COUNTRY_FACTS[code].neighbours} onVisit={onVisit} />
      <CountryChips title="Flags like this one" codes={lookAlikes(code)} onVisit={onVisit} />
    </>
  );
}

interface PracticeCardProps {
  stage: Extract<Stage, { kind: 'practice' }>;
  onShow: () => void;
  onAnswer: (knew: boolean) => void;
  onStop: () => void;
}

function PracticeCard({ stage: { track, queue, isShown, total }, onShow, onAnswer, onStop }: PracticeCardProps) {
  const code = queue[0];
  const done = total - queue.length;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className={`text-sm font-semibold ${BODY}`}>
          {TRACK_LABELS[track]}, {queue.length} to go
        </p>
        <CloseButton label="Stop practising" onClick={onStop} />
      </div>
      <Meter value={done} max={total} className="mt-1" />
      <motion.div key={`${code}-${queue.length}`} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }} className="mt-4 flex min-h-[4.5rem] items-center gap-4" aria-live="polite">
        {(track === 'flag' || isShown) && <BigFlag code={code} label={isShown ? undefined : 'The flag to recognise'} className={track === 'flag' ? 'h-[72px] w-[108px]' : 'h-14 w-[84px]'} />}
        <h2 className={`${HEADING} min-w-0 text-2xl leading-tight text-balance`}>
          {isShown ? countryName(code) : track === 'flag' ? 'Whose flag is this?' : 'Which country is this?'}
        </h2>
      </motion.div>
      <div className="mt-4 flex gap-2.5">
        {isShown ? (
          <>
            <AtlasButton variant="paper" silent onClick={() => onAnswer(false)} aria-keyshortcuts="1" className="flex-1">
              <RotateCcw className="h-4 w-4" /> Not yet
            </AtlasButton>
            <AtlasButton variant="forest" silent onClick={() => onAnswer(true)} aria-keyshortcuts="2" className="flex-1">
              <Check className="h-4 w-4" strokeWidth={2.6} /> I knew it
            </AtlasButton>
          </>
        ) : (
          <AtlasButton variant="forest" onClick={onShow} aria-keyshortcuts="Space Enter" className="flex-1">
            Show the answer
          </AtlasButton>
        )}
      </div>
    </>
  );
}

interface SummaryCardProps {
  stage: Extract<Stage, { kind: 'summary' }>;
  onVisit: (code: string) => void;
  onAgain: () => void;
  onStop: () => void;
}

function SummaryCard({ stage: { total, missed }, onVisit, onAgain, onStop }: SummaryCardProps) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div role="status">
          <h2 className={`${HEADING} text-2xl leading-tight`}>
            {missed.length === 0 ? `You knew all ${total}` : `You knew ${total - missed.length} of ${total} at once`}
          </h2>
        </div>
        <CloseButton label="Back to the map" onClick={onStop} />
      </div>
      <p className={`mt-1.5 text-sm leading-relaxed ${BODY}`}>
        What you know comes back tomorrow, then after {GAP_DAYS.slice(1, -1).join(', ')} and {GAP_DAYS.at(-1)} days, so it sticks.
      </p>
      <CountryChips title="Worth another look" codes={missed} onVisit={onVisit} />
      <div className="mt-4 flex gap-2.5">
        <AtlasButton variant="paper" onClick={onStop} className="flex-1">Back to the map</AtlasButton>
        <AtlasButton variant="forest" silent onClick={onAgain} aria-keyshortcuts="Enter" className="flex-1">Next round</AtlasButton>
      </div>
    </>
  );
}

interface TourCardProps {
  stage: Extract<Stage, { kind: 'tour' }>;
  region: QuizRegion;
  onGo: (at: number) => void;
  onToggle: () => void;
  onStop: () => void;
}

function TourCard({ stage: { order, at, isPlaying }, region, onGo, onToggle, onStop }: TourCardProps) {
  const code = order[at];
  const [shown, setShown] = useState({ at, from: 1 });
  if (shown.at !== at) setShown({ at, from: at < shown.at ? -1 : 1 }); // the next country comes from the right, the last one from the left
  const button = (label: string, key: string, onClick: () => void, icon: ReactNode, disabled = false) => (
    <AtlasButton variant="paper" onClick={onClick} disabled={disabled} aria-label={label} aria-keyshortcuts={key} className="h-11 flex-1 px-0!">
      {icon}
    </AtlasButton>
  );
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className={`text-sm font-semibold ${BODY}`}>
          Tour of {region === 'world' ? 'the world' : REGION_LABELS[region]}, {at + 1} of {order.length}
        </p>
        <CloseButton label="End the tour" onClick={onStop} />
      </div>
      <Meter value={at + 1} max={order.length} className="mt-1" />
      <motion.div key={code} initial={{ opacity: 0, x: 14 * shown.from }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }} className="mt-4 flex min-h-14 items-center gap-4">
        <BigFlag code={code} className="h-14 w-[84px]" />
        <h2 className={`${HEADING} min-w-0 text-2xl leading-tight text-balance`}>{countryName(code)}</h2>
      </motion.div>
      <div className="mt-4 flex gap-2.5">
        {button('Previous country', 'ArrowLeft', () => onGo(at - 1), <ChevronLeft className="h-5 w-5" />, at === 0)}
        {button(isPlaying ? 'Pause' : 'Play', 'Space', onToggle, isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />)}
        {button('Next country', 'ArrowRight', () => onGo(at + 1), <ChevronRight className="h-5 w-5" />, at + 1 === order.length)}
      </div>
    </>
  );
}
