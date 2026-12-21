import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, FastForward, Pause, Play } from 'lucide-react';
import type { GameMode, Player } from '../types/game';
import { computeGameAnalytics } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { GlassPanel, JellyButton } from './LiquidGlass';
import { audio } from '../utils/sound';

interface RevealCeremonyProps {
  mode: GameMode;
  players: Player[];
  citiesPerPlayer: number;
  revealedCityIds: string[];
  onRevealCityIds: (ids: string[]) => void;
  onFinishToResults: () => void;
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
  const accentHex = isCountries ? '#5AC8FA' : '#D4AF37';
  const [autoPlay, setAutoPlay] = useState(false);

  // Pre-calculate fair expected bid values for EVERY acquired lot so each reveal shows ($fairBid)
  const analytics = useMemo(
    () => computeGameAnalytics(players, citiesPerPlayer),
    [players, citiesPerPlayer]
  );

  const valuationById = useMemo(() => {
    const map = new Map<string, (typeof analytics.allValuations)[number]>();
    analytics.allValuations.forEach((v) => map.set(v.city.id, v));
    return map;
  }, [analytics.allValuations]);

  // Round-by-round reveal sequence (slot 0 of each player, then slot 1, etc.)
  const revealSequence = useMemo(() => {
    const seq: {
      cityId: string;
      playerId: string;
      playerName: string;
      playerColor: string;
      cityName: string;
      country: string;
      isoCode?: string;
      total: number;
      price: number;
      fairValue: number;
      valueGap: number;
      isFree: boolean;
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
            isoCode: ac.city.isoCode,
            total: ac.city.total,
            price: ac.price,
            fairValue: val?.fairValue ?? 0,
            valueGap: val?.valueGap ?? 0,
            isFree: ac.isFreeAutoAward,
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
  // Explicitly highlight the exact item that WILL BE REVEALED NEXT!
  const nextToReveal = unrevealed[0] ?? null;

  const lastRevealedItem = useMemo(() => {
    if (revealedCityIds.length === 0) return null;
    const lastId = revealedCityIds[revealedCityIds.length - 1];
    return revealSequence.find((x) => x.cityId === lastId) ?? null;
  }, [revealedCityIds, revealSequence]);

  const revealNextOne = () => {
    if (!nextToReveal) return;
    audio.playScoreReveal(nextToReveal.total >= 390);
    onRevealCityIds([...revealedCityIds, nextToReveal.cityId]);
  };

  const revealNextRound = () => {
    if (unrevealed.length === 0) return;
    const batch = unrevealed.slice(0, players.length);
    audio.playScoreReveal(batch.some((b) => b.total >= 390));
    onRevealCityIds([...revealedCityIds, ...batch.map((b) => b.cityId)]);
  };

  const revealAll = () => {
    setAutoPlay(false);
    audio.playVictory();
    onRevealCityIds(revealSequence.map((x) => x.cityId));
  };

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
    }, 950);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, allRevealed, revealedCityIds]);

  const liveRows = useMemo(() => {
    return players
      .map((player) => {
        const revealedScore = player.cities.reduce(
          (sum, ac) => sum + (revealedSet.has(ac.city.id) ? ac.city.total : 0),
          0
        );
        const revealedCount = player.cities.filter((ac) => revealedSet.has(ac.city.id)).length;
        return { player, revealedScore, revealedCount };
      })
      .sort((a, b) => b.revealedScore - a.revealedScore);
  }, [players, revealedSet]);

  const maxLiveScore = Math.max(...liveRows.map((r) => r.revealedScore), 1);

  const spotlightItem = lastRevealedItem ?? nextToReveal;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      {/* Ceremony Header */}
      <div className="flex flex-col gap-6 pb-8 hairline-b lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p
            className="text-xs font-medium tracking-[0.18em] uppercase"
            style={{ color: accentHex }}
          >
            {isCountries ? 'Sovereign Value Reveal' : 'Final Score Unsealing'}
          </p>
          <h1 className="font-display mt-2 text-4xl sm:text-5xl font-semibold text-white">
            {allRevealed ? 'All Values Unsealed' : 'The Reveal Ceremony'}
          </h1>
          <p className="mt-2 text-sm text-[#C7CDD8]">
            Each value displays its pre-calculated expected fair bid in brackets{' '}
            <span className="font-mono-tabular" style={{ color: accentHex }}>
              ($est.)
            </span>{' '}
            right next to what was actually spent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!allRevealed ? (
            <>
              <JellyButton
                variant="glass"
                size="md"
                onClick={() => setAutoPlay((v) => !v)}
              >
                {autoPlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{autoPlay ? 'Pause' : 'Auto Reveal'}</span>
              </JellyButton>
              <JellyButton
                variant={isCountries ? 'cyan' : 'primary'}
                size="md"
                onClick={revealNextOne}
              >
                <Eye className="h-4 w-4" />
                <span>
                  Reveal {nextToReveal?.cityName ?? 'Next'} ({unrevealed.length})
                </span>
              </JellyButton>
              <JellyButton variant="glass" size="md" onClick={revealNextRound}>
                Reveal Round
              </JellyButton>
              <JellyButton variant="ghost" size="sm" onClick={revealAll}>
                <FastForward className="h-3.5 w-3.5" />
                <span>Skip All</span>
              </JellyButton>
            </>
          ) : (
            <JellyButton
              variant={isCountries ? 'cyan' : 'primary'}
              size="lg"
              onClick={onFinishToResults}
            >
              <span>View Full Standings & Charts</span>
              <ArrowRight className="h-4 w-4" />
            </JellyButton>
          )}
        </div>
      </div>

      {/* Dedicated Spotlight Banner: Highlights either Next Up or Just Revealed with Flag + ($FairBid) vs Paid */}
      {spotlightItem && (
        <GlassPanel
          accent={isCountries ? 'cyan' : 'gold'}
          className={`mt-7 p-6 sm:p-8 ${
            lastRevealedItem
              ? isCountries
                ? 'reveal-spotlight-ring-cyan'
                : 'reveal-spotlight-ring'
              : ''
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={spotlightItem.cityId}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.28 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 overflow-hidden"
              aria-hidden="true"
            >
              <CountryFlag
                country={spotlightItem.country}
                isoCode={spotlightItem.isoCode}
                className="h-full w-full object-cover scale-105"
                preserveAspectRatio="xMidYMid slice"
              />
            </motion.div>
          </AnimatePresence>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#05070C]/92 via-[#05070C]/78 to-[#05070C]/88"
          />

          <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              <CountryFlag
                country={spotlightItem.country}
                isoCode={spotlightItem.isoCode}
                className="h-10 w-14 rounded-md border border-white/25 shadow-lg shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-medium uppercase tracking-[0.16em]" style={{ color: accentHex }}>
                  {lastRevealedItem ? 'Just Revealed' : 'Next Up on Spotlight'} · {spotlightItem.playerName}
                </div>
                <div className="font-display mt-1 text-2xl sm:text-4xl font-semibold text-white truncate">
                  {spotlightItem.cityName}
                </div>
                {!isCountries && (
                  <div className="text-sm text-[#C7CDD8]">{spotlightItem.country}</div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 shrink-0 sm:text-right">
              {lastRevealedItem ? (
                <>
                  <div>
                    <div className="text-xs text-[#98A2B3]">Score (Expected Bid)</div>
                    <div className="mt-1 font-mono-tabular flex items-baseline gap-2 sm:justify-end">
                      <span className="text-3xl sm:text-4xl font-semibold text-white">
                        {lastRevealedItem.total}
                      </span>
                      <span className="text-lg font-medium" style={{ color: accentHex }}>
                        (${lastRevealedItem.fairValue})
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#98A2B3]">Actual Paid</div>
                    <div className="mt-1 font-mono-tabular text-xl font-semibold text-[#F5F2EB]">
                      {lastRevealedItem.isFree ? '$0 Free' : `$${lastRevealedItem.price}`}
                    </div>
                    <div
                      className={`font-mono-tabular text-xs font-medium ${
                        lastRevealedItem.valueGap > 0
                          ? 'text-[#3BA682]'
                          : lastRevealedItem.valueGap < 0
                            ? 'text-[#F29C99]'
                            : 'text-[#98A2B3]'
                      }`}
                    >
                      {lastRevealedItem.valueGap >= 0
                        ? `+$${lastRevealedItem.valueGap} steal`
                        : `-$${Math.abs(lastRevealedItem.valueGap)} overpay`}
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <div className="text-xs text-[#98A2B3]">Actual Paid</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-semibold text-white">
                    {spotlightItem.isFree ? '$0 Free' : `$${spotlightItem.price}`}
                  </div>
                  <div className="text-xs text-[#98A2B3]">Value & fair bid sealed</div>
                </div>
              )}
            </div>
          </div>
        </GlassPanel>
      )}

      {/* Live Leaderboard with Highlighted Next-To-Reveal Tile */}
      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {liveRows.map((row, rankIdx) => {
          const pct = Math.min(100, (row.revealedScore / Math.max(maxLiveScore, 1)) * 100);
          const isLeader = rankIdx === 0 && revealedCityIds.length > 0;
          const holdsNextReveal = nextToReveal?.playerId === row.player.id;

          return (
            <motion.div
              layout
              key={row.player.id}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            >
              <GlassPanel
                accent={holdsNextReveal ? (isCountries ? 'cyan' : 'gold') : 'neutral'}
                className={`p-5 sm:p-6 ${
                  holdsNextReveal
                    ? isCountries
                      ? 'reveal-spotlight-ring-cyan'
                      : 'reveal-spotlight-ring'
                    : isLeader && allRevealed
                      ? 'ring-1 ring-[#D4AF37]/80'
                      : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-sm text-[#7F8A9C] w-6 shrink-0">
                      #{rankIdx + 1}
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.player.color }}
                      aria-hidden="true"
                    />
                    <h2 className="font-display truncate text-xl font-semibold text-white">
                      {row.player.name}
                    </h2>
                    {isLeader && allRevealed && (
                      <span className="text-xs font-semibold" style={{ color: accentHex }}>
                        Champion
                      </span>
                    )}
                    {holdsNextReveal && !allRevealed && (
                      <span
                        className="text-[11px] font-medium whitespace-nowrap"
                        style={{ color: accentHex }}
                      >
                        Revealing next
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-tabular text-2xl font-semibold text-white">
                      {row.revealedScore.toLocaleString()}
                    </span>
                    <span className="ml-1.5 font-mono-tabular text-xs text-[#7F8A9C]">
                      / 3,000
                    </span>
                  </div>
                </div>

                {/* Live relative score bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${revealedCityIds.length > 0 ? pct : 0}%`,
                      backgroundColor: row.player.color,
                    }}
                  />
                </div>

                {/* Portfolio Tiles */}
                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                          isNextUp
                            ? {
                                scale: [1, 1.025, 1],
                                transition: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
                              }
                            : isLatest
                              ? { scale: [1.06, 1], transition: { type: 'spring', stiffness: 400, damping: 20 } }
                              : { scale: 1 }
                        }
                        className={`relative overflow-hidden rounded-xl px-3 py-2.5 text-xs ${
                          isNextUp
                            ? isCountries
                              ? 'bg-[#5AC8FA]/18 border-2 border-[#5AC8FA]'
                              : 'bg-[#D4AF37]/18 border-2 border-[#D4AF37]'
                            : isOpen
                              ? isLatest
                                ? 'bg-white/[0.12] border border-white/40'
                                : 'bg-black/55 border border-white/[0.12]'
                              : 'bg-black/30 border border-dashed border-white/[0.12] opacity-65'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CountryFlag
                              country={ac.city.country}
                              isoCode={ac.city.isoCode}
                              className="h-3.5 w-5 rounded-[2px] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-white">
                                {ac.city.name}
                              </div>
                              <div className="font-mono-tabular text-[11px] text-[#98A2B3]">
                                Paid: {ac.isFreeAutoAward ? '$0 Free' : `$${ac.price}`}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {isOpen ? (
                              <motion.div
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.28 }}
                              >
                                <div className="font-mono-tabular text-sm font-semibold text-white whitespace-nowrap">
                                  <span>{ac.city.total}</span>{' '}
                                  <span
                                    className="text-[11px] font-medium"
                                    style={{ color: accentHex }}
                                  >
                                    (${fairValue})
                                  </span>
                                </div>
                                <div
                                  className={`font-mono-tabular text-[10px] font-medium ${
                                    gap > 0
                                      ? 'text-[#3BA682]'
                                      : gap < 0
                                        ? 'text-[#F29C99]'
                                        : 'text-[#7F8A9C]'
                                  }`}
                                >
                                  {gap >= 0 ? `+$${gap}` : `-$${Math.abs(gap)}`}
                                </div>
                              </motion.div>
                            ) : isNextUp ? (
                              <span
                                className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wide"
                                style={{ color: accentHex }}
                              >
                                Next
                              </span>
                            ) : (
                              <span className="font-mono-tabular text-[11px] text-[#5B6675]">
                                Sealed
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </GlassPanel>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
