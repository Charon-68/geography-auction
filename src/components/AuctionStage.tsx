import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Bot, Undo2, AlertCircle } from 'lucide-react';
import type { AuctionGameState, City, Player } from '../types/game';
import { cashPerSlot, getMinRequiredBid, validateBidAmount } from '../engine/auction';
import { botDelay } from '../engine/bots';
import { lastPushes } from '../engine/hotPotato';
import { canUndo } from '../engine/turns';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton, BrassGavelIcon, CompassRoseIcon } from './AtlasControls';
import { CommissionNote } from './Commission';
import type { FieldNote } from '../engine/hidden';
import { BidLimit, FieldNoteCard, StampBar } from './OnlineDesk';
import { fetchLocationPhoto } from '../utils/locationPhoto';
import { playerInk } from '../utils/ink';
import { isNotShortcut } from '../utils/keyboard';
import { audio } from '../utils/sound';

import type { AutoAwardSyncState, StampEvent, StampKind } from '../types/multiplayer';

interface AuctionStageProps {
  state: AuctionGameState;
  onPlaceBid: (amount: number) => void;
  onPass: () => void;
  onUndo: () => void;
  /** Pass & Play: the computer player whose turn it is makes its move. */
  onBotTurn?: () => void;
  /** Pass & Play: stops the clock while a dialog covers the desk. */
  paused?: boolean;
  onRevealComplete: () => void;
  onNextLot: () => void;
  onConfirmAutoAward: () => void;
  onStartRevealCeremony: () => void;
  onlineMode?: boolean;
  myPlayerId?: string | null;
  isHost?: boolean;
  connectedByPlayerId?: Record<string, boolean>;
  autoAwardSync?: AutoAwardSyncState | null;
  turnDeadlineAt?: number | null;
  turnDurationMs?: number;
  serverTime?: number;
  myLimit?: number | null;
  onSetLimit?: (limit: number | null) => void;
  myNote?: FieldNote | null;
  stamp?: StampEvent | null;
  onStamp?: (stamp: StampKind) => void;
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
  onBotTurn,
  paused = false,
  onRevealComplete,
  onNextLot,
  onConfirmAutoAward,
  onStartRevealCeremony,
  onlineMode = false,
  myPlayerId = null,
  isHost = true,
  connectedByPlayerId,
  autoAwardSync = null,
  turnDeadlineAt = null,
  turnDurationMs = 10000,
  serverTime,
  myLimit = null,
  onSetLimit,
  myNote = null,
  stamp = null,
  onStamp,
  onRevealAutoPickSlot,
}: AuctionStageProps) {
  const canControlAutoAward =
    !onlineMode ||
    isHost ||
    (Boolean(myPlayerId) && state.autoAwardQueue?.playerId === myPlayerId);
  const isCountries = state.mode === 'countries';
  const { hotPotato } = state;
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
  const people = state.players.filter((p) => !p.bot);
  // The one player this screen belongs to: online, or alone against the computer. Then the desk always shows their
  // own money and buttons, whoever is bidding.
  const me = onlineMode ? state.players.find((p) => p.id === myPlayerId) : people.length === 1 ? people[0] : undefined;
  const isBotTurn = state.phase === 'BIDDING' && Boolean(activePlayer?.bot);
  const isMyTurn = onlineMode ? state.phase === 'BIDDING' && Boolean(me) && activePlayer === me : !isBotTurn;
  const deskPlayer = me ?? activePlayer;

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
        if (me ? state.activePlayerId === me.id : !isBotTurn) {
          audio.playTurnChime();
        }
      }
      prevTurnRef.current = state.activePlayerId;
    } else if (state.phase !== 'BIDDING') {
      prevTurnRef.current = null;
    }
  }, [state.phase, state.activePlayerId, me?.id, isBotTurn]);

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

  // 10-second turn timer (server-authoritative in online mode; auto-pass locally)
  const [remainingMs, setRemainingMs] = useState<number>(turnDurationMs);
  /** Pass & Play: which turn the clock belongs to and what is left of it, so a pause can stop it. */
  const localClockRef = useRef<{ turnKey: string; leftMs: number }>({ turnKey: '', leftMs: 0 });
  const serverOffsetRef = useRef<number>(0);

  useEffect(() => {
    if (typeof serverTime === 'number') {
      serverOffsetRef.current = serverTime - Date.now();
    }
  }, [serverTime]);

  const turnKey = `${state.lotNumber}-${state.activePlayerId ?? 'none'}-${state.bidHistory.length}-${state.phase}`;
  const onPassRef = useRef(onPass);
  useEffect(() => {
    onPassRef.current = onPass;
  }, [onPass]);

  const onBotTurnRef = useRef(onBotTurn);
  useEffect(() => {
    onBotTurnRef.current = onBotTurn;
  }, [onBotTurn]);

  const [tabHidden, setTabHidden] = useState(() => document.hidden);
  useEffect(() => {
    const onChange = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  const isStopped = !onlineMode && (paused || tabHidden);

  useEffect(() => {
    if (state.phase !== 'BIDDING' || !(state.activePlayerId || state.isSealedLot)) {
      localClockRef.current = { turnKey: '', leftMs: 0 };
      setRemainingMs(turnDurationMs);
      return;
    }

    if (!onlineMode) {
      const clock = localClockRef.current;
      if (clock.turnKey !== turnKey) localClockRef.current = { turnKey, leftMs: turnDurationMs };
      setRemainingMs(localClockRef.current.leftMs);
      if (isStopped || isBotTurn) return;
      let last = performance.now();
      const id = window.setInterval(() => {
        const now = performance.now();
        const left = Math.max(0, localClockRef.current.leftMs - (now - last));
        last = now;
        localClockRef.current.leftMs = left;
        setRemainingMs(left);
        if (left > 0) return;
        window.clearInterval(id);
        onPassRef.current();
      }, 60);
      return () => window.clearInterval(id);
    }

    const tick = () => {
      const approxServerNow = Date.now() + serverOffsetRef.current;
      setRemainingMs(turnDeadlineAt ? Math.max(0, turnDeadlineAt - approxServerNow) : turnDurationMs);
    };
    tick();
    const id = window.setInterval(tick, 60);
    return () => window.clearInterval(id);
  }, [state.phase, state.activePlayerId, state.isSealedLot, onlineMode, turnDeadlineAt, turnDurationMs, turnKey, isStopped, isBotTurn]);

  // A computer player thinks for a moment, then moves
  useEffect(() => {
    if (onlineMode || !isBotTurn || isStopped) return;
    const id = window.setTimeout(() => onBotTurnRef.current?.(), botDelay(state));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineMode, isBotTurn, isStopped, turnKey]);

  const timerPct = Math.max(0, Math.min(100, (remainingMs / Math.max(turnDurationMs, 1)) * 100));
  const timerSeconds = Math.ceil(remainingMs / 1000);
  const timerTone =
    timerSeconds <= 2 ? 'critical' : timerSeconds <= 4 ? 'warn' : 'normal';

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
      if (isNotShortcut(e)) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER') {
        if (!onlineMode && (e.key === 'Enter' || e.key === ' ')) {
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

      if (state.phase !== 'BIDDING' || !activePlayer) return;
      if (e.key.toLowerCase() === 'z' && !isTyping && !onlineMode) {
        e.preventDefault();
        onUndo();
        return;
      }
      if (!isMyTurn) return;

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
        const check = validateBidAmount(activePlayer, proposed, state.currentBid);
        if (check.valid) {
          e.preventDefault();
          audio.playClick();
          clearAutoTimers();
          setBidInput(String(proposed));
          setInputError(null);
          onPlaceBid(proposed);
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
    onlineMode,
    isMyTurn,
    canControlAutoAward,
  ]);

  const parsedBid = Number(bidInput);
  const canAffordMin = deskPlayer ? deskPlayer.balance >= minRequired : false;
  const bidValidation =
    deskPlayer && bidInput.trim() !== ''
      ? validateBidAmount(deskPlayer, parsedBid, state.currentBid)
      : { valid: false, reason: 'Enter a bid amount' };

  const remainingSlotsAfterThis = deskPlayer
    ? Math.max(0, state.citiesPerPlayer - deskPlayer.cities.length - 1)
    : 0;
  const balanceAfterProposed =
    deskPlayer && Number.isFinite(parsedBid) ? deskPlayer.balance - parsedBid : 0;
  const isRiskyAllIn =
    !hotPotato &&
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
    if (!deskPlayer || !isMyTurn) return;
    const check = validateBidAmount(deskPlayer, parsedBid, state.currentBid);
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
  const pushes = lastPushes(state.bidHistory);
  const deskStake = hotPotato && deskPlayer ? pushes.get(deskPlayer.id) : undefined;
  const deskCashPerSlot = deskPlayer && !hotPotato ? cashPerSlot(deskPlayer, state.citiesPerPlayer) : null;
  const lastEntry = state.bidHistory.at(-1);
  const lastEntryText = lastEntry && `${lastEntry.playerName}: ${lastEntry.type === 'bid' ? `$${lastEntry.amount}` : 'pass'}`;
  // Why the buttons are inactive: a greyed-out control needs its reason on screen.
  const waitReason = !me
    ? isBotTurn ? `${activePlayer?.name} is thinking.` : ''
    : me.cities.length >= state.citiesPerPlayer
      ? 'Your collection is complete.'
      : state.highestBidderId === me.id
        ? hotPotato ? `You pushed it for $${state.currentBid}.` : `You lead with $${state.currentBid}.`
        : me.balance < minRequired
          ? hotPotato ? 'Too little cash left to push.' : state.currentBid > 0 ? `You cannot top $${state.currentBid}.` : 'You are out of cash.'
          : passedSet.has(me.id)
            ? 'You passed this lot.'
            : activePlayer === me
              ? hotPotato ? 'You start this one.' : 'You open this lot.'
              : `Waiting for ${activePlayer?.name ?? 'the next lot'}.`;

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

  // Shared by the active bidder's desk and the sealed desk
  const turnClock = (
    <div className="mt-3.5 flex items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#1F2922]/12 dark:bg-white/12">
        <div
          className={`h-full rounded-full transition-[width,background-color] duration-75 ease-linear ${
            timerTone === 'critical'
              ? 'bg-[#B84A35] dark:bg-[#E56A54]'
              : timerTone === 'warn'
                ? 'bg-[#C6922C] dark:bg-[#E5B85B]'
                : 'bg-[#2E5A3E] dark:bg-[#52A875]'
          }`}
          style={{ width: `${timerPct}%` }}
        />
      </div>
      <span
        className={`font-mono-tabular text-xs font-bold w-8 text-right shrink-0 ${
          timerTone === 'critical'
            ? 'text-[#A03D2A] dark:text-[#E56A54]'
            : timerTone === 'warn'
              ? 'text-[#8B5A2B] dark:text-[#E5B85B]'
              : 'text-[#1F2922] dark:text-[#EAE3D2]'
        }`}
        aria-live="off"
      >
        {timerSeconds}s
      </span>
    </div>
  );

  const lotMap = (
    <WorldAtlasMap
      compact
      showOrnament={false}
      highlightIsoCode={focalLot?.isoCode}
      highlightCountryName={focalLot?.country}
      players={state.players}
      className="aspect-[2.05/1]"
    />
  );

  const limitDesk =
    onlineMode && me && onSetLimit && me.cities.length < state.citiesPerPlayer && me.balance >= minRequired && !passedSet.has(me.id) ? (
      <BidLimit
        key={state.lotNumber}
        limit={myLimit}
        minBid={minRequired}
        balance={me.balance}
        onSetLimit={onSetLimit}
        sealed={state.isSealedLot}
        hotPotato={hotPotato}
      />
    ) : null;

  // Dynamic bidder-tinted background style using semantic plate token for both light and dark modes
  const bidderPanelStyle =
    state.phase === 'BIDDING' && activePlayer && isMyTurn
      ? {
          backgroundColor: `color-mix(in srgb, ${activePlayer.color} ${
            isBiddingWar ? 20 : 15
          }%, var(--atlas-plate))`,
          borderColor: isBiddingWar ? '#C95B44' : activePlayer.color,
        }
      : state.phase === 'SOLD_BANNER' && state.lastSold
        ? {
            backgroundColor: `color-mix(in srgb, ${
              state.players.find((p) => p.id === state.lastSold?.playerId)?.color ??
              (isCountries ? '#1E4D6B' : '#2E5A3E')
            } 14%, var(--atlas-plate))`,
            borderColor:
              state.players.find((p) => p.id === state.lastSold?.playerId)?.color ?? 'var(--atlas-border-strong)',
          }
        : undefined;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <h1 className="sr-only">{hotPotato ? 'Hot Potato' : 'Auction'}, lot {state.lotNumber}</h1>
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
                  backgroundColor: `color-mix(in srgb, ${autoAwardPlayer.color} 11%, var(--atlas-plate))`,
                  borderColor: autoAwardPlayer.color,
                }
              : undefined
          }
        >
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#2E5A3E] dark:text-[#6EC292]">
              {autoAwardPlayer && (
                <span
                  className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25"
                  style={{ backgroundColor: autoAwardPlayer.color }}
                />
              )}
              <span>{state.autoAwardQueue.playerName} · Free Auto-Picks</span>
            </div>

            <h2
              className="font-display-soft mt-2 font-bold text-[#1F2922] dark:text-[#EAE3D2] leading-tight"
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
                              ? 'bg-[#FFEBA8] dark:bg-[#3A2E14] border-2 border-[#B84A35] dark:border-[#D9A744] shadow-[4px_5px_0_rgba(184,74,53,0.3)]'
                              : 'bg-[#FFF5D6] dark:bg-[#2A2315] border-2 border-[#B84A35] dark:border-[#D9A744]'
                            : 'atlas-crosshatch bg-[#EDE2CA] dark:bg-[#161F29] hover:bg-[#F5EBD6] dark:hover:bg-[#1C2733]'
                        } ${!canControlAutoAward ? 'cursor-default' : ''}`}
                      >
                        <CompassRoseIcon
                          size={44}
                          className={`text-[#1E4D6B] dark:text-[#7BB4D6] transition-transform duration-300 ${
                            isSpinning
                              ? effectiveRouletteHolding
                                ? 'rotate-90 scale-125'
                                : 'rotate-45 scale-110'
                              : 'opacity-70'
                          }`}
                        />
                        <div className="mt-3 font-mono-tabular text-xs font-bold text-[#A03D2A] dark:text-[#E5B85B]">
                          {ordinal(slotNum)} Pick
                        </div>
                        <div className="font-display-soft mt-1 text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2] truncate max-w-full">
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
              <span className="text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">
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
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#A03D2A] dark:text-[#E5836B] shadow-md"
                      >
                        {!hotPotato ? `Sold · $${state.lastSold.price}` : state.currentBid > 0 ? 'Stuck!' : 'Kept'}
                      </motion.div>
                    )}

                    {state.phase === 'UNSOLD_BANNER' && (
                      <motion.div
                        initial={{ scale: 1.7, opacity: 0, rotate: 12 }}
                        animate={{ scale: 1, opacity: 1, rotate: 5 }}
                        transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 atlas-stamp px-6 py-2.5 text-xl sm:text-2xl text-[#434B3E] dark:text-[#B8B09E]"
                      >
                        Passed
                      </motion.div>
                    )}
                  </LocationPostcard>
                </motion.div>
              )}
            </AnimatePresence>

            <CommissionNote id={state.commission} />
            {onlineMode && myNote && <FieldNoteCard note={myNote} />}

            {/* Clean Bid / Leader Ledger Strip */}
            <div className="atlas-plate rounded-xl px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                  {hotPotato
                    ? state.currentBid > 0 || state.phase === 'SOLD_BANNER' ? 'Last push' : 'First push from'
                    : state.phase === 'SOLD_BANNER'
                    ? 'Hammer price'
                    : state.currentBid > 0
                      ? 'Highest bid'
                      : state.isSealedLot
                        ? 'Sealed, from'
                        : 'Opening'}
                </div>
                <div className="font-mono-tabular text-3xl sm:text-4xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  <RollingCurrency
                    value={
                      state.phase === 'SOLD_BANNER' && state.lastSold
                        ? hotPotato ? state.currentBid : state.lastSold.price
                        : state.currentBid > 0
                          ? state.currentBid
                          : 10
                    }
                  />
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                  {hotPotato
                    ? state.phase === 'SOLD_BANNER' ? 'Goes to' : 'Pushed by'
                    : state.phase === 'SOLD_BANNER' ? 'Winner' : 'Leader'}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-2">
                  {state.phase === 'SOLD_BANNER' && state.lastSold ? (
                    <span className="font-display-soft text-xl font-bold text-[#2E5A3E] dark:text-[#6EC292]">
                      {state.lastSold.playerName}
                    </span>
                  ) : highestBidder ? (
                    <>
                      <span
                        className="h-3 w-3 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
                        style={{ backgroundColor: highestBidder.color }}
                        aria-hidden="true"
                      />
                      <span className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                        {highestBidder.name}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-[#66614F] dark:text-[#8A96A3]">—</span>
                  )}
                </div>
              </div>
            </div>

            {onlineMode && onStamp && <StampBar stamp={stamp} players={state.players} onStamp={onStamp} />}
          </section>

          {/* Right: Active Bidder Color-Tinted Auction Desk */}
          <aside
            className="lg:col-span-5 atlas-plate rounded-xl p-5 sm:p-7 flex flex-col justify-between transition-colors duration-300"
            style={bidderPanelStyle}
          >
            {state.phase === 'REVEALING' && (!onlineMode || state.isSealedLot) ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
                <p className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {state.isSealedLot ? 'Sealed lot' : openingPlayer?.name}
                </p>
                {!onlineMode && (
                  <AtlasButton variant="paper" size="sm" onClick={onRevealComplete} className="mt-5">
                    {hotPotato ? 'Start' : 'Open Bidding'}
                  </AtlasButton>
                )}
              </div>
            ) : state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER' ? (
              <div className="flex h-full min-h-[280px] flex-col justify-between">
                <div>
                  <h3 className="font-display-soft text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    {state.phase === 'SOLD_BANNER' && state.lastSold
                      ? !hotPotato
                        ? `${state.lastSold.playerName} wins!`
                        : `${state.lastSold.playerName} ${state.currentBid > 0 ? 'is stuck' : 'keeps it'}`
                      : 'All Passed'}
                  </h3>
                  {state.phase === 'SOLD_BANNER' && state.lastSold && (
                    <p className="mt-1.5 font-mono-tabular text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                      {hotPotato ? 'Pays nothing' : `$${state.lastSold.price}`} ·{' '}
                      {state.players.find((p) => p.id === state.lastSold?.playerId)?.cities.length ??
                        0}
                      /{state.citiesPerPlayer}
                    </p>
                  )}

                  {hotPotato && pushes.size > 0 && (
                    <ul className="mt-6 pt-4 atlas-rule-t text-sm">
                      {state.players
                        .filter((p) => pushes.has(p.id) && p.id !== state.lastSold?.playerId)
                        .map((p) => (
                          <li key={p.id} className="flex items-center justify-between py-1.5 atlas-rule-b">
                            <span className="font-medium text-[#1F2922] dark:text-[#EAE3D2]">{p.name} pays</span>
                            <span className="font-mono-tabular font-semibold text-[#A03D2A] dark:text-[#E5836B]">
                              ${pushes.get(p.id)}
                            </span>
                          </li>
                        ))}
                    </ul>
                  )}

                  {!hotPotato && state.bidHistory.length > 0 && (
                    <div className="mt-6 pt-4 atlas-rule-t">
                      <div className="max-h-52 space-y-1 overflow-y-auto pr-1 text-xs">
                        {[...state.bidHistory].reverse().slice(0, 10).map((entry, i) => (
                          <div
                            key={`${entry.playerId}-${i}`}
                            className="flex items-center justify-between py-1.5 atlas-rule-b"
                          >
                            <span className="font-medium text-[#1F2922] dark:text-[#EAE3D2]">{entry.playerName}</span>
                            {entry.type === 'bid' ? (
                              <span className="font-mono-tabular font-semibold text-[#2E5A3E] dark:text-[#6EC292]">
                                ${entry.amount}
                              </span>
                            ) : (
                              <span className="text-[#66614F] dark:text-[#8A96A3]">Pass</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Auto-advances smoothly after auctioneer finishes speaking; quiet skip remains optional */}
                <div className="mt-6 flex items-center justify-between gap-3 pt-4 atlas-rule-t">
                  <span className="text-xs font-medium text-[#434B3E] dark:text-[#B8B09E]">
                    {allCompleted ? 'Opening reveal…' : 'Next lot coming up…'}
                  </span>
                  {!onlineMode && (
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
            ) : state.isSealedLot ? (
              <div>
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-display-soft text-2xl sm:text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    Sealed lot
                  </h3>
                  {me && (
                    <div className="shrink-0 text-right font-mono-tabular font-semibold">
                      <div className="text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">${me.balance}</div>
                      <div className="text-[11px] text-[#434B3E] dark:text-[#B8B09E]">
                        {me.cities.length}/{state.citiesPerPlayer}
                      </div>
                    </div>
                  )}
                </div>
                {turnClock}
                {limitDesk ?? (
                  <p className="mt-4 text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">Waiting for the other envelopes…</p>
                )}
                <p className="mt-4 text-sm text-[#434B3E] dark:text-[#B8B09E]">
                  Everyone names one secret maximum. The highest wins and pays $10 more than the next one, never more
                  than its own. The first envelope in wins a tie.
                </p>
                <div className="mt-5">{lotMap}</div>
              </div>
            ) : activePlayer && deskPlayer ? (
              <>
              <form onSubmit={handleSubmitBid} className="flex flex-1 flex-col justify-between">
                <div>
                  {/* Active Bidder Header + 10s Turn Clock */}
                  <div className="pb-4 atlas-rule-b">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-xs font-bold"
                            style={{ color: playerInk(isBiddingWar ? '#D96953' : activePlayer.color) }}
                          >
                            {isBotTurn ? 'Thinking' : isMyTurn || hotPotato ? 'On the clock' : 'Now bidding'}
                          </span>
                          {isBiddingWar && (
                            <>
                              <span aria-hidden="true" className="text-[#A69577] dark:text-[#556372]">·</span>
                              <span className="text-xs font-bold text-[#A03D2A] dark:text-[#E5836B]">
                                {bidCountOnLot >= 4 ? hotPotato ? `Too hot · ${bidCountOnLot} pushes` : `Bidding war · ${bidCountOnLot} bids` : 'High stakes'}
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
                            className="h-4 w-4 rounded-sm border-[1.5px] border-[#1F2922] dark:border-white/30 shrink-0"
                            style={{ backgroundColor: activePlayer.color }}
                            aria-hidden="true"
                          />
                          <h3 className="font-display-soft text-2xl sm:text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2] truncate">
                            {me && isMyTurn ? 'Your turn' : activePlayer.name}
                          </h3>
                        </motion.div>
                      </div>
                      <div className="text-right shrink-0">
                        {me && <div className="text-xs font-semibold text-[#434B3E] dark:text-[#B8B09E]">Your cash</div>}
                        <div className="font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                          <RollingCurrency value={deskPlayer.balance} />
                        </div>
                        <div className="text-[11px] font-mono-tabular font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                          {deskPlayer.cities.length}/{state.citiesPerPlayer}
                          {deskStake !== undefined && <div className="text-[#A03D2A] dark:text-[#E5836B]">${deskStake} at stake</div>}
                          {deskCashPerSlot !== null && <div>${deskCashPerSlot}/slot</div>}
                        </div>
                      </div>
                    </div>

                    {turnClock}
                  </div>

                  {/* One-Tap Instant Quick Raise Buttons */}
                  <div className="mt-5">
                    <div className="grid grid-cols-4 gap-2">
                      {quickAmounts.map((amt) => {
                        const disabled = !isMyTurn || amt > deskPlayer.balance;
                        const selected = parsedBid === amt;
                        return (
                          <button
                            key={amt}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              if (!isMyTurn || amt > deskPlayer.balance) return;
                              const check = validateBidAmount(deskPlayer, amt, state.currentBid);
                              if (!check.valid) {
                                setInputError(check.reason ?? 'Invalid bid');
                                return;
                              }
                              audio.playClick();
                              clearAutoTimers();
                              setBidInput(String(amt));
                              setInputError(null);
                              onPlaceBid(amt);
                            }}
                            className={`flex h-12 flex-col items-center justify-center rounded-lg border-[1.5px] font-mono-tabular text-xs font-bold transition-all active:translate-y-[1px] ${
                              disabled
                                ? 'border-[#CBBBA0] dark:border-[#263240] bg-[#FAF4E6]/45 dark:bg-[#121A22]/45 text-[#9B8E76] dark:text-[#556372]'
                                : selected
                                  ? 'border-[#1F2922] dark:border-[#E5B85B] bg-[#E2B857] dark:bg-[#D9A744] text-[#161F29] shadow-[2px_2px_0_#1F2922] dark:shadow-[2px_2px_0_#05080B] hover:brightness-105'
                                  : 'border-[#1F2922]/55 dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2] hover:border-[#1F2922] dark:hover:border-[#D9A744] hover:bg-[#FFF5D6] dark:hover:bg-[#243242]'
                            }`}
                          >
                            <span>${amt}</span>
                            {state.currentBid > 0 && (
                              <span
                                className={`text-[10px] font-medium ${
                                  selected
                                    ? 'text-[#161F29]/75'
                                    : 'text-[#66614F] dark:text-[#8A96A3]'
                                }`}
                              >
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
                      <label htmlFor="custom-bid" className="text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                        Custom {hotPotato ? 'push' : 'bid'}
                      </label>
                      {canAffordMin && isMyTurn && (
                        <button
                          type="button"
                          onClick={() => {
                            audio.playClick();
                            setBidInput(String(deskPlayer.balance));
                            setInputError(null);
                          }}
                          className="font-mono-tabular text-[11px] font-bold text-[#1F2922] dark:text-[#E5B85B] underline underline-offset-2 hover:text-[#A03D2A] dark:hover:text-[#F0CF7F] transition-colors"
                        >
                          All-in ${deskPlayer.balance}
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] focus-within:ring-2 focus-within:ring-[#1F2922]/30 dark:focus-within:ring-[#D9A744]/40">
                      <span className="pl-3.5 font-mono-tabular text-lg font-semibold text-[#66614F] dark:text-[#8A96A3]">
                        $
                      </span>
                      <input
                        ref={inputRef}
                        id="custom-bid"
                        type="number"
                        min={minRequired}
                        max={deskPlayer.balance}
                        step={10}
                        disabled={!canAffordMin || !isMyTurn}
                        value={bidInput}
                        onChange={(e) => {
                          setBidInput(e.target.value);
                          setInputError(null);
                        }}
                        className="h-12 w-full bg-transparent px-2 font-mono-tabular text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2] focus:outline-none disabled:opacity-40"
                      />
                    </div>
                    {inputError && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#A03D2A] dark:text-[#E5836B]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{inputError}</span>
                      </p>
                    )}
                    {isRiskyAllIn && !inputError && (
                      <p className="mt-1.5 text-xs font-semibold text-[#8B5A2B] dark:text-[#E5B85B]">
                        Leaves ${balanceAfterProposed} for {remainingSlotsAfterThis} left
                      </p>
                    )}
                  </div>

                  {/* Compact Live Inset World Map (the ONLY map during bidding) */}
                  <div className="mt-5">
                    {lotMap}
                  </div>
                </div>

                {/* Always in place. Online they stay inactive, with the reason below, until it is this player's turn. */}
                  <div className="mt-5 space-y-2.5">
                    <div className="grid grid-cols-12 gap-2.5">
                      <AtlasButton
                        type="submit"
                        variant={primaryVariant}
                        size="lg"
                        silent={!isMyTurn}
                        disabled={isMyTurn && (!canAffordMin || !bidValidation.valid)}
                        aria-disabled={!isMyTurn}
                        aria-describedby="desk-status"
                        className="col-span-8 w-full text-base"
                      >
                        <BrassGavelIcon size={17} />
                        <span>
                          {hotPotato
                            ? `Push for $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`
                            : state.currentBid === 0
                            ? `Open $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`
                            : `Bid $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`}
                        </span>
                      </AtlasButton>
                      <AtlasButton
                        type="button"
                        variant="terracotta"
                        size="lg"
                        silent={!isMyTurn}
                        onClick={isMyTurn ? onPass : undefined}
                        aria-disabled={!isMyTurn}
                        aria-describedby="desk-status"
                        className="col-span-4 w-full px-3"
                      >
                        {hotPotato ? 'Take it' : 'Pass'}
                      </AtlasButton>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs text-[#434B3E] dark:text-[#B8B09E]">
                      {(onlineMode || me || isBotTurn) && (
                        <span id="desk-status" role="status" className="shrink-0 pr-3 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                          {!isMyTurn ? waitReason : hotPotato ? 'Push it or take it.' : 'Bid or pass.'}
                        </span>
                      )}
                      <span className={`truncate pr-2 font-mono-tabular text-[11px] text-[#434B3E] dark:text-[#B8B09E] ${lastEntryText ? '' : 'pointer-coarse:invisible'}`}>
                        {lastEntryText ?? (hotPotato ? 'B Push · P Take it · 1–4 Instant Push' : 'B Bid · P Pass · 1–4 Instant Bid')}
                      </span>
                      {!onlineMode && (
                        <button
                          type="button"
                          disabled={!canUndo(state)}
                          onClick={() => {
                            audio.playClick();
                            onUndo();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] hover:text-[#A03D2A] dark:hover:text-[#E5836B] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Undo2 className="h-3 w-3" />
                          <span>Undo</span>
                        </button>
                      )}
                    </div>
                  </div>
              </form>
              {limitDesk}
              </>
            ) : null}
          </aside>
        </div>
      )}

      {/* Player Territory Portfolios */}
      <section className="mt-10">
        <div className="mb-4 pb-3 atlas-rule-b">
          <h3 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Portfolios</h3>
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
            const slotCash = hotPotato ? null : cashPerSlot(player, state.citiesPerPlayer);

            const statusText = isFull
              ? 'Complete'
              : state.phase === 'BIDDING' && state.isSealedLot
                ? 'Sealed bid'
                : isActive
                  ? player.bot ? 'Thinking' : 'On the clock'
                  : isLeading
                    ? hotPotato ? 'Pushed last' : 'Leading'
                    : isPassed
                      ? 'Passed'
                      : 'Waiting';

            return (
              <div
                key={player.id}
                className={`rounded-xl p-5 transition-colors ${
                  isActive
                    ? 'border-2 shadow-[3px_3px_0_rgba(31,41,34,0.18)] dark:shadow-[3px_3px_0_rgba(0,0,0,0.45)]'
                    : 'atlas-plate-soft'
                } ${isPassed && !isFull ? 'opacity-60' : ''}`}
                style={
                  isActive
                    ? {
                        borderColor: player.color,
                        backgroundColor: `color-mix(in srgb, ${player.color} 12%, var(--atlas-plate))`,
                      }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2 pb-3 atlas-rule-b">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
                        style={{ backgroundColor: player.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                        {player.name}
                      </span>
                      {player.id === me?.id && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[#66614F] dark:text-[#8A96A3] shrink-0">
                          You
                        </span>
                      )}
                      {player.bot && (
                        <Bot role="img" aria-label="Computer player" className="h-3.5 w-3.5 shrink-0 text-[#66614F] dark:text-[#8A96A3]" />
                      )}
                      {onlineMode && connectedByPlayerId && (
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            connectedByPlayerId[player.id] ? 'bg-[#2E5A3E] dark:bg-[#52A875]' : 'bg-[#B84A35] dark:bg-[#D96953]'
                          }`}
                          role="img"
                          aria-label={connectedByPlayerId[player.id] ? 'Online' : 'Offline'}
                          title={connectedByPlayerId[player.id] ? 'Online' : 'Offline'}
                        />
                      )}
                    </div>
                    <p
                      className={`mt-0.5 text-xs font-semibold ${
                        isActive
                          ? ''
                          : isLeading || isFull
                            ? 'text-[#2E5A3E] dark:text-[#52A875]'
                            : 'text-[#66614F] dark:text-[#8A96A3]'
                      }`}
                      style={isActive ? { color: playerInk(player.color) } : undefined}
                    >
                      {statusText}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      <RollingCurrency value={player.balance} />
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#66614F] dark:text-[#8A96A3]">
                      {player.cities.length}/{state.citiesPerPlayer}
                      {slotCash !== null && <div>${slotCash}/slot</div>}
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
                      className="h-1.5 rounded-sm border border-[#1F2922]/25 dark:border-white/10 transition-colors"
                      style={{
                        backgroundColor: sIdx < player.cities.length ? player.color : 'var(--atlas-track)',
                      }}
                    />
                  ))}
                </div>

                <div className="space-y-1.5 sm:min-h-[78px]">
                  {player.cities.length === 0 ? (
                    <p className="text-xs max-sm:hidden sm:py-3 text-[#66614F] dark:text-[#8A96A3]">—</p>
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
                            className="h-2.5 w-3.5 rounded-[1px] border border-[#1F2922]/20 dark:border-white/20 shrink-0"
                          />
                          <span className="truncate font-medium text-[#1F2922] dark:text-[#EAE3D2]">
                            {ac.city.name}
                          </span>
                        </div>
                        {!hotPotato && (
                          <span className="font-mono-tabular text-[#66614F] dark:text-[#8A96A3] shrink-0">
                            {ac.isFreeAutoAward ? 'Free' : `$${ac.price}`}
                          </span>
                        )}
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
