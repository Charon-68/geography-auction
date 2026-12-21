import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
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

  const analytics = useMemo(
    () => computeGameAnalytics(players, citiesPerPlayer),
    [players, citiesPerPlayer]
  );

  const valuationById = useMemo(() => {
    const map = new Map<string, (typeof analytics.allValuations)[number]>();
    analytics.allValuations.forEach((v) => map.set(v.city.id, v));
    return map;
  }, [analytics.allValuations]);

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
    }, 1050);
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
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      {/* Header Row */}
      <div className="flex flex-col gap-5 pb-7 atlas-rule-b lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display-soft text-4xl sm:text-5xl font-bold text-[#1F2922]">
            {allRevealed ? 'All Revealed' : 'Reveal Ceremony'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!allRevealed ? (
            <>
              <AtlasButton variant="paper" size="md" onClick={() => setAutoPlay((v) => !v)}>
                {autoPlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{autoPlay ? 'Pause' : 'Auto Reveal'}</span>
              </AtlasButton>
              <AtlasButton variant={primaryVariant} size="md" onClick={revealNextOne}>
                <Eye className="h-4 w-4" />
                <span>
                  Reveal {nextToReveal?.cityName ?? 'Next'} ({unrevealed.length})
                </span>
              </AtlasButton>
              <AtlasButton variant="mustard" size="md" onClick={revealNextRound}>
                Reveal Round
              </AtlasButton>
              <AtlasButton variant="ghost" size="sm" onClick={revealAll}>
                <FastForward className="h-3.5 w-3.5" />
                <span>Skip All</span>
              </AtlasButton>
            </>
          ) : (
            <AtlasButton variant={primaryVariant} size="lg" onClick={onFinishToResults}>
              <span>View Standings & Full Atlas</span>
              <ArrowRight className="h-4 w-4" />
            </AtlasButton>
          )}
        </div>
      </div>

      {/* Asymmetric Spotlight Table: Postcard + Expected Value (Left) & Synchronized World Map (Right) */}
      {spotlightItem && (
        <div className="mt-7 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div
            className={`lg:col-span-6 rounded-xl p-5 sm:p-6 flex flex-col justify-between ${
              isCountries ? 'atlas-spotlight-ocean' : 'atlas-spotlight'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-3 text-xs font-semibold mb-3">
                <span style={{ color: accentHex }}>
                  {lastRevealedItem ? 'Just unsealed' : 'Next up on spotlight'} ·{' '}
                  {spotlightItem.playerName}
                </span>
                <span className="font-mono-tabular text-[#66614F]">
                  {revealedCityIds.length} / {revealSequence.length} shown
                </span>
              </div>

              <LocationPostcard
                name={spotlightItem.cityName}
                country={spotlightItem.country}
                isoCode={spotlightItem.isoCode}
                kind={isCountries ? 'country' : 'city'}
                aspectClass="aspect-[16/8.5]"
              />
            </div>

            <div className="mt-5 pt-4 atlas-rule-t flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display-soft text-3xl sm:text-4xl font-bold text-[#1F2922] leading-tight">
                  {spotlightItem.cityName}
                </h2>
                {!isCountries && (
                  <p className="text-sm text-[#434B3E]">{spotlightItem.country}</p>
                )}
              </div>

              {lastRevealedItem ? (
                <div className="flex flex-wrap items-end gap-x-6 gap-y-2 text-right shrink-0">
                  <div>
                    <div className="text-xs text-[#66614F]">Score (Expected bid)</div>
                    <div className="font-mono-tabular flex items-baseline gap-2 justify-end">
                      <span className="text-3xl sm:text-4xl font-bold text-[#1F2922]">
                        {lastRevealedItem.total}
                      </span>
                      <span className="text-lg font-bold" style={{ color: accentHex }}>
                        (${lastRevealedItem.fairValue})
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#66614F]">Paid</div>
                    <div className="font-mono-tabular text-xl font-bold text-[#1F2922]">
                      {lastRevealedItem.isFree ? '$0 Free' : `$${lastRevealedItem.price}`}
                    </div>
                    <div
                      className={`font-mono-tabular text-xs font-semibold ${
                        lastRevealedItem.valueGap > 0
                          ? 'text-[#2E5A3E]'
                          : lastRevealedItem.valueGap < 0
                            ? 'text-[#B84A35]'
                            : 'text-[#66614F]'
                      }`}
                    >
                      {lastRevealedItem.valueGap >= 0
                        ? `+$${lastRevealedItem.valueGap} bargain`
                        : `-$${Math.abs(lastRevealedItem.valueGap)} overpay`}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-right shrink-0">
                  <div className="text-xs text-[#66614F]">Paid</div>
                  <div className="font-mono-tabular text-2xl font-bold text-[#1F2922]">
                    {spotlightItem.isFree ? '$0 Free' : `$${spotlightItem.price}`}
                  </div>
                  <div className="text-xs text-[#66614F]">Score & fair bid sealed</div>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 atlas-plate rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <div className="mb-2.5 flex items-baseline justify-between gap-2 text-xs text-[#66614F]">
              <span className="font-semibold text-[#1F2922]">Live Reveal Map</span>
              <span>Spotlighted: {spotlightItem.country}</span>
            </div>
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

      {/* Player Stamp Albums & Live Leaderboard */}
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
              className={`rounded-xl p-5 sm:p-6 ${
                holdsNextReveal
                  ? isCountries
                    ? 'atlas-spotlight-ocean'
                    : 'atlas-spotlight'
                  : isLeader && allRevealed
                    ? 'atlas-plate border-[#C6922C] border-2'
                    : 'atlas-plate-soft'
              }`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-sm font-semibold text-[#66614F] w-6 shrink-0">
                    #{rankIdx + 1}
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
                    <span className="text-xs font-bold text-[#B84A35]">Champion</span>
                  )}
                  {holdsNextReveal && !allRevealed && (
                    <span
                      className="text-xs font-semibold whitespace-nowrap"
                      style={{ color: accentHex }}
                    >
                      Revealing next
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

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-[#383226]/30 bg-[#E5D7BA]">
                <div
                  className="h-full transition-all duration-500 ease-out"
                  style={{
                    width: `${revealedCityIds.length > 0 ? pct : 0}%`,
                    backgroundColor: row.player.color,
                  }}
                />
              </div>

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
                        isLatest
                          ? { scale: [1.05, 1], transition: { type: 'spring', stiffness: 400, damping: 20 } }
                          : { scale: 1 }
                      }
                      className={`rounded-lg px-3 py-2.5 text-xs ${
                        isNextUp
                          ? 'bg-[#FFF3CC] border-2 border-[#B84A35]'
                          : isOpen
                            ? isLatest
                              ? 'bg-[#FCF8EE] border-[1.5px] border-[#1F2922]'
                              : 'bg-[#FCF8EE] border border-[#CBBBA0]'
                            : 'bg-[#EDE2CA]/70 atlas-crosshatch border border-dashed border-[#A69577]'
                      }`}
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
                              Paid: {ac.isFreeAutoAward ? '$0 Free' : `$${ac.price}`}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {isOpen ? (
                            <motion.div
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.24 }}
                            >
                              <div className="font-mono-tabular text-sm font-bold text-[#1F2922] whitespace-nowrap">
                                <span>{ac.city.total}</span>{' '}
                                <span className="text-[11px] font-semibold" style={{ color: accentHex }}>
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
                            <span className="font-mono-tabular text-[10px] font-bold text-[#B84A35]">
                              Next up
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
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
