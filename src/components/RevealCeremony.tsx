import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, FastForward, Pause, Play } from 'lucide-react';
import type { GameMode, Player } from '../types/game';
import { computeGameAnalytics } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton } from './AtlasControls';
import { audio } from '../utils/sound';

interface RevealCeremonyProps {
  mode: GameMode;
  players: Player[];
  citiesPerPlayer: number;
  revealedCityIds: string[];
  onRevealCityIds: (ids: string[]) => void;
  onFinishToResults: () => void;
}

/** Smoothly counts a numeric display value up/down for suspenseful score unsealing. */
function useCountUp(target: number, durationMs = 460, triggerKey?: string): number {
  const [display, setDisplay] = useState(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const start = performance.now();
    const from = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      // Crisp ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs, triggerKey]);

  return display;
}

export function RevealCeremony({
  mode,
  players,
  citiesPerPlayer,
  revealedCityIds,
  onRevealCityIds,
  onFinishToResults,
}: RevealCeremonyProps) {
  const isCountries = mode === 'countries';
  const primaryVariant = isCountries ? 'ocean' : 'forest';
  const accentHex = isCountries ? '#1E4D6B' : '#B84A35';
  const [autoPlay, setAutoPlay] = useState(false);
  // Staged beat after revealing a lot: 'settling' holds focus slightly before inviting the next reveal
  const [beat, setBeat] = useState<'idle' | 'counting' | 'verdict' | 'ready'>('idle');
  const beatTimersRef = useRef<number[]>([]);

  const clearBeatTimers = () => {
    beatTimersRef.current.forEach((id) => window.clearTimeout(id));
    beatTimersRef.current = [];
  };

  useEffect(() => () => clearBeatTimers(), []);

  const analytics = useMemo(
    () => computeGameAnalytics(players, citiesPerPlayer),
    [players, citiesPerPlayer]
  );

  const valuationById = useMemo(() => {
    const map = new Map<string, (typeof analytics.allValuations)[number]>();
    analytics.allValuations.forEach((v) => map.set(v.city.id, v));
    return map;
  }, [analytics.allValuations]);

  // Round-by-round reveal sequence (slot 0 for each player, then slot 1, etc.)
  const revealSequence = useMemo(() => {
    const seq: {
      cityId: string;
      playerId: string;
      playerName: string;
      playerColor: string;
      cityName: string;
      country: string;
      region: string;
      isoCode?: string;
      total: number;
      price: number;
      fairValue: number;
      valueGap: number;
      isFree: boolean;
      slotIndex: number;
    }[] = [];

    for (let slot = 0; slot < citiesPerPlayer; slot++) {
      for (const player of players) {
        const ac = player.cities[slot];
        if (ac) {
          const val = valuationById.get(ac.city.id);
          seq.push({
            cityId: ac.city.id,
            playerId: player.id,
            playerName: player.name,
            playerColor: player.color,
            cityName: ac.city.name,
            country: ac.city.country,
            region: ac.city.region,
            isoCode: ac.city.isoCode,
            total: ac.city.total,
            price: ac.price,
            fairValue: val?.fairValue ?? 0,
            valueGap: val?.valueGap ?? 0,
            isFree: ac.isFreeAutoAward,
            slotIndex: slot,
          });
        }
      }
    }
    return seq;
  }, [players, citiesPerPlayer, valuationById]);

  const revealedSet = useMemo(() => new Set(revealedCityIds), [revealedCityIds]);
  const unrevealed = useMemo(
    () => revealSequence.filter((item) => !revealedSet.has(item.cityId)),
    [revealSequence, revealedSet]
  );

  const allRevealed = unrevealed.length === 0;
  const nextToReveal = unrevealed[0] ?? null;

  const lastRevealedItem = useMemo(() => {
    if (revealedCityIds.length === 0) return null;
    const lastId = revealedCityIds[revealedCityIds.length - 1];
    return revealSequence.find((x) => x.cityId === lastId) ?? null;
  }, [revealedCityIds, revealSequence]);

  const triggerRevealChoreography = () => {
    clearBeatTimers();
    setBeat('counting');
    const t1 = window.setTimeout(() => setBeat('verdict'), 520);
    const t2 = window.setTimeout(() => setBeat('ready'), 1250);
    beatTimersRef.current = [t1, t2];
  };

  const revealNextOne = () => {
    if (!nextToReveal) return;
    audio.playScoreReveal(nextToReveal.total >= 390);
    triggerRevealChoreography();
    onRevealCityIds([...revealedCityIds, nextToReveal.cityId]);
  };

  const revealNextRound = () => {
    if (unrevealed.length === 0) return;
    const currentSlot = unrevealed[0].slotIndex;
    const batch = unrevealed.filter((item) => item.slotIndex === currentSlot);
    audio.playScoreReveal(batch.some((b) => b.total >= 390));
    triggerRevealChoreography();
    onRevealCityIds([...revealedCityIds, ...batch.map((b) => b.cityId)]);
  };

  const revealAll = () => {
    clearBeatTimers();
    setAutoPlay(false);
    setBeat('ready');
    audio.playVictory();
    onRevealCityIds(revealSequence.map((x) => x.cityId));
  };

  // Auto-play pauses thoughtfully so the room absorbs each score & verdict before moving on
  useEffect(() => {
    if (!autoPlay || allRevealed) {
      if (allRevealed && autoPlay) {
        setAutoPlay(false);
        audio.playVictory();
      }
      return;
    }
    const timer = window.setTimeout(() => {
      revealNextOne();
    }, 2050);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, allRevealed, revealedCityIds]);

  // Keyboard flow: Space / Enter smoothly reveals next pick or opens final standings
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (allRevealed) {
          onFinishToResults();
        } else {
          revealNextOne();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRevealed, nextToReveal?.cityId, revealedCityIds]);

  // Compute live ranks WITHOUT shuffling player card positions!
  const fixedPlayerData = useMemo(() => {
    const rows = players.map((player) => {
      const revealedScore = player.cities.reduce(
        (sum, ac) => sum + (revealedSet.has(ac.city.id) ? ac.city.total : 0),
        0
      );
      const revealedCount = player.cities.filter((ac) => revealedSet.has(ac.city.id)).length;
      return { player, revealedScore, revealedCount };
    });

    const sortedScores = [...rows].sort((a, b) => b.revealedScore - a.revealedScore);
    const rankById = new Map<string, number>();
    sortedScores.forEach((r, idx) => {
      const prev = sortedScores[idx - 1];
      const rank =
        idx > 0 && r.revealedScore === prev.revealedScore
          ? rankById.get(prev.player.id) ?? idx + 1
          : idx + 1;
      rankById.set(r.player.id, rank);
    });

    return rows.map((row) => ({
      ...row,
      rank: rankById.get(row.player.id) ?? 1,
    }));
  }, [players, revealedSet]);

  const maxLiveScore = Math.max(...fixedPlayerData.map((r) => r.revealedScore), 1);
  const spotlightItem = lastRevealedItem ?? nextToReveal;
  const animatedScore = useCountUp(
    lastRevealedItem?.total ?? 0,
    460,
    lastRevealedItem?.cityId
  );

  const showVerdict = beat === 'verdict' || beat === 'ready' || allRevealed;
  const showNextPrompt = beat === 'ready' || beat === 'idle' || allRevealed;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-10 lg:py-9">
      {/* Clean Sticky-Free Header Control Strip */}
      <div className="flex flex-col gap-4 pb-6 atlas-rule-b lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-baseline gap-4">
          <h1 className="font-display-soft text-3xl sm:text-4xl font-bold text-[#1F2922]">
            {allRevealed ? 'Final Tally' : 'Reveal Ceremony'}
          </h1>
          <span className="font-mono-tabular text-xs font-semibold text-[#66614F]">
            {revealedCityIds.length} / {revealSequence.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!allRevealed ? (
            <>
              <AtlasButton variant="paper" size="md" onClick={() => setAutoPlay((v) => !v)}>
                {autoPlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{autoPlay ? 'Pause' : 'Auto'}</span>
              </AtlasButton>
              <motion.div
                animate={
                  showNextPrompt && revealedCityIds.length > 0 && !autoPlay
                    ? { scale: [1, 1.03, 1] }
                    : { scale: 1 }
                }
                transition={{ duration: 0.35 }}
              >
                <AtlasButton
                  variant={primaryVariant}
                  size="md"
                  onClick={revealNextOne}
                >
                  <Eye className="h-4 w-4" />
                  <span>Reveal {nextToReveal?.cityName ?? 'Next'}</span>
                </AtlasButton>
              </motion.div>
              <AtlasButton variant="mustard" size="md" onClick={revealNextRound}>
                Next Round
              </AtlasButton>
              <AtlasButton variant="ghost" size="sm" onClick={revealAll}>
                <FastForward className="h-3.5 w-3.5" />
                <span>All</span>
              </AtlasButton>
            </>
          ) : (
            <AtlasButton variant={primaryVariant} size="lg" onClick={onFinishToResults}>
              <span>View Full Standings</span>
              <ArrowRight className="h-4 w-4" />
            </AtlasButton>
          )}
        </div>
      </div>

      {/* EYE FOCUS #1: Spotlight Card + Synchronized World Map */}
      {spotlightItem && (
        <div className="mt-7 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <motion.div
            key={`spot-shell-${spotlightItem.playerId}`}
            layout={false}
            className="lg:col-span-6 rounded-2xl border-2 p-4 sm:p-5 flex flex-col justify-between shadow-[4px_5px_0_rgba(31,41,34,0.14)] transition-colors duration-300"
            style={{
              backgroundColor: `color-mix(in srgb, ${spotlightItem.playerColor} 12%, #FAF4E6)`,
              borderColor: spotlightItem.playerColor,
            }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`spot-card-${spotlightItem.cityId}-${lastRevealedItem ? 'open' : 'preview'}`}
                initial={{ opacity: 0, y: 8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              >
                <LocationPostcard
                  name={spotlightItem.cityName}
                  country={spotlightItem.country}
                  region={spotlightItem.region}
                  isoCode={spotlightItem.isoCode}
                  kind={isCountries ? 'country' : 'city'}
                  aspectClass="aspect-[16/9]"
                  showCaption={false}
                  overlayTitle
                  overlayEyebrow={
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[#FAF4E6]">
                      <span
                        className="h-2.5 w-2.5 rounded-sm border border-[#FAF4E6]"
                        style={{ backgroundColor: spotlightItem.playerColor }}
                      />
                      <span>
                        {lastRevealedItem ? spotlightItem.playerName : `Next · ${spotlightItem.playerName}`}
                      </span>
                    </span>
                  }
                />
              </motion.div>
            </AnimatePresence>

            {/* Score & Fair Bid Reveal Strip */}
            <div className="mt-4 rounded-xl border border-[#1F2922]/15 bg-[#FCF8EE] px-5 py-4 flex flex-wrap items-center justify-between gap-4 min-h-[82px]">
              {lastRevealedItem ? (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono-tabular text-4xl sm:text-5xl font-bold text-[#1F2922]">
                      {animatedScore}
                    </span>
                    <motion.span
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: showVerdict ? 1 : 0, x: showVerdict ? 0 : -6 }}
                      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                      className="font-mono-tabular text-xl font-bold"
                      style={{ color: accentHex }}
                    >
                      (${lastRevealedItem.fairValue})
                    </motion.span>
                  </div>

                  <div className="text-right">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F2922]">
                      Paid {lastRevealedItem.isFree ? '$0' : `$${lastRevealedItem.price}`}
                    </div>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{
                        opacity: showVerdict ? 1 : 0,
                        scale: showVerdict ? 1 : 0.85,
                      }}
                      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                      className={`font-mono-tabular text-xs font-bold ${
                        lastRevealedItem.valueGap > 0
                          ? 'text-[#2E5A3E]'
                          : lastRevealedItem.valueGap < 0
                            ? 'text-[#B84A35]'
                            : 'text-[#66614F]'
                      }`}
                    >
                      {lastRevealedItem.valueGap >= 0
                        ? `+$${lastRevealedItem.valueGap} steal`
                        : `-$${Math.abs(lastRevealedItem.valueGap)} overpay`}
                    </motion.div>
                  </div>
                </>
              ) : (
                <>
                  <span className="font-display-soft text-lg font-semibold text-[#434B3E]">
                    Ready to unseal
                  </span>
                  <div className="font-mono-tabular text-xl font-bold text-[#1F2922]">
                    Paid {spotlightItem.isFree ? '$0' : `$${spotlightItem.price}`}
                  </div>
                </>
              )}
            </div>
          </motion.div>

          <div className="lg:col-span-6 atlas-plate rounded-2xl p-4 sm:p-5 flex flex-col">
            <WorldAtlasMap
              highlightIsoCode={spotlightItem.isoCode}
              highlightCountryName={spotlightItem.country}
              highlightLabel={spotlightItem.cityName}
              players={players}
              className="aspect-[960/500] flex-1"
            />
          </div>
        </div>
      )}

      {/* EYE FOCUS #2: Anchored Fixed-Position Player Cards (NEVER shuffle!) */}
      <div
        className={`mt-8 grid grid-cols-1 gap-5 ${
          players.length === 3
            ? 'lg:grid-cols-3'
            : players.length <= 2
              ? 'lg:grid-cols-2'
              : 'lg:grid-cols-2 xl:grid-cols-2'
        }`}
      >
        {fixedPlayerData.map((row) => {
          const pct = Math.min(100, (row.revealedScore / Math.max(maxLiveScore, 1)) * 100);
          const isLeader = row.rank === 1 && revealedCityIds.length > 0;
          const isJustScored = lastRevealedItem?.playerId === row.player.id;
          const holdsNextReveal = nextToReveal?.playerId === row.player.id;

          return (
            <div
              key={row.player.id}
              className="rounded-xl p-5 sm:p-6 transition-colors duration-300"
              style={{
                backgroundColor: isJustScored
                  ? `color-mix(in srgb, ${row.player.color} 11%, #FAF4E6)`
                  : '#F7EFE0',
                border: holdsNextReveal
                  ? `2px solid ${row.player.color}`
                  : isJustScored
                    ? `1.5px solid ${row.player.color}`
                    : isLeader && allRevealed
                      ? `2px solid ${row.player.color}`
                      : '1px solid #CBBBA0',
                boxShadow: holdsNextReveal
                  ? '3px 4px 0 rgba(31,41,34,0.16)'
                  : 'none',
              }}
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-sm font-bold text-[#66614F] w-6 shrink-0">
                    #{revealedCityIds.length > 0 ? row.rank : '—'}
                  </span>
                  <span
                    className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 shrink-0"
                    style={{ backgroundColor: row.player.color }}
                    aria-hidden="true"
                  />
                  <h2 className="font-display-soft truncate text-xl font-bold text-[#1F2922]">
                    {row.player.name}
                  </h2>
                  {isLeader && allRevealed && (
                    <span
                      className="text-xs font-bold shrink-0"
                      style={{ color: row.player.color }}
                    >
                      Champion
                    </span>
                  )}
                  {holdsNextReveal && !allRevealed && (
                    <span
                      className="text-xs font-bold shrink-0"
                      style={{ color: row.player.color }}
                    >
                      Next
                    </span>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <span className="font-mono-tabular text-2xl font-bold text-[#1F2922]">
                    {row.revealedScore.toLocaleString()}
                  </span>
                  <span className="ml-1 font-mono-tabular text-xs text-[#66614F]">/ 3,000</span>
                </div>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-[#383226]/25 bg-[#E5D7BA]">
                <div
                  className="h-full transition-all duration-500 ease-out"
                  style={{
                    width: `${revealedCityIds.length > 0 ? pct : 0}%`,
                    backgroundColor: row.player.color,
                  }}
                />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {row.player.cities.map((ac) => {
                  const isOpen = revealedSet.has(ac.city.id);
                  const isNextUp = nextToReveal?.cityId === ac.city.id;
                  const isLatest = lastRevealedItem?.cityId === ac.city.id;
                  const val = valuationById.get(ac.city.id);
                  const fairValue = val?.fairValue ?? 0;
                  const gap = val?.valueGap ?? 0;

                  return (
                    <motion.div
                      key={ac.city.id}
                      initial={false}
                      animate={
                        isLatest
                          ? {
                              scale: [1.04, 1],
                              transition: { type: 'spring', stiffness: 360, damping: 22 },
                            }
                          : { scale: 1 }
                      }
                      className={`rounded-lg px-3 py-2.5 text-xs transition-colors ${
                        isNextUp
                          ? 'bg-[#FFF5D6] border-2'
                          : isOpen
                            ? isLatest
                              ? 'bg-[#FCF8EE] border-[1.5px] border-[#1F2922]'
                              : 'bg-[#FCF8EE] border border-[#CBBBA0]'
                            : 'bg-[#EDE2CA]/70 atlas-crosshatch border border-dashed border-[#A69577]'
                      }`}
                      style={isNextUp ? { borderColor: row.player.color } : undefined}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CountryFlag
                            country={ac.city.country}
                            isoCode={ac.city.isoCode}
                            className="h-3.5 w-5 rounded-[2px] border border-[#1F2922]/25 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#1F2922]">
                              {ac.city.name}
                            </div>
                            <div className="font-mono-tabular text-[11px] text-[#66614F]">
                              {ac.isFreeAutoAward ? '$0 Free' : `$${ac.price}`}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {isOpen ? (
                            <motion.div
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.25 }}
                            >
                              <div className="font-mono-tabular text-sm font-bold text-[#1F2922] whitespace-nowrap">
                                <span>{ac.city.total}</span>{' '}
                                <span
                                  className="text-[11px] font-semibold"
                                  style={{ color: accentHex }}
                                >
                                  (${fairValue})
                                </span>
                              </div>
                              <div
                                className={`font-mono-tabular text-[10px] font-semibold ${
                                  gap > 0
                                    ? 'text-[#2E5A3E]'
                                    : gap < 0
                                      ? 'text-[#B84A35]'
                                      : 'text-[#66614F]'
                                }`}
                              >
                                {gap >= 0 ? `+$${gap}` : `-$${Math.abs(gap)}`}
                              </div>
                            </motion.div>
                          ) : isNextUp ? (
                            <span
                              className="font-mono-tabular text-[10px] font-bold"
                              style={{ color: row.player.color }}
                            >
                              Next
                            </span>
                          ) : (
                            <span className="font-mono-tabular text-[11px] text-[#8F7F63]">
                              Sealed
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
