import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Gavel, Undo2, AlertCircle } from 'lucide-react';
import type { AuctionGameState, Player } from '../types/game';
import { getMinRequiredBid, validateBidAmount } from '../engine/auction';

const STAGE_IMG = '/src/assets/images/auction_stage_backdrop_1797846666341.jpg';

interface AuctionStageProps {
  state: AuctionGameState;
  onPlaceBid: (amount: number) => void;
  onPass: () => void;
  onUndo: () => void;
  onRevealComplete: () => void;
  onNextLot: () => void;
  onConfirmAutoAward: () => void;
  onStartRevealCeremony: () => void;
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
}: AuctionStageProps) {
  const [imgError, setImgError] = useState(false);
  const minRequired = getMinRequiredBid(state.currentBid);
  const [bidInput, setBidInput] = useState<string>(String(minRequired));
  const [inputError, setInputError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activePlayer: Player | undefined = state.players.find((p) => p.id === state.activePlayerId);
  const highestBidder: Player | undefined = state.players.find((p) => p.id === state.highestBidderId);
  const openingPlayer: Player | undefined = state.players.find((p) => p.id === state.openingPlayerId);

  // Sync default suggested bid whenever active lot or currentBid changes
  useEffect(() => {
    const nextMin = getMinRequiredBid(state.currentBid);
    setBidInput(String(nextMin));
    setInputError(null);
  }, [state.currentBid, state.activePlayerId, state.currentCity?.id]);

  // Dramatic short reveal animation auto-unlocks bidding after ~1.05s
  useEffect(() => {
    if (state.phase !== 'REVEALING') return;
    const timer = window.setTimeout(() => {
      onRevealComplete();
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.currentCity?.id, onRevealComplete]);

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

      if (state.phase === 'AUTO_AWARD') {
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
    setInputError(null);
    onPlaceBid(parsedBid);
  };

  const handleQuickJump = (amount: number) => {
    setBidInput(String(amount));
    setInputError(null);
  };

  const allCompleted = state.players.every((p) => p.cities.length >= state.citiesPerPlayer);
  const passedSet = new Set(state.passedPlayerIds);
  const progressPct = Math.min(100, (state.soldCount / Math.max(state.totalTargetLots, 1)) * 100);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      {/* Slim Auction Progress Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#98A2B3]">
        <div className="flex items-center gap-3 font-mono-tabular">
          <span className="text-[#F5F2EB] font-medium">
            {state.soldCount} / {state.totalTargetLots} cities sold
          </span>
          <span aria-hidden="true">·</span>
          <span>Lot {state.lotNumber}</span>
          {state.isReplacementLot && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#D4AF37]">Replacement draw</span>
            </>
          )}
          {state.unsoldHistory.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{state.unsoldHistory.length} passed</span>
            </>
          )}
        </div>
        <div className="text-[#98A2B3]">
          {state.previousWinnerId ? (
            <span>
              Last winner{' '}
              <span className="text-[#F5F2EB] font-medium">
                {openingPlayer?.name}
              </span>{' '}
              opens bidding
            </span>
          ) : (
            <span>
              Random opener:{' '}
              <span className="text-[#F5F2EB] font-medium">{openingPlayer?.name}</span>
            </span>
          )}
        </div>
      </div>

      <div className="mb-7 h-[2px] w-full overflow-hidden rounded-full bg-[#F5F2EB]/10">
        <div
          className="h-full bg-[#D4AF37] transition-all duration-500 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Split: Auction Pedestal Stage + Active Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Central Dramatic Reveal Stage */}
        <div className="relative overflow-hidden rounded-xl bg-[#11161F] hairline-border lg:col-span-7">
          {/* Atmospheric Hall Photo */}
          <div className="pointer-events-none absolute inset-0">
            {!imgError ? (
              <img
                src={STAGE_IMG}
                alt="Dark architectural auction hall backdrop"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover object-center opacity-45"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-b from-[#161E2B] via-[#0F141D] to-[#090C11]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090C11]/95 via-[#090C11]/62 to-[#090C11]/68" />
          </div>

          <div className="relative z-10 flex min-h-[340px] flex-col justify-between p-6 sm:min-h-[410px] sm:p-10">
            {/* Top Meta Line inside Stage */}
            <div className="flex items-center justify-between text-xs text-[#98A2B3]">
              <span className="font-mono-tabular">
                {state.phase === 'AUTO_AWARD'
                  ? 'Final Allocation'
                  : state.isReplacementLot
                    ? `Lot ${state.lotNumber} · Replacement`
                    : `Lot ${state.lotNumber}`}
              </span>
              <span>Scores sealed until finale</span>
            </div>

            {/* Center Focal Content */}
            <div className="my-8 flex flex-1 flex-col items-center justify-center text-center">
              <AnimatePresence mode="wait">
                {state.phase === 'AUTO_AWARD' && state.autoAwardQueue ? (
                  <motion.div
                    key="auto-award"
                    initial={{ opacity: 0, y: 18, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full max-w-lg"
                  >
                    <p className="text-xs font-medium tracking-wide text-[#3BA682]">
                      {state.autoAwardQueue.reason === 'last_eligible'
                        ? 'Only one eligible player remains'
                        : 'No remaining player can open at $10'}
                    </p>
                    <h2 className="font-display mt-3 text-3xl sm:text-4xl font-semibold text-[#F5F2EB]">
                      Free Allocation to {state.autoAwardQueue.playerName}
                    </h2>
                    <p className="mt-2 text-sm text-[#98A2B3]">
                      Receiving {state.autoAwardQueue.cities.length}{' '}
                      {state.autoAwardQueue.cities.length === 1 ? 'city' : 'cities'} at $0 each
                      to complete a 6-city portfolio.
                    </p>
                    <div className="mt-6 space-y-2 text-left">
                      {state.autoAwardQueue.cities.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-md bg-[#090C11]/75 px-4 py-2.5 hairline-border"
                        >
                          <div>
                            <span className="font-display text-lg text-[#F5F2EB]">{c.name}</span>
                            <span className="ml-2 text-xs text-[#98A2B3]">{c.country}</span>
                          </div>
                          <span className="font-mono-tabular text-xs font-medium text-[#3BA682]">
                            $0 · Free
                          </span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                ) : state.phase === 'SOLD_BANNER' && state.lastSold ? (
                  <motion.div
                    key={`sold-${state.lastSold.city.id}`}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col items-center"
                  >
                    <motion.div
                      initial={{ scale: 1.5, opacity: 0, rotate: -6 }}
                      animate={{ scale: 1, opacity: 1, rotate: -2 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                      className="inline-flex items-center gap-2 border border-[#D4AF37] px-5 py-1.5 text-sm font-semibold tracking-[0.22em] text-[#D4AF37] rounded"
                    >
                      <Gavel className="h-4 w-4" />
                      <span>SOLD</span>
                    </motion.div>
                    <h2 className="font-display mt-5 text-4xl sm:text-5xl font-semibold text-[#F5F2EB]">
                      {state.lastSold.city.name}
                    </h2>
                    <p className="mt-1.5 text-base text-[#98A2B3]">
                      {state.lastSold.city.country}
                    </p>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-[#C7CDD8]">
                        Acquired by{' '}
                        <span className="font-semibold text-[#F5F2EB]">
                          {state.lastSold.playerName}
                        </span>
                      </span>
                      <span aria-hidden="true" className="text-[#6B7685]">·</span>
                      <span className="font-mono-tabular text-xl font-semibold text-[#D4AF37]">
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
                    transition={{ duration: 0.28 }}
                    className="flex flex-col items-center"
                  >
                    <div className="border border-[#C9534F]/70 px-5 py-1.5 text-sm font-semibold tracking-[0.22em] text-[#E07A76] rounded">
                      UNSOLD
                    </div>
                    <h2 className="font-display mt-5 text-4xl sm:text-5xl font-semibold text-[#F5F2EB]/75 line-through decoration-[#C9534F]/50">
                      {state.lastUnsold.name}
                    </h2>
                    <p className="mt-1.5 text-base text-[#98A2B3]">
                      {state.lastUnsold.country}
                    </p>
                    <p className="mt-5 text-sm text-[#98A2B3]">
                      All players passed. This city is discarded and replaced next.
                    </p>
                  </motion.div>
                ) : state.currentCity ? (
                  <motion.div
                    key={`lot-${state.currentCity.id}-${state.lotNumber}`}
                    initial={{ opacity: 0, y: 26, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col items-center"
                  >
                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.35 }}
                      className="text-xs font-medium tracking-[0.18em] text-[#D4AF37] uppercase"
                    >
                      {state.phase === 'REVEALING' ? 'Next Lot Entering Floor' : 'Now on the Block'}
                    </motion.p>
                    <h2
                      className="font-display mt-4 font-semibold tracking-tight text-[#F5F2EB] leading-[1.05]"
                      style={{ fontSize: 'clamp(2.5rem, 5.2vw, 4.25rem)', textWrap: 'balance' }}
                    >
                      {state.currentCity.name}
                    </h2>
                    <motion.p
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.25, duration: 0.45 }}
                      className="mt-3 text-lg sm:text-xl text-[#C7CDD8] tracking-wide"
                    >
                      {state.currentCity.country}
                    </motion.p>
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
                  <span className="font-mono-tabular text-3xl sm:text-4xl font-semibold text-[#F5F2EB]">
                    $
                    {state.phase === 'SOLD_BANNER' && state.lastSold
                      ? state.lastSold.price
                      : state.currentBid > 0
                        ? state.currentBid
                        : 10}
                  </span>
                  {state.currentBid === 0 && state.phase === 'BIDDING' && (
                    <span className="text-xs text-[#98A2B3]">No bids placed</span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#98A2B3]">
                  {state.phase === 'SOLD_BANNER' ? 'Winner' : 'Leading Bidder'}
                </div>
                <div className="mt-1 flex items-center justify-end gap-2">
                  {state.phase === 'SOLD_BANNER' && state.lastSold ? (
                    <span className="text-base font-semibold text-[#D4AF37]">
                      {state.lastSold.playerName}
                    </span>
                  ) : highestBidder ? (
                    <>
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: highestBidder.color }}
                        aria-hidden="true"
                      />
                      <span className="text-base font-semibold text-[#F5F2EB]">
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
        </div>

        {/* Right Column: Live Bidding Controls */}
        <div className="flex flex-col justify-between rounded-xl bg-[#11161F] p-6 sm:p-7 hairline-border lg:col-span-5">
          {state.phase === 'REVEALING' ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
              <p className="font-display text-2xl text-[#F5F2EB]">Unveiling City</p>
              <p className="mt-2 text-sm text-[#98A2B3]">
                {openingPlayer?.name} gets the first bidding call.
              </p>
              <button
                type="button"
                onClick={onRevealComplete}
                className="mt-6 rounded-md px-4 py-2 text-xs font-medium text-[#D4AF37] hairline-border hover:bg-[#D4AF37]/10 transition-colors"
              >
                Open Bidding Now
              </button>
            </div>
          ) : state.phase === 'SOLD_BANNER' || state.phase === 'UNSOLD_BANNER' ? (
            <div className="flex h-full min-h-[280px] flex-col justify-between">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                  {state.phase === 'SOLD_BANNER' ? 'Lot Closed' : 'City Discarded'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#98A2B3]">
                  {state.phase === 'SOLD_BANNER' && state.lastSold
                    ? `${state.lastSold.playerName} now owns ${
                        state.players.find((p) => p.id === state.lastSold?.playerId)?.cities
                          .length ?? 0
                      } of ${state.citiesPerPlayer} cities.`
                    : 'Every eligible player passed on this lot. A fresh replacement city will be drawn from the reserve pool.'}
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
                            <span className="font-mono-tabular font-medium text-[#F5F2EB]">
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

              <button
                type="button"
                onClick={allCompleted ? onStartRevealCeremony : onNextLot}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors"
              >
                <span>
                  {allCompleted
                    ? 'Reveal Hidden Scores'
                    : state.phase === 'UNSOLD_BANNER'
                      ? 'Draw Replacement City'
                      : 'Next City'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : state.phase === 'AUTO_AWARD' ? (
            <div className="flex h-full min-h-[280px] flex-col justify-between">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                  Automatic Completion
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#98A2B3]">
                  Under auction rules, when only one eligible player remains below 6 cities (or no
                  remaining player can meet the $10 minimum bid), the remaining slots are filled
                  automatically at $0.
                </p>
              </div>
              <button
                type="button"
                onClick={onConfirmAutoAward}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors"
              >
                <span>Assign Cities & Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : activePlayer ? (
            <form onSubmit={handleSubmitBid} className="flex h-full flex-col justify-between">
              <div>
                {/* Active Bidder Header */}
                <div className="flex items-start justify-between gap-4 pb-5 hairline-b">
                  <div>
                    <div className="text-xs text-[#D4AF37] font-medium">On the Clock</div>
                    <div className="mt-1 flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: activePlayer.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-2xl font-semibold text-[#F5F2EB] truncate max-w-[210px]">
                        {activePlayer.name}
                      </h3>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-[#98A2B3]">Available</div>
                    <div className="mt-1 font-mono-tabular text-xl font-semibold text-[#F5F2EB]">
                      ${activePlayer.balance}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#6B7685]">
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
                    <span className="font-mono-tabular text-[11px] text-[#6B7685]">
                      Min ${minRequired}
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
                          onClick={() => handleQuickJump(amt)}
                          className={`flex h-11 flex-col items-center justify-center rounded-md font-mono-tabular text-xs font-semibold transition-colors ${
                            disabled
                              ? 'bg-[#090C11]/50 text-[#4F5967] hairline-border'
                              : selected
                                ? 'bg-[#D4AF37]/18 text-[#E5C55C] border border-[#D4AF37]'
                                : 'bg-[#090C11] text-[#F5F2EB] hairline-border hover:border-[#F5F2EB]/30'
                          }`}
                        >
                          <span>${amt}</span>
                          <span className="text-[10px] font-normal text-[#6B7685]">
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
                    <label htmlFor="custom-bid" className="text-xs text-[#98A2B3]">
                      Custom Bid Amount
                    </label>
                    {canAffordMin && (
                      <button
                        type="button"
                        onClick={() => handleQuickJump(activePlayer.balance)}
                        className="font-mono-tabular text-[11px] text-[#98A2B3] hover:text-[#D4AF37] transition-colors"
                      >
                        All-in (${activePlayer.balance})
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center rounded-md bg-[#090C11] hairline-border focus-within:border-[#D4AF37]">
                    <span className="pl-3.5 font-mono-tabular text-base text-[#6B7685]">$</span>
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
                      className="h-12 w-full bg-transparent px-2 font-mono-tabular text-lg font-semibold text-[#F5F2EB] placeholder-[#4F5967] focus:outline-none disabled:opacity-40"
                    />
                  </div>
                  {inputError && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#E07A76]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{inputError}</span>
                    </p>
                  )}
                  {!canAffordMin && (
                    <p className="mt-2 text-xs text-[#E07A76]">
                      Insufficient funds to bid ${minRequired}. Pass to sit out this lot.
                    </p>
                  )}
                  {isRiskyAllIn && !inputError && (
                    <p className="mt-2 text-xs text-[#D4AF37]">
                      Heads up: leaves ${balanceAfterProposed} for {remainingSlotsAfterThis} remaining{' '}
                      {remainingSlotsAfterThis === 1 ? 'slot' : 'slots'}.
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 space-y-3">
                <div className="grid grid-cols-12 gap-2.5">
                  <button
                    type="submit"
                    disabled={!canAffordMin || !bidValidation.valid}
                    className="col-span-8 flex h-12 items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 text-sm font-semibold text-[#090C11] transition-colors hover:bg-[#E5C55C] disabled:bg-[#232A36] disabled:text-[#6B7685]"
                  >
                    <Gavel className="h-4 w-4" />
                    <span className="whitespace-nowrap">
                      {state.currentBid === 0
                        ? `Open $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`
                        : `Bid $${Number.isFinite(parsedBid) ? parsedBid : minRequired}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onPass}
                    className="col-span-4 flex h-12 items-center justify-center rounded-md hairline-border bg-[#171D28] px-3 text-sm font-medium text-[#F5F2EB] transition-colors hover:bg-[#C9534F]/15 hover:border-[#C9534F]/60 hover:text-[#F29C99]"
                  >
                    Pass
                  </button>
                </div>

                {/* Compact Undo + Recent Lot Action */}
                <div className="flex items-center justify-between pt-2 text-xs text-[#6B7685]">
                  <span>
                    {state.bidHistory.length > 0
                      ? `Last: ${state.bidHistory[state.bidHistory.length - 1].playerName} ${
                          state.bidHistory[state.bidHistory.length - 1].type === 'bid'
                            ? `$${state.bidHistory[state.bidHistory.length - 1].amount}`
                            : 'passed'
                        }`
                      : 'Keys: Enter Bid · P Pass · 1–4 Jump'}
                  </span>
                  <button
                    type="button"
                    disabled={state.lotUndoStack.length === 0}
                    onClick={onUndo}
                    className="inline-flex items-center gap-1 text-xs text-[#98A2B3] hover:text-[#F5F2EB] disabled:opacity-30 transition-colors whitespace-nowrap"
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>Undo</span>
                  </button>
                </div>
              </div>
            </form>
          ) : null}
        </div>
      </div>

      {/* Player Portfolios Board */}
      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#F5F2EB]">Portfolios</h3>
          <span className="text-xs text-[#98A2B3]">
            Unspent cash holds no final score value
          </span>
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
            const isActive =
              state.phase === 'BIDDING' && player.id === state.activePlayerId;
            const isLeading =
              state.phase === 'BIDDING' && player.id === state.highestBidderId;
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
                className={`rounded-xl p-5 transition-all duration-200 ${
                  isActive
                    ? 'bg-[#171D28] border border-[#D4AF37]'
                    : isLeading
                      ? 'bg-[#141A24] border border-[#3BA682]/60'
                      : 'bg-[#11161F] hairline-border'
                } ${isPassed && !isFull ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 pb-3 hairline-b">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: player.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-[#F5F2EB]">
                        {player.name}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-xs ${
                        isActive
                          ? 'text-[#D4AF37]'
                          : isLeading
                            ? 'text-[#3BA682]'
                            : isFull
                              ? 'text-[#3BA682]'
                              : 'text-[#6B7685]'
                      }`}
                    >
                      {statusText}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-lg font-semibold text-[#F5F2EB]">
                      ${player.balance}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#6B7685]">
                      {player.cities.length}/{state.citiesPerPlayer}
                    </div>
                  </div>
                </div>

                {/* 6 Slot Progress Ticks */}
                <div className="my-3 grid grid-cols-6 gap-1">
                  {Array.from({ length: state.citiesPerPlayer }).map((_, sIdx) => (
                    <div
                      key={sIdx}
                      className="h-1 rounded-full transition-colors"
                      style={{
                        backgroundColor:
                          sIdx < player.cities.length ? player.color : 'rgba(245, 242, 235, 0.08)',
                      }}
                    />
                  ))}
                </div>

                {/* Acquired Cities (Names & Prices Only — No Scores!) */}
                <div className="space-y-1.5 min-h-[78px]">
                  {player.cities.length === 0 ? (
                    <p className="py-3 text-xs text-[#6B7685]">No cities acquired yet</p>
                  ) : (
                    player.cities.map((ac) => (
                      <div
                        key={ac.city.id}
                        className="flex items-center justify-between gap-2 text-xs py-0.5"
                      >
                        <span className="truncate text-[#C7CDD8]">{ac.city.name}</span>
                        <span className="font-mono-tabular text-[#98A2B3] shrink-0">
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
