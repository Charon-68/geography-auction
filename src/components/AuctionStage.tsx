import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Gavel, Undo2, AlertCircle } from 'lucide-react';
import type { AuctionGameState, GoingCall, Player } from '../types/game';
import { getMinRequiredBid, validateBidAmount } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { GlassPanel, JellyButton } from './LiquidGlass';
import { audio } from '../utils/sound';

interface AuctionStageProps {
  state: AuctionGameState;
  onPlaceBid: (amount: number) => void;
  onPass: () => void;
  onUndo: () => void;
  onRevealComplete: () => void;
  onNextLot: () => void;
  onConfirmAutoAward: () => void;
  onForceHammerSold: () => void;
  onStartRevealCeremony: () => void;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export function AuctionStage({
  state,
  onPlaceBid,
  onPass,
  onUndo,
  onRevealComplete,
  onNextLot,
  onConfirmAutoAward,
  onForceHammerSold,
  onStartRevealCeremony,
}: AuctionStageProps) {
  const isCountries = state.mode === 'countries';
  const accentHex = isCountries ? '#5AC8FA' : '#D4AF37';
  const minRequired = getMinRequiredBid(state.currentBid);
  const [bidInput, setBidInput] = useState<string>(String(minRequired));
  const [inputError, setInputError] = useState<string | null>(null);
  const [goingCall, setGoingCall] = useState<GoingCall>(null);
  const [autoShownCount, setAutoShownCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const hammerTimersRef = useRef<number[]>([]);

  const activePlayer: Player | undefined = state.players.find((p) => p.id === state.activePlayerId);
  const highestBidder: Player | undefined = state.players.find((p) => p.id === state.highestBidderId);
  const openingPlayer: Player | undefined = state.players.find((p) => p.id === state.openingPlayerId);

  const clearHammerTimers = () => {
    hammerTimersRef.current.forEach((id) => window.clearTimeout(id));
    hammerTimersRef.current = [];
    setGoingCall(null);
  };

  useEffect(() => {
    return () => clearHammerTimers();
  }, []);

  // Cancel any live "Going once/twice" call whenever a new bid lands or lot changes
  useEffect(() => {
    clearHammerTimers();
    const nextMin = getMinRequiredBid(state.currentBid);
    setBidInput(String(nextMin));
    setInputError(null);
  }, [state.currentBid, state.activePlayerId, state.currentCity?.id, state.phase]);

  // Dramatic staggered auto-pick reveal: "Your 4th pick is..." one by one!
  useEffect(() => {
    if (state.phase !== 'AUTO_AWARD' || !state.autoAwardQueue) {
      setAutoShownCount(0);
      return;
    }
    const queue = state.autoAwardQueue;
    const targetPlayer = state.players.find((p) => p.id === queue.playerId);
    const baseOwned = targetPlayer?.cities.length ?? 0;
    setAutoShownCount(0);

    const timers: number[] = [];
    queue.cities.forEach((city, idx) => {
      const t = window.setTimeout(() => {
        setAutoShownCount(idx + 1);
        const pickNum = baseOwned + idx + 1;
        audio.playAutoPickTick(pickNum);
        audio.speak(`Your ${ordinal(pickNum)} pick is ${city.name}!`, 1.05, 1.0);
      }, 650 + idx * 1250);
      timers.push(t);
    });

    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.autoAwardQueue?.playerId, state.autoAwardQueue?.cities.length]);

  // Dramatic short reveal animation unlocks bidding after ~1.05s
  useEffect(() => {
    if (state.phase !== 'REVEALING') return;
    const timer = window.setTimeout(() => {
      onRevealComplete();
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.currentCity?.id, onRevealComplete]);

  // Run authentic "1 — Going once! 2 — Going twice! 3 — SOLD!" countdown
  const triggerGoingCountdown = () => {
    if (state.phase !== 'BIDDING' || !highestBidder || goingCall !== null) return;
    clearHammerTimers();
    setGoingCall('going-once');
    audio.playGoingTap(1);
    audio.speak(`Going once! ${state.currentBid} dollars!`, 1.12, 1.02);

    const t1 = window.setTimeout(() => {
      setGoingCall('going-twice');
      audio.playGoingTap(2);
      audio.speak('Going twice!', 1.14, 1.06);
    }, 950);

    const t2 = window.setTimeout(() => {
      setGoingCall('going-three');
      audio.playGoingTap(3);
    }, 1900);

    const t3 = window.setTimeout(() => {
      clearHammerTimers();
      onForceHammerSold();
    }, 2350);

    hammerTimersRef.current = [t1, t2, t3];
  };

  // Laptop hot-seat keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNextLot();
        }
        return;
      }

      if (
        state.phase === 'AUTO_AWARD' &&
        state.autoAwardQueue &&
        autoShownCount >= state.autoAwardQueue.cities.length
      ) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onConfirmAutoAward();
        }
        return;
      }

      if (state.phase !== 'BIDDING' || !activePlayer) return;

      if (isTyping) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const parsed = Number(bidInput);
          const check = validateBidAmount(activePlayer, parsed, state.currentBid);
          if (check.valid) {
            clearHammerTimers();
            onPlaceBid(parsed);
          } else {
            setInputError(check.reason ?? 'Invalid bid');
          }
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'p') {
        e.preventDefault();
        clearHammerTimers();
        onPass();
      } else if (key === 'z' && state.lotUndoStack.length > 0) {
        e.preventDefault();
        clearHammerTimers();
        onUndo();
      } else if (key === 'b' || key === 'enter') {
        e.preventDefault();
        const parsed = Number(bidInput);
        const check = validateBidAmount(activePlayer, parsed, state.currentBid);
        if (check.valid) {
          clearHammerTimers();
          onPlaceBid(parsed);
        } else {
          setInputError(check.reason ?? 'Invalid bid');
        }
      } else if (['1', '2', '3', '4'].includes(key)) {
        const jumps = [10, 20, 50, 100];
        const inc = jumps[Number(key) - 1];
        const proposed = state.currentBid === 0 ? inc : state.currentBid + inc;
        if (proposed <= activePlayer.balance) {
          e.preventDefault();
          audio.playClick();
          setBidInput(String(proposed));
          setInputError(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    state.phase,
    state.currentBid,
    state.lotUndoStack.length,
    state.autoAwardQueue,
    autoShownCount,
    activePlayer,
    bidInput,
    onPlaceBid,
    onPass,
    onUndo,
    onNextLot,
    onConfirmAutoAward,
  ]);

  const parsedBid = Number(bidInput);
  const canAffordMin = activePlayer ? activePlayer.balance >= minRequired : false;
  const bidValidation =
    activePlayer && bidInput.trim() !== ''
      ? validateBidAmount(activePlayer, parsedBid, state.currentBid)
      : { valid: false, reason: 'Enter a bid amount' };

  const remainingSlotsAfterThis = activePlayer
    ? Math.max(0, state.citiesPerPlayer - activePlayer.cities.length - 1)
    : 0;
  const balanceAfterProposed =
    activePlayer && Number.isFinite(parsedBid) ? activePlayer.balance - parsedBid : 0;
  const isRiskyAllIn =
    bidValidation.valid &&
    remainingSlotsAfterThis > 0 &&
    balanceAfterProposed < remainingSlotsAfterThis * 10;

  const quickAmounts =
    state.currentBid === 0
      ? [10, 20, 50, 100]
      : [
          state.currentBid + 10,
          state.currentBid + 20,
          state.currentBid + 50,
          state.currentBid + 100,
        ];

  const handleSubmitBid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer) return;
    const check = validateBidAmount(activePlayer, parsedBid, state.currentBid);
    if (!check.valid) {
      setInputError(check.reason ?? 'Invalid bid');
      return;
    }
    clearHammerTimers();
    setInputError(null);
    onPlaceBid(parsedBid);
  };

  const allCompleted = state.players.every((p) => p.cities.length >= state.citiesPerPlayer);
  const passedSet = new Set(state.passedPlayerIds);
  const progressPct = Math.min(100, (state.soldCount / Math.max(state.totalTargetLots, 1)) * 100);

  // Flag shown softly in the dialog background for the active / sold / unsold / latest auto-pick item
  const flagTarget =
    state.phase === 'SOLD_BANNER' && state.lastSold
      ? state.lastSold.city
      : state.phase === 'UNSOLD_BANNER' && state.lastUnsold
        ? state.lastUnsold
        : state.phase === 'AUTO_AWARD' && state.autoAwardQueue && autoShownCount > 0
          ? state.autoAwardQueue.cities[autoShownCount - 1]
          : state.currentCity;

  const autoAwardPlayer = state.autoAwardQueue
    ? state.players.find((p) => p.id === state.autoAwardQueue?.playerId)
    : undefined;
  const autoBaseOwned = autoAwardPlayer?.cities.length ?? 0;
  const autoFinished =
    state.autoAwardQueue ? autoShownCount >= state.autoAwardQueue.cities.length : true;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      {/* Slim Auction Progress Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#98A2B3]">
        <div className="flex items-center gap-3 font-mono-tabular">
          <span className="text-white font-medium">
            {state.soldCount} / {state.totalTargetLots} {isCountries ? 'countries' : 'cities'} sold
          </span>
          <span aria-hidden="true">·</span>
          <span>Lot {state.lotNumber}</span>
          {state.isReplacementLot && (
            <>
              <span aria-hidden="true">·</span>
              <span style={{ color: accentHex }}>Replacement draw</span>
            </>
          )}
          {state.unsoldHistory.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{state.unsoldHistory.length} passed</span>
            </>
          )}
        </div>
        <div>
          {state.previousWinnerId ? (
            <span>
              Last winner <span className="text-white font-medium">{openingPlayer?.name}</span>{' '}
              opens
            </span>
          ) : (
            <span>
              Random opener: <span className="text-white font-medium">{openingPlayer?.name}</span>
            </span>
          )}
        </div>
      </div>

      <div className="mb-7 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full"
          style={{ backgroundColor: accentHex }}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        />
      </div>

      {/* Main Split: Flag-Backed Liquid Glass Auction Stage + Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <GlassPanel
          accent={isCountries ? 'cyan' : 'gold'}
          className="lg:col-span-7 min-h-[370px] sm:min-h-[430px]"
        >
          {/* Ambient Country Flag blended softly behind the dialog card */}
          <AnimatePresence mode="wait">
            {flagTarget && (
              <motion.div
                key={`flag-bg-${flagTarget.id}`}
                initial={{ opacity: 0, scale: 1.08 }}
                animate={{ opacity: 0.34, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-0 overflow-hidden"
                aria-hidden="true"
              >
                <CountryFlag
                  country={flagTarget.country}
                  isoCode={flagTarget.isoCode}
                  className="h-full w-full object-cover scale-110"
                  preserveAspectRatio="xMidYMid slice"
                />
              </motion.div>
            )}
          </AnimatePresence>
          {/* Measured dark contrast scrim so text stays crystal clear over any flag */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#05070C]/95 via-[#05070C]/70 to-[#05070C]/72"
          />

          <div className="relative z-10 flex h-full min-h-[370px] flex-col justify-between p-6 sm:min-h-[430px] sm:p-10">
            {/* Top Meta Row */}
            <div className="flex items-center justify-between text-xs text-[#C7CDD8]">
              <div className="flex items-center gap-2.5">
                {flagTarget && (
                  <CountryFlag
                    country={flagTarget.country}
                    isoCode={flagTarget.isoCode}
                    className="h-3.5 w-5 rounded-[2px] shadow-sm border border-white/20"
                  />
                )}
                <span className="font-mono-tabular">
                  {state.phase === 'AUTO_AWARD'
                    ? 'Auto-Pick Reveal'
                    : state.isReplacementLot
                      ? `Lot ${state.lotNumber} · Replacement`
                      : `Lot ${state.lotNumber}`}
                </span>
              </div>
              <span>Scores sealed until finale</span>
            </div>

            {/* Center Focal Reveal */}
            <div className="my-7 flex flex-1 flex-col items-center justify-center text-center">
              <AnimatePresence mode="wait">
                {state.phase === 'AUTO_AWARD' && state.autoAwardQueue ? (
                  <motion.div
                    key="auto-award-seq"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="w-full max-w-lg"
                  >
                    <p className="text-xs font-medium tracking-[0.18em] text-[#3BA682] uppercase">
                      {state.autoAwardQueue.reason === 'last_eligible'
                        ? 'Final Eligible Player'
                        : 'No Funds Left to Open'}
                    </p>
                    <h2 className="font-display mt-2 text-2xl sm:text-3xl font-semibold text-white">
                      {state.autoAwardQueue.playerName}’s Auto-Picks
                    </h2>

                    {/* Dramatic spotlight for the latest revealed auto-pick */}
                    <div className="mt-4 min-h-[76px] flex flex-col items-center justify-center">
                      {autoShownCount === 0 ? (
                        <p className="text-sm text-[#C7CDD8] animate-pulse">
                          Drawing next {isCountries ? 'country' : 'city'}…
                        </p>
                      ) : (
                        <motion.div
                          key={`ap-${autoShownCount}`}
                          initial={{ opacity: 0, scale: 0.85, y: 12 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                          className="text-center"
                        >
                          <p className="text-xs text-[#D4AF37] font-medium">
                            Your {ordinal(autoBaseOwned + autoShownCount)} pick is…
                          </p>
                          <p className="font-display mt-1 text-3xl sm:text-4xl font-semibold text-white">
                            {state.autoAwardQueue.cities[autoShownCount - 1]?.name}
                          </p>
                        </motion.div>
                      )}
                    </div>

                    <div className="mt-5 space-y-2 text-left">
                      {state.autoAwardQueue.cities.map((c, idx) => {
                        const shown = idx < autoShownCount;
                        return (
                          <motion.div
                            key={c.id}
                            initial={false}
                            animate={{ opacity: shown ? 1 : 0.25, y: shown ? 0 : 4 }}
                            className={`flex items-center justify-between rounded-xl px-4 py-2.5 border ${
                              shown
                                ? idx === autoShownCount - 1
                                  ? 'bg-white/[0.1] border-[#3BA682]'
                                  : 'bg-black/60 border-white/[0.12]'
                                : 'bg-black/35 border-dashed border-white/[0.1]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono-tabular text-[11px] text-[#7F8A9C]">
                                #{autoBaseOwned + idx + 1}
                              </span>
                              {shown ? (
                                <>
                                  <CountryFlag
                                    country={c.country}
                                    isoCode={c.isoCode}
                                    className="h-3.5 w-5 rounded-[2px] shrink-0"
                                  />
                                  <span className="font-display truncate text-base text-white">
                                    {c.name}
                                  </span>
                                  {!isCountries && (
                                    <span className="hidden sm:inline text-xs text-[#98A2B3]">
                                      {c.country}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-xs text-[#6B7685]">Revealing…</span>
                              )}
                            </div>
                            <span className="font-mono-tabular text-xs font-medium text-[#3BA682] shrink-0">
                              $0 · Free
                            </span>
                          </motion.div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : state.phase === 'SOLD_BANNER' && state.lastSold ? (
                  <motion.div
                    key={`sold-${state.lastSold.city.id}`}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                    className="flex flex-col items-center"
                  >
                    <motion.div
                      initial={{ scale: 1.7, opacity: 0, rotate: -10 }}
                      animate={{ scale: 1, opacity: 1, rotate: -2 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                      className="inline-flex items-center gap-2 rounded-xl border-2 px-6 py-2 text-base font-semibold tracking-[0.22em]"
                      style={{
                        borderColor: accentHex,
                        color: accentHex,
                        backgroundColor: 'rgba(0,0,0,0.45)',
                      }}
                    >
                      <Gavel className="h-4 w-4" />
                      <span>1 · 2 · 3 — SOLD</span>
                    </motion.div>
                    <h2 className="font-display mt-5 text-4xl sm:text-5xl font-semibold text-white">
                      {state.lastSold.city.name}
                    </h2>
                    {!isCountries && (
                      <p className="mt-1.5 text-base text-[#C7CDD8]">
                        {state.lastSold.city.country}
                      </p>
                    )}
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-[#C7CDD8]">
                        Won by{' '}
                        <span className="font-semibold text-white">
                          {state.lastSold.playerName}
                        </span>
                      </span>
                      <span aria-hidden="true" className="text-[#6B7685]">·</span>
                      <span
                        className="font-mono-tabular text-2xl font-semibold"
                        style={{ color: accentHex }}
                      >
                        {state.lastSold.wasAutoAward ? '$0 (Free)' : `$${state.lastSold.price}`}
                      </span>
                    </div>
                  </motion.div>
                ) : state.phase === 'UNSOLD_BANNER' && state.lastUnsold ? (
                  <motion.div
                    key={`unsold-${state.lastUnsold.id}`}
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex flex-col items-center"
                  >
                    <div className="rounded-xl border border-[#E06B67]/80 bg-black/50 px-5 py-1.5 text-sm font-semibold tracking-[0.22em] text-[#F29C99]">
                      UNSOLD
                    </div>
                    <h2 className="font-display mt-5 text-4xl sm:text-5xl font-semibold text-white/70 line-through decoration-[#E06B67]/60">
                      {state.lastUnsold.name}
                    </h2>
                    {!isCountries && (
                      <p className="mt-1.5 text-base text-[#98A2B3]">
                        {state.lastUnsold.country}
                      </p>
                    )}
                    <p className="mt-4 text-sm text-[#C7CDD8]">
                      All players passed. Drawing a replacement next.
                    </p>
                  </motion.div>
                ) : state.currentCity ? (
                  <motion.div
                    key={`lot-${state.currentCity.id}-${state.lotNumber}`}
                    initial={{ opacity: 0, y: 28, filter: 'blur(10px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col items-center"
                  >
                    <p
                      className="text-xs font-medium tracking-[0.2em] uppercase"
                      style={{ color: accentHex }}
                    >
                      {goingCall === 'going-once'
                        ? '1 — Going Once!'
                        : goingCall === 'going-twice'
                          ? '2 — Going Twice!'
                          : goingCall === 'going-three'
                            ? '3 — Sold!'
                            : state.phase === 'REVEALING'
                              ? 'Unveiling Next Lot'
                              : isCountries
                                ? 'Country on the Block'
                                : 'City on the Block'}
                    </p>

                    <motion.h2
                      animate={
                        goingCall
                          ? { scale: [1, 1.045, 1], transition: { duration: 0.3 } }
                          : { scale: 1 }
                      }
                      className="font-display mt-4 font-semibold tracking-tight text-white leading-[1.04] drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]"
                      style={{ fontSize: 'clamp(2.65rem, 5.4vw, 4.4rem)', textWrap: 'balance' }}
                    >
                      {state.currentCity.name}
                    </motion.h2>

                    {!isCountries && (
                      <motion.p
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.22, duration: 0.4 }}
                        className="mt-3 text-lg sm:text-xl text-[#E2E6EE] tracking-wide drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]"
                      >
                        {state.currentCity.country}
                      </motion.p>
                    )}

                    {/* Dramatic 1 - 2 - 3 visual step indicators when counting down */}
                    <AnimatePresence>
                      {goingCall && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="mt-6 flex items-center gap-3"
                        >
                          {[
                            { id: 'going-once', label: '1' },
                            { id: 'going-twice', label: '2' },
                            { id: 'going-three', label: '3' },
                          ].map((step, i) => {
                            const active =
                              (step.id === 'going-once' && i === 0) ||
                              (step.id === 'going-twice' &&
                                (goingCall === 'going-twice' || goingCall === 'going-three')) ||
                              (step.id === 'going-three' && goingCall === 'going-three');
                            return (
                              <span
                                key={step.id}
                                className={`flex h-11 w-11 items-center justify-center rounded-full font-mono-tabular text-lg font-bold border transition-all ${
                                  active
                                    ? 'scale-110 border-[#D4AF37] bg-[#D4AF37] text-[#05070B]'
                                    : 'border-white/20 bg-black/50 text-[#7F8A9C]'
                                }`}
                              >
                                {step.label}
                              </span>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {/* Bottom Current Bid Readout */}
            <div className="pt-5 hairline-t flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs text-[#98A2B3]">
                  {state.phase === 'SOLD_BANNER'
                    ? 'Hammer Price'
                    : state.currentBid > 0
                      ? 'Current Highest Bid'
                      : 'Opening Minimum'}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono-tabular text-3xl sm:text-4xl font-semibold text-white">
                    $
                    {state.phase === 'SOLD_BANNER' && state.lastSold
                      ? state.lastSold.price
                      : state.currentBid > 0
                        ? state.currentBid
                        : 10}
                  </span>
                  {state.currentBid === 0 && state.phase === 'BIDDING' && (
                    <span className="text-xs text-[#98A2B3]">No bids yet</span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#98A2B3]">
                  {state.phase === 'SOLD_BANNER' ? 'Winner' : 'Leading Bidder'}
                </div>
                <div className="mt-1 flex items-center justify-end gap-2">
                  {state.phase === 'SOLD_BANNER' && state.lastSold ? (
                    <span className="text-base font-semibold" style={{ color: accentHex }}>
                      {state.lastSold.playerName}
                    </span>
                  ) : highestBidder ? (
                    <>
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: highestBidder.color }}
                        aria-hidden="true"
                      />
                      <span className="text-base font-semibold text-white">
                        {highestBidder.name}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-[#6B7685]">Open floor</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </GlassPanel>

        {/* Right Column: Liquid Glass Bidding Controls */}
        <GlassPanel
          accent={isCountries ? 'cyan' : 'gold'}
          className="lg:col-span-5 p-6 sm:p-7"
        >
          {state.phase === 'REVEALING' ? (
            <div className="flex h-full min-h-[290px] flex-col items-center justify-center text-center">
              <p className="font-display text-2xl text-white">
                Unveiling {isCountries ? 'Country' : 'City'}
              </p>
              <p className="mt-2 text-sm text-[#98A2B3]">
                {openingPlayer?.name} gets the first call.
              </p>
              <JellyButton
                variant="glass"
                size="sm"
                onClick={onRevealComplete}
                className="mt-6"
              >
                Open Bidding Now
              </JellyButton>
            </div>
          ) : state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER' ? (
            <div className="flex h-full min-h-[290px] flex-col justify-between">
              <div>
                <h3 className="font-display text-2xl font-semibold text-white">
                  {state.phase === 'SOLD_BANNER' ? 'Hammer Dropped' : 'Lot Passed'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#C7CDD8]">
                  {state.phase === 'SOLD_BANNER' && state.lastSold
                    ? `${state.lastSold.playerName} now owns ${
                        state.players.find((p) => p.id === state.lastSold?.playerId)?.cities
                          .length ?? 0
                      } of ${state.citiesPerPlayer} ${isCountries ? 'countries' : 'cities'}.`
                    : 'Every eligible player passed. A fresh replacement will be revealed next.'}
                </p>

                {state.bidHistory.length > 0 && (
                  <div className="mt-6 pt-4 hairline-t">
                    <div className="text-xs font-medium text-[#98A2B3] mb-2.5">Lot Activity</div>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {[...state.bidHistory].reverse().slice(0, 8).map((entry, i) => (
                        <div
                          key={`${entry.playerId}-${i}`}
                          className="flex items-center justify-between py-1 hairline-b"
                        >
                          <span className="text-[#C7CDD8]">{entry.playerName}</span>
                          {entry.type === 'bid' ? (
                            <span className="font-mono-tabular font-medium text-white">
                              ${entry.amount}
                            </span>
                          ) : (
                            <span className="text-[#6B7685]">Passed</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <JellyButton
                variant={isCountries ? 'cyan' : 'primary'}
                size="lg"
                onClick={allCompleted ? onStartRevealCeremony : onNextLot}
                className="mt-6 w-full"
              >
                <span>
                  {allCompleted
                    ? 'Reveal Hidden Scores'
                    : state.phase === 'UNSOLD_BANNER'
                      ? 'Draw Replacement'
                      : isCountries
                        ? 'Next Country'
                        : 'Next City'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </JellyButton>
            </div>
          ) : state.phase === 'AUTO_AWARD' ? (
            <div className="flex h-full min-h-[290px] flex-col justify-between">
              <div>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Auto-Pick Sequence
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#C7CDD8]">
                  Remaining slots are unveiled one at a time with sound and voice readout, awarded
                  automatically at <span className="font-mono-tabular text-[#3BA682]">$0</span>.
                </p>
              </div>
              <JellyButton
                variant={isCountries ? 'cyan' : 'primary'}
                size="lg"
                disabled={!autoFinished}
                onClick={onConfirmAutoAward}
                className="mt-6 w-full"
              >
                <span>{autoFinished ? 'Lock Picks & Continue' : 'Revealing Auto-Picks…'}</span>
                <ArrowRight className="h-4 w-4" />
              </JellyButton>
            </div>
          ) : activePlayer ? (
            <form onSubmit={handleSubmitBid} className="flex h-full flex-col justify-between">
              <div>
                {/* Active Bidder Header */}
                <div className="flex items-start justify-between gap-4 pb-4 hairline-b">
                  <div>
                    <div className="text-xs font-medium" style={{ color: accentHex }}>
                      On the Clock
                    </div>
                    <div className="mt-1 flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: activePlayer.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-2xl font-semibold text-white truncate max-w-[205px]">
                        {activePlayer.name}
                      </h3>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-[#98A2B3]">Available</div>
                    <div className="mt-1 font-mono-tabular text-xl font-semibold text-white">
                      ${activePlayer.balance}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#7F8A9C]">
                      {activePlayer.cities.length}/{state.citiesPerPlayer} owned
                    </div>
                  </div>
                </div>

                {/* Quick Jump Buttons */}
                <div className="mt-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-[#98A2B3]">
                      {state.currentBid === 0 ? 'Quick Open' : 'Quick Raise'}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#7F8A9C]">
                      Min ${minRequired}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {quickAmounts.map((amt, i) => {
                      const disabled = amt > activePlayer.balance;
                      const selected = parsedBid === amt;
                      return (
                        <motion.button
                          key={amt}
                          type="button"
                          disabled={disabled}
                          whileTap={disabled ? undefined : { scaleX: 1.09, scaleY: 0.88 }}
                          transition={{ type: 'spring', stiffness: 620, damping: 18 }}
                          onClick={() => {
                            audio.playClick();
                            setBidInput(String(amt));
                            setInputError(null);
                          }}
                          className={`flex h-11 flex-col items-center justify-center rounded-xl font-mono-tabular text-xs font-semibold transition-colors ${
                            disabled
                              ? 'bg-black/40 text-[#4F5967] border border-white/[0.06]'
                              : selected
                                ? isCountries
                                  ? 'bg-[#5AC8FA]/25 text-[#9CE5FF] border border-[#5AC8FA]'
                                  : 'bg-[#D4AF37]/25 text-[#F5D97D] border border-[#D4AF37]'
                                : 'bg-black/55 text-white border border-white/[0.12] hover:border-white/30'
                          }`}
                        >
                          <span>${amt}</span>
                          <span className="text-[10px] font-normal text-[#8D98A8]">
                            {state.currentBid === 0 ? `key ${i + 1}` : `+$${amt - state.currentBid}`}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Bid Input */}
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="custom-bid" className="text-xs text-[#98A2B3]">
                      Custom Bid
                    </label>
                    {canAffordMin && (
                      <button
                        type="button"
                        onClick={() => {
                          audio.playClick();
                          setBidInput(String(activePlayer.balance));
                          setInputError(null);
                        }}
                        className="font-mono-tabular text-[11px] text-[#98A2B3] hover:text-white transition-colors"
                      >
                        All-in (${activePlayer.balance})
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center rounded-xl bg-black/60 border border-white/[0.12] focus-within:border-white/40 transition-colors">
                    <span className="pl-3.5 font-mono-tabular text-base text-[#7F8A9C]">$</span>
                    <input
                      ref={inputRef}
                      id="custom-bid"
                      type="number"
                      min={minRequired}
                      max={activePlayer.balance}
                      step={10}
                      disabled={!canAffordMin}
                      value={bidInput}
                      onChange={(e) => {
                        setBidInput(e.target.value);
                        setInputError(null);
                      }}
                      className="h-12 w-full bg-transparent px-2 font-mono-tabular text-lg font-semibold text-white focus:outline-none disabled:opacity-40"
                    />
                  </div>
                  {inputError && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#F29C99]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{inputError}</span>
                    </p>
                  )}
                  {!canAffordMin && (
                    <p className="mt-2 text-xs text-[#F29C99]">
                      Cannot meet ${minRequired}. Pass to sit out this lot.
                    </p>
                  )}
                  {isRiskyAllIn && !inputError && (
                    <p className="mt-2 text-xs text-[#D4AF37]">
                      Heads up: leaves ${balanceAfterProposed} for {remainingSlotsAfterThis}{' '}
                      remaining {remainingSlotsAfterThis === 1 ? 'slot' : 'slots'}.
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-5 space-y-2.5">
                <div className="grid grid-cols-12 gap-2.5">
                  <JellyButton
                    type="submit"
                    variant={isCountries ? 'cyan' : 'primary'}
                    size="lg"
                    disabled={!canAffordMin || !bidValidation.valid}
                    className="col-span-8 w-full"
                  >
                    <Gavel className="h-4 w-4" />
                    <span>
                      {state.currentBid === 0
                        ? `Open $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`
                        : `Bid $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`}
                    </span>
                  </JellyButton>
                  <JellyButton
                    type="button"
                    variant="danger"
                    size="lg"
                    onClick={() => {
                      clearHammerTimers();
                      onPass();
                    }}
                    className="col-span-4 w-full px-3"
                  >
                    Pass
                  </JellyButton>
                </div>

                {/* Live "1, 2, 3 — Sold!" Auctioneer Call Button */}
                {highestBidder && (
                  <JellyButton
                    type="button"
                    variant="glass"
                    size="sm"
                    disabled={goingCall !== null}
                    onClick={triggerGoingCountdown}
                    className="w-full text-xs text-[#F5D97D]"
                  >
                    <Gavel className="h-3.5 w-3.5" />
                    <span>
                      {goingCall
                        ? 'Counting 1, 2, 3…'
                        : `Call “1, 2, 3 — Sold!” to ${highestBidder.name} ($${state.currentBid})`}
                    </span>
                  </JellyButton>
                )}

                <div className="flex items-center justify-between pt-1 text-xs text-[#7F8A9C]">
                  <span className="truncate pr-2">
                    {state.bidHistory.length > 0
                      ? `Last: ${state.bidHistory[state.bidHistory.length - 1].playerName} ${
                          state.bidHistory[state.bidHistory.length - 1].type === 'bid'
                            ? `$${state.bidHistory[state.bidHistory.length - 1].amount}`
                            : 'passed'
                        }`
                      : 'Enter Bid · P Pass · 1–4 Jump'}
                  </span>
                  <button
                    type="button"
                    disabled={state.lotUndoStack.length === 0}
                    onClick={() => {
                      audio.playClick();
                      clearHammerTimers();
                      onUndo();
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#98A2B3] hover:text-white disabled:opacity-30 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>Undo</span>
                  </button>
                </div>
              </div>
            </form>
          ) : null}
        </GlassPanel>
      </div>

      {/* Liquid Glass Player Portfolios Board */}
      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Portfolios</h3>
          <span className="text-xs text-[#98A2B3]">Unspent cash holds no final score value</span>
        </div>

        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
            state.players.length === 3
              ? 'lg:grid-cols-3'
              : state.players.length <= 2
                ? 'lg:grid-cols-2'
                : 'lg:grid-cols-4'
          }`}
        >
          {state.players.map((player) => {
            const isActive = state.phase === 'BIDDING' && player.id === state.activePlayerId;
            const isLeading = state.phase === 'BIDDING' && player.id === state.highestBidderId;
            const isPassed =
              (state.phase === 'BIDDING' || state.phase === 'REVEALING') &&
              passedSet.has(player.id);
            const isFull = player.cities.length >= state.citiesPerPlayer;

            const statusText = isFull
              ? 'Complete'
              : isActive
                ? 'On the clock'
                : isLeading
                  ? 'Leading'
                  : isPassed
                    ? 'Passed'
                    : 'Waiting';

            return (
              <GlassPanel
                key={player.id}
                accent={isActive ? (isCountries ? 'cyan' : 'gold') : 'neutral'}
                className={`p-5 transition-all duration-200 ${
                  isActive
                    ? isCountries
                      ? 'reveal-spotlight-ring-cyan'
                      : 'reveal-spotlight-ring'
                    : isLeading
                      ? 'ring-1 ring-[#3BA682]/60'
                      : ''
                } ${isPassed && !isFull ? 'opacity-55' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 pb-3 hairline-b">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: player.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-white">
                        {player.name}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-xs ${
                        isActive
                          ? isCountries
                            ? 'text-[#5AC8FA]'
                            : 'text-[#D4AF37]'
                          : isLeading || isFull
                            ? 'text-[#3BA682]'
                            : 'text-[#7F8A9C]'
                      }`}
                    >
                      {statusText}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-lg font-semibold text-white">
                      ${player.balance}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#7F8A9C]">
                      {player.cities.length}/{state.citiesPerPlayer}
                    </div>
                  </div>
                </div>

                {/* 6 Slot Ticks */}
                <div className="my-3 grid grid-cols-6 gap-1">
                  {Array.from({ length: state.citiesPerPlayer }).map((_, sIdx) => (
                    <div
                      key={sIdx}
                      className="h-1 rounded-full transition-colors"
                      style={{
                        backgroundColor:
                          sIdx < player.cities.length ? player.color : 'rgba(255, 255, 255, 0.1)',
                      }}
                    />
                  ))}
                </div>

                <div className="space-y-1.5 min-h-[78px]">
                  {player.cities.length === 0 ? (
                    <p className="py-3 text-xs text-[#6B7685]">
                      No {isCountries ? 'countries' : 'cities'} acquired yet
                    </p>
                  ) : (
                    player.cities.map((ac) => (
                      <div
                        key={ac.city.id}
                        className="flex items-center justify-between gap-2 text-xs py-0.5"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <CountryFlag
                            country={ac.city.country}
                            isoCode={ac.city.isoCode}
                            className="h-2.5 w-3.5 rounded-[1px] shrink-0"
                          />
                          <span className="truncate text-[#DCE2EB]">{ac.city.name}</span>
                        </div>
                        <span className="font-mono-tabular text-[#98A2B3] shrink-0">
                          {ac.isFreeAutoAward ? 'Free' : `$${ac.price}`}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </GlassPanel>
            );
          })}
        </div>
      </section>
    </div>
  );
}
