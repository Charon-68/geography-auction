import { Fragment, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, Cloud, RotateCcw, Settings2, Share2, ShieldCheck, Shuffle, Trophy } from 'lucide-react';
import type { AuctionGameState, CityValuation } from '../types/game';
import type { SignedMatchReceipt } from '../types/multiplayer';
import type { CloudSyncStatus } from '../services/cloudSync';
import { factorsOf } from '../types/game';
import { computeGameAnalytics, formatPoints, toPoints } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { audio } from '../utils/sound';
import { buildReceiptText, shareText } from '../utils/share';
import { commissionOf, isRankedMatch, matchTag } from '../engine/commissions';
import { CommissionNote } from './Commission';
import { useClub, useReward } from '../utils/clubStore';
import { RewardCard } from './football/club/parts';
import { CupView } from './football/CupView';
import { TeamSheets } from './football/TeamSheets';
import { WORDS } from '../utils/words';
import { clearMatchHistory, loadMatchHistory, type SavedMatchRecord } from '../utils/history';

interface ResultsViewProps {
  state: AuctionGameState;
  onPlayAgain: () => void;
  onRematchShuffled: () => void;
  onEditSetup: () => void;
  onlineMode?: boolean;
  isHost?: boolean;
  matchReceipt?: SignedMatchReceipt | null;
  cloudSyncStatus?: CloudSyncStatus | null;
  onOpenCloud?: () => void;
  /** Squadle: the auction the club was paid for, and the seat it was played from. */
  clubKey?: string;
  clubSeat?: string | null;
}

type ExplorerTab = 'cities' | 'factors' | 'unsold';
type CitySortKey = 'total' | 'price' | 'valueGap' | 'lotNumber';

function useIsDark(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => {
      setIsDark(el.classList.contains('dark'));
    });
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return isDark;
}

export function ResultsView({
  state,
  onPlayAgain,
  onRematchShuffled,
  onEditSetup,
  onlineMode = false,
  isHost = true,
  matchReceipt = null,
  cloudSyncStatus = null,
  onOpenCloud,
  clubKey = '',
  clubSeat = null,
}: ResultsViewProps) {
  const clubReward = useReward(clubKey);
  const club = useClub();
  const isDark = useIsDark();
  const words = WORDS[state.mode];
  const isCountries = state.mode === 'countries';
  const isFootball = state.mode === 'footballers';
  const primaryVariant = words.accent;
  const accentTextClass = isCountries
    ? 'text-[#1E4D6B] dark:text-[#7AB8DC]'
    : 'text-[#A03D2A] dark:text-[#E5836B]';
  const unitSingular = words.One;
  const FACTORS = factorsOf(state.mode);

  const chartTheme = useMemo(
    () => ({
      grid: isDark ? 'rgba(234,227,210,0.1)' : 'rgba(31,41,34,0.12)',
      radarGrid: isDark ? 'rgba(234,227,210,0.18)' : 'rgba(31,41,34,0.18)',
      tick: isDark ? '#B8B09E' : '#434B3E',
      tickMuted: isDark ? '#8A96A3' : '#66614F',
      axis: isDark ? '#39485A' : '#8F7F63',
      stroke: isDark ? '#EAE3D2' : '#1F2922',
      cursor: isDark ? 'rgba(234,227,210,0.06)' : 'rgba(31,41,34,0.06)',
      cursorDash: isDark ? 'rgba(234,227,210,0.3)' : 'rgba(31,41,34,0.35)',
      tooltipBg: isDark ? '#161F29' : '#FAF4E6',
      tooltipBorder: isDark ? '#3B4C5E' : '#1F2922',
      tooltipText: isDark ? '#EAE3D2' : '#1F2922',
      refLine: isDark ? '#E5836B' : '#B84A35',
    }),
    [isDark]
  );

  const maxPossibleScore = state.citiesPerPlayer * 500;
  const maxFactorScore = state.citiesPerPlayer * 50;

  const analytics = useMemo(
    () => computeGameAnalytics(state.players, state.citiesPerPlayer, state.startingBudget),
    [state.players, state.citiesPerPlayer, state.startingBudget]
  );

  const [activeTab, setActiveTab] = useState<ExplorerTab>('cities');
  const [playerFilter, setPlayerFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<CitySortKey>('total');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [expandedCityId, setExpandedCityId] = useState<string | null>(null);
  const [historyRecords, setHistoryRecords] = useState<SavedMatchRecord[]>(() => loadMatchHistory());
  const [radarPlayerIds, setRadarPlayerIds] = useState<string[]>(() =>
    analytics.standings.slice(0, Math.min(3, analytics.standings.length)).map((s) => s.player.id)
  );

  const [shareLabel, setShareLabel] = useState('Share result');
  const handleShare = async () => {
    const outcome = await shareText(buildReceiptText(analytics, state, window.location.origin));
    if (outcome === 'shared') return;
    setShareLabel(outcome === 'copied' ? 'Copied' : 'Could not share');
    window.setTimeout(() => setShareLabel('Share result'), 1800);
  };

  // No place has a price in Hot Potato, so its own two awards replace prices and bargains.
  const { hotPotato } = state;
  const isRanked = isRankedMatch(state);
  const counting = useMemo(() => commissionOf(state.commission, state.taste, state.mode).factors, [state.commission, state.taste, state.mode]);
  const [weakest] = [...analytics.allValuations].sort((a, b) => a.city.total - b.city.total);
  const [mostPushed] = [...analytics.allValuations].sort((a, b) => b.bidCount - a.bidCount);

  const champion = analytics.standings[0];
  const isTie =
    analytics.standings.length > 1 &&
    analytics.standings[0].totalScore === analytics.standings[1].totalScore;

  const toggleRadarPlayer = (id: string) => {
    audio.playClick();
    setRadarPlayerIds((prev) => {
      if (prev.includes(id)) {
        return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const teamBarData = useMemo(
    () =>
      analytics.standings.map((s) => ({
        name: s.player.name,
        score: toPoints(s.totalScore),
        spent: s.totalSpent,
        avg: toPoints(s.averageScore),
        color: s.player.color,
      })),
    [analytics.standings]
  );

  const radarData = useMemo(() => {
    return counting.map((f) => {
      const point: Record<string, string | number> = { factor: f.shortLabel };
      analytics.standings.forEach((s) => {
        point[s.player.id] = toPoints(s.factorAverages[f.index]);
      });
      return point;
    });
  }, [analytics.standings, counting]);

  const scatterData = useMemo(
    () =>
      analytics.allValuations.map((v) => ({
        name: v.city.name,
        country: v.city.country,
        ownerName: v.ownerName,
        ownerColor: v.ownerColor,
        price: v.price,
        score: toPoints(v.city.total),
        fairValue: v.fairValue,
        valueGap: v.valueGap,
        isFree: v.isFreeAutoAward,
      })),
    [analytics.allValuations]
  );

  const filteredCities = useMemo(() => {
    let list = [...analytics.allValuations];
    if (playerFilter !== 'all') {
      list = list.filter((c) => c.ownerId === playerFilter);
    }
    list.sort((a, b) => {
      let valA = 0;
      let valB = 0;
      if (sortKey === 'total') {
        valA = a.city.total;
        valB = b.city.total;
      } else if (sortKey === 'price') {
        valA = a.price;
        valB = b.price;
      } else if (sortKey === 'valueGap') {
        valA = a.valueGap;
        valB = b.valueGap;
      } else {
        valA = a.lotNumber;
        valB = b.lotNumber;
      }
      return sortDir === 'desc' ? valB - valA : valA - valB;
    });
    return list;
  }, [analytics.allValuations, playerFilter, sortKey, sortDir]);

  const handleSort = (key: CitySortKey) => {
    audio.playClick();
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10 lg:py-12">
      {/* Champion Header */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between pb-8 atlas-rule-b">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className={`flex items-center gap-2 text-xs font-bold ${accentTextClass}`}>
            <Trophy className="h-4 w-4" />
            <span>
              {isTie ? 'Photo finish · Tie-break winner' : isFootball ? 'Squadle Champion' : `${unitSingular} Atlas Champion`}
            </span>
          </div>
          <h1
            className="font-display-soft mt-2 font-bold text-[#1F2922] dark:text-[#EAE3D2] leading-[1.03]"
            style={{ fontSize: 'clamp(2.65rem, 5vw, 4.25rem)' }}
          >
            {champion?.player.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#434B3E] dark:text-[#B8B09E]">
            <span className="font-mono-tabular">
              <strong className="text-xl text-[#1F2922] dark:text-[#EAE3D2]">
                {champion && formatPoints(champion.totalScore)}
              </strong>{' '}
              / {formatPoints(maxPossibleScore)} pts
            </span>
            <span aria-hidden="true" className="text-[#A69577] dark:text-[#566473]">·</span>
            <span className="font-mono-tabular">
              Avg {champion && formatPoints(champion.averageScore)} / {unitSingular.toLowerCase()}
            </span>
            <span aria-hidden="true" className="text-[#A69577] dark:text-[#566473]">·</span>
            <span className="font-mono-tabular">${champion?.totalSpent} spent</span>
            <span aria-hidden="true" className="text-[#A69577] dark:text-[#566473]">·</span>
            <span className="font-mono-tabular text-[#66614F] dark:text-[#8A96A3]">
              ${champion?.unspent} left
            </span>
          </div>
          <CommissionNote id={state.commission} taste={state.taste} className="mt-4 inline-block" />
          {(matchReceipt?.sig || cloudSyncStatus || onOpenCloud) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              {onlineMode && cloudSyncStatus === 'synced' && matchReceipt?.sig && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#2E5A3E] dark:text-[#52A875]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{isRanked ? 'Verified on leaderboard' : 'Verified and saved to your history'}</span>
                </span>
              )}
              {onlineMode && cloudSyncStatus !== 'synced' && matchReceipt?.sig && (
                <span className="text-[#66614F] dark:text-[#8A96A3]">
                  Signed receipt issued · sign in before match end to {isRanked ? 'rank' : 'save it'}
                </span>
              )}
              {!onlineMode && cloudSyncStatus === 'synced' && (
                <span className="inline-flex items-center gap-1.5 text-[#1E4D6B] dark:text-[#7AB8DC] font-medium">
                  <Cloud className="h-3.5 w-3.5" />
                  <span>Saved to local archive</span>
                </span>
              )}
              {cloudSyncStatus === 'quota' && (
                <span className="text-[#8B5A2B] dark:text-[#E5B85B] font-medium">
                  Free daily cloud limit reached · saved locally
                </span>
              )}
              {cloudSyncStatus === 'offline' && (
                <span className="text-[#66614F] dark:text-[#8A96A3]">
                  Offline · saved locally
                </span>
              )}
              {onOpenCloud && (
                <button
                  type="button"
                  onClick={onOpenCloud}
                  className="font-semibold text-[#1E4D6B] dark:text-[#7AB8DC] hover:underline underline-offset-4"
                >
                  View Leaderboard
                </button>
              )}
            </div>
          )}
          <AtlasButton variant="paper" size="sm" onClick={() => void handleShare()} className="mt-4">
            <Share2 className="h-3.5 w-3.5" />
            <span aria-live="polite">{shareLabel}</span>
          </AtlasButton>
        </motion.div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!onlineMode || isHost ? (
            <>
              <AtlasButton variant="paper" size="md" onClick={onEditSetup}>
                <Settings2 className="h-4 w-4" />
                <span>{onlineMode ? 'Back to Lobby' : 'Edit Setup'}</span>
              </AtlasButton>
              <AtlasButton variant="mustard" size="md" onClick={onRematchShuffled}>
                <Shuffle className="h-4 w-4" />
                <span>Shuffle Rematch</span>
              </AtlasButton>
              <AtlasButton variant={primaryVariant} size="md" onClick={onPlayAgain} aria-keyshortcuts="N">
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </AtlasButton>
            </>
          ) : (
            <span className="text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">Waiting for host…</span>
          )}
        </div>
      </div>

      {/* Completed Territory Ownership World Atlas */}
      {isFootball && <RewardCard reward={clubReward} signed={state.players.find((p) => p.id === clubSeat)?.cities.map((c) => c.city.id) ?? []} className="mt-8" />}
      {isFootball ? <TeamSheets turf={club.look.turf} standings={analytics.standings} size={state.citiesPerPlayer} /> : <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
            The final map
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#434B3E] dark:text-[#B8B09E]">
            {analytics.standings.map((s) => (
              <span key={s.player.id} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25"
                  style={{ backgroundColor: s.player.color }}
                />
                <span className="font-medium">{s.player.name}</span>
              </span>
            ))}
          </div>
        </div>
        <WorldAtlasMap
          players={state.players}
          showScores
          highlightIsoCode={analytics.mvpCity?.city.isoCode}
          highlightCountryName={analytics.mvpCity?.city.country}
          highlightLabel={analytics.mvpCity ? `MVP: ${analytics.mvpCity.city.name}` : undefined}
          className="aspect-[960/440] shadow-[4px_5px_0_rgba(31,41,34,0.12)] dark:shadow-[4px_5px_0_rgba(0,0,0,0.48)]"
        />
      </section>}

      {/* Standings Ledger Table */}
      <div className="mt-8 atlas-plate rounded-xl overflow-x-auto" tabIndex={0} role="region" aria-label="Final standings">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="atlas-rule-b bg-[#EFE5CE]/60 dark:bg-[#0B1117]/65 text-xs font-semibold text-[#434B3E] dark:text-[#B8B09E]">
            <tr>
              <th className="px-5 py-3.5">Rank</th>
              <th className="px-5 py-3.5">Player</th>
              <th className="px-5 py-3.5 text-right">Total Score</th>
              <th className="px-5 py-3.5 text-right">Avg / Pick</th>
              <th className="px-5 py-3.5 text-right">Spent</th>
              <th className="px-5 py-3.5 text-right">Unspent</th>
              {!hotPotato && <th className="px-5 py-3.5 text-right">Pts / $100</th>}
              <th className="px-5 py-3.5">Strongest {unitSingular}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBBBA0]/60 dark:divide-[#263240]">
            {analytics.standings.map((s) => (
              <tr key={s.player.id} className="hover:bg-[#EFE5CE]/40 dark:hover:bg-[#1C2733]/75 transition-colors">
                <td className="px-5 py-3.5 font-mono-tabular font-semibold text-[#66614F] dark:text-[#8A96A3]">
                  #{s.rank}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
                      style={{ backgroundColor: s.player.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{s.player.name}</span>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {formatPoints(s.totalScore)}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E] dark:text-[#B8B09E]">
                  {formatPoints(s.averageScore)}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E] dark:text-[#B8B09E]">
                  ${s.totalSpent}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#66614F] dark:text-[#8A96A3]">
                  ${s.unspent}
                </td>
                {!hotPotato && (
                  <td className="px-5 py-3.5 text-right font-mono-tabular font-semibold text-[#2E5A3E] dark:text-[#52A875]">
                    {formatPoints(s.efficiency)}
                  </td>
                )}
                <td className="px-5 py-3.5 text-xs text-[#434B3E] dark:text-[#B8B09E]">
                  {s.bestCity ? (
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag
                        country={s.bestCity.city.country}
                        isoCode={s.bestCity.city.isoCode}
                        className="h-3 w-4"
                      />
                      <span className="font-medium text-[#1F2922] dark:text-[#EAE3D2]">
                        {s.bestCity.city.name} ({formatPoints(s.bestCity.city.total)})
                      </span>
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isFootball && <CupView players={state.players} size={state.citiesPerPlayer} />}

      {/* Awards Row (Asymmetric Feature: MVP with Real Postcard Photo + 3 Award Plates) */}
      <section className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {analytics.mvpCity && (
          <div className="lg:col-span-5 atlas-plate rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <LocationPostcard
                name={analytics.mvpCity.city.name}
                country={analytics.mvpCity.city.country}
                region={analytics.mvpCity.city.region}
                isoCode={analytics.mvpCity.city.isoCode}
                kind={words.kind}
                aspectClass="aspect-[16/9]"
                showCaption={false}
                overlayTitle
                overlayEyebrow={
                  <span className="text-xs font-bold text-[#E2B857]">
                    MVP {unitSingular}
                  </span>
                }
              />
            </div>
            <div className="mt-4 pt-3 atlas-rule-t flex items-center justify-between gap-4">
              <div className="text-sm font-medium text-[#434B3E] dark:text-[#B8B09E]">
                {analytics.mvpCity.ownerName}
                {!hotPotato && ` · ${analytics.mvpCity.isFreeAutoAward ? '$0 Free' : `$${analytics.mvpCity.price}`}`}
              </div>
              <div className="font-mono-tabular text-right">
                <span className="text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {formatPoints(analytics.mvpCity.city.total)}
                </span>{' '}
                {!hotPotato && (
                  <span className={`text-sm font-semibold ${accentTextClass}`}>
                    (${analytics.mvpCity.fairValue})
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {hotPotato && weakest && mostPushed && (
          <div className="lg:col-span-7 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <AwardPlate
              label="Hottest Potato"
              tone="terracotta"
              valuation={weakest}
              metric={`${formatPoints(weakest.city.total)} / 100`}
              subtext={`${weakest.ownerName} got the lowest score of all`}
            />
            <AwardPlate
              label="Most Pushed"
              tone="ocean"
              valuation={mostPushed}
              metric={`${mostPushed.bidCount} ${mostPushed.bidCount === 1 ? 'push' : 'pushes'}`}
              subtext={`Ended with ${mostPushed.ownerName}`}
            />
          </div>
        )}
        {!hotPotato && <div className="lg:col-span-7 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <AwardPlate
            label="Best Bargain"
            tone="forest"
            valuation={analytics.bestBargain}
            metric={
              analytics.bestBargain ? `+$${analytics.bestBargain.valueGap} surplus` : '—'
            }
            subtext={
              analytics.bestBargain
                ? `${analytics.bestBargain.ownerName} · Paid $${analytics.bestBargain.price} vs ($${analytics.bestBargain.fairValue})`
                : 'No paid lots'
            }
          />
          <AwardPlate
            label="Worst Purchase"
            tone="terracotta"
            valuation={analytics.worstPurchase}
            metric={
              analytics.worstPurchase
                ? `${analytics.worstPurchase.valueGap >= 0 ? '+' : '-'}$${Math.abs(
                    analytics.worstPurchase.valueGap
                  )} value`
                : '—'
            }
            subtext={
              analytics.worstPurchase
                ? `${analytics.worstPurchase.ownerName} · Paid $${analytics.worstPurchase.price} vs ($${analytics.worstPurchase.fairValue})`
                : 'No paid lots'
            }
          />
          <AwardPlate
            label="Highest Hammer"
            tone="ocean"
            valuation={analytics.mostExpensive}
            metric={analytics.mostExpensive ? `$${analytics.mostExpensive.price}` : '—'}
            subtext={
              analytics.mostExpensive
                ? `${analytics.mostExpensive.ownerName} · ${formatPoints(analytics.mostExpensive.city.total)} ($${analytics.mostExpensive.fairValue})`
                : ''
            }
          />
        </div>}
      </section>

      {/* Natural Earth Styled Charts */}
      <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="atlas-plate rounded-xl p-6 lg:col-span-5">
          <div className="mb-4">
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{isFootball ? 'Squad Scores' : 'Portfolio Scores'}</h2>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamBarData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: chartTheme.tick, fontSize: 12 }}
                  axisLine={{ stroke: chartTheme.axis }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, toPoints(maxPossibleScore)]}
                  tick={{ fill: chartTheme.tickMuted, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: chartTheme.cursor }}
                  contentStyle={{
                    backgroundColor: chartTheme.tooltipBg,
                    border: `1.5px solid ${chartTheme.tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: chartTheme.tooltipText,
                  }}
                  formatter={(val) => [`${Number(val).toLocaleString()} pts`, 'Total Score']}
                />
                <Bar dataKey="score" radius={[4, 4, 0, 0]} maxBarSize={54} stroke={chartTheme.stroke} strokeWidth={1}>
                  {teamBarData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="atlas-plate rounded-xl p-6 lg:col-span-7">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{counting.length}-Factor Profile</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analytics.standings.map((s) => {
                const active = radarPlayerIds.includes(s.player.id);
                return (
                  <button
                    key={s.player.id}
                    type="button"
                    onClick={() => toggleRadarPlayer(s.player.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#1F2922] dark:border-[#D9A744] bg-[#E8DCC2] dark:bg-[#1C2733] text-[#1F2922] dark:text-[#EAE3D2]'
                        : 'border-[#CBBBA0] dark:border-[#263240] text-[#66614F] dark:text-[#8A96A3] hover:text-[#1F2922] dark:hover:text-[#EAE3D2]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40 dark:border-white/25"
                      style={{ backgroundColor: active ? s.player.color : isDark ? '#324152' : '#CBBBA0' }}
                      aria-hidden="true"
                    />
                    <span>{s.player.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="74%">
                <PolarGrid stroke={chartTheme.radarGrid} />
                <PolarAngleAxis dataKey="factor" tick={{ fill: chartTheme.tick, fontSize: 11 }} />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 10]}
                  tick={{ fill: chartTheme.tickMuted, fontSize: 10 }}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chartTheme.tooltipBg,
                    border: `1.5px solid ${chartTheme.tooltipBorder}`,
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: chartTheme.tooltipText,
                  }}
                />
                {analytics.standings
                  .filter((s) => radarPlayerIds.includes(s.player.id))
                  .map((s) => (
                    <Radar
                      key={s.player.id}
                      name={s.player.name}
                      dataKey={s.player.id}
                      stroke={s.player.color}
                      fill={s.player.color}
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Scatter Plot */}
      {!hotPotato && <div className="mt-6 atlas-plate rounded-xl p-6">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
              Price vs. Score
            </h2>
          </div>
          <div className="text-xs font-mono-tabular font-semibold text-[#434B3E] dark:text-[#B8B09E]">
            Avg {formatPoints(analytics.poolAvgScore)} · Total ${analytics.totalMoneySpent.toLocaleString()}
          </div>
        </div>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 20, left: -4, bottom: 16 }}>
              <CartesianGrid stroke={chartTheme.grid} />
              <XAxis
                type="number"
                dataKey="price"
                name="Price"
                unit="$"
                tick={{ fill: chartTheme.tick, fontSize: 11 }}
                axisLine={{ stroke: chartTheme.axis }}
                tickLine={false}
              />
              <YAxis
                type="number"
                dataKey="score"
                name="Score"
                domain={[
                  Math.max(20, Math.floor(toPoints(analytics.poolMinScore) / 5) * 5 - 5),
                  Math.min(100, Math.ceil(toPoints(analytics.poolMaxScore) / 5) * 5 + 5),
                ]}
                tick={{ fill: chartTheme.tick, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <ZAxis range={[105, 105]} />
              <ReferenceLine
                y={toPoints(analytics.poolAvgScore)}
                stroke={chartTheme.refLine}
                strokeDasharray="4 4"
                strokeOpacity={0.7}
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: chartTheme.cursorDash }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as {
                    name: string;
                    country: string;
                    ownerName: string;
                    price: number;
                    score: number;
                    fairValue: number;
                    isFree: boolean;
                  };
                  return (
                    <div className="rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#3B4C5E] bg-[#FAF4E6] dark:bg-[#161F29] p-3 text-xs shadow-[2px_3px_0_rgba(31,41,34,0.2)] dark:shadow-[2px_3px_0_rgba(0,0,0,0.5)]">
                      <div className="font-display text-sm font-bold text-[#1F2922] dark:text-[#EAE3D2]">{d.name}</div>
                      <div className="text-[#66614F] dark:text-[#8A96A3]">
                        {isCountries ? d.ownerName : `${d.country} · ${d.ownerName}`}
                      </div>
                      <div className="mt-2 space-y-1 font-mono-tabular">
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F] dark:text-[#8A96A3]">Score:</span>
                          <span className="font-bold text-[#1F2922] dark:text-[#EAE3D2]">{d.score} / 100</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F] dark:text-[#8A96A3]">Paid:</span>
                          <span className="text-[#1F2922] dark:text-[#EAE3D2]">{d.isFree ? '$0 Free' : `$${d.price}`}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F] dark:text-[#8A96A3]">Expected Bid:</span>
                          <span className={`font-bold ${accentTextClass}`}>
                            (${d.fairValue})
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Scatter data={scatterData}>
                {scatterData.map((entry, idx) => (
                  <Cell
                    key={idx}
                    fill={entry.ownerColor}
                    stroke={chartTheme.stroke}
                    strokeWidth={1}
                    fillOpacity={0.92}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>}

      {/* Detailed Tabbed Explorer */}
      <section className="mt-10">
        <div className="flex flex-col gap-4 pb-4 atlas-rule-b sm:flex-row sm:items-center sm:justify-between">
          <AtlasSegmented<ExplorerTab>
            value={activeTab}
            onChange={setActiveTab}
            accent={isCountries ? 'ocean' : 'forest'}
            options={[
              { value: 'cities', label: isFootball ? 'Footballers' : `${unitSingular}-Wise` },
              { value: 'factors', label: 'Factor Matrix' },
              { value: 'unsold', label: 'Passed', count: `${state.unsoldHistory.length}` },
            ]}
            className="max-w-full overflow-x-auto"
          />

          {activeTab === 'cities' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlayerFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  playerFilter === 'all'
                    ? 'bg-[#1F2922] dark:bg-[#D9A744] text-[#FAF4E6] dark:text-[#161F29]'
                    : 'text-[#434B3E] dark:text-[#B8B09E] hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]'
                }`}
              >
                All
              </button>
              {analytics.standings.map((s) => (
                <button
                  key={s.player.id}
                  type="button"
                  onClick={() => setPlayerFilter(s.player.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    playerFilter === s.player.id
                      ? 'bg-[#1F2922] dark:bg-[#D9A744] text-[#FAF4E6] dark:text-[#161F29]'
                      : 'text-[#434B3E] dark:text-[#B8B09E] hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]'
                  }`}
                >
                  {s.player.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {activeTab === 'cities' && (
          <div className="relative mt-4 atlas-plate rounded-xl overflow-x-auto" tabIndex={0} role="region" aria-label="All lots">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="atlas-rule-b bg-[#EFE5CE]/60 dark:bg-[#0B1117]/65 text-xs font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                <tr>
                  <th className="px-5 py-3.5">{unitSingular}</th>
                  <th className="px-5 py-3.5">Owner</th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Lot" active={sortKey === 'lotNumber'} dir={sortDir} onClick={() => handleSort('lotNumber')} />
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label={hotPotato ? 'Score' : 'Score (Est.)'} active={sortKey === 'total'} dir={sortDir} onClick={() => handleSort('total')} />
                  </th>
                  {!hotPotato && <><th className="px-5 py-3.5 text-right">
                    <SortHeader label="Paid" active={sortKey === 'price'} dir={sortDir} onClick={() => handleSort('price')} />
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Value Gap" active={sortKey === 'valueGap'} dir={sortDir} onClick={() => handleSort('valueGap')} />
                  </th></>}
                  <th className="w-10 px-3 py-3.5"><span className="sr-only">Details</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBBBA0]/60 dark:divide-[#263240]">
                {filteredCities.map((item) => {
                  const isOpen = expandedCityId === item.city.id;
                  return (
                    <Fragment key={item.city.id}>
                      <tr
                        onClick={() => {
                          audio.playClick();
                          setExpandedCityId(isOpen ? null : item.city.id);
                        }}
                        className="cursor-pointer hover:bg-[#EFE5CE]/40 dark:hover:bg-[#1C2733]/75 transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CountryFlag
                              country={item.city.country}
                              isoCode={item.city.isoCode}
                              className="h-4 w-6 shrink-0"
                            />
                            <div>
                              <div className="font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{item.city.name}</div>
                              <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                                {isCountries ? item.city.region : `${item.city.country} · ${item.city.region}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 text-xs font-medium text-[#434B3E] dark:text-[#B8B09E]">
                            <span
                              className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40 dark:border-white/25 shrink-0"
                              style={{ backgroundColor: item.ownerColor }}
                              aria-hidden="true"
                            />
                            <span>{item.ownerName}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">
                          #{item.lotNumber}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                          <span className="font-bold text-[#1F2922] dark:text-[#EAE3D2]">{formatPoints(item.city.total)}</span>
                          {!hotPotato && (
                            <span className={`ml-1.5 text-xs font-semibold ${accentTextClass}`}>
                              (${item.fairValue})
                            </span>
                          )}
                        </td>
                        {!hotPotato && <><td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E] dark:text-[#B8B09E]">
                          {item.isFreeAutoAward ? '$0 Free' : `$${item.price}`}
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-mono-tabular font-semibold ${
                            item.valueGap > 0
                              ? 'text-[#2E5A3E] dark:text-[#52A875]'
                              : item.valueGap < 0
                                ? 'text-[#A03D2A] dark:text-[#E5836B]'
                                : 'text-[#66614F] dark:text-[#8A96A3]'
                          }`}
                        >
                          {item.valueGap >= 0 ? `+$${item.valueGap}` : `-$${Math.abs(item.valueGap)}`}
                        </td></>}
                        <td className="px-3 py-3.5 text-[#66614F] dark:text-[#8A96A3]">
                          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#EFE5CE]/45 dark:bg-[#0B1117]/60">
                          <td colSpan={7} className="px-5 py-5">
                            <div className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
                              {FACTORS.map((f) => {
                                const val = item.city.scores[f.index];
                                return (
                                  <div key={f.key} className={counting.includes(f) ? '' : 'opacity-60'}>
                                    <div className="flex items-center justify-between text-xs mb-1">
                                      <span className="text-[#434B3E] dark:text-[#B8B09E] truncate pr-2">{f.shortLabel}</span>
                                      <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">{formatPoints(val)}</span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#D7C9AC] dark:bg-[#222F3D]">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${(val / 50) * 100}%`,
                                          backgroundColor: item.ownerColor,
                                        }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'factors' && (
          <div className="mt-4 atlas-plate rounded-xl overflow-x-auto" tabIndex={0} role="region" aria-label="Factor breakdown">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="atlas-rule-b bg-[#EFE5CE]/60 dark:bg-[#0B1117]/65 text-xs font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                <tr>
                  <th className="px-5 py-3.5">Factor (max {formatPoints(maxFactorScore)} / team)</th>
                  {analytics.standings.map((s) => (
                    <th key={s.player.id} className="px-5 py-3.5 text-right">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40 dark:border-white/25"
                          style={{ backgroundColor: s.player.color }}
                          aria-hidden="true"
                        />
                        <span>{s.player.name}</span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBBBA0]/60 dark:divide-[#263240]">
                {FACTORS.map((f) => {
                  const leaderVal = analytics.factorLeaders[f.index]?.value ?? -1;
                  return (
                    <tr
                      key={f.key}
                      className={`hover:bg-[#EFE5CE]/35 dark:hover:bg-[#1C2733]/75 transition-colors ${counting.includes(f) ? '' : 'opacity-60'}`}
                    >
                      <td className="px-5 py-3.5 font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                        {f.label}
                        {!counting.includes(f) && (
                          <span className="ml-2 text-xs font-normal">not counted</span>
                        )}
                      </td>
                      {analytics.standings.map((s) => {
                        const val = s.factorSums[f.index];
                        const avg = s.factorAverages[f.index];
                        const isLeader = val === leaderVal;
                        return (
                          <td key={s.player.id} className="px-5 py-3.5 text-right font-mono-tabular">
                            <span className={isLeader ? `font-bold ${accentTextClass}` : 'text-[#434B3E] dark:text-[#B8B09E]'}>
                              {formatPoints(val)}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[#66614F] dark:text-[#8A96A3]">({formatPoints(avg)})</span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'unsold' && (
          <div className="mt-4 atlas-plate rounded-xl p-6">
            {state.unsoldHistory.length === 0 ? (
              <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">
                Every lot found a buyer — zero {words.many} went unsold.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {state.unsoldHistory.map((item) => (
                  <div
                    key={`${item.city.id}-${item.lotNumber}`}
                    className="flex items-center justify-between rounded-lg border border-[#CBBBA0] dark:border-[#263240] bg-[#FCF8EE] dark:bg-[#1C2733] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag
                        country={item.city.country}
                        isoCode={item.city.isoCode}
                        className="h-4 w-6 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                          {item.city.name}
                        </div>
                        <div className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                          {isCountries ? item.city.region : item.city.country} · Lot #{item.lotNumber}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <div className={`text-base font-bold ${accentTextClass}`}>
                        {formatPoints(item.city.total)}
                      </div>
                      <div className="text-[11px] text-[#66614F] dark:text-[#8A96A3]">/ 100</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Past Champions Game-Night Ledger */}
      {historyRecords.length > 0 && (
        <section className="mt-10 pt-6 atlas-rule-t">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
              Past Champions
            </h2>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                clearMatchHistory();
                setHistoryRecords([]);
              }}
              className="text-xs font-medium text-[#66614F] dark:text-[#8A96A3] hover:text-[#A03D2A] dark:hover:text-[#E5836B] transition-colors"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {historyRecords.slice(0, 8).map((rec) => (
              <div
                key={rec.id}
                className="atlas-plate-soft rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#1F2922] dark:text-[#EAE3D2] truncate">
                    {rec.championName}
                  </div>
                  <div className="text-[#66614F] dark:text-[#8A96A3] truncate">
                    {rec.playedAt} · {WORDS[rec.mode]?.Many ?? 'Cities'}{matchTag(rec)} · {rec.playerCount}p
                  </div>
                </div>
                <div className="text-right font-mono-tabular shrink-0">
                  <div className="font-bold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                    {formatPoints(rec.championScore)}
                  </div>
                  <div className="text-[10px] text-[#66614F] dark:text-[#8A96A3] truncate max-w-[90px]">
                    {rec.mvpName}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function AwardPlate({
  label,
  metric,
  subtext,
  valuation,
  tone,
}: {
  label: string;
  metric: string;
  subtext: string;
  valuation: CityValuation | null;
  tone: 'forest' | 'terracotta' | 'ocean';
}) {
  const toneColor =
    tone === 'forest'
      ? 'text-[#2E5A3E] dark:text-[#52A875]'
      : tone === 'terracotta'
        ? 'text-[#A03D2A] dark:text-[#E5836B]'
        : 'text-[#1E4D6B] dark:text-[#7AB8DC]';

  return (
    <div className="atlas-plate-soft rounded-xl p-5 flex flex-col justify-between">
      <div>
        <div className={`text-xs font-bold ${toneColor}`}>{label}</div>
        <div className="mt-3 flex items-center gap-2.5">
          {valuation && (
            <CountryFlag
              country={valuation.city.country}
              isoCode={valuation.city.isoCode}
              className="h-4 w-6 shrink-0"
            />
          )}
          <div className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2] truncate">
            {valuation ? valuation.city.name : '—'}
          </div>
        </div>
        <div className="mt-1 text-xs text-[#66614F] dark:text-[#8A96A3]">
          {valuation ? valuation.city.country : ''}
        </div>
      </div>
      <div className="mt-6 pt-3 atlas-rule-t">
        <div className={`font-mono-tabular text-lg font-bold ${toneColor}`}>{metric}</div>
        <div className="mt-0.5 text-xs text-[#434B3E] dark:text-[#B8B09E]">{subtext}</div>
      </div>
    </div>
  );
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 hover:text-[#1F2922] dark:hover:text-[#EAE3D2] transition-colors ${
        active ? 'text-[#A03D2A] dark:text-[#E5836B]' : ''
      }`}
    >
      <span>{label}</span>
      {active && <span className="text-[10px]">{dir === 'desc' ? '↓' : '↑'}</span>}
    </button>
  );
}
