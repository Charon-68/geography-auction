import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, FastForward, Pause, Play } from 'lucide-react';
import type { Player } from '../types/game';
import { audio } from '../utils/sound';

const FINALE_IMG = '/src/assets/images/finale_ceremony_backdrop_1797846666611.jpg';

interface RevealCeremonyProps {
  players: Player[];
  citiesPerPlayer: number;
  revealedCityIds: string[];
  onRevealCityIds: (ids: string[]) => void;
  onFinishToResults: () => void;
}

export function RevealCeremony({
  players,
  citiesPerPlayer,
  revealedCityIds,
  onRevealCityIds,
  onFinishToResults,
}: RevealCeremonyProps) {
  const [imgError, setImgError] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);

  // Build round-by-round reveal order (slot 0 of each player, then slot 1, etc.)
  const revealSequence = useMemo(() => {
    const seq: { cityId: string; playerName: string; cityName: string; total: number }[] = [];
    for (let slot = 0; slot < citiesPerPlayer; slot++) {
      for (const player of players) {
        const ac = player.cities[slot];
        if (ac) {
          seq.push({
            cityId: ac.city.id,
            playerName: player.name,
            cityName: ac.city.name,
            total: ac.city.total,
          });
        }
      }
    }
    return seq;
  }, [players, citiesPerPlayer]);

  const revealedSet = useMemo(() => new Set(revealedCityIds), [revealedCityIds]);
  const unrevealed = useMemo(
    () => revealSequence.filter((item) => !revealedSet.has(item.cityId)),
    [revealSequence, revealedSet]
  );

  const allRevealed = unrevealed.length === 0;
  const lastRevealedItem = useMemo(() => {
    if (revealedCityIds.length === 0) return null;
    const lastId = revealedCityIds[revealedCityIds.length - 1];
    return revealSequence.find((x) => x.cityId === lastId) ?? null;
  }, [revealedCityIds, revealSequence]);

  const revealNextOne = () => {
    if (unrevealed.length === 0) return;
    const next = unrevealed[0];
    audio.playScoreReveal(next.total >= 390);
    onRevealCityIds([...revealedCityIds, next.cityId]);
  };

  const revealNextRound = () => {
    if (unrevealed.length === 0) return;
    const batch = unrevealed.slice(0, players.length);
    const hasBig = batch.some((b) => b.total >= 390);
    audio.playScoreReveal(hasBig);
    onRevealCityIds([...revealedCityIds, ...batch.map((b) => b.cityId)]);
  };

  const revealAll = () => {
    setAutoPlay(false);
    audio.playVictory();
    onRevealCityIds(revealSequence.map((x) => x.cityId));
  };

  // Auto-play timer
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
    }, 620);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, allRevealed, revealedCityIds]);

  // Live sorted standings based on revealed cities so far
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

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
      {/* Dramatic Finale Gala Backdrop */}
      <div className="pointer-events-none absolute inset-0 z-0">
        {!imgError ? (
          <img
            src={FINALE_IMG}
            alt="Luxury dark marble gala hall backdrop"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover object-center opacity-35"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-b from-[#1A140A] via-[#090C11] to-[#090C11]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#090C11]/75 via-[#090C11]/88 to-[#090C11]" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10 lg:py-14">
        {/* Ceremony Header */}
        <div className="flex flex-col gap-6 pb-8 hairline-b lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium tracking-[0.18em] text-[#D4AF37] uppercase">
              Final Score Unsealing
            </p>
            <h1 className="font-display mt-2 text-4xl sm:text-5xl font-semibold text-[#F5F2EB]">
              {allRevealed ? 'All Scores Revealed' : 'The Reveal Ceremony'}
            </h1>
            <p className="mt-2 text-sm text-[#98A2B3]">
              {allRevealed
                ? 'Every portfolio has been scored across all 10 factors. Ready for the official standings.'
                : lastRevealedItem
                  ? `Latest unsealed: ${lastRevealedItem.cityName} (${lastRevealedItem.playerName}) — ${lastRevealedItem.total} / 500`
                  : `All ${revealSequence.length} acquired cities are sealed. Unveil them one by one to crown the champion.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!allRevealed ? (
              <>
                <button
                  type="button"
                  onClick={() => setAutoPlay((v) => !v)}
                  className="inline-flex h-11 items-center gap-2 rounded-md hairline-border bg-[#11161F] px-4 text-sm font-medium text-[#F5F2EB] hover:bg-[#171D28] transition-colors whitespace-nowrap"
                >
                  {autoPlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  <span>{autoPlay ? 'Pause' : 'Auto Reveal'}</span>
                </button>
                <button
                  type="button"
                  onClick={revealNextOne}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-[#D4AF37] px-5 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors whitespace-nowrap"
                >
                  <Eye className="h-4 w-4" />
                  <span>Reveal Next ({unrevealed.length})</span>
                </button>
                <button
                  type="button"
                  onClick={revealNextRound}
                  className="inline-flex h-11 items-center gap-2 rounded-md hairline-border bg-[#11161F] px-4 text-sm font-medium text-[#F5F2EB] hover:bg-[#171D28] transition-colors whitespace-nowrap"
                >
                  <span>Reveal Round</span>
                </button>
                <button
                  type="button"
                  onClick={revealAll}
                  className="inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#98A2B3] hover:text-[#F5F2EB] transition-colors whitespace-nowrap"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  <span>Reveal All</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onFinishToResults}
                className="inline-flex h-12 items-center gap-2 rounded-md bg-[#D4AF37] px-6 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors whitespace-nowrap"
              >
                <span>View Full Results & Charts</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Live Leaderboard Progress Bars */}
        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {liveRows.map((row, rankIdx) => {
            const pct = Math.min(100, (row.revealedScore / Math.max(maxLiveScore, 1)) * 100);
            const isLeader = rankIdx === 0 && revealedCityIds.length > 0;
            return (
              <motion.div
                layout
                key={row.player.id}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className={`rounded-xl bg-[#11161F]/92 p-5 sm:p-6 ${
                  isLeader ? 'border border-[#D4AF37]/80' : 'hairline-border'
                }`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular text-sm text-[#6B7685] w-6 shrink-0">
                      #{rankIdx + 1}
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.player.color }}
                      aria-hidden="true"
                    />
                    <h2 className="font-display truncate text-xl font-semibold text-[#F5F2EB]">
                      {row.player.name}
                    </h2>
                    {isLeader && allRevealed && (
                      <span className="text-xs font-medium text-[#D4AF37] whitespace-nowrap">
                        Champion
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-tabular text-2xl font-semibold text-[#F5F2EB]">
                      {row.revealedScore.toLocaleString()}
                    </span>
                    <span className="ml-1.5 font-mono-tabular text-xs text-[#6B7685]">
                      / 3,000
                    </span>
                  </div>
                </div>

                {/* Live relative score bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#F5F2EB]/8">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${revealedCityIds.length > 0 ? pct : 0}%`,
                      backgroundColor: row.player.color,
                    }}
                  />
                </div>

                {/* Portfolio City Tiles */}
                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {row.player.cities.map((ac) => {
                    const isOpen = revealedSet.has(ac.city.id);
                    const isLatest = lastRevealedItem?.cityId === ac.city.id;
                    return (
                      <motion.div
                        key={ac.city.id}
                        initial={false}
                        animate={
                          isLatest
                            ? { scale: [1, 1.03, 1], transition: { duration: 0.35 } }
                            : { scale: 1 }
                        }
                        className={`flex items-center justify-between gap-2 rounded-md px-3 py-2.5 text-xs ${
                          isOpen
                            ? isLatest
                              ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/70'
                              : 'bg-[#090C11]/75 hairline-border'
                            : 'bg-[#090C11]/45 border border-dashed border-[#F5F2EB]/12'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#F5F2EB]">
                            {ac.city.name}
                          </div>
                          <div className="font-mono-tabular text-[11px] text-[#6B7685]">
                            {ac.isFreeAutoAward ? 'Free' : `$${ac.price}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {isOpen ? (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.28 }}
                              className={`font-mono-tabular text-sm font-semibold ${
                                ac.city.total >= 400
                                  ? 'text-[#D4AF37]'
                                  : ac.city.total >= 330
                                    ? 'text-[#F5F2EB]'
                                    : 'text-[#98A2B3]'
                              }`}
                            >
                              {ac.city.total}
                            </motion.div>
                          ) : (
                            <span className="font-mono-tabular text-[11px] text-[#4F5967]">
                              Sealed
                            </span>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
