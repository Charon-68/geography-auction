import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, FastForward, Pause, Play } from 'lucide-react';
import type { City, CommissionId, GameMode, Player } from '../types/game';
import { computeGameAnalytics, formatPoints, revealOrder, scoreInsight } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton } from './AtlasControls';
import { playerInk } from '../utils/ink';
import { isNotShortcut } from '../utils/keyboard';
import { audio } from '../utils/sound';

import type { RevealSyncState } from '../types/multiplayer';

interface RevealCeremonyProps {
  mode: GameMode;
  commission: CommissionId;
  /** No place has a price in Hot Potato, so prices and bargains are left out. */
  hotPotato?: boolean;
  players: Player[];
  citiesPerPlayer: number;
  revealedCityIds: string[];
  onRevealCityIds: (ids: string[]) => void;
  onFinishToResults: () => void;
  onlineMode?: boolean;
  isHost?: boolean;
  revealSync?: RevealSyncState | null;
  onSyncStep?: () => void;
  onSyncToggleAuto?: () => void;
  onSyncSetPace?: (pace: 'normal' | 'fast') => void;
  onSyncAll?: () => void;
}

/** Smoothly counts a numeric display value up with ascending ratchet ticks for suspenseful score unsealing. */
function useCountUp(
  target: number,
  durationMs = 500,
  triggerKey?: string,
  playTicks = false
): number {
  const [display, setDisplay] = useState(target);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef(0);

  useEffect(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const start = performance.now();
    lastTickRef.current = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(target * eased));

      if (playTicks && t < 0.98 && now - lastTickRef.current >= 74) {
        lastTickRef.current = now;
        audio.playCountTick(t);
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs, triggerKey, playTicks]);

  return display;
}

export function RevealCeremony({
  mode,
  commission,
  hotPotato = false,
  players,
  citiesPerPlayer,
  revealedCityIds,
  onRevealCityIds,
  onFinishToResults,
  onlineMode = false,
  isHost = true,
  revealSync = null,
  onSyncStep,
  onSyncToggleAuto,
  onSyncSetPace,
  onSyncAll,
}: RevealCeremonyProps) {
  const isCountries = mode === 'countries';
  const primaryVariant = isCountries ? 'ocean' : 'forest';
  const accentTextClass = isCountries
    ? 'text-[#1E4D6B] dark:text-[#7AB8DC]'
    : 'text-[#A03D2A] dark:text-[#E5836B]';

  const [localAutoPlay, setLocalAutoPlay] = useState(false);
  const [localPaceMode, setLocalPaceMode] = useState<'normal' | 'fast'>('normal');
  const [localActiveRevealId, setLocalActiveRevealId] = useState<string | null>(null);
  const [localBeat, setLocalBeat] = useState<'idle' | 'counting' | 'verdict'>('idle');
  const [rankDeltas, setRankDeltas] = useState<Record<string, number>>({});

  const autoPlay = onlineMode ? Boolean(revealSync?.autoPlay) : localAutoPlay;
  const paceMode = onlineMode ? (revealSync?.paceMode ?? 'normal') : localPaceMode;
  const activeRevealId = onlineMode ? (revealSync?.activeRevealId ?? null) : localActiveRevealId;
  const beat = onlineMode ? (revealSync?.beat ?? 'idle') : localBeat;

  const setAutoPlay = setLocalAutoPlay;
  const setPaceMode = setLocalPaceMode;
  const setActiveRevealId = setLocalActiveRevealId;
  const setBeat = setLocalBeat;
  const canControlReveal = !onlineMode || isHost;

  const timersRef = useRef<number[]>([]);
  const runTokenRef = useRef(0);
  const autoPlayRef = useRef(false);
  const paceModeRef = useRef<'normal' | 'fast'>('normal');
  const revealedIdsRef = useRef<string[]>(revealedCityIds);
  const prevRanksRef = useRef<Record<string, number>>({});

  useEffect(() => {
    autoPlayRef.current = autoPlay;
  }, [autoPlay]);

  useEffect(() => {
    paceModeRef.current = paceMode;
  }, [paceMode]);

  useEffect(() => {
    revealedIdsRef.current = revealedCityIds;
  }, [revealedCityIds]);

  const clearChoreography = () => {
    runTokenRef.current += 1;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearChoreography();
      audio.cancelSpeech();
    };
  }, []);

  const analytics = useMemo(
    () => computeGameAnalytics(players, citiesPerPlayer),
    [players, citiesPerPlayer]
  );

  const valuationById = useMemo(() => {
    const map = new Map<string, (typeof analytics.allValuations)[number]>();
    analytics.allValuations.forEach((v) => map.set(v.city.id, v));
    return map;
  }, [analytics.allValuations]);

  // Players take turns, each saving their best lot for last
  const revealSequence = useMemo(() => {
    const seq: {
      city: City;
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
    }[] = [];

    for (const lotId of revealOrder(players, citiesPerPlayer)) {
      for (const player of players) {
        const ac = player.cities.find((c) => c.city.id === lotId);
        if (ac) {
          const val = valuationById.get(ac.city.id);
          seq.push({
            city: ac.city,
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
            fairValue:
              onlineMode && revealSync?.revealedFairValues?.[ac.city.id] !== undefined
                ? revealSync.revealedFairValues[ac.city.id]
                : (val?.fairValue ?? 0),
            valueGap:
              onlineMode && revealSync?.revealedValueGaps?.[ac.city.id] !== undefined
                ? revealSync.revealedValueGaps[ac.city.id]
                : (val?.valueGap ?? 0),
            isFree: ac.isFreeAutoAward,
          });
        }
      }
    }
    return seq;
  }, [players, citiesPerPlayer, valuationById, onlineMode, revealSync?.revealedFairValues, revealSync?.revealedValueGaps]);

  const revealedSet = useMemo(() => new Set(revealedCityIds), [revealedCityIds]);
  const unrevealed = useMemo(
    () => revealSequence.filter((item) => !revealedSet.has(item.cityId)),
    [revealSequence, revealedSet]
  );

  const allRevealed = unrevealed.length === 0;
  // Online, sealed scores are hidden from this client, so only the server knows which lot is next
  const nextToReveal =
    unrevealed.find((item) => item.cityId === revealSync?.nextRevealId) ?? unrevealed[0] ?? null;

  const lastRevealedItem = useMemo(() => {
    if (revealedCityIds.length === 0) return null;
    const lastId = revealedCityIds[revealedCityIds.length - 1];
    return revealSequence.find((x) => x.cityId === lastId) ?? null;
  }, [revealedCityIds, revealSequence]);

  const activeRevealItem = useMemo(() => {
    if (!activeRevealId) return null;
    return revealSequence.find((x) => x.cityId === activeRevealId) ?? null;
  }, [activeRevealId, revealSequence]);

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

  // Detect live rank changes and flash brief ▲ / ▼ callouts beside anchored seat numbers
  useEffect(() => {
    if (revealedCityIds.length === 0) {
      prevRanksRef.current = {};
      setRankDeltas({});
      return;
    }

    const nextRanks: Record<string, number> = {};
    const deltas: Record<string, number> = {};
    const hadPrevious = Object.keys(prevRanksRef.current).length > 0;

    fixedPlayerData.forEach((r) => {
      nextRanks[r.player.id] = r.rank;
      if (hadPrevious && prevRanksRef.current[r.player.id] !== undefined) {
        const diff = prevRanksRef.current[r.player.id] - r.rank; // positive = moved UP in rank
        if (diff !== 0) deltas[r.player.id] = diff;
      }
    });

    prevRanksRef.current = nextRanks;
    if (Object.keys(deltas).length > 0) {
      setRankDeltas(deltas);
      const t = window.setTimeout(() => setRankDeltas({}), 1700);
      return () => window.clearTimeout(t);
    }
  }, [fixedPlayerData, revealedCityIds.length]);

  const schedule = (fn: () => void, ms: number, token: number) => {
    const id = window.setTimeout(() => {
      if (runTokenRef.current !== token) return;
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const revealItem = (item: (typeof revealSequence)[number], spokenMode: boolean) => {
    clearChoreography();
    const token = runTokenRef.current;
    const isFast = paceModeRef.current === 'fast';

    const currentIds = revealedIdsRef.current;
    const nextIds = currentIds.includes(item.cityId)
      ? currentIds
      : [...currentIds, item.cityId];
    revealedIdsRef.current = nextIds;

    setActiveRevealId(item.cityId);
    setBeat('counting');
    audio.playTierReveal(item.total);
    onRevealCityIds(nextIds);

    // Stamp verdict right after count-up lands + subtle steal/overpay cue
    const verdictAt = isFast ? 380 : 540;
    schedule(() => {
      setBeat('verdict');
      if (!hotPotato && Math.abs(item.valueGap) >= 45) {
        audio.playStampSlam(item.valueGap > 0);
      }
    }, verdictAt, token);

    const remainingAfterThis = revealSequence.filter((x) => !nextIds.includes(x.cityId));

    let visualHoldDone = false;
    let speechDone = !spokenMode;

    const tryAdvanceToNext = () => {
      if (runTokenRef.current !== token) return;
      if (!visualHoldDone || !speechDone) return;

      // Smoothly transition focus (flag tile, map, highlight, button) to the next unrevealed country
      schedule(
        () => {
          setActiveRevealId(null);
          setBeat('idle');

          if (remainingAfterThis.length === 0) {
            if (autoPlayRef.current) {
              setAutoPlay(false);
            }
            audio.playVictory();
            return;
          }

          if (autoPlayRef.current) {
            schedule(
              () => {
                if (!autoPlayRef.current || runTokenRef.current !== token) return;
                revealItem(remainingAfterThis[0], true);
              },
              isFast ? 460 : 800,
              token
            );
          }
        },
        spokenMode ? (isFast ? 180 : 340) : 120,
        token
      );
    };

    // Minimum readable visual hold so score & fair-bid verdict register clearly
    schedule(
      () => {
        visualHoldDone = true;
        tryAdvanceToNext();
      },
      isFast ? 950 : spokenMode ? 1500 : 1450,
      token
    );

    if (spokenMode) {
      schedule(
        () => {
          audio.speak(
            `${item.cityName}, ${formatPoints(item.total)} points.`,
            isFast ? 1.15 : 1.0,
            1.02,
            () => {
              speechDone = true;
              tryAdvanceToNext();
            }
          );
        },
        isFast ? 110 : 180,
        token
      );
    }
  };

  const revealAll = () => {
    clearChoreography();
    audio.cancelSpeech();
    setAutoPlay(false);
    setActiveRevealId(null);
    setBeat('idle');
    const allIds = revealSequence.map((x) => x.cityId);
    revealedIdsRef.current = allIds;
    audio.playVictory();
    onRevealCityIds(allIds);
  };

  const toggleAutoPlay = () => {
    if (autoPlay) {
      setAutoPlay(false);
      autoPlayRef.current = false;
      clearChoreography();
      audio.cancelSpeech();
      setActiveRevealId(null);
      setBeat('idle');
    } else {
      setAutoPlay(true);
      autoPlayRef.current = true;
      if (nextToReveal) {
        clearChoreography();
        const token = runTokenRef.current;
        schedule(() => {
          if (autoPlayRef.current && runTokenRef.current === token) {
            revealItem(nextToReveal, true);
          }
        }, 260, token);
      }
    }
  };

  // Keyboard flow: Space / Enter smoothly reveals next pick or opens final standings
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!canControlReveal || isNotShortcut(e)) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (allRevealed && !activeRevealId) {
          onFinishToResults();
        } else if (nextToReveal) {
          if (onlineMode) {
            onSyncStep?.();
          } else {
            revealItem(nextToReveal, autoPlayRef.current);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRevealed, activeRevealId, nextToReveal?.cityId, revealSequence, canControlReveal, onlineMode]);

  const maxLiveScore = Math.max(...fixedPlayerData.map((r) => r.revealedScore), 1);
  // Single source of truth: flag tile, world map, portfolio highlight, and button always match displayItem
  const displayItem = activeRevealItem ?? nextToReveal ?? lastRevealedItem;
  const isShowingScore = Boolean(activeRevealItem || (allRevealed && displayItem));
  const isBlockbuster = Boolean(activeRevealItem && activeRevealItem.total >= 380);
  const animatedScore = useCountUp(
    displayItem?.total ?? 0,
    paceMode === 'fast' ? 350 : 500,
    activeRevealItem?.cityId ?? (allRevealed ? 'final' : 'idle'),
    Boolean(activeRevealItem)
  );

  // Build dashed expedition route connecting the spotlight player's revealed picks + current displayItem
  const activeRoutePoints = useMemo(() => {
    if (!displayItem) return undefined;
    const owner = players.find((p) => p.id === displayItem.playerId);
    if (!owner) return undefined;
    const revealedOwnerPicks = owner.cities.filter(
      (ac) => revealedSet.has(ac.city.id) || ac.city.id === displayItem.cityId
    );
    if (revealedOwnerPicks.length < 2) return undefined;
    return revealedOwnerPicks.map((ac) => ({
      isoCode: ac.city.isoCode,
      country: ac.city.country,
      name: ac.city.name,
    }));
  }, [displayItem, players, revealedSet]);

  const showVerdict = beat === 'verdict' || (allRevealed && !activeRevealItem);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-10 lg:py-9">
      {/* Clean Header Control Strip */}
      <div className="flex flex-col gap-4 pb-6 atlas-rule-b lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-baseline gap-4">
          <h1 className="font-display-soft text-3xl sm:text-4xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
            {allRevealed && !activeRevealItem ? 'Final Tally' : 'Reveal Ceremony'}
          </h1>
          <span className="font-mono-tabular text-xs font-semibold text-[#66614F] dark:text-[#8A96A3]">
            {revealedCityIds.length} / {revealSequence.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!canControlReveal ? (
            <span className="text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">
              {activeRevealItem
                ? `${activeRevealItem.cityName} · ${formatPoints(animatedScore)}`
                : allRevealed
                  ? 'Waiting for host…'
                  : autoPlay
                    ? 'Auto-revealing…'
                    : 'Host controls reveal'}
            </span>
          ) : !allRevealed || activeRevealItem ? (
            <>
              <div className="inline-flex rounded-lg border border-[#CBBBA0] dark:border-[#263240] bg-[#E8DCC2]/70 dark:bg-[#0B1117] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    audio.playClick();
                    if (onlineMode) onSyncSetPace?.('normal');
                    else setPaceMode('normal');
                  }}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    paceMode === 'normal'
                      ? 'bg-[#FAF4E6] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2] shadow-sm'
                      : 'text-[#66614F] dark:text-[#8A96A3] hover:text-[#1F2922] dark:hover:text-[#EAE3D2]'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audio.playClick();
                    if (onlineMode) onSyncSetPace?.('fast');
                    else setPaceMode('fast');
                  }}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    paceMode === 'fast'
                      ? 'bg-[#FAF4E6] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2] shadow-sm'
                      : 'text-[#66614F] dark:text-[#8A96A3] hover:text-[#1F2922] dark:hover:text-[#EAE3D2]'
                  }`}
                >
                  Fast
                </button>
              </div>

              <AtlasButton
                variant="paper"
                size="md"
                onClick={onlineMode ? () => onSyncToggleAuto?.() : toggleAutoPlay}
              >
                {autoPlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{autoPlay ? 'Pause' : 'Auto'}</span>
              </AtlasButton>
              <motion.div
                key={`btn-sync-${displayItem?.cityId ?? 'none'}-${activeRevealItem ? 'live' : 'idle'}`}
                initial={{ opacity: 0.85, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2 }}
              >
                <AtlasButton
                  variant={primaryVariant}
                  size="md"
                  onClick={() => {
                    if (onlineMode) {
                      onSyncStep?.();
                    } else if (nextToReveal) {
                      revealItem(nextToReveal, autoPlayRef.current);
                    }
                  }}
                >
                  <Eye className="h-4 w-4" />
                  <span>
                    {activeRevealItem
                      ? `${activeRevealItem.cityName} · ${formatPoints(animatedScore)}`
                      : `Reveal ${displayItem?.cityName ?? 'Next'}`}
                  </span>
                </AtlasButton>
              </motion.div>
              <AtlasButton
                variant="ghost"
                size="sm"
                onClick={onlineMode ? () => onSyncAll?.() : revealAll}
              >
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

      {/* Mario Party–style Final Twist Recap right before opening full standings */}
      {allRevealed && !activeRevealItem && (analytics.bestBargain || analytics.worstPurchase) && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          {analytics.bestBargain && (
            <div className="atlas-plate-soft rounded-xl px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#2E5A3E] dark:text-[#52A875]">Biggest Steal</div>
                <div className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2] truncate">
                  {analytics.bestBargain.city.name}
                </div>
                <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                  {analytics.bestBargain.ownerName} · Paid ${analytics.bestBargain.price} vs (${analytics.bestBargain.fairValue})
                </div>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-[#2E5A3E] dark:text-[#52A875] shrink-0">
                +${analytics.bestBargain.valueGap}
              </div>
            </div>
          )}

          {analytics.worstPurchase && (
            <div className="atlas-plate-soft rounded-xl px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#A03D2A] dark:text-[#E5836B]">Boldest Overpay</div>
                <div className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2] truncate">
                  {analytics.worstPurchase.city.name}
                </div>
                <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                  {analytics.worstPurchase.ownerName} · Paid ${analytics.worstPurchase.price} vs (${analytics.worstPurchase.fairValue})
                </div>
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-[#A03D2A] dark:text-[#E5836B] shrink-0">
                {analytics.worstPurchase.valueGap >= 0 ? '+' : '-'}${Math.abs(analytics.worstPurchase.valueGap)}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* TOP: Anchored Fixed-Position Player Portfolios (spotlight dims others softly during active reveal) */}
      <div
        className={`mt-7 grid grid-cols-1 gap-5 ${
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
          const holdsFocus =
            displayItem?.playerId === row.player.id && (!allRevealed || Boolean(activeRevealItem));
          const isDimmed = Boolean(activeRevealId && !holdsFocus);
          const rankDelta = rankDeltas[row.player.id] ?? 0;

          return (
            <div
              key={row.player.id}
              className="rounded-xl p-5 sm:p-6 transition-all duration-300"
              style={{
                opacity: isDimmed ? 0.58 : 1,
                backgroundColor: holdsFocus
                  ? `color-mix(in srgb, ${row.player.color} 13%, var(--atlas-plate))`
                  : 'var(--atlas-plate-soft)',
                border: holdsFocus
                  ? `2px solid ${row.player.color}`
                  : isLeader && allRevealed
                    ? `2px solid ${row.player.color}`
                    : '1px solid var(--atlas-border-rule)',
                boxShadow: holdsFocus
                  ? '3px 4px 0 var(--atlas-shadow-strong)'
                  : 'none',
              }}
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-sm font-bold text-[#66614F] dark:text-[#8A96A3] w-6 shrink-0">
                    #{revealedCityIds.length > 0 ? row.rank : '—'}
                  </span>
                  <AnimatePresence>
                    {rankDelta !== 0 && (
                      <motion.span
                        key={`delta-${row.player.id}-${rankDelta}`}
                        initial={{ opacity: 0, y: rankDelta > 0 ? 6 : -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className={`font-mono-tabular text-xs font-bold shrink-0 ${
                          rankDelta > 0 ? 'text-[#2E5A3E] dark:text-[#52A875]' : 'text-[#A03D2A] dark:text-[#E5836B]'
                        }`}
                      >
                        {rankDelta > 0 ? `▲${rankDelta}` : `▼${Math.abs(rankDelta)}`}
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <span
                    className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
                    style={{ backgroundColor: row.player.color }}
                    aria-hidden="true"
                  />
                  <h2 className="font-display-soft truncate text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    {row.player.name}
                  </h2>
                  {isLeader && allRevealed && !activeRevealItem && (
                    <span
                      className="text-xs font-bold shrink-0"
                      style={{ color: playerInk(row.player.color) }}
                    >
                      Champion
                    </span>
                  )}
                  {holdsFocus && (
                    <span
                      className="text-xs font-bold shrink-0"
                      style={{ color: playerInk(row.player.color) }}
                    >
                      {activeRevealItem ? 'Revealing' : 'Up next'}
                    </span>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <span className="font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    {formatPoints(row.revealedScore)}
                  </span>
                  <span className="ml-1 font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">
                    / {(citiesPerPlayer * 100).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-[#383226]/25 dark:border-[#39485A] bg-[#E5D7BA] dark:bg-[#222F3D]">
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
                  const isFocusedSlot =
                    displayItem?.cityId === ac.city.id && (!allRevealed || Boolean(activeRevealItem));
                  const val = valuationById.get(ac.city.id);
                  const fairValue =
                    onlineMode && revealSync?.revealedFairValues?.[ac.city.id] !== undefined
                      ? revealSync.revealedFairValues[ac.city.id]
                      : (val?.fairValue ?? 0);
                  const gap =
                    onlineMode && revealSync?.revealedValueGaps?.[ac.city.id] !== undefined
                      ? revealSync.revealedValueGaps[ac.city.id]
                      : (val?.valueGap ?? 0);

                  return (
                    <motion.div
                      key={ac.city.id}
                      initial={false}
                      animate={
                        activeRevealItem?.cityId === ac.city.id
                          ? {
                              scale: [1.045, 1],
                              transition: { type: 'spring', stiffness: 360, damping: 22 },
                            }
                          : { scale: 1 }
                      }
                      className={`rounded-lg px-3 py-2.5 text-xs transition-colors ${
                        isFocusedSlot
                          ? 'bg-[#FFF5D6] dark:bg-[#2E2514] border-2'
                          : isOpen
                            ? 'bg-[#FCF8EE] dark:bg-[#1C2733] border border-[#CBBBA0] dark:border-[#263240]'
                            : 'bg-[#EDE2CA]/70 dark:bg-[#0B1117]/75 atlas-crosshatch border border-dashed border-[#A69577] dark:border-[#39485A]'
                      }`}
                      style={isFocusedSlot ? { borderColor: row.player.color } : undefined}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CountryFlag
                            country={ac.city.country}
                            isoCode={ac.city.isoCode}
                            className="h-3.5 w-5 rounded-[2px] border border-[#1F2922]/25 dark:border-white/20 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                              {ac.city.name}
                            </div>
                            {!hotPotato && (
                              <div className="font-mono-tabular text-[11px] text-[#66614F] dark:text-[#8A96A3]">
                                {ac.isFreeAutoAward ? '$0 Free' : `$${ac.price}`}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {isOpen ? (
                            <motion.div
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.25 }}
                            >
                              <div className="font-mono-tabular text-sm font-bold text-[#1F2922] dark:text-[#EAE3D2] whitespace-nowrap">
                                <span>{formatPoints(ac.city.total)}</span>{' '}
                                {!hotPotato && (
                                  <span className={`text-[11px] font-semibold ${accentTextClass}`}>
                                    (${fairValue})
                                  </span>
                                )}
                              </div>
                              {!hotPotato && <div
                                className={`font-mono-tabular text-[10px] font-semibold ${
                                  gap > 0
                                    ? 'text-[#2E5A3E] dark:text-[#52A875]'
                                    : gap < 0
                                      ? 'text-[#A03D2A] dark:text-[#E5836B]'
                                      : 'text-[#66614F] dark:text-[#8A96A3]'
                                }`}
                              >
                                {gap >= 0 ? `+$${gap}` : `-$${Math.abs(gap)}`}
                              </div>}
                            </motion.div>
                          ) : isFocusedSlot ? (
                            <span
                              className="font-mono-tabular text-[10px] font-bold"
                              style={{ color: playerInk(row.player.color) }}
                            >
                              Next
                            </span>
                          ) : (
                            <span className="font-mono-tabular text-[11px] text-[#8F7F63] dark:text-[#6B7987]">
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

      {/* BOTTOM: Synchronized Spotlight Flag/Photo Card + Zoomable World Atlas Map with Route Trail */}
      {displayItem && (
        <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <motion.div
            key={`spot-shell-${displayItem.playerId}`}
            layout={false}
            className={`lg:col-span-6 rounded-2xl border-2 p-4 sm:p-5 flex flex-col justify-between shadow-[4px_5px_0_rgba(31,41,34,0.14)] dark:shadow-[4px_5px_0_rgba(0,0,0,0.48)] transition-colors duration-300 ${
              isBlockbuster ? 'atlas-blockbuster' : ''
            }`}
            style={{
              backgroundColor: `color-mix(in srgb, ${displayItem.playerColor} 14%, var(--atlas-plate))`,
              borderColor: isBlockbuster ? '#D9A744' : displayItem.playerColor,
            }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`spot-card-${displayItem.cityId}`}
                initial={{ opacity: 0, y: 10, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <LocationPostcard
                  name={displayItem.cityName}
                  country={displayItem.country}
                  region={displayItem.region}
                  isoCode={displayItem.isoCode}
                  kind={isCountries ? 'country' : 'city'}
                  aspectClass="aspect-[16/9]"
                  showCaption={false}
                  overlayTitle
                  overlayEyebrow={
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[#FAF4E6]">
                      <span
                        className="h-2.5 w-2.5 rounded-sm border border-[#FAF4E6]"
                        style={{ backgroundColor: displayItem.playerColor }}
                      />
                      <span>{displayItem.playerName}</span>
                    </span>
                  }
                />
              </motion.div>
            </AnimatePresence>

            {/* Score & Fair Bid Reveal Strip (locked to displayItem) */}
            <div className="mt-4 rounded-xl border border-[#1F2922]/15 dark:border-[#2E3B4A] bg-[#FCF8EE] dark:bg-[#1C2733] px-5 py-4 flex flex-wrap items-center justify-between gap-4 min-h-[82px]">
              {isShowingScore ? (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono-tabular text-4xl sm:text-5xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      {formatPoints(animatedScore)}
                    </span>
                    {!hotPotato && <motion.span
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: showVerdict ? 1 : 0, x: showVerdict ? 0 : -6 }}
                      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                      className={`font-mono-tabular text-xl font-bold ${accentTextClass}`}
                    >
                      (${displayItem.fairValue})
                    </motion.span>}
                    {showVerdict && displayItem.total >= 380 && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="text-xs font-bold text-[#B8821D] dark:text-[#E5B85B]"
                      >
                        Standout
                      </motion.span>
                    )}
                  </div>

                  {!hotPotato && <div className="text-right">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      Paid {displayItem.isFree ? '$0' : `$${displayItem.price}`}
                    </div>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{
                        opacity: showVerdict ? 1 : 0,
                        scale: showVerdict ? 1 : 0.85,
                      }}
                      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                      className={`font-mono-tabular text-xs font-bold ${
                        displayItem.valueGap > 0
                          ? 'text-[#2E5A3E] dark:text-[#52A875]'
                          : displayItem.valueGap < 0
                            ? 'text-[#A03D2A] dark:text-[#E5836B]'
                            : 'text-[#66614F] dark:text-[#8A96A3]'
                      }`}
                    >
                      {displayItem.valueGap >= 0
                        ? `+$${displayItem.valueGap} steal`
                        : `-$${Math.abs(displayItem.valueGap)} overpay`}
                    </motion.div>
                  </div>}

                  <motion.p
                    initial={{ opacity: 0 }}
                    animate={{ opacity: showVerdict ? 1 : 0 }}
                    transition={{ duration: 0.26 }}
                    className="basis-full text-sm text-[#434B3E] dark:text-[#B8B09E]"
                  >
                    {scoreInsight(displayItem.city, commission)}
                  </motion.p>
                </>
              ) : (
                <>
                  <span className="font-display-soft text-lg font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                    Ready to unseal
                  </span>
                  {!hotPotato && (
                    <div className="font-mono-tabular text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      Paid {displayItem.isFree ? '$0' : `$${displayItem.price}`}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>

          <div className="lg:col-span-6 atlas-plate rounded-2xl p-4 sm:p-5 flex flex-col">
            <WorldAtlasMap
              highlightIsoCode={displayItem.isoCode}
              highlightCountryName={displayItem.country}
              highlightLabel={displayItem.cityName}
              players={players}
              routePoints={activeRoutePoints}
              routeColor={displayItem.playerColor}
              className="aspect-[960/500] flex-1"
            />
          </div>
        </div>
      )}
    </div>
  );
}
