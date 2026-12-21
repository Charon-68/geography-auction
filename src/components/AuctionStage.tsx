import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Undo2, AlertCircle } from 'lucide-react';
import type { AuctionGameState, GoingCall, Player } from '../types/game';
import { getMinRequiredBid, validateBidAmount } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton, BrassGavelIcon } from './AtlasControls';
import { fetchLocationPhoto } from '../utils/locationPhoto';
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
  const primaryVariant = isCountries ? 'ocean' : 'forest';
  const accentHex = isCountries ? '#1E4D6B' : '#2E5A3E';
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

  // Quietly prefetch upcoming 2 lot photos so postcard flips feel instant
  useEffect(() => {
    const upcoming = state.deck.slice(0, 2);
    upcoming.forEach((lot) => {
      void fetchLocationPhoto(lot.name, lot.country, lot.kind || (isCountries ? 'country' : 'city'));
    });
  }, [state.deck, isCountries]);

  // Cancel live countdown whenever a new bid lands or lot changes
  useEffect(() => {
    clearHammerTimers();
    const nextMin = getMinRequiredBid(state.currentBid);
    setBidInput(String(nextMin));
    setInputError(null);
  }, [state.currentBid, state.activePlayerId, state.currentCity?.id, state.phase]);

  // Staggered dramatic auto-pick reveals: "Your 4th pick is…"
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

  // Short unveiling beat unlocks bidding
  useEffect(() => {
    if (state.phase !== 'REVEALING') return;
    const timer = window.setTimeout(() => {
      onRevealComplete();
    }, 950);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.currentCity?.id, onRevealComplete]);

  // Authentic "1 — Going once! 2 — Going twice! 3 — SOLD!" countdown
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

  // Hot-seat laptop keyboard shortcuts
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

  const focalLot =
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
      {/* Slim Cartographic Progress Strip */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#434B3E]">
        <div className="flex items-center gap-2.5 font-mono-tabular">
          <span className="font-semibold text-[#1F2922]">
            {state.soldCount} / {state.totalTargetLots} {isCountries ? 'countries' : 'cities'} claimed
          </span>
          <span aria-hidden="true" className="text-[#A69577]">·</span>
          <span>Lot {state.lotNumber}</span>
          {state.isReplacementLot && (
            <>
              <span aria-hidden="true" className="text-[#A69577]">·</span>
              <span className="font-semibold text-[#B84A35]">Replacement draw</span>
            </>
          )}
          {state.unsoldHistory.length > 0 && (
            <>
              <span aria-hidden="true" className="text-[#A69577]">·</span>
              <span>{state.unsoldHistory.length} passed</span>
            </>
          )}
        </div>
        <div>
          {state.previousWinnerId ? (
            <span>
              Last winner <strong className="text-[#1F2922]">{openingPlayer?.name}</strong> opens bidding
            </span>
          ) : (
            <span>
              First caller: <strong className="text-[#1F2922]">{openingPlayer?.name}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Engraved Progress Rule */}
      <div className="mb-6 h-2 w-full overflow-hidden rounded-full border border-[#383226] bg-[#E5D7BA]">
        <motion.div
          className="h-full"
          style={{ backgroundColor: accentHex }}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        />
      </div>

      {/* Main Split: Postcard Showcase & Map (Left) + Tactile Auction Desk (Right) */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left: Collectible Atlas Postcard Plate */}
        <section className="lg:col-span-7 atlas-plate rounded-xl p-5 sm:p-7 flex flex-col justify-between relative overflow-hidden">
          {/* Header Metadata Line */}
          <div className="flex items-center justify-between gap-4 pb-3 atlas-rule-b text-xs text-[#66614F]">
            <div className="flex items-center gap-2 font-mono-tabular">
              <span className="font-semibold text-[#1F2922]">
                {state.phase === 'AUTO_AWARD'
                  ? 'Auto-Picks'
                  : state.isReplacementLot
                    ? `Lot ${state.lotNumber} · Replacement`
                    : `Lot ${state.lotNumber}`}
              </span>
              {focalLot && !isCountries && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{focalLot.region}</span>
                </>
              )}
            </div>
          </div>

          {/* Center Content by Phase */}
          <div className="my-5 flex-1 flex flex-col justify-center">
            <AnimatePresence mode="wait">
              {state.phase === 'AUTO_AWARD' && state.autoAwardQueue ? (
                <motion.div
                  key="auto-award-seq"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="space-y-4"
                >
                  <div className="text-center">
                    <p className="text-xs font-semibold text-[#2E5A3E]">
                      {state.autoAwardQueue.reason === 'last_eligible'
                        ? 'Final eligible player'
                        : 'No funds left to open'}
                    </p>
                    <h2 className="font-display-soft mt-1 text-3xl font-bold text-[#1F2922]">
                      {state.autoAwardQueue.playerName}’s Auto-Picks
                    </h2>
                    <div className="mt-2 min-h-[52px]">
                      {autoShownCount === 0 ? (
                        <p className="text-sm text-[#66614F]">
                          Drawing next {isCountries ? 'country' : 'city'} from the atlas…
                        </p>
                      ) : (
                        <motion.div
                          key={`ap-spot-${autoShownCount}`}
                          initial={{ opacity: 0, scale: 0.92, y: 8 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                        >
                          <p className="text-xs font-semibold text-[#B84A35]">
                            Your {ordinal(autoBaseOwned + autoShownCount)} pick is…
                          </p>
                          <p className="font-display-soft text-2xl sm:text-3xl font-bold text-[#1F2922]">
                            {state.autoAwardQueue.cities[autoShownCount - 1]?.name}
                          </p>
                        </motion.div>
                      )}
                    </div>
                  </div>

                  {focalLot && (
                    <LocationPostcard
                      name={focalLot.name}
                      country={focalLot.country}
                      isoCode={focalLot.isoCode}
                      kind={isCountries ? 'country' : 'city'}
                      aspectClass="aspect-[21/9]"
                    />
                  )}

                  <div className="space-y-2">
                    {state.autoAwardQueue.cities.map((c, idx) => {
                      const shown = idx < autoShownCount;
                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between rounded-lg px-4 py-2.5 text-sm transition-all ${
                            shown
                              ? idx === autoShownCount - 1
                                ? 'bg-[#FFF8E6] border-[1.5px] border-[#B84A35]'
                                : 'bg-[#FCF8EE] border border-[#BFA988]'
                              : 'bg-[#EFE5CE]/65 atlas-rule-dash opacity-65'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono-tabular text-xs text-[#66614F]">
                              #{autoBaseOwned + idx + 1}
                            </span>
                            {shown ? (
                              <>
                                <CountryFlag
                                  country={c.country}
                                  isoCode={c.isoCode}
                                  className="h-3.5 w-5 rounded-[2px] border border-[#1F2922]/25 shrink-0"
                                />
                                <span className="font-display truncate font-semibold text-[#1F2922]">
                                  {c.name}
                                </span>
                                {!isCountries && (
                                  <span className="hidden sm:inline text-xs text-[#66614F]">
                                    {c.country}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-[#66614F]">Sealed postcard…</span>
                            )}
                          </div>
                          <span className="font-mono-tabular text-xs font-semibold text-[#2E5A3E] shrink-0">
                            $0 · Free
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              ) : focalLot ? (
                <motion.div
                  key={`lot-card-${focalLot.id}-${state.phase === 'SOLD_BANNER' ? 'sold' : state.phase === 'UNSOLD_BANNER' ? 'unsold' : 'live'}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="relative"
                >
                  {/* Authentic Geographic Photograph Postcard */}
                  <div className="relative">
                    <LocationPostcard
                      name={focalLot.name}
                      country={focalLot.country}
                      isoCode={focalLot.isoCode}
                      kind={isCountries ? 'country' : 'city'}
                      aspectClass="aspect-[16/9]"
                    />

                    {/* Tactile Rubber Stamp Overlay for SOLD / UNSOLD */}
                    {state.phase === 'SOLD_BANNER' && state.lastSold && (
                      <motion.div
                        initial={{ scale: 1.9, opacity: 0, rotate: -18 }}
                        animate={{ scale: 1, opacity: 1, rotate: -8 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#B84A35] shadow-md"
                      >
                        Sold · {state.lastSold.wasAutoAward ? 'Free' : `$${state.lastSold.price}`}
                      </motion.div>
                    )}

                    {state.phase === 'UNSOLD_BANNER' && (
                      <motion.div
                        initial={{ scale: 1.8, opacity: 0, rotate: 12 }}
                        animate={{ scale: 1, opacity: 1, rotate: 6 }}
                        transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#66614F]"
                      >
                        Passed · Unsold
                      </motion.div>
                    )}
                  </div>

                  {/* Location Title & Live Countdown Readout */}
                  <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0">
                      {goingCall && (
                        <p className="text-xs font-bold text-[#B84A35] mb-1">
                          {goingCall === 'going-once'
                            ? '1 — Going once!'
                            : goingCall === 'going-twice'
                              ? '2 — Going twice!'
                              : '3 — Sold!'}
                        </p>
                      )}
                      {!goingCall && state.phase === 'REVEALING' && (
                        <p className="text-xs font-semibold text-[#1E4D6B] mb-1">Next lot</p>
                      )}
                      <h2
                        className="font-display-soft font-bold tracking-tight text-[#1F2922] leading-[1.06]"
                        style={{ fontSize: 'clamp(2rem, 3.8vw, 3.1rem)', textWrap: 'balance' }}
                      >
                        {focalLot.name}
                      </h2>
                      <p className="mt-1 text-sm sm:text-base text-[#434B3E]">
                        {isCountries
                          ? focalLot.region
                          : `${focalLot.country} · ${focalLot.region}`}
                      </p>
                    </div>

                    {/* 1-2-3 Hammer Step Tokens when active */}
                    {goingCall ? (
                      <div className="flex items-center gap-2 shrink-0">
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
                              className={`flex h-10 w-10 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] font-mono-tabular text-base font-bold transition-transform ${
                                active
                                  ? 'scale-105 bg-[#B84A35] text-[#FAF4E6] shadow-[2px_2px_0_#1F2922]'
                                  : 'bg-[#E8DCC2] text-[#66614F]'
                              }`}
                            >
                              {step.label}
                            </span>
                          );
                        })}
                      </div>
                    ) : state.phase === 'SOLD_BANNER' && state.lastSold ? (
                      <div className="text-right shrink-0">
                        <div className="text-xs text-[#66614F]">Claimed by</div>
                        <div className="font-display text-xl font-bold text-[#1F2922]">
                          {state.lastSold.playerName}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* Bottom Bid & Leader Summary Rule */}
          <div className="pt-4 atlas-rule-t flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs text-[#66614F]">
                {state.phase === 'SOLD_BANNER'
                  ? 'Final hammer price'
                  : state.currentBid > 0
                    ? 'Current highest bid'
                    : 'Opening minimum'}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className="font-mono-tabular text-3xl sm:text-4xl font-bold text-[#1F2922]">
                  $
                  {state.phase === 'SOLD_BANNER' && state.lastSold
                    ? state.lastSold.price
                    : state.currentBid > 0
                      ? state.currentBid
                      : 10}
                </span>
                {state.currentBid === 0 && state.phase === 'BIDDING' && (
                  <span className="text-xs text-[#66614F]">No bids yet</span>
                )}
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-[#66614F]">
                {state.phase === 'SOLD_BANNER' ? 'Winner' : 'Leading bidder'}
              </div>
              <div className="mt-1 flex items-center justify-end gap-2">
                {state.phase === 'SOLD_BANNER' && state.lastSold ? (
                  <span className="font-semibold text-base text-[#2E5A3E]">
                    {state.lastSold.playerName}
                  </span>
                ) : highestBidder ? (
                  <>
                    <span
                      className="h-3 w-3 rounded-sm border border-[#1F2922]/50 shrink-0"
                      style={{ backgroundColor: highestBidder.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-base text-[#1F2922]">
                      {highestBidder.name}
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-[#66614F]">Open floor</span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Auctioneer's Bidding Desk */}
        <aside className="lg:col-span-5 atlas-plate rounded-xl p-5 sm:p-7 flex flex-col justify-between">
          {state.phase === 'REVEALING' ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
              <p className="font-display-soft text-2xl font-bold text-[#1F2922]">
                Presenting {isCountries ? 'Country' : 'City'}
              </p>
              <p className="mt-2 text-sm text-[#434B3E]">
                {openingPlayer?.name} gets the opening call.
              </p>
              <AtlasButton
                variant="paper"
                size="sm"
                onClick={onRevealComplete}
                className="mt-6"
              >
                Open Bidding Now
              </AtlasButton>
            </div>
          ) : state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER' ? (
            <div className="flex h-full min-h-[280px] flex-col justify-between">
              <div>
                <h3 className="font-display-soft text-2xl font-bold text-[#1F2922]">
                  {state.phase === 'SOLD_BANNER' ? 'Territory Claimed' : 'Lot Passed'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#434B3E]">
                  {state.phase === 'SOLD_BANNER' && state.lastSold
                    ? `${state.lastSold.playerName} · ${
                        state.players.find((p) => p.id === state.lastSold?.playerId)?.cities
                          .length ?? 0
                      }/${state.citiesPerPlayer}`
                    : 'All passed'}
                </p>

                {state.bidHistory.length > 0 && (
                  <div className="mt-6 pt-4 atlas-rule-t">
                    <div className="text-xs font-semibold text-[#66614F] mb-2">Lot bid log</div>
                    <div className="max-h-48 space-y-1 overflow-y-auto pr-1 text-xs">
                      {[...state.bidHistory].reverse().slice(0, 10).map((entry, i) => (
                        <div
                          key={`${entry.playerId}-${i}`}
                          className="flex items-center justify-between py-1.5 atlas-rule-b"
                        >
                          <span className="font-medium text-[#1F2922]">{entry.playerName}</span>
                          {entry.type === 'bid' ? (
                            <span className="font-mono-tabular font-semibold text-[#2E5A3E]">
                              ${entry.amount}
                            </span>
                          ) : (
                            <span className="text-[#66614F]">Passed</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <AtlasButton
                variant={primaryVariant}
                size="lg"
                onClick={allCompleted ? onStartRevealCeremony : onNextLot}
                className="mt-6 w-full text-base"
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
              </AtlasButton>
            </div>
          ) : state.phase === 'AUTO_AWARD' ? (
            <div className="flex h-full min-h-[280px] flex-col justify-between">
              <div>
                <h3 className="font-display-soft text-2xl font-bold text-[#1F2922]">
                  Auto-Picks
                </h3>
                <p className="mt-2 text-sm font-mono-tabular font-semibold text-[#2E5A3E]">
                  $0 · Free
                </p>
              </div>
              <AtlasButton
                variant={primaryVariant}
                size="lg"
                disabled={!autoFinished}
                onClick={onConfirmAutoAward}
                className="mt-6 w-full text-base"
              >
                <span>{autoFinished ? 'Stamp Picks & Continue' : 'Revealing Auto-Picks…'}</span>
                <ArrowRight className="h-4 w-4" />
              </AtlasButton>
            </div>
          ) : activePlayer ? (
            <form onSubmit={handleSubmitBid} className="flex h-full flex-col justify-between">
              <div>
                {/* Active Bidder Header */}
                <div className="flex items-start justify-between gap-4 pb-4 atlas-rule-b">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold" style={{ color: accentHex }}>
                      On the clock
                    </div>
                    <div className="mt-1 flex items-center gap-2.5">
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 shrink-0"
                        style={{ backgroundColor: activePlayer.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display-soft text-2xl font-bold text-[#1F2922] truncate">
                        {activePlayer.name}
                      </h3>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-[#66614F]">Purse</div>
                    <div className="font-mono-tabular text-2xl font-bold text-[#1F2922]">
                      ${activePlayer.balance}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#66614F]">
                      {activePlayer.cities.length}/{state.citiesPerPlayer} claimed
                    </div>
                  </div>
                </div>

                {/* Quick Raise Buttons */}
                <div className="mt-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#434B3E]">
                      {state.currentBid === 0 ? 'Quick open' : 'Quick raise'}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#66614F]">
                      Minimum ${minRequired}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {quickAmounts.map((amt, i) => {
                      const disabled = amt > activePlayer.balance;
                      const selected = parsedBid === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            audio.playClick();
                            setBidInput(String(amt));
                            setInputError(null);
                          }}
                          className={`flex h-12 flex-col items-center justify-center rounded-lg border-[1.5px] font-mono-tabular text-xs font-bold transition-colors ${
                            disabled
                              ? 'border-[#CBBBA0] bg-[#E8DCC2]/50 text-[#9B8E76]'
                              : selected
                                ? 'border-[#1F2922] bg-[#E2B857] text-[#1F2922] shadow-[2px_2px_0_#1F2922]'
                                : 'border-[#8F7F63] bg-[#FCF8EE] text-[#1F2922] hover:border-[#1F2922] hover:bg-[#EFE5CE]'
                          }`}
                        >
                          <span>${amt}</span>
                          <span className="text-[10px] font-medium text-[#66614F]">
                            {state.currentBid === 0 ? `key ${i + 1}` : `+$${amt - state.currentBid}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Bid Input */}
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="custom-bid" className="text-xs font-semibold text-[#434B3E]">
                      Custom bid amount
                    </label>
                    {canAffordMin && (
                      <button
                        type="button"
                        onClick={() => {
                          audio.playClick();
                          setBidInput(String(activePlayer.balance));
                          setInputError(null);
                        }}
                        className="font-mono-tabular text-[11px] font-semibold text-[#1E4D6B] hover:text-[#B84A35] transition-colors"
                      >
                        All-in (${activePlayer.balance})
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center rounded-lg border-[1.5px] border-[#1F2922] bg-[#FCF8EE] focus-within:ring-2 focus-within:ring-[#1E4D6B]/40">
                    <span className="pl-3.5 font-mono-tabular text-lg font-semibold text-[#66614F]">$</span>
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
                      className="h-12 w-full bg-transparent px-2 font-mono-tabular text-xl font-bold text-[#1F2922] focus:outline-none disabled:opacity-40"
                    />
                  </div>
                  {inputError && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#B84A35]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{inputError}</span>
                    </p>
                  )}
                  {!canAffordMin && (
                    <p className="mt-2 text-xs font-medium text-[#B84A35]">
                      Cannot meet ${minRequired}. Pass to sit out this lot.
                    </p>
                  )}
                  {isRiskyAllIn && !inputError && (
                    <p className="mt-2 text-xs font-medium text-[#8B5A2B]">
                      Note: leaves ${balanceAfterProposed} for {remainingSlotsAfterThis} remaining{' '}
                      {remainingSlotsAfterThis === 1 ? 'slot' : 'slots'}.
                    </p>
                  )}
                </div>

                {/* Compact Live Inset World Map locating active lot */}
                <div className="mt-5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#66614F]">
                    <span>Atlas location</span>
                    <span className="font-medium text-[#1F2922]">{focalLot?.country}</span>
                  </div>
                  <WorldAtlasMap
                    compact
                    showOrnament={false}
                    highlightIsoCode={focalLot?.isoCode}
                    highlightCountryName={focalLot?.country}
                    players={state.players}
                    className="aspect-[2.1/1]"
                  />
                </div>
              </div>

              {/* Action Controls */}
              <div className="mt-5 space-y-2.5">
                <div className="grid grid-cols-12 gap-2.5">
                  <AtlasButton
                    type="submit"
                    variant={primaryVariant}
                    size="lg"
                    disabled={!canAffordMin || !bidValidation.valid}
                    className="col-span-8 w-full text-base"
                  >
                    <BrassGavelIcon size={17} />
                    <span>
                      {state.currentBid === 0
                        ? `Open $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`
                        : `Bid $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`}
                    </span>
                  </AtlasButton>
                  <AtlasButton
                    type="button"
                    variant="terracotta"
                    size="lg"
                    onClick={() => {
                      clearHammerTimers();
                      onPass();
                    }}
                    className="col-span-4 w-full px-3"
                  >
                    Pass
                  </AtlasButton>
                </div>

                {highestBidder && (
                  <AtlasButton
                    type="button"
                    variant="mustard"
                    size="sm"
                    disabled={goingCall !== null}
                    onClick={triggerGoingCountdown}
                    className="w-full"
                  >
                    <BrassGavelIcon size={14} />
                    <span className="truncate">
                      {goingCall
                        ? 'Counting 1, 2, 3…'
                        : `Call “1, 2, 3 — Sold!” (${highestBidder.name} · $${state.currentBid})`}
                    </span>
                  </AtlasButton>
                )}

                <div className="flex items-center justify-between pt-1 text-xs text-[#66614F]">
                  <span className="truncate pr-2">
                    {state.bidHistory.length > 0
                      ? `${state.bidHistory[state.bidHistory.length - 1].playerName}: ${
                          state.bidHistory[state.bidHistory.length - 1].type === 'bid'
                            ? `$${state.bidHistory[state.bidHistory.length - 1].amount}`
                            : 'pass'
                        }`
                      : ''}
                  </span>
                  <button
                    type="button"
                    disabled={state.lotUndoStack.length === 0}
                    onClick={() => {
                      audio.playClick();
                      clearHammerTimers();
                      onUndo();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#434B3E] hover:text-[#1F2922] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>Undo</span>
                  </button>
                </div>
              </div>
            </form>
          ) : null}
        </aside>
      </div>

      {/* Player Territory Portfolios */}
      <section className="mt-10">
        <div className="mb-4 pb-3 atlas-rule-b">
          <h3 className="font-display-soft text-2xl font-bold text-[#1F2922]">Portfolios</h3>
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
              <div
                key={player.id}
                className={`rounded-xl p-5 transition-all ${
                  isActive
                    ? isCountries
                      ? 'atlas-spotlight-ocean'
                      : 'atlas-spotlight'
                    : isLeading
                      ? 'atlas-plate-soft border-[#2E5A3E] border-[1.5px]'
                      : 'atlas-plate-soft'
                } ${isPassed && !isFull ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 pb-3 atlas-rule-b">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-sm border border-[#1F2922]/50 shrink-0"
                        style={{ backgroundColor: player.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-[#1F2922]">
                        {player.name}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-xs font-medium ${
                        isActive
                          ? 'text-[#B84A35]'
                          : isLeading || isFull
                            ? 'text-[#2E5A3E]'
                            : 'text-[#66614F]'
                      }`}
                    >
                      {statusText}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F2922]">
                      ${player.balance}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#66614F]">
                      {player.cities.length}/{state.citiesPerPlayer}
                    </div>
                  </div>
                </div>

                {/* 6 Collectible Slot Ticks */}
                <div className="my-3 grid grid-cols-6 gap-1">
                  {Array.from({ length: state.citiesPerPlayer }).map((_, sIdx) => (
                    <div
                      key={sIdx}
                      className="h-1.5 rounded-sm border border-[#1F2922]/25 transition-colors"
                      style={{
                        backgroundColor:
                          sIdx < player.cities.length ? player.color : '#E5D7BA',
                      }}
                    />
                  ))}
                </div>

                <div className="space-y-1.5 min-h-[78px]">
                  {player.cities.length === 0 ? (
                    <p className="py-3 text-xs text-[#66614F]">
                      No {isCountries ? 'countries' : 'cities'} claimed yet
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
                            className="h-2.5 w-3.5 rounded-[1px] border border-[#1F2922]/20 shrink-0"
                          />
                          <span className="truncate font-medium text-[#1F2922]">
                            {ac.city.name}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-[#66614F] shrink-0">
                          {ac.isFreeAutoAward ? 'Free' : `$${ac.price}`}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Living World Ownership Atlas */}
      <section className="mt-10">
        <div className="mb-3">
          <h3 className="font-display-soft text-2xl font-bold text-[#1F2922]">World Map</h3>
        </div>
        <WorldAtlasMap
          highlightIsoCode={focalLot?.isoCode}
          highlightCountryName={focalLot?.country}
          highlightLabel={focalLot?.name}
          players={state.players}
          className="aspect-[960/440]"
        />
      </section>
    </div>
  );
}
