import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Minus, Plus, Share2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { cashPerSlot, formatPoints } from '../engine/auction';
import {
  DAILY_BUDGET, DAILY_LOTS, DAILY_PICKS, DAILY_RIVALS, dailyMode, dailySeed, dailyStandings, footballDailySeed, maxLimit, playDaily, playersAfterLot,
  type DailyLot, type DailyState,
} from '../engine/daily';
import { loadDailyLeaderboard, submitDailyResult } from '../services/cloudSync';
import { PLAYER_COLORS, type City, type GameMode, type Player } from '../types/game';
import type { DailyEntry } from '../types/multiplayer';
import { liveDailyStreak, loadDaily, storeDaily, type DailyPlayer, type DailySave } from '../utils/dailySave';
import { footballStreak, loadFootballDaily, storeFootballDaily } from '../utils/footballDaily';
import { countPlay } from '../utils/notes';
import { buildDailyShareText, shareText, TIER_SQUARE } from '../utils/share';
import { creditClub, useReward } from '../utils/clubStore';
import { audio } from '../utils/sound';
import { WORDS } from '../utils/words';
import { AtlasButton } from './AtlasControls';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { RewardCard } from './football/club/parts';
import { PerfectGame } from './PerfectGame';
import { RevealCeremony } from './RevealCeremony';
import { WorldAtlasMap } from './WorldAtlasMap';

/** Today's shared match, of places or of footballers, or practice with a random deck of one kind. */
export type DailyPlay = 'daily' | 'football' | GameMode;
/** Footballers, in the Daily or in practice. */
export const isFootballPlay = (play: DailyPlay): boolean => play === 'football' || play === 'footballers';

export const HEADING = 'font-display-soft font-bold text-[#1F2922] dark:text-[#EAE3D2]';
export const MUTED = 'text-[#66614F] dark:text-[#8A96A3]';
export const BODY = 'text-[#434B3E] dark:text-[#B8B09E]';

export function formatDay(dayKey: string): string {
  return new Date(dayKey).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function ordinal(n: number): string {
  return ['1st', '2nd', '3rd', '4th'][n - 1];
}

export function hoursUntilNextDaily(): string {
  const minutes = Math.ceil((86_400_000 - (Date.now() % 86_400_000)) / 60_000);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function PracticeButtons({ isFootball = false, onPlay }: { isFootball?: boolean; onPlay: (play: DailyPlay) => void }) {
  if (isFootball) return <AtlasButton variant="paper" onClick={() => onPlay('footballers')}>Practice</AtlasButton>;
  return (
    <div className="flex flex-wrap gap-2.5">
      <AtlasButton variant="paper" onClick={() => onPlay('cities')}>Practice cities</AtlasButton>
      <AtlasButton variant="paper" onClick={() => onPlay('countries')}>Practice countries</AtlasButton>
    </div>
  );
}

/** Whose saved games to show. Without a connection to the sign-in service nobody knows, so it stays the last player's. */
export function useDailyPlayer(): DailyPlayer {
  const { user, authReady, firebaseAvailable } = useAuth();
  return user?.uid ?? (authReady && firebaseAvailable ? null : undefined);
}

/** The Daily tab on the auction page, or on Squadle's. */
export function DailyPanel({ isFootball = false, onPlay }: { isFootball?: boolean; onPlay: (play: DailyPlay) => void }) {
  const { user } = useAuth();
  const player = useDailyPlayer();
  const { dayKey, limits } = isFootball ? loadFootballDaily() : loadDaily(player);
  const mode = isFootball ? 'footballers' : dailyMode(dayKey);
  const finished = playDaily(isFootball ? footballDailySeed(dayKey) : dailySeed(dayKey), mode, limits).current === null;
  const streak = isFootball ? footballStreak() : user ? liveDailyStreak(user.uid) : 0;

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
          <h2 className={`${HEADING} text-2xl`}>{formatDay(dayKey)}</h2>
          <span className={`text-xs font-medium ${MUTED}`}>
            {WORDS[mode].Many}
            {streak > 0 && ` · ${streak}-day streak`}
          </span>
        </div>
        <p className={`mt-5 text-base leading-relaxed ${BODY}`}>
          Everyone gets the same {isFootball ? 'footballers' : 'places'} today. Outbid three rivals and collect {DAILY_PICKS} with $
          {DAILY_BUDGET.toLocaleString('en-US')}.{isFootball && ' Only the ratings count here, so positions do not matter.'}
        </p>
        <h3 className="mt-6 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Your rivals</h3>
        <ul className="mt-2 grid grid-cols-3 gap-2.5">
          {DAILY_RIVALS.map((rival, n) => (
            <li key={rival.name} className="atlas-plate-soft rounded-lg px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: PLAYER_COLORS[n + 1] }} />
                {rival.name}
              </span>
              <span className={`mt-0.5 block text-xs ${MUTED}`}>{rival.style}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6">
          <PracticeButtons isFootball={isFootball} onPlay={onPlay} />
          <p className={`mt-2 text-xs ${MUTED}`}>Practice uses random {isFootball ? 'footballers' : 'places'} and saves nothing.</p>
        </div>
      </div>
      <div className="mt-8 pt-5 atlas-rule-t">
        <AtlasButton
          variant={mode === 'countries' ? 'ocean' : 'forest'}
          size="lg"
          className="w-full text-base"
          onClick={() => onPlay(isFootball ? 'football' : 'daily')}
          aria-keyshortcuts="Enter"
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
  const player = useDailyPlayer();
  const isDaily = play === 'daily';
  const isFootballDaily = play === 'football';
  const [save, setSave] = useState<DailySave>(() => (isDaily ? loadDaily(player) : isFootballDaily ? loadFootballDaily() : { dayKey: '', limits: [] }));
  const [practiceSeed] = useState(() => `practice:${Math.random()}`);
  const mode = isDaily ? dailyMode(save.dayKey) : isFootballDaily ? 'footballers' : play;
  const seed = isDaily ? dailySeed(save.dayKey) : isFootballDaily ? footballDailySeed(save.dayKey) : practiceSeed;
  const state = useMemo(() => playDaily(seed, mode, save.limits), [seed, mode, save.limits]);
  const [draft, setDraft] = useState(() => suggestedLimit(state.players[0]));
  /** Index of the sale on show. The replay may already be past it. */
  const [saleIndex, setSaleIndex] = useState<number | null>(null);
  const [isRevealing, setIsRevealing] = useState(false);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);

  // The account can load, or change, after this screen opened.
  useEffect(() => {
    if (!isDaily || player === undefined || (save.uid ?? null) === player) return;
    const theirs = loadDaily(player);
    if (theirs.limits.length > 0) storeDaily(theirs); // a guest's match now belongs to whoever signed in
    setSave(theirs);
    if (String(theirs.limits) === String(save.limits)) return;
    setDraft(suggestedLimit(playDaily(dailySeed(theirs.dayKey), dailyMode(theirs.dayKey), theirs.limits).players[0]));
    setSaleIndex(null);
    setIsRevealing(false);
    setRevealedIds([]);
  }, [isDaily, player, save]);

  const update = (next: DailySave) => {
    setSave(next);
    if (isDaily) storeDaily(next);
    if (isFootballDaily) storeFootballDaily(next, !playDaily(seed, mode, next.limits).current);
  };

  const bid = (limit: number) => {
    const limits = [...save.limits, limit];
    const after = playDaily(seed, mode, limits);
    const sold = after.lots[state.lots.length];
    audio.playSold(after.players.find((p) => p.id === sold.winnerId)?.name, sold.price, sold.city.name);
    setSaleIndex(state.lots.length);
    const counted = isDaily ? 'daily' : isFootballDaily ? 'squadDaily' : null;
    if (counted && limits.length === 1) countPlay(counted);
    if (counted && !after.current) countPlay(counted, 'finish');
    update({ ...save, limits });
  };

  const next = () => {
    audio.cancelSpeech();
    audio.playReveal();
    setSaleIndex(null);
    setDraft(suggestedLimit(state.players[0]));
    if (!state.current) {
      setIsRevealing(true);
      window.scrollTo({ top: 0 });
    }
  };

  if (isRevealing) {
    return (
      <RevealCeremony
        mode={mode}
        commission="classic"
        players={state.players}
        citiesPerPlayer={DAILY_PICKS}
        revealedCityIds={revealedIds}
        onRevealCityIds={setRevealedIds}
        onFinishToResults={() => {
          setIsRevealing(false);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const sale = saleIndex === null ? null : state.lots[saleIndex];
  const city = sale?.city ?? state.current;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 lg:py-8 sm:px-6 lg:px-10">
      {city ? (
        <LotDesk
          players={playersAfterLot(state, saleIndex === null ? state.lots.length : saleIndex + 1)}
          lotNumber={(saleIndex ?? state.lots.length) + 1}
          city={city}
          sale={sale}
          isOver={!state.current}
          mode={mode}
          draft={draft}
          onDraft={setDraft}
          onBid={bid}
          onNext={next}
        />
      ) : (
        <DailyResult
          state={state}
          review={<PerfectGame seed={seed} mode={mode} limits={save.limits} score={state.players[0].cities.reduce((sum, c) => sum + c.city.total, 0)} />}
          save={isDaily || isFootballDaily ? save : null}
          isFootball={isFootballPlay(play)}
          onSubmitted={(entry) => update({ ...save, entry })}
          onPlay={onPlay}
          onExit={onExit}
          onOpenCloud={onOpenCloud}
        />
      )}
    </div>
  );
}

interface LotDeskProps {
  players: Player[];
  lotNumber: number;
  city: City;
  /** Set while this lot's sale is on show, before the next one. */
  sale: DailyLot | null;
  /** Nothing is left for the player to bid on after this sale. */
  isOver: boolean;
  mode: GameMode;
  draft: number;
  onDraft: (limit: number) => void;
  onBid: (limit: number) => void;
  onNext: () => void;
}

/** The same controls stay in place for the bid and for the sale that follows; only their state changes. */
function LotDesk({ players, lotNumber, city, sale, isOver, mode, draft, onDraft, onBid, onNext }: LotDeskProps) {
  const reducedMotion = useReducedMotion();
  const [me] = players;
  const openSlots = DAILY_PICKS - me.cities.length;
  const max = Math.max(10, maxLimit(me));
  const limit = Math.min(draft, max);
  const share = suggestedLimit(me);
  const step = (amount: number) => Math.max(10, Math.min(max, Math.round(amount / 10) * 10));
  const quickAmounts = [
    { label: 'Low', amount: step(share / 2) },
    { label: 'Even share', amount: step(share) },
    { label: 'High', amount: step(share * 1.5) },
    { label: 'All in', amount: max },
  ];
  const winner = sale && players.find((p) => p.id === sale.winnerId);
  const losingBids = sale ? sale.bids.filter((b) => b.playerId !== sale.winnerId).sort((a, b) => b.limit - a.limit) : [];
  const { accent } = WORDS[mode];
  const stepClass =
    'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2] disabled:opacity-35';

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className={`${HEADING} text-2xl`}>
            {mode === 'footballers' ? 'Footballer' : 'Place'} {lotNumber} of {DAILY_LOTS}
          </h1>
          <p className={`text-sm ${BODY}`}>
            {openSlots === 0 ? `You have all ${DAILY_PICKS}.` : `You need ${openSlots} more.`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <LocationPostcard
            name={city.name}
            country={city.country}
            region={city.region}
            isoCode={city.isoCode}
            kind={WORDS[mode].kind}
            aspectClass="aspect-[16/9]"
            showCaption={false}
            overlayTitle
          >
            {sale && (
              <motion.div
                initial={reducedMotion ? false : { scale: 2.05, opacity: 0, rotate: -18 }}
                animate={{ scale: 1, opacity: 1, rotate: -7 }}
                transition={{ type: 'spring', stiffness: 400, damping: 18 }}
                className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl text-[#A03D2A] shadow-md sm:text-2xl dark:text-[#E5836B]"
              >
                Sold · ${sale.price}
              </motion.div>
            )}
          </LocationPostcard>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (sale) onNext();
              else onBid(limit);
            }}
            className="mt-5 atlas-plate rounded-xl p-5 transition-colors duration-300 sm:p-6"
            style={
              winner
                ? { backgroundColor: `color-mix(in srgb, ${winner.color} 14%, var(--atlas-plate))`, borderColor: winner.color }
                : undefined
            }
          >
            <div className="flex min-h-[10.5rem] flex-col justify-center">
              {sale && winner ? (
                <div role="status">
                  <p className={`${HEADING} text-2xl sm:text-3xl`}>
                    {winner === me ? 'You win' : `${winner.name} wins`} {city.name} for ${sale.price}
                  </p>
                  <ul className={`mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm ${BODY}`}>
                    {losingBids.map((b) => (
                      <li key={b.playerId}>
                        {players.find((p) => p.id === b.playerId)?.name}{' '}
                        <strong className="font-mono-tabular text-[#1F2922] dark:text-[#EAE3D2]">
                          {b.limit === 0 ? 'passed' : `$${b.limit}`}
                        </strong>
                      </li>
                    ))}
                  </ul>
                  {isOver && <p className={`mt-3 text-sm ${BODY}`}>You have all {DAILY_PICKS}. Your rivals filled their last slots.</p>}
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor="daily-limit" className="text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                      Your secret maximum
                    </label>
                    <output htmlFor="daily-limit" className="font-mono-tabular text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      ${limit}
                    </output>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <button type="button" aria-label="Lower by $10" aria-keyshortcuts="-" disabled={limit <= 10} onClick={() => onDraft(limit - 10)} className={stepClass}>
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
                    <button type="button" aria-label="Raise by $10" aria-keyshortcuts="+" disabled={limit >= max} onClick={() => onDraft(limit + 10)} className={stepClass}>
                      <Plus className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {quickAmounts.map(({ label, amount }, i) => (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={amount === limit}
                        aria-keyshortcuts={String(i + 1)}
                        onClick={() => {
                          audio.playClick();
                          onDraft(amount);
                        }}
                        className={`flex h-12 flex-col items-center justify-center rounded-lg border-[1.5px] text-[#1F2922] transition-colors ${
                          amount === limit
                            ? 'border-[#1F2922] bg-[#E2B857] text-[#161F29] dark:border-[#E5B85B] dark:bg-[#D9A744]'
                            : 'border-[#1F2922]/55 bg-[#FCF8EE] hover:bg-[#FFF5D6] dark:border-[#39485A] dark:bg-[#1C2733] dark:text-[#EAE3D2] dark:hover:bg-[#243242]'
                        }`}
                      >
                        <span className="text-[11px] font-medium">{label}</span>
                        <span className="font-mono-tabular text-xs font-bold">${amount}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="mt-4 flex gap-2.5">
              <AtlasButton type="submit" silent size="lg" variant={accent} aria-keyshortcuts="Enter B" className="flex-1">
                {sale ? (
                  <>
                    <span>{isOver ? 'Reveal the scores' : mode === 'footballers' ? 'Next footballer' : 'Next place'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <span>Bid up to ${limit}</span>
                )}
              </AtlasButton>
              <AtlasButton silent size="lg" variant="terracotta" aria-keyshortcuts="P" aria-disabled={Boolean(sale)} onClick={sale ? undefined : () => onBid(0)}>
                Pass
              </AtlasButton>
            </div>
            <p className={`mt-3 min-h-5 text-sm ${BODY}`}>
              {sale
                ? ''
                : openSlots === 1
                  ? 'Your last slot. Leftover cash is worth nothing.'
                  : `Paying it all leaves $${me.balance - limit} for ${openSlots - 1} more.`}
            </p>
          </form>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {players.map((p, seat) => (
              <RivalCard key={p.id} player={p} style={DAILY_RIVALS[seat - 1]?.style} won={p === winner} />
            ))}
          </ul>
          <WorldAtlasMap
            compact
            showOrnament={false}
            highlightIsoCode={city.isoCode}
            highlightCountryName={city.country}
            players={players}
            className="aspect-[2.05/1]"
          />
        </div>
      </div>
    </>
  );
}

function RivalCard({ player, style, won }: { player: Player; style?: string; won: boolean }) {
  const slotCash = cashPerSlot(player, DAILY_PICKS);
  return (
    <li
      className={`rounded-xl p-4 transition-colors ${won ? 'border-2' : 'atlas-plate-soft'}`}
      style={won ? { borderColor: player.color, backgroundColor: `color-mix(in srgb, ${player.color} 12%, var(--atlas-plate))` } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: player.color }} />
            {player.name}
          </span>
          {style && <span className={`mt-0.5 block text-xs ${MUTED}`}>{style}</span>}
        </div>
        <div className="shrink-0 text-right font-mono-tabular">
          <div className="text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">${player.balance}</div>
          <div className={`text-[11px] ${MUTED}`}>{slotCash === null ? 'Complete' : `$${slotCash}/slot`}</div>
        </div>
      </div>
      <ul className="mt-3 space-y-1.5 text-xs">
        {Array.from({ length: DAILY_PICKS }, (_, slot) => {
          const lot = player.cities[slot];
          return (
            <li key={slot} className="flex min-h-4 items-center gap-1.5">
              {lot ? (
                <>
                  <CountryFlag country={lot.city.country} isoCode={lot.city.isoCode} className="h-2.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-medium text-[#1F2922] dark:text-[#EAE3D2]">{lot.city.name}</span>
                  <span className={`font-mono-tabular ${MUTED}`}>{lot.price === 0 ? 'Free' : `$${lot.price}`}</span>
                </>
              ) : (
                <span aria-hidden="true" className="h-1.5 w-full rounded-sm border border-[#1F2922]/25 bg-[var(--atlas-track)] dark:border-white/10" />
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}

interface DailyResultProps {
  state: DailyState;
  review: ReactNode;
  /** Null for practice. */
  save: DailySave | null;
  /** Then there is no leaderboard, and practice means footballers again. */
  isFootball: boolean;
  onSubmitted: (entry: DailyEntry) => void;
  onPlay: (play: DailyPlay) => void;
  onExit: () => void;
  onOpenCloud: () => void;
}

function DailyResult({ state, review, save, isFootball, onSubmitted, onPlay, onExit, onOpenCloud }: DailyResultProps) {
  const [shareLabel, setShareLabel] = useState('Share result');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [me] = state.players;
  const standings = dailyStandings(state);
  const mine = standings.find((s) => s.player.id === me.id)!;
  const clubKey = isFootball && save ? `dailyAuction:${save.dayKey}` : '';
  const reward = useReward(clubKey);
  const signed = me.cities.map((c) => c.city.id);
  useEffect(() => {
    if (clubKey) creditClub({ type: 'dailyAuction', rank: mine.rank, signed }, clubKey);
  }, [clubKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The bid button that had focus is gone, so move on to the result.
  useEffect(() => headingRef.current?.focus(), []);

  const handleShare = async () => {
    const outcome = await shareText(buildDailyShareText(state, save!.dayKey, `${window.location.origin}${isFootball ? '/football' : ''}`, isFootball ? 'Squadle' : 'Auctionle'));
    if (outcome === 'shared') return;
    setShareLabel(outcome === 'copied' ? 'Copied' : 'Could not share');
    window.setTimeout(() => setShareLabel('Share result'), 1800);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className={`text-sm font-medium ${MUTED}`}>{save ? `Daily${isFootball ? ' Squadle' : ''} · ${formatDay(save.dayKey)}` : 'Practice'}{save && isFootball && footballStreak() > 1 && ` · ${footballStreak()}-day streak`}</p>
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
          <AtlasButton variant="paper" onClick={onExit}>Done</AtlasButton>
        </div>
      </div>

      {clubKey && <RewardCard reward={reward} signed={signed} className="mt-6" />}
      <WorldAtlasMap players={state.players} showScores className="mt-8 aspect-[960/440]" />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-7">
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
                      <CountryFlag country={city.country} isoCode={city.isoCode} className="h-3 w-4 shrink-0" />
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
        <div className="space-y-6 lg:col-span-5">
          {review}
          {save && !isFootball && <DailyBoard save={save} onSubmitted={onSubmitted} onOpenCloud={onOpenCloud} />}
        </div>
      </div>

      <div className="mt-8">
        {save && <p className={`mb-3 text-sm ${BODY}`}>New {isFootball ? 'footballers' : 'places'} in {hoursUntilNextDaily()}. Until then, practice as often as you like.</p>}
        <PracticeButtons isFootball={isFootball} onPlay={onPlay} />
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
  const { uid, entry, dayKey, limits } = save;

  useEffect(() => {
    if (!user || entry || user.uid !== uid) return; // the match can still be the one of whoever played before
    let active = true;
    setError(null);
    void submitDailyResult(user, dayKey, limits).then((res) => {
      if (!active) return;
      if (res.entry) onSubmitted(res.entry);
      else setError({ message: res.message, canRetry: res.canRetry });
    });
    return () => {
      active = false;
    };
    // One attempt per account and per press of "Try again"; the other values are fixed once the match is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, uid, entry, dayKey, attempt]);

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
    <section className="atlas-plate rounded-xl p-5 sm:p-6">
      <h2 className={`${HEADING} text-xl`}>Leaderboard</h2>
      <div role="status" className={`mt-2 text-sm ${BODY}`}>
        {entry
          ? `Your score is in.${entry.streak > 1 ? ` That is ${entry.streak} days in a row.` : ''}`
          : error
            ? error.message
            : user
              ? 'Saving your result. The server can take a minute to wake up.'
              : 'Sign in to add this score and start a streak.'}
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
