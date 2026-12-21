import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Undo2, AlertCircle } from 'lucide-react';
import type { AuctionGameState, City, Player } from '../types/game';
import { getMinRequiredBid, validateBidAmount } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton, BrassGavelIcon, CompassRoseIcon } from './AtlasControls';
import { fetchLocationPhoto } from '../utils/locationPhoto';
import { audio } from '../utils/sound';

import type { AutoAwardSyncState } from '../types/multiplayer';

interface AuctionStageProps {
  state: AuctionGameState;
  onPlaceBid: (amount: number) => void;
  onPass: () => void;
  onUndo: () => void;
  onRevealComplete: () => void;
  onNextLot: () => void;
  onConfirmAutoAward: () => void;
  onStartRevealCeremony: () => void;
  onlineMode?: boolean;
  myPlayerId?: string | null;
  isHost?: boolean;
  connectedByPlayerId?: Record<string, boolean>;
  autoAwardSync?: AutoAwardSyncState | null;
  onRevealAutoPickSlot?: (slotIdx: number) => void;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** Smoothly rolls currency values when a player's purse deducts or a bid escalates. */
function RollingCurrency({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = prevRef.current;
    if (from === value) return;
    prevRef.current = value;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const start = performance.now();
    const duration = 360;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [value]);

  return <>${display}</>;
}

export function AuctionStage({
  state,
  onPlaceBid,
  onPass,
  onUndo,
  onRevealComplete,
  onNextLot,
  onConfirmAutoAward,
  onStartRevealCeremony,
  onlineMode = false,
  myPlayerId = null,
  isHost = true,
  connectedByPlayerId,
  autoAwardSync = null,
  onRevealAutoPickSlot,
}: AuctionStageProps) {
  const isMyTurn = !onlineMode || (Boolean(myPlayerId) && state.activePlayerId === myPlayerId);
  const canSkipBanner = !onlineMode || isHost;
  const canControlAutoAward =
    !onlineMode ||
    isHost ||
    (Boolean(myPlayerId) && state.autoAwardQueue?.playerId === myPlayerId);
  const isCountries = state.mode === 'countries';
  const primaryVariant = isCountries ? 'ocean' : 'forest';
  const minRequired = getMinRequiredBid(state.currentBid);
  const [bidInput, setBidInput] = useState<string>(String(minRequired));
  const [inputError, setInputError] = useState<string | null>(null);

  // Interactive Auto-Pick Flip State
  const [autoRevealedIds, setAutoRevealedIds] = useState<string[]>([]);
  const [rouletteIdx, setRouletteIdx] = useState<number | null>(null);
  const [rouletteHolding, setRouletteHolding] = useState(false);
  const [rouletteLabel, setRouletteLabel] = useState<string>('');
  const [latestAutoCity, setLatestAutoCity] = useState<City | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const autoTimersRef = useRef<number[]>([]);
  const autoRunTokenRef = useRef(0);
  const revealedIdsRef = useRef<Set<string>>(new Set());

  const activePlayer: Player | undefined = state.players.find((p) => p.id === state.activePlayerId);
  const highestBidder: Player | undefined = state.players.find((p) => p.id === state.highestBidderId);
  const openingPlayer: Player | undefined = state.players.find((p) => p.id === state.openingPlayerId);

  const clearAutoTimers = () => {
    autoRunTokenRef.current += 1;
    autoTimersRef.current.forEach((id) => window.clearTimeout(id));
    autoTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearAutoTimers();
      audio.cancelSpeech();
    };
  }, []);

  // Quietly prefetch upcoming 2 lot photos so transitions feel seamless
  useEffect(() => {
    const upcoming = state.deck.slice(0, 2);
    upcoming.forEach((lot) => {
      void fetchLocationPhoto(lot.name, lot.country, lot.kind || (isCountries ? 'country' : 'city'));
    });
  }, [state.deck, isCountries]);

  const prevTurnRef = useRef<string | null>(null);
  const [soldShake, setSoldShake] = useState(false);

  // Subtle turn-change chime when focus passes to a different player
  useEffect(() => {
    if (state.phase === 'BIDDING' && state.activePlayerId) {
      if (prevTurnRef.current && prevTurnRef.current !== state.activePlayerId) {
        if (!onlineMode || state.activePlayerId === myPlayerId) {
          audio.playTurnChime();
        }
      }
      prevTurnRef.current = state.activePlayerId;
    } else if (state.phase !== 'BIDDING') {
      prevTurnRef.current = null;
    }
  }, [state.phase, state.activePlayerId, onlineMode, myPlayerId]);

  // Heartbeat hold + micro-shake when the SOLD stamp lands
  useEffect(() => {
    if (state.phase !== 'SOLD_BANNER') {
      setSoldShake(false);
      return;
    }
    audio.playFinalHoldBeat();
    const t = window.setTimeout(() => setSoldShake(true), 120);
    return () => window.clearTimeout(t);
  }, [state.phase, state.lastSold?.lotNumber]);

  // Reset bid input whenever a new bid lands or lot changes
  useEffect(() => {
    const nextMin = getMinRequiredBid(state.currentBid);
    setBidInput(String(nextMin));
    setInputError(null);
  }, [state.currentBid, state.activePlayerId, state.currentCity?.id, state.phase]);

  const autoAwardPlayer = state.autoAwardQueue
    ? state.players.find((p) => p.id === state.autoAwardQueue?.playerId)
    : undefined;
  const autoBaseOwned = autoAwardPlayer?.cities.length ?? 0;

  const autoTeaserNames = useMemo(() => {
    const fromDeck = state.deck.slice(0, 8).map((c) => c.name);
    const fromReserve = state.reserveDeck.slice(0, 8).map((c) => c.name);
    const pool = [...fromDeck, ...fromReserve];
    return pool.length > 0 ? pool : ['Mystery', 'Atlas', 'Hidden', 'Secret'];
  }, [state.deck, state.reserveDeck]);

  const onConfirmAutoAwardRef = useRef(onConfirmAutoAward);
  const autoConfirmedRef = useRef(false);

  useEffect(() => {
    onConfirmAutoAwardRef.current = onConfirmAutoAward;
  }, [onConfirmAutoAward]);

  const finishAutoAwardNow = () => {
    if (onlineMode) {
      if (!canControlAutoAward) return;
      onConfirmAutoAwardRef.current();
      return;
    }
    if (autoConfirmedRef.current) return;
    autoConfirmedRef.current = true;
    clearAutoTimers();
    audio.cancelSpeech();
    onConfirmAutoAwardRef.current();
  };

  const revealAutoPickSlot = (slotIdx: number, onSpeechDone?: () => void) => {
    if (onlineMode) {
      if (canControlAutoAward) {
        onRevealAutoPickSlot?.(slotIdx);
      }
      return;
    }
    if (!state.autoAwardQueue) {
      onSpeechDone?.();
      return;
    }
    const cities = state.autoAwardQueue.cities;
    const city = cities[slotIdx];
    if (!city || revealedIdsRef.current.has(city.id)) {
      onSpeechDone?.();
      return;
    }
    revealedIdsRef.current.add(city.id);
    const isNowAllRevealed = revealedIdsRef.current.size >= cities.length;
    const token = autoRunTokenRef.current;
    const pickNum = autoBaseOwned + slotIdx + 1;
    audio.playAutoPickTick(pickNum);
    audio.speak(
      `Your ${ordinal(pickNum)} pick is... ${city.name}!`,
      1.0,
      1.02,
      () => {
        if (onSpeechDone) {
          onSpeechDone();
        } else if (isNowAllRevealed && autoRunTokenRef.current === token) {
          const id = window.setTimeout(() => {
            if (autoRunTokenRef.current !== token || autoConfirmedRef.current) return;
            autoConfirmedRef.current = true;
            onConfirmAutoAwardRef.current();
          }, 1150);
          autoTimersRef.current.push(id);
        }
      }
    );
    setLatestAutoCity(city);
    setRouletteIdx(null);
    setRouletteHolding(false);
    setAutoRevealedIds((prev) => (prev.includes(city.id) ? prev : [...prev, city.id]));
  };

  // Suspenseful decelerating roulette spin + hold beat + speech-synced sequential reveal for AUTO_AWARD
  useEffect(() => {
    if (onlineMode) return;
    clearAutoTimers();
    if (state.phase !== 'AUTO_AWARD' || !state.autoAwardQueue) {
      revealedIdsRef.current = new Set();
      setAutoRevealedIds([]);
      setRouletteIdx(null);
      setRouletteHolding(false);
      setLatestAutoCity(null);
      return;
    }

    const cities = state.autoAwardQueue.cities;
    const token = autoRunTokenRef.current;
    autoConfirmedRef.current = false;
    revealedIdsRef.current = new Set();
    setAutoRevealedIds([]);
    setLatestAutoCity(null);
    setRouletteIdx(null);
    setRouletteHolding(false);

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (autoRunTokenRef.current !== token) return;
        fn();
      }, ms);
      autoTimersRef.current.push(id);
    };

    const tickDelays = [95, 105, 120, 140, 165, 200, 245, 300, 370, 460];

    const runSlot = (idx: number) => {
      if (autoRunTokenRef.current !== token) return;
      if (idx >= cities.length) {
        // Every free pick has been unveiled and recited — automatically advance to Reveal Ceremony
        schedule(() => {
          if (autoConfirmedRef.current) return;
          autoConfirmedRef.current = true;
          onConfirmAutoAwardRef.current();
        }, 1150);
        return;
      }
      const city = cities[idx];
      if (!city || revealedIdsRef.current.has(city.id)) {
        runSlot(idx + 1);
        return;
      }

      let elapsed = 0;
      tickDelays.forEach((stepDelay, t) => {
        schedule(() => {
          if (revealedIdsRef.current.has(city.id)) return;
          setRouletteIdx(idx);
          setRouletteHolding(false);
          setRouletteLabel(autoTeaserNames[(idx * 5 + t) % autoTeaserNames.length] || '...');
          audio.playRouletteTick();
        }, elapsed);
        elapsed += stepDelay;
      });

      // Dramatic "hold" beat before the envelope breaks open
      schedule(() => {
        if (revealedIdsRef.current.has(city.id)) return;
        setRouletteIdx(idx);
        setRouletteHolding(true);
        setRouletteLabel('…');
        audio.playGoingTap(1);
      }, elapsed + 60);

      // Flip open and wait until auctioneer finishes reciting + lingering breath
      schedule(() => {
        if (revealedIdsRef.current.has(city.id)) {
          runSlot(idx + 1);
          return;
        }
        revealAutoPickSlot(idx, () => {
          if (autoRunTokenRef.current !== token) return;
          const isFinal = revealedIdsRef.current.size >= cities.length;
          if (isFinal) {
            schedule(() => {
              if (autoConfirmedRef.current) return;
              autoConfirmedRef.current = true;
              onConfirmAutoAwardRef.current();
            }, 1150);
          } else {
            schedule(() => runSlot(idx + 1), 950);
          }
        });
      }, elapsed + 780);
    };

    // Initial suspenseful pause before the first card begins to spin
    schedule(() => runSlot(0), 1250);

    return () => clearAutoTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.autoAwardQueue?.playerId, state.autoAwardQueue?.cities.length]);

  // Short unveiling beat unlocks bidding (local mode only; server drives online mode)
  useEffect(() => {
    if (onlineMode) return;
    if (state.phase !== 'REVEALING') return;
    const timer = window.setTimeout(() => {
      onRevealComplete();
    }, 780);
    return () => window.clearTimeout(timer);
  }, [onlineMode, state.phase, state.currentCity?.id, onRevealComplete]);

  const effectiveAutoRevealedIds = onlineMode
    ? (autoAwardSync?.revealedIds ?? [])
    : autoRevealedIds;
  const effectiveRouletteIdx = onlineMode
    ? (autoAwardSync?.rouletteIdx ?? null)
    : rouletteIdx;
  const effectiveRouletteHolding = onlineMode
    ? Boolean(autoAwardSync?.rouletteHolding)
    : rouletteHolding;
  const effectiveRouletteLabel = onlineMode
    ? (autoAwardSync?.rouletteLabel ?? '')
    : rouletteLabel;
  const effectiveLatestAutoCity = onlineMode
    ? (state.autoAwardQueue?.cities.find((c) => c.id === autoAwardSync?.latestCityId) ?? null)
    : latestAutoCity;

  const autoFinished = state.autoAwardQueue
    ? onlineMode
      ? Boolean(autoAwardSync?.finished)
      : effectiveAutoRevealedIds.length >= state.autoAwardQueue.cities.length
    : true;

  // Hot-seat laptop keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER') {
        if (canSkipBanner && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onNextLot();
        }
        return;
      }

      if (state.phase === 'AUTO_AWARD' && state.autoAwardQueue && autoFinished && canControlAutoAward) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          finishAutoAwardNow();
        }
        return;
      }

      if (state.phase !== 'BIDDING' || !activePlayer || !isMyTurn) return;

      if (isTyping) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const parsed = Number(bidInput);
          const check = validateBidAmount(activePlayer, parsed, state.currentBid);
          if (check.valid) {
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
        onPass();
      } else if (key === 'z' && state.lotUndoStack.length > 0) {
        e.preventDefault();
        onUndo();
      } else if (key === 'b' || key === 'enter') {
        e.preventDefault();
        const parsed = Number(bidInput);
        const check = validateBidAmount(activePlayer, parsed, state.currentBid);
        if (check.valid) {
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
    autoFinished,
    activePlayer,
    bidInput,
    onPlaceBid,
    onPass,
    onUndo,
    onNextLot,
    onConfirmAutoAward,
    isMyTurn,
    canSkipBanner,
    canControlAutoAward,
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
    clearAutoTimers();
    setInputError(null);
    onPlaceBid(parsedBid);
  };

  const allCompleted = state.players.every((p) => p.cities.length >= state.citiesPerPlayer);
  const passedSet = new Set(state.passedPlayerIds);

  const focalLot =
    state.phase === 'SOLD_BANNER' && state.lastSold
      ? state.lastSold.city
      : state.phase === 'UNSOLD_BANNER' && state.lastUnsold
        ? state.lastUnsold
        : state.currentCity;

  const bidCountOnLot = state.bidHistory.filter((b) => b.type === 'bid').length;
  const isHighStakesBid = Boolean(
    state.phase === 'BIDDING' &&
      activePlayer &&
      state.currentBid > 0 &&
      state.currentBid >= activePlayer.balance * 0.4
  );
  const isBiddingWar = state.phase === 'BIDDING' && (bidCountOnLot >= 4 || isHighStakesBid);

  // Dynamic bidder-tinted background style for the right bidding panel (+ subtle heat shift during bid wars)
  const bidderPanelStyle =
    state.phase === 'BIDDING' && activePlayer
      ? {
          backgroundColor: `color-mix(in srgb, ${activePlayer.color} ${
            isBiddingWar ? 20 : 15
          }%, #FAF4E6)`,
          borderColor: isBiddingWar ? '#B84A35' : activePlayer.color,
        }
      : state.phase === 'SOLD_BANNER' && state.lastSold
        ? {
            backgroundColor: `color-mix(in srgb, ${
              state.players.find((p) => p.id === state.lastSold?.playerId)?.color ??
              (isCountries ? '#1E4D6B' : '#2E5A3E')
            } 14%, #FAF4E6)`,
            borderColor:
              state.players.find((p) => p.id === state.lastSold?.playerId)?.color ?? '#383226',
          }
        : undefined;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      {/* FULL-WIDTH SUSPENSEFUL INTERACTIVE AUTO-PICK STAGE (no empty right column!) */}
      {state.phase === 'AUTO_AWARD' && state.autoAwardQueue ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="atlas-plate rounded-2xl p-6 sm:p-10"
          style={
            autoAwardPlayer
              ? {
                  backgroundColor: `color-mix(in srgb, ${autoAwardPlayer.color} 9%, #FAF4E6)`,
                  borderColor: autoAwardPlayer.color,
                }
              : undefined
          }
        >
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#2E5A3E]">
              {autoAwardPlayer && (
                <span
                  className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50"
                  style={{ backgroundColor: autoAwardPlayer.color }}
                />
              )}
              <span>{state.autoAwardQueue.playerName} · Free Auto-Picks</span>
            </div>

            <h2
              className="font-display-soft mt-2 font-bold text-[#1F2922] leading-tight"
              style={{ fontSize: 'clamp(2rem, 3.8vw, 3rem)' }}
            >
              {effectiveLatestAutoCity
                ? `Your ${ordinal(
                    autoBaseOwned +
                      state.autoAwardQueue.cities.findIndex((c) => c.id === effectiveLatestAutoCity.id) +
                      1
                  )} pick is ${effectiveLatestAutoCity.name}!`
                : 'Revealing remaining slots…'}
            </h2>
          </div>

          {/* Interactive Mystery Postcard Flip Grid */}
          <div
            className={`mt-8 grid gap-5 ${
              state.autoAwardQueue.cities.length === 1
                ? 'grid-cols-1 max-w-md mx-auto'
                : state.autoAwardQueue.cities.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl mx-auto'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {state.autoAwardQueue.cities.map((city, idx) => {
              const isFlipped = effectiveAutoRevealedIds.includes(city.id);
              const isSpinning = effectiveRouletteIdx === idx && !isFlipped;
              const slotNum = autoBaseOwned + idx + 1;

              return (
                <motion.div
                  key={city.id}
                  layout
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ delay: idx * 0.08, type: 'spring', stiffness: 320, damping: 24 }}
                >
                  <AnimatePresence mode="wait">
                    {isFlipped ? (
                      <motion.div
                        key={`open-${city.id}`}
                        initial={{ rotateY: 90, opacity: 0, scale: 0.92 }}
                        animate={{ rotateY: 0, opacity: 1, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                        className="relative"
                      >
                        <LocationPostcard
                          name={city.name}
                          country={city.country}
                          region={city.region}
                          isoCode={city.isoCode}
                          kind={isCountries ? 'country' : 'city'}
                          aspectClass="aspect-[16/10]"
                          showCaption={false}
                          overlayTitle
                          overlayEyebrow={
                            <span className="font-mono-tabular text-xs font-bold text-[#E2B857]">
                              {ordinal(slotNum)} Pick · $0 Free
                            </span>
                          }
                        />
                      </motion.div>
                    ) : (
                      <motion.button
                        key={`sealed-${city.id}`}
                        type="button"
                        onClick={() => revealAutoPickSlot(idx)}
                        animate={
                          isSpinning && effectiveRouletteHolding
                            ? { scale: [1, 1.045, 1.02], rotate: [-1.5, 1.5, -1, 1, 0] }
                            : isSpinning
                              ? { scale: 1.02, rotate: 0 }
                              : { scale: 1, rotate: 0 }
                        }
                        transition={{ duration: 0.35 }}
                        whileHover={canControlAutoAward ? { y: -3, scale: 1.015 } : undefined}
                        whileTap={canControlAutoAward ? { scale: 0.98 } : undefined}
                        disabled={!canControlAutoAward}
                        className={`atlas-postcard-frame flex aspect-[16/10] w-full flex-col items-center justify-center rounded-md p-6 text-center transition-colors ${
                          isSpinning
                            ? effectiveRouletteHolding
                              ? 'bg-[#FFEBA8] border-2 border-[#B84A35] shadow-[4px_5px_0_rgba(184,74,53,0.3)]'
                              : 'bg-[#FFF5D6] border-2 border-[#B84A35]'
                            : 'atlas-crosshatch bg-[#EDE2CA] hover:bg-[#F5EBD6]'
                        } ${!canControlAutoAward ? 'cursor-default' : ''}`}
                      >
                        <CompassRoseIcon
                          size={44}
                          className={`text-[#1E4D6B] transition-transform duration-300 ${
                            isSpinning
                              ? effectiveRouletteHolding
                                ? 'rotate-90 scale-125'
                                : 'rotate-45 scale-110'
                              : 'opacity-70'
                          }`}
                        />
                        <div className="mt-3 font-mono-tabular text-xs font-bold text-[#B84A35]">
                          {ordinal(slotNum)} Pick
                        </div>
                        <div className="font-display-soft mt-1 text-2xl font-bold text-[#1F2922] truncate max-w-full">
                          {isSpinning
                            ? effectiveRouletteHolding
                              ? 'Opening…'
                              : effectiveRouletteLabel
                            : canControlAutoAward
                              ? 'Tap to reveal'
                              : 'Sealed'}
                        </div>
                      </motion.button>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>

          <div className="mt-9 flex justify-center">
            {canControlAutoAward ? (
              <AtlasButton
                variant={primaryVariant}
                size="lg"
                disabled={!autoFinished}
                onClick={finishAutoAwardNow}
                className="min-w-[240px] text-base"
              >
                <span>{autoFinished ? 'Opening Reveal…' : 'Flipping…'}</span>
                <ArrowRight className="h-4 w-4" />
              </AtlasButton>
            ) : (
              <span className="text-sm font-semibold text-[#434B3E]">
                {autoFinished ? 'Opening Reveal…' : 'Revealing free picks…'}
              </span>
            )}
          </div>
        </motion.section>
      ) : (
        /* STANDARD 2-COLUMN AUCTION DESK */
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left: Single Unified Flag/Photo Postcard with Overlaid Name & Continent */}
          <section className="lg:col-span-7 flex flex-col justify-between gap-4">
            <AnimatePresence mode="wait">
              {focalLot && (
                <motion.div
                  key={`lot-card-${focalLot.id}-${
                    state.phase === 'SOLD_BANNER'
                      ? 'sold'
                      : state.phase === 'UNSOLD_BANNER'
                        ? 'unsold'
                        : 'live'
                  }`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex-1 flex flex-col ${soldShake ? 'atlas-stamp-shake' : ''}`}
                >
                  <LocationPostcard
                    name={focalLot.name}
                    country={focalLot.country}
                    region={focalLot.region}
                    isoCode={focalLot.isoCode}
                    kind={isCountries ? 'country' : 'city'}
                    aspectClass="aspect-[16/10]"
                    showCaption={false}
                    overlayTitle
                    className="h-full flex flex-col justify-center"
                  >
                    {/* Rubber Stamp for SOLD / UNSOLD */}
                    {state.phase === 'SOLD_BANNER' && state.lastSold && (
                      <motion.div
                        initial={{ scale: 2.05, opacity: 0, rotate: -18 }}
                        animate={{ scale: 1, opacity: 1, rotate: -7 }}
                        transition={{ delay: 0.14, type: 'spring', stiffness: 400, damping: 18 }}
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#B84A35] shadow-md"
                      >
                        Sold · ${state.lastSold.price}
                      </motion.div>
                    )}

                    {state.phase === 'UNSOLD_BANNER' && (
                      <motion.div
                        initial={{ scale: 1.7, opacity: 0, rotate: 12 }}
                        animate={{ scale: 1, opacity: 1, rotate: 5 }}
                        transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#434B3E]"
                      >
                        Passed
                      </motion.div>
                    )}
                  </LocationPostcard>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Clean Bid / Leader Ledger Strip */}
            <div className="atlas-plate rounded-xl px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#66614F]">
                  {state.phase === 'SOLD_BANNER'
                    ? 'Hammer price'
                    : state.currentBid > 0
                      ? 'Highest bid'
                      : 'Opening'}
                </div>
                <div className="font-mono-tabular text-3xl sm:text-4xl font-bold text-[#1F2922]">
                  <RollingCurrency
                    value={
                      state.phase === 'SOLD_BANNER' && state.lastSold
                        ? state.lastSold.price
                        : state.currentBid > 0
                          ? state.currentBid
                          : 10
                    }
                  />
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#66614F]">
                  {state.phase === 'SOLD_BANNER' ? 'Winner' : 'Leader'}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-2">
                  {state.phase === 'SOLD_BANNER' && state.lastSold ? (
                    <span className="font-display-soft text-xl font-bold text-[#2E5A3E]">
                      {state.lastSold.playerName}
                    </span>
                  ) : highestBidder ? (
                    <>
                      <span
                        className="h-3 w-3 rounded-sm border border-[#1F2922]/50 shrink-0"
                        style={{ backgroundColor: highestBidder.color }}
                        aria-hidden="true"
                      />
                      <span className="font-display-soft text-xl font-bold text-[#1F2922]">
                        {highestBidder.name}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-[#66614F]">—</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Right: Active Bidder Color-Tinted Auction Desk */}
          <aside
            className="lg:col-span-5 atlas-plate rounded-xl p-5 sm:p-7 flex flex-col justify-between transition-colors duration-300"
            style={bidderPanelStyle}
          >
            {state.phase === 'REVEALING' ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
                <p className="font-display-soft text-2xl font-bold text-[#1F2922]">
                  {openingPlayer?.name}
                </p>
                {(!onlineMode || isHost || openingPlayer?.id === myPlayerId) && (
                  <AtlasButton variant="paper" size="sm" onClick={onRevealComplete} className="mt-5">
                    Open Bidding
                  </AtlasButton>
                )}
              </div>
            ) : state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER' ? (
              <div className="flex h-full min-h-[280px] flex-col justify-between">
                <div>
                  <h3 className="font-display-soft text-3xl font-bold text-[#1F2922]">
                    {state.phase === 'SOLD_BANNER' && state.lastSold
                      ? `${state.lastSold.playerName} wins!`
                      : 'All Passed'}
                  </h3>
                  {state.phase === 'SOLD_BANNER' && state.lastSold && (
                    <p className="mt-1.5 font-mono-tabular text-sm font-semibold text-[#434B3E]">
                      ${state.lastSold.price} ·{' '}
                      {state.players.find((p) => p.id === state.lastSold?.playerId)?.cities.length ??
                        0}
                      /{state.citiesPerPlayer}
                    </p>
                  )}

                  {state.bidHistory.length > 0 && (
                    <div className="mt-6 pt-4 atlas-rule-t">
                      <div className="max-h-52 space-y-1 overflow-y-auto pr-1 text-xs">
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
                              <span className="text-[#66614F]">Pass</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Auto-advances smoothly after auctioneer finishes speaking; quiet skip remains optional */}
                <div className="mt-6 flex items-center justify-between gap-3 pt-4 atlas-rule-t">
                  <span className="text-xs font-medium text-[#434B3E]">
                    {allCompleted ? 'Opening reveal…' : 'Next lot coming up…'}
                  </span>
                  {canSkipBanner && (
                    <AtlasButton
                      variant="paper"
                      size="sm"
                      onClick={allCompleted ? onStartRevealCeremony : onNextLot}
                    >
                      <span>{allCompleted ? 'Reveal Now' : 'Skip'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </AtlasButton>
                  )}
                </div>
              </div>
            ) : activePlayer ? (
              <form onSubmit={handleSubmitBid} className="flex h-full flex-col justify-between">
                <div>
                  {/* Active Bidder Header */}
                  <div className="flex items-start justify-between gap-4 pb-4 atlas-rule-b">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="text-xs font-bold"
                          style={{ color: isBiddingWar ? '#B84A35' : activePlayer.color }}
                        >
                          On the clock
                        </span>
                        {isBiddingWar && (
                          <>
                            <span aria-hidden="true" className="text-[#A69577]">·</span>
                            <span className="text-xs font-bold text-[#B84A35]">
                              {bidCountOnLot >= 4 ? `Bidding war · ${bidCountOnLot} bids` : 'High stakes'}
                            </span>
                          </>
                        )}
                      </div>
                      <motion.div
                        key={`turn-name-${activePlayer.id}`}
                        initial={{ opacity: 0.65, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.18 }}
                        className="mt-1 flex items-center gap-2.5"
                      >
                        <span
                          className="h-4 w-4 rounded-sm border-[1.5px] border-[#1F2922] shrink-0"
                          style={{ backgroundColor: activePlayer.color }}
                          aria-hidden="true"
                        />
                        <h3 className="font-display-soft text-2xl sm:text-3xl font-bold text-[#1F2922] truncate">
                          {activePlayer.name}
                        </h3>
                      </motion.div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-2xl font-bold text-[#1F2922]">
                        <RollingCurrency value={activePlayer.balance} />
                      </div>
                      <div className="text-[11px] font-mono-tabular font-semibold text-[#434B3E]">
                        {activePlayer.cities.length}/{state.citiesPerPlayer}
                      </div>
                    </div>
                  </div>

                  {/* Quick Raise Buttons */}
                  <div className="mt-5">
                    <div className="grid grid-cols-4 gap-2">
                      {quickAmounts.map((amt) => {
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
                                ? 'border-[#CBBBA0] bg-[#FAF4E6]/45 text-[#9B8E76]'
                                : selected
                                  ? 'border-[#1F2922] bg-[#E2B857] text-[#1F2922] shadow-[2px_2px_0_#1F2922]'
                                  : 'border-[#1F2922]/55 bg-[#FCF8EE] text-[#1F2922] hover:border-[#1F2922]'
                            }`}
                          >
                            <span>${amt}</span>
                            {state.currentBid > 0 && (
                              <span className="text-[10px] font-medium text-[#66614F]">
                                +${amt - state.currentBid}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Bid Input */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="custom-bid" className="text-xs font-semibold text-[#1F2922]">
                        Bid
                      </label>
                      {canAffordMin && (
                        <button
                          type="button"
                          onClick={() => {
                            audio.playClick();
                            setBidInput(String(activePlayer.balance));
                            setInputError(null);
                          }}
                          className="font-mono-tabular text-[11px] font-bold text-[#1F2922] underline underline-offset-2 hover:text-[#B84A35] transition-colors"
                        >
                          All-in ${activePlayer.balance}
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center rounded-lg border-[1.5px] border-[#1F2922] bg-[#FCF8EE] focus-within:ring-2 focus-within:ring-[#1F2922]/30">
                      <span className="pl-3.5 font-mono-tabular text-lg font-semibold text-[#66614F]">
                        $
                      </span>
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
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#B84A35]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{inputError}</span>
                      </p>
                    )}
                    {isRiskyAllIn && !inputError && (
                      <p className="mt-1.5 text-xs font-semibold text-[#8B5A2B]">
                        Leaves ${balanceAfterProposed} for {remainingSlotsAfterThis} left
                      </p>
                    )}
                  </div>

                  {/* Compact Live Inset World Map (the ONLY map during bidding) */}
                  <div className="mt-5">
                    <WorldAtlasMap
                      compact
                      showOrnament={false}
                      highlightIsoCode={focalLot?.isoCode}
                      highlightCountryName={focalLot?.country}
                      players={state.players}
                      className="aspect-[2.05/1]"
                    />
                  </div>
                </div>

                {/* Action Controls (gated strictly to active player in Online mode) */}
                {isMyTurn ? (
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
                        onClick={onPass}
                        className="col-span-4 w-full px-3"
                      >
                        Pass
                      </AtlasButton>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs text-[#434B3E]">
                      <span className="truncate pr-2 font-mono-tabular text-[11px] text-[#66614F]">
                        {state.bidHistory.length > 0
                          ? `${state.bidHistory[state.bidHistory.length - 1].playerName}: ${
                              state.bidHistory[state.bidHistory.length - 1].type === 'bid'
                                ? `$${state.bidHistory[state.bidHistory.length - 1].amount}`
                                : 'pass'
                            }`
                          : 'B Bid · P Pass · 1–4 Jump'}
                      </span>
                      <button
                        type="button"
                        disabled={state.lotUndoStack.length === 0 || (onlineMode && !isHost)}
                        onClick={() => {
                          audio.playClick();
                          onUndo();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F2922] hover:text-[#B84A35] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>Undo</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 rounded-xl border border-[#1F2922]/15 bg-[#FCF8EE]/80 px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1F2922] truncate">
                        Waiting for {activePlayer.name}…
                      </div>
                      {state.bidHistory.length > 0 && (
                        <div className="mt-0.5 font-mono-tabular text-[11px] text-[#66614F] truncate">
                          Last: {state.bidHistory[state.bidHistory.length - 1].playerName}{' '}
                          {state.bidHistory[state.bidHistory.length - 1].type === 'bid'
                            ? `$${state.bidHistory[state.bidHistory.length - 1].amount}`
                            : 'pass'}
                        </div>
                      )}
                    </div>
                    {onlineMode && isHost && state.lotUndoStack.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          audio.playClick();
                          onUndo();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F2922] hover:text-[#B84A35] transition-colors whitespace-nowrap shrink-0"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>
                )}
              </form>
            ) : null}
          </aside>
        </div>
      )}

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
                className={`rounded-xl p-5 transition-colors ${
                  isActive
                    ? 'border-2 bg-[#FCF8EE] shadow-[3px_3px_0_rgba(31,41,34,0.18)]'
                    : 'atlas-plate-soft'
                } ${isPassed && !isFull ? 'opacity-60' : ''}`}
                style={
                  isActive
                    ? {
                        borderColor: player.color,
                        backgroundColor: `color-mix(in srgb, ${player.color} 10%, #FAF4E6)`,
                      }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2 pb-3 atlas-rule-b">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 rounded-sm border border-[#1F2922]/50 shrink-0"
                        style={{ backgroundColor: player.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-[#1F2922]">
                        {player.name}
                      </span>
                      {onlineMode && player.id === myPlayerId && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[#66614F] shrink-0">
                          You
                        </span>
                      )}
                      {onlineMode && connectedByPlayerId && (
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            connectedByPlayerId[player.id] ? 'bg-[#2E5A3E]' : 'bg-[#B84A35]'
                          }`}
                          title={connectedByPlayerId[player.id] ? 'Online' : 'Offline'}
                        />
                      )}
                    </div>
                    <p
                      className="mt-0.5 text-xs font-semibold"
                      style={{
                        color: isActive
                          ? player.color
                          : isLeading || isFull
                            ? '#2E5A3E'
                            : '#66614F',
                      }}
                    >
                      {statusText}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F2922]">
                      <RollingCurrency value={player.balance} />
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#66614F]">
                      {player.cities.length}/{state.citiesPerPlayer}
                    </div>
                  </div>
                </div>

                {/* Dynamic Collectible Slot Ticks */}
                <div
                  className="my-3 grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${state.citiesPerPlayer}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: state.citiesPerPlayer }).map((_, sIdx) => (
                    <div
                      key={sIdx}
                      className="h-1.5 rounded-sm border border-[#1F2922]/25 transition-colors"
                      style={{
                        backgroundColor: sIdx < player.cities.length ? player.color : '#E5D7BA',
                      }}
                    />
                  ))}
                </div>

                <div className="space-y-1.5 min-h-[78px]">
                  {player.cities.length === 0 ? (
                    <p className="py-3 text-xs text-[#66614F]">—</p>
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
    </div>
  );
}
