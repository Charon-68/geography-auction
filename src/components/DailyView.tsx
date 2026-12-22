import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Minus, Plus, Share2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatPoints } from '../engine/auction';
import {
  DAILY_BUDGET, DAILY_LOTS, DAILY_PICKS, dailyMode, dailySeed, dailyStandings, maxLimit, playDaily, type DailyState,
} from '../engine/daily';
import { loadDailyLeaderboard, submitDailyResult } from '../services/cloudSync';
import type { City, GameMode, Player } from '../types/game';
import type { DailyEntry } from '../types/multiplayer';
import { liveDailyStreak, loadDaily, storeDaily, type DailySave } from '../utils/dailySave';
import { buildDailyShareText, shareText, TIER_SQUARE } from '../utils/share';
import { audio } from '../utils/sound';
import { AtlasButton } from './AtlasControls';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';

/** Today's shared match, or practice with a random deck of one kind. */
export type DailyPlay = 'daily' | GameMode;

const HEADING = 'font-display-soft font-bold text-[#1F2922] dark:text-[#EAE3D2]';
const MUTED = 'text-[#66614F] dark:text-[#8A96A3]';
const BODY = 'text-[#434B3E] dark:text-[#B8B09E]';

export function formatDay(dayKey: string): string {
  return new Date(dayKey).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function ordinal(n: number): string {
  return ['1st', '2nd', '3rd', '4th'][n - 1];
}

function PracticeButtons({ onPlay }: { onPlay: (play: DailyPlay) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <AtlasButton variant="paper" onClick={() => onPlay('cities')}>Practice cities</AtlasButton>
      <AtlasButton variant="paper" onClick={() => onPlay('countries')}>Practice countries</AtlasButton>
    </div>
  );
}

/** The Daily tab on the start screen. */
export function DailyPanel({ onPlay }: { onPlay: (play: DailyPlay) => void }) {
  const { user } = useAuth();
  const { dayKey, limits } = loadDaily(user?.uid);
  const mode = dailyMode(dayKey);
  const finished = playDaily(dailySeed(dayKey), mode, limits).current === null;
  const streak = user ? liveDailyStreak(user.uid) : 0;

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
          <h2 className={`${HEADING} text-2xl`}>{formatDay(dayKey)}</h2>
          <span className={`text-xs font-medium ${MUTED}`}>
            {mode === 'countries' ? 'Countries' : 'Cities'}
            {streak > 0 && ` · ${streak}-day streak`}
          </span>
        </div>
        <p className={`mt-5 text-sm leading-relaxed ${BODY}`}>
          Everyone gets the same lots today. Win {DAILY_PICKS} of them against three bots with ${DAILY_BUDGET.toLocaleString('en-US')}.
        </p>
        <p className={`mt-3 text-sm leading-relaxed ${BODY}`}>
          For each lot you set one secret maximum. The highest wins and pays $10 more than the next one, never more than its own.
        </p>
        <div className="mt-6">
          <PracticeButtons onPlay={onPlay} />
          <p className={`mt-2 text-xs ${MUTED}`}>Practice uses random lots and saves nothing.</p>
        </div>
      </div>
      <div className="mt-8 pt-5 atlas-rule-t">
        <AtlasButton
          variant={mode === 'countries' ? 'ocean' : 'forest'}
          size="lg"
          className="w-full text-base"
          onClick={() => onPlay('daily')}
        >
          <span>{finished ? 'See your result' : limits.length > 0 ? 'Continue Daily' : 'Play Daily'}</span>
          <ArrowRight className="h-4 w-4" />
        </AtlasButton>
      </div>
    </div>
  );
}

function suggestedLimit(me: Player): number {
  return Math.max(10, Math.floor(me.balance / Math.max(1, DAILY_PICKS - me.cities.length) / 10) * 10);
}

interface DailyViewProps {
  play: DailyPlay;
  onPlay: (play: DailyPlay) => void;
  onExit: () => void;
  onOpenCloud: () => void;
}

export function DailyView({ play, onPlay, onExit, onOpenCloud }: DailyViewProps) {
  const { user } = useAuth();
  const isDaily = play === 'daily';
  const [save, setSave] = useState<DailySave>(() => (isDaily ? loadDaily(user?.uid) : { dayKey: '', limits: [] }));
  const [practiceSeed] = useState(() => `practice:${Math.random()}`);
  const mode = isDaily ? dailyMode(save.dayKey) : play;
  const seed = isDaily ? dailySeed(save.dayKey) : practiceSeed;
  const state = useMemo(() => playDaily(seed, mode, save.limits), [seed, mode, save.limits]);
  const [draft, setDraft] = useState(() => suggestedLimit(state.players[0]));

  // The account can load, or change, after this screen opened.
  useEffect(() => {
    if (isDaily && user && save.uid && save.uid !== user.uid) setSave(loadDaily(user.uid));
  }, [isDaily, user, save.uid]);

  const update = (next: DailySave) => {
    setSave(next);
    if (isDaily) storeDaily(next);
  };

  const bid = (limit: number) => {
    const limits = [...save.limits, limit];
    const after = playDaily(seed, mode, limits);
    const sold = after.lots[state.lots.length];
    audio.playSold(after.players.find((p) => p.id === sold.winnerId)?.name, sold.price, sold.city.name);
    setDraft(suggestedLimit(after.players[0]));
    update({ ...save, limits });
  };

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 lg:px-10">
      {state.current ? (
        <LotDesk state={state} city={state.current} mode={mode} draft={draft} onDraft={setDraft} onBid={bid} />
      ) : (
        <DailyResult
          state={state}
          save={isDaily ? save : null}
          onSubmitted={(uid, entry) => update({ ...save, uid, entry })}
          onPlay={onPlay}
          onExit={onExit}
          onOpenCloud={onOpenCloud}
        />
      )}
    </div>
  );
}

interface LotDeskProps {
  state: DailyState;
  city: City;
  mode: GameMode;
  draft: number;
  onDraft: (limit: number) => void;
  onBid: (limit: number) => void;
}

function LotDesk({ state, city, mode, draft, onDraft, onBid }: LotDeskProps) {
  const [me] = state.players;
  const max = maxLimit(me);
  const limit = Math.min(draft, max);
  const last = state.lots.at(-1);
  const lastWinner = last && state.players.find((p) => p.id === last.winnerId);
  const stepClass =
    'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2] disabled:opacity-35';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <LocationPostcard
          name={city.name}
          country={city.country}
          region={city.region}
          isoCode={city.isoCode}
          kind={mode === 'countries' ? 'country' : 'city'}
          aspectClass="aspect-[16/9]"
          showCaption={false}
          overlayTitle
          overlayEyebrow={
            <span className="text-xs font-bold text-[#E2B857]">
              Lot {state.lots.length + 1} of {DAILY_LOTS}
            </span>
          }
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onBid(limit);
          }}
          className="mt-5 atlas-plate rounded-xl p-5 sm:p-6"
        >
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="daily-limit" className="text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              Your maximum
            </label>
            <output htmlFor="daily-limit" className="font-mono-tabular text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
              ${limit}
            </output>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" aria-label="Lower by $10" disabled={limit <= 10} onClick={() => onDraft(limit - 10)} className={stepClass}>
              <Minus className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <input
              id="daily-limit"
              type="range"
              min={10}
              max={max}
              step={10}
              value={limit}
              aria-valuetext={`$${limit}`}
              onChange={(e) => onDraft(Number(e.target.value))}
              className={`h-11 w-full min-w-0 ${mode === 'countries' ? 'accent-[#1E4D6B]' : 'accent-[#2E5A3E]'} dark:accent-[#D9A744]`}
            />
            <button type="button" aria-label="Raise by $10" disabled={limit >= max} onClick={() => onDraft(limit + 10)} className={stepClass}>
              <Plus className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
          <div className="mt-4 flex gap-2.5">
            <AtlasButton type="submit" silent size="lg" variant={mode === 'countries' ? 'ocean' : 'forest'} className="flex-1">
              Bid up to ${limit}
            </AtlasButton>
            <AtlasButton silent size="lg" variant="paper" onClick={() => onBid(0)}>
              Pass
            </AtlasButton>
          </div>
        </form>
      </div>

      <div className="lg:col-span-5">
        <div className="atlas-plate rounded-xl p-5 sm:p-6">
          <p role="status" className={`min-h-10 text-sm ${BODY}`}>
            {last && lastWinner ? (
              <>
                <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{lastWinner.name}</strong> won {last.city.name} for ${last.price}.
              </>
            ) : (
              `Win ${DAILY_PICKS} lots. The highest total score takes the match.`
            )}
          </p>
          <ul className="mt-3 atlas-rule-t">
            {state.players.map((p) => (
              <li key={p.id} className="py-3 atlas-rule-b">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2 font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                    <span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ backgroundColor: p.color }} />
                    {p.name}
                  </span>
                  <span className={`font-mono-tabular ${MUTED}`}>
                    ${p.balance} · {p.cities.length}/{DAILY_PICKS}
                  </span>
                </div>
                {p.cities.length > 0 && (
                  <p className={`mt-1 pl-5 text-xs ${MUTED}`}>{p.cities.map((c) => c.city.name).join(', ')}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

interface DailyResultProps {
  state: DailyState;
  /** Null for practice. */
  save: DailySave | null;
  onSubmitted: (uid: string, entry: DailyEntry) => void;
  onPlay: (play: DailyPlay) => void;
  onExit: () => void;
  onOpenCloud: () => void;
}

function DailyResult({ state, save, onSubmitted, onPlay, onExit, onOpenCloud }: DailyResultProps) {
  const [shareLabel, setShareLabel] = useState('Share result');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [me] = state.players;
  const standings = dailyStandings(state);
  const mine = standings.find((s) => s.player.id === me.id)!;

  // The bid button that had focus is gone, so move on to the result.
  useEffect(() => headingRef.current?.focus(), []);

  const handleShare = async () => {
    const outcome = await shareText(buildDailyShareText(state, save!.dayKey, window.location.origin));
    if (outcome === 'shared') return;
    setShareLabel(outcome === 'copied' ? 'Copied' : 'Could not share');
    window.setTimeout(() => setShareLabel('Share result'), 1800);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className={`text-sm font-medium ${MUTED}`}>{save ? `Daily · ${formatDay(save.dayKey)}` : 'Practice'}</p>
          <h1 ref={headingRef} tabIndex={-1} className={`${HEADING} mt-1 text-4xl focus:outline-none sm:text-5xl`}>
            You came {ordinal(mine.rank)}.
          </h1>
          <p className={`mt-2 font-mono-tabular text-lg ${BODY}`}>
            {formatPoints(mine.totalScore)} / {formatPoints(mine.maxPossible)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {save && (
            <AtlasButton variant="mustard" onClick={() => void handleShare()}>
              <Share2 className="h-4 w-4" />
              <span aria-live="polite">{shareLabel}</span>
            </AtlasButton>
          )}
          <AtlasButton variant="paper" onClick={onExit}>Back to start</AtlasButton>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className={`atlas-plate rounded-xl p-5 sm:p-6 ${save ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          <h2 className={`${HEADING} text-xl`}>The table</h2>
          <ol className="mt-3">
            {standings.map((s) => (
              <li key={s.player.id} className="py-3.5 atlas-rule-t">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                    {s.rank}. {s.player.name}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    {formatPoints(s.totalScore)}
                  </span>
                </div>
                <ul className={`mt-1.5 space-y-1 text-sm ${BODY}`}>
                  {s.player.cities.map(({ city, price }) => (
                    <li key={city.id} className="flex items-center gap-2">
                      {s.player === me && <span aria-hidden="true">{TIER_SQUARE[city.tier]}</span>}
                      <CountryFlag country={city.country} isoCode={city.isoCode} className="h-3 w-4 shrink-0 rounded-[1px]" />
                      <span className="min-w-0 flex-1 truncate">{city.name}</span>
                      <span className={`font-mono-tabular text-xs ${MUTED}`}>{price === 0 ? 'free' : `$${price}`}</span>
                      <span className="w-9 text-right font-mono-tabular font-semibold">{formatPoints(city.total)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
        {save && <DailyBoard save={save} onSubmitted={onSubmitted} onOpenCloud={onOpenCloud} />}
      </div>

      <div className="mt-8">
        <PracticeButtons onPlay={onPlay} />
      </div>
    </>
  );
}

function DailyBoard({
  save,
  onSubmitted,
  onOpenCloud,
}: { save: DailySave } & Pick<DailyResultProps, 'onSubmitted' | 'onOpenCloud'>) {
  const { user } = useAuth();
  const [error, setError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [board, setBoard] = useState<DailyEntry[] | 'loading' | 'failed'>('loading');
  const { entry, dayKey, limits } = save;

  useEffect(() => {
    if (!user || entry) return;
    let active = true;
    setError(null);
    void submitDailyResult(user, dayKey, limits).then((res) => {
      if (!active) return;
      if (res.entry) onSubmitted(user.uid, res.entry);
      else setError({ message: res.message, canRetry: res.canRetry });
    });
    return () => {
      active = false;
    };
    // One attempt per account and per press of "Try again"; the other values are fixed once the match is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, entry, dayKey, attempt]);

  useEffect(() => {
    let active = true;
    void loadDailyLeaderboard(dayKey).then((items) => {
      if (active) setBoard(items ?? 'failed');
    });
    return () => {
      active = false;
    };
  }, [dayKey, entry]);

  return (
    <section className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-5">
      <h2 className={`${HEADING} text-xl`}>Leaderboard</h2>
      <div role="status" className={`mt-2 text-sm ${BODY}`}>
        {entry
          ? `Your score is in.${entry.streak > 1 ? ` That is ${entry.streak} days in a row.` : ''}`
          : error
            ? error.message
            : user
              ? 'Saving your result. The server can take a minute to wake up.'
              : 'Sign in with Google to add this score and start a streak.'}
      </div>
      {!user && !entry && (
        <AtlasButton variant="ocean" size="sm" className="mt-3" onClick={onOpenCloud}>
          Sign in
        </AtlasButton>
      )}
      {error?.canRetry && (
        <AtlasButton variant="paper" size="sm" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </AtlasButton>
      )}
      <div className="mt-4 atlas-rule-t">
        {typeof board === 'string' || board.length === 0 ? (
          <p className={`pt-4 text-sm ${MUTED}`}>
            {board === 'loading'
              ? 'Loading scores…'
              : board === 'failed'
                ? 'Could not load the leaderboard right now.'
                : 'No scores yet for this day.'}
          </p>
        ) : (
          <ol>
            {board.map((row, i) => (
              <li key={i} className="flex items-baseline gap-3 py-2.5 text-sm atlas-rule-b">
                <span className={`w-6 font-mono-tabular ${MUTED}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{row.displayName}</span>
                {row.streak > 1 && <span className={`text-xs ${MUTED}`}>{row.streak} days</span>}
                <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">{formatPoints(row.score)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
