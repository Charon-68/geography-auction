import { Fragment, useMemo, useState } from 'react';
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
import { ChevronDown, ChevronUp, RotateCcw, Settings2, Trophy } from 'lucide-react';
import type { AuctionGameState, CityValuation } from '../types/game';
import { FACTORS } from '../types/game';
import { computeGameAnalytics } from '../engine/auction';

const FINALE_IMG = '/src/assets/images/finale_ceremony_backdrop_1797846666611.jpg';

interface ResultsViewProps {
  state: AuctionGameState;
  onPlayAgain: () => void;
  onEditSetup: () => void;
}

type ExplorerTab = 'cities' | 'factors' | 'unsold';
type CitySortKey = 'total' | 'price' | 'valueGap' | 'lotNumber';

export function ResultsView({ state, onPlayAgain, onEditSetup }: ResultsViewProps) {
  const analytics = useMemo(
    () => computeGameAnalytics(state.players, state.citiesPerPlayer),
    [state.players, state.citiesPerPlayer]
  );

  const [imgError, setImgError] = useState(false);
  const [activeTab, setActiveTab] = useState<ExplorerTab>('cities');
  const [playerFilter, setPlayerFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<CitySortKey>('total');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [expandedCityId, setExpandedCityId] = useState<string | null>(null);
  const [radarPlayerIds, setRadarPlayerIds] = useState<string[]>(() =>
    analytics.standings.slice(0, Math.min(3, analytics.standings.length)).map((s) => s.player.id)
  );

  const champion = analytics.standings[0];
  const isTie =
    analytics.standings.length > 1 &&
    analytics.standings[0].totalScore === analytics.standings[1].totalScore;

  // Toggle player on Radar Chart
  const toggleRadarPlayer = (id: string) => {
    setRadarPlayerIds((prev) => {
      if (prev.includes(id)) {
        return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  // Team Total Score Bar Chart data
  const teamBarData = useMemo(
    () =>
      analytics.standings.map((s) => ({
        name: s.player.name,
        score: s.totalScore,
        spent: s.totalSpent,
        avg: s.averageScore,
        color: s.player.color,
      })),
    [analytics.standings]
  );

  // 10-Factor Radar Chart data (averages out of 50)
  const radarData = useMemo(() => {
    return FACTORS.map((f) => {
      const point: Record<string, string | number> = { factor: f.shortLabel };
      analytics.standings.forEach((s) => {
        point[s.player.id] = s.factorAverages[f.index];
      });
      return point;
    });
  }, [analytics.standings]);

  // Scatter plot data (Price Paid vs City Score)
  const scatterData = useMemo(
    () =>
      analytics.allValuations.map((v) => ({
        name: v.city.name,
        country: v.city.country,
        ownerName: v.ownerName,
        ownerColor: v.ownerColor,
        price: v.price,
        score: v.city.total,
        fairValue: v.fairValue,
        valueGap: v.valueGap,
        isFree: v.isFreeAutoAward,
      })),
    [analytics.allValuations]
  );

  // Filtered & sorted cities for ledger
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
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="pb-20">
      {/* Grand Champion Banner */}
      <section className="relative overflow-hidden hairline-b">
        <div className="pointer-events-none absolute inset-0">
          {!imgError ? (
            <img
              src={FINALE_IMG}
              alt="Grand dark marble gala hall celebrating the auction champion"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover object-center opacity-40"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#231B0B] via-[#090C11] to-[#0D131D]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090C11] via-[#090C11]/75 to-[#090C11]/60" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1440px] px-6 py-12 lg:px-10 lg:py-16">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="flex items-center gap-2 text-xs font-medium tracking-[0.18em] text-[#D4AF37] uppercase">
                <Trophy className="h-3.5 w-3.5" />
                <span>{isTie ? 'Photo Finish · Tie-Break Winner' : 'Auction Champion'}</span>
              </div>
              <h1
                className="font-display mt-3 font-semibold text-[#F5F2EB] leading-[1.04]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)' }}
              >
                {champion?.player.name}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#C7CDD8]">
                <span className="font-mono-tabular">
                  <strong className="text-xl text-[#D4AF37]">
                    {champion?.totalScore.toLocaleString()}
                  </strong>{' '}
                  / 3,000 pts
                </span>
                <span aria-hidden="true" className="text-[#6B7685]">·</span>
                <span className="font-mono-tabular">
                  Avg {champion?.averageScore} / city
                </span>
                <span aria-hidden="true" className="text-[#6B7685]">·</span>
                <span className="font-mono-tabular">
                  ${champion?.totalSpent} spent
                </span>
                <span aria-hidden="true" className="text-[#6B7685]">·</span>
                <span className="font-mono-tabular text-[#98A2B3]">
                  ${champion?.unspent} unspent ($0 value)
                </span>
              </div>
            </motion.div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onEditSetup}
                className="inline-flex h-11 items-center gap-2 rounded-md hairline-border bg-[#11161F]/90 px-4 text-sm font-medium text-[#F5F2EB] hover:bg-[#171D28] transition-colors whitespace-nowrap"
              >
                <Settings2 className="h-4 w-4" />
                <span>Edit Players</span>
              </button>
              <button
                type="button"
                onClick={onPlayAgain}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-[#D4AF37] px-5 text-sm font-semibold text-[#090C11] hover:bg-[#E5C55C] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
            </div>
          </div>

          {/* Full Standings Strip */}
          <div className="mt-10 overflow-x-auto rounded-xl bg-[#11161F]/92 hairline-border">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="hairline-b text-xs text-[#98A2B3]">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Rank</th>
                  <th className="px-5 py-3.5 font-medium">Player</th>
                  <th className="px-5 py-3.5 font-medium text-right">Total Score</th>
                  <th className="px-5 py-3.5 font-medium text-right">Avg / City</th>
                  <th className="px-5 py-3.5 font-medium text-right">Spent</th>
                  <th className="px-5 py-3.5 font-medium text-right">Unspent</th>
                  <th className="px-5 py-3.5 font-medium text-right">Pts / $100</th>
                  <th className="px-5 py-3.5 font-medium">Strongest City</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5F2EB]/6">
                {analytics.standings.map((s) => (
                  <tr key={s.player.id} className="hover:bg-[#F5F2EB]/[0.025] transition-colors">
                    <td className="px-5 py-3.5 font-mono-tabular text-[#98A2B3]">#{s.rank}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: s.player.color }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[#F5F2EB]">{s.player.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono-tabular font-semibold text-[#F5F2EB]">
                      {s.totalScore.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                      {s.averageScore}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                      ${s.totalSpent}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono-tabular text-[#6B7685]">
                      ${s.unspent}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono-tabular text-[#D4AF37]">
                      {s.efficiency}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#C7CDD8]">
                      {s.bestCity ? `${s.bestCity.city.name} (${s.bestCity.city.total})` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {/* Highlight Awards Row */}
        <section className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <AwardCard
            label="MVP City"
            accent="gold"
            valuation={analytics.mvpCity}
            metric={analytics.mvpCity ? `${analytics.mvpCity.city.total} / 500` : '—'}
            subtext={
              analytics.mvpCity
                ? `${analytics.mvpCity.ownerName} · ${
                    analytics.mvpCity.isFreeAutoAward ? 'Free' : `$${analytics.mvpCity.price}`
                  }`
                : ''
            }
          />
          <AwardCard
            label="Best Bargain"
            accent="jade"
            valuation={analytics.bestBargain}
            metric={
              analytics.bestBargain
                ? `${analytics.bestBargain.valueGap >= 0 ? '+' : ''}$${analytics.bestBargain.valueGap} value`
                : '—'
            }
            subtext={
              analytics.bestBargain
                ? `${analytics.bestBargain.ownerName} · Paid $${analytics.bestBargain.price} (est. $${analytics.bestBargain.fairValue})`
                : 'No paid lots'
            }
          />
          <AwardCard
            label="Worst Purchase"
            accent="crimson"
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
                ? `${analytics.worstPurchase.ownerName} · Paid $${analytics.worstPurchase.price} (est. $${analytics.worstPurchase.fairValue})`
                : 'No paid lots'
            }
          />
          <AwardCard
            label="Highest Hammer"
            accent="neutral"
            valuation={analytics.mostExpensive}
            metric={analytics.mostExpensive ? `$${analytics.mostExpensive.price}` : '—'}
            subtext={
              analytics.mostExpensive
                ? `${analytics.mostExpensive.ownerName} · Score ${analytics.mostExpensive.city.total}/500`
                : ''
            }
          />
        </section>

        {/* Visual Analytics Grid */}
        <section className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Team Score Comparison Bar Chart */}
          <div className="rounded-xl bg-[#11161F] p-6 hairline-border lg:col-span-5">
            <div className="mb-5">
              <h2 className="font-display text-xl font-semibold text-[#F5F2EB]">
                Portfolio Scores
              </h2>
              <p className="mt-1 text-xs text-[#98A2B3]">
                Combined rating out of 3,000 points across 6 cities
              </p>
            </div>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={teamBarData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid stroke="rgba(245,242,235,0.06)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#98A2B3', fontSize: 12 }}
                    axisLine={{ stroke: 'rgba(245,242,235,0.09)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 3000]}
                    tick={{ fill: '#6B7685', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(245,242,235,0.04)' }}
                    contentStyle={{
                      backgroundColor: '#090C11',
                      border: '1px solid rgba(245,242,235,0.14)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F5F2EB',
                    }}
                    formatter={(val) => [`${Number(val).toLocaleString()} pts`, 'Total Score']}
                  />
                  <Bar dataKey="score" radius={[4, 4, 0, 0]} maxBarSize={54}>
                    {teamBarData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 10-Factor Radar Chart */}
          <div className="rounded-xl bg-[#11161F] p-6 hairline-border lg:col-span-7">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F5F2EB]">
                  10-Factor Profile
                </h2>
                <p className="mt-1 text-xs text-[#98A2B3]">
                  Average rating out of 50 per factor. Click players to compare.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analytics.standings.map((s) => {
                  const active = radarPlayerIds.includes(s.player.id);
                  return (
                    <button
                      key={s.player.id}
                      type="button"
                      onClick={() => toggleRadarPlayer(s.player.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1C2330] text-[#F5F2EB] border border-[#F5F2EB]/25'
                          : 'text-[#6B7685] hover:text-[#C7CDD8] hairline-border'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: active ? s.player.color : '#4F5967',
                        }}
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
                  <PolarGrid stroke="rgba(245,242,235,0.1)" />
                  <PolarAngleAxis
                    dataKey="factor"
                    tick={{ fill: '#98A2B3', fontSize: 11 }}
                  />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, 50]}
                    tick={{ fill: '#6B7685', fontSize: 10 }}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#090C11',
                      border: '1px solid rgba(245,242,235,0.14)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F5F2EB',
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
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                    ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Price Paid vs. Score Scatter Plot */}
        <section className="mt-6 rounded-xl bg-[#11161F] p-6 hairline-border">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#F5F2EB]">
                Price Paid vs. True Score
              </h2>
              <p className="mt-1 text-xs text-[#98A2B3]">
                Upper-left cities delivered the strongest value per dollar. Dashed line marks the
                game average score ({analytics.poolAvgScore}).
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-[#6B7685]">
              Total market spend: ${analytics.totalMoneySpent.toLocaleString()}
            </div>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 12, right: 20, left: -4, bottom: 16 }}>
                <CartesianGrid stroke="rgba(245,242,235,0.06)" />
                <XAxis
                  type="number"
                  dataKey="price"
                  name="Price"
                  unit="$"
                  tick={{ fill: '#98A2B3', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(245,242,235,0.09)' }}
                  tickLine={false}
                  label={{
                    value: 'Price Paid ($)',
                    position: 'insideBottom',
                    offset: -8,
                    fill: '#6B7685',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="score"
                  name="Score"
                  domain={[
                    Math.max(100, Math.floor(analytics.poolMinScore / 20) * 20 - 20),
                    Math.min(500, Math.ceil(analytics.poolMaxScore / 20) * 20 + 20),
                  ]}
                  tick={{ fill: '#98A2B3', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ZAxis range={[90, 90]} />
                <ReferenceLine
                  y={analytics.poolAvgScore}
                  stroke="rgba(212,175,55,0.35)"
                  strokeDasharray="4 4"
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: 'rgba(245,242,235,0.2)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as {
                      name: string;
                      country: string;
                      ownerName: string;
                      price: number;
                      score: number;
                      fairValue: number;
                      valueGap: number;
                      isFree: boolean;
                    };
                    return (
                      <div className="rounded-lg bg-[#090C11] p-3 text-xs hairline-border shadow-xl">
                        <div className="font-display text-sm font-semibold text-[#F5F2EB]">
                          {d.name}
                        </div>
                        <div className="text-[#98A2B3]">
                          {d.country} · {d.ownerName}
                        </div>
                        <div className="mt-2 space-y-1 font-mono-tabular">
                          <div className="flex justify-between gap-5">
                            <span className="text-[#98A2B3]">Score:</span>
                            <span className="text-[#F5F2EB] font-semibold">{d.score} / 500</span>
                          </div>
                          <div className="flex justify-between gap-5">
                            <span className="text-[#98A2B3]">Price:</span>
                            <span className="text-[#F5F2EB]">
                              {d.isFree ? '$0 (Free)' : `$${d.price}`}
                            </span>
                          </div>
                          <div className="flex justify-between gap-5">
                            <span className="text-[#98A2B3]">Est. Value:</span>
                            <span className="text-[#D4AF37]">${d.fairValue}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter data={scatterData}>
                  {scatterData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.ownerColor} fillOpacity={0.9} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Detailed Explorer Tabs */}
        <section className="mt-10">
          <div className="flex flex-col gap-4 pb-4 hairline-b sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#11161F] p-1 hairline-border w-fit">
              {(
                [
                  { id: 'cities', label: 'City-Wise Breakdown' },
                  { id: 'factors', label: 'Factor-Wise Matrix' },
                  { id: 'unsold', label: `Passed Cities (${state.unsoldHistory.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#D4AF37] text-[#090C11]'
                      : 'text-[#98A2B3] hover:text-[#F5F2EB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'cities' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlayerFilter('all')}
                  className={`rounded-md px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                    playerFilter === 'all'
                      ? 'bg-[#1C2330] text-[#F5F2EB] hairline-border'
                      : 'text-[#98A2B3] hover:text-[#F5F2EB]'
                  }`}
                >
                  All Players
                </button>
                {analytics.standings.map((s) => (
                  <button
                    key={s.player.id}
                    type="button"
                    onClick={() => setPlayerFilter(s.player.id)}
                    className={`rounded-md px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                      playerFilter === s.player.id
                        ? 'bg-[#1C2330] text-[#F5F2EB] hairline-border'
                        : 'text-[#98A2B3] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {s.player.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tab 1: City-Wise Ledger */}
          {activeTab === 'cities' && (
            <div className="mt-4 overflow-x-auto rounded-xl bg-[#11161F] hairline-border">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead className="hairline-b text-xs text-[#98A2B3]">
                  <tr>
                    <th className="px-5 py-3.5 font-medium">City</th>
                    <th className="px-5 py-3.5 font-medium">Owner</th>
                    <th className="px-5 py-3.5 font-medium text-right">
                      <SortHeader
                        label="Lot"
                        active={sortKey === 'lotNumber'}
                        dir={sortDir}
                        onClick={() => handleSort('lotNumber')}
                      />
                    </th>
                    <th className="px-5 py-3.5 font-medium text-right">
                      <SortHeader
                        label="Score"
                        active={sortKey === 'total'}
                        dir={sortDir}
                        onClick={() => handleSort('total')}
                      />
                    </th>
                    <th className="px-5 py-3.5 font-medium text-right">
                      <SortHeader
                        label="Price"
                        active={sortKey === 'price'}
                        dir={sortDir}
                        onClick={() => handleSort('price')}
                      />
                    </th>
                    <th className="px-5 py-3.5 font-medium text-right">Est. Value</th>
                    <th className="px-5 py-3.5 font-medium text-right">
                      <SortHeader
                        label="Value Gap"
                        active={sortKey === 'valueGap'}
                        dir={sortDir}
                        onClick={() => handleSort('valueGap')}
                      />
                    </th>
                    <th className="w-10 px-3 py-3.5" aria-label="Expand details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F2EB]/6">
                  {filteredCities.map((item) => {
                    const isOpen = expandedCityId === item.city.id;
                    return (
                      <Fragment key={item.city.id}>
                        <tr
                          onClick={() =>
                            setExpandedCityId(isOpen ? null : item.city.id)
                          }
                          className="cursor-pointer hover:bg-[#F5F2EB]/[0.03] transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="font-medium text-[#F5F2EB]">{item.city.name}</div>
                            <div className="text-xs text-[#6B7685]">
                              {item.city.country} · {item.city.region}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2 text-xs text-[#C7CDD8]">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.ownerColor }}
                                aria-hidden="true"
                              />
                              <span>{item.ownerName}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono-tabular text-xs text-[#6B7685]">
                            #{item.lotNumber}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono-tabular font-semibold text-[#F5F2EB]">
                            {item.city.total}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                            {item.isFreeAutoAward ? 'Free' : `$${item.price}`}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono-tabular text-[#98A2B3]">
                            ${item.fairValue}
                          </td>
                          <td
                            className={`px-5 py-3.5 text-right font-mono-tabular font-medium ${
                              item.valueGap > 0
                                ? 'text-[#3BA682]'
                                : item.valueGap < 0
                                  ? 'text-[#E07A76]'
                                  : 'text-[#98A2B3]'
                            }`}
                          >
                            {item.valueGap >= 0 ? `+$${item.valueGap}` : `-$${Math.abs(item.valueGap)}`}
                          </td>
                          <td className="px-3 py-3.5 text-[#6B7685]">
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-[#0B0F16]">
                            <td colSpan={8} className="px-5 py-5">
                              <div className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
                                {FACTORS.map((f) => {
                                  const val = item.city.scores[f.index];
                                  return (
                                    <div key={f.key}>
                                      <div className="flex items-center justify-between text-xs mb-1">
                                        <span className="text-[#98A2B3] truncate pr-2">
                                          {f.shortLabel}
                                        </span>
                                        <span className="font-mono-tabular font-medium text-[#F5F2EB]">
                                          {val}
                                        </span>
                                      </div>
                                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F5F2EB]/8">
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

          {/* Tab 2: Factor-Wise Matrix */}
          {activeTab === 'factors' && (
            <div className="mt-4 overflow-x-auto rounded-xl bg-[#11161F] hairline-border">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="hairline-b text-xs text-[#98A2B3]">
                  <tr>
                    <th className="px-5 py-3.5 font-medium">Factor (max 300 / team)</th>
                    {analytics.standings.map((s) => (
                      <th key={s.player.id} className="px-5 py-3.5 font-medium text-right">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: s.player.color }}
                            aria-hidden="true"
                          />
                          <span>{s.player.name}</span>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F2EB]/6">
                  {FACTORS.map((f) => {
                    const leaderVal = analytics.factorLeaders[f.index]?.value ?? -1;
                    return (
                      <tr key={f.key} className="hover:bg-[#F5F2EB]/[0.02] transition-colors">
                        <td className="px-5 py-3.5 text-[#F5F2EB] font-medium">{f.label}</td>
                        {analytics.standings.map((s) => {
                          const val = s.factorSums[f.index];
                          const avg = s.factorAverages[f.index];
                          const isLeader = val === leaderVal;
                          return (
                            <td key={s.player.id} className="px-5 py-3.5 text-right font-mono-tabular">
                              <span
                                className={
                                  isLeader ? 'font-semibold text-[#D4AF37]' : 'text-[#C7CDD8]'
                                }
                              >
                                {val}
                              </span>
                              <span className="ml-1.5 text-[11px] text-[#6B7685]">({avg})</span>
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

          {/* Tab 3: Passed / Unsold Cities */}
          {activeTab === 'unsold' && (
            <div className="mt-4 rounded-xl bg-[#11161F] hairline-border p-6">
              {state.unsoldHistory.length === 0 ? (
                <p className="text-sm text-[#98A2B3]">
                  Every city revealed during the auction found a buyer — zero cities went unsold.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {state.unsoldHistory.map((item) => (
                    <div
                      key={`${item.city.id}-${item.lotNumber}`}
                      className="flex items-center justify-between rounded-lg bg-[#090C11] px-4 py-3 hairline-border"
                    >
                      <div>
                        <div className="font-display text-base font-medium text-[#F5F2EB]">
                          {item.city.name}
                        </div>
                        <div className="text-xs text-[#6B7685]">
                          {item.city.country} · Lot #{item.lotNumber}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular">
                        <div className="text-base font-semibold text-[#D4AF37]">
                          {item.city.total}
                        </div>
                        <div className="text-[11px] text-[#6B7685]">/ 500</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function AwardCard({
  label,
  metric,
  subtext,
  valuation,
  accent,
}: {
  label: string;
  metric: string;
  subtext: string;
  valuation: CityValuation | null;
  accent: 'gold' | 'jade' | 'crimson' | 'neutral';
}) {
  const accentColor =
    accent === 'gold'
      ? 'text-[#D4AF37]'
      : accent === 'jade'
        ? 'text-[#3BA682]'
        : accent === 'crimson'
          ? 'text-[#E07A76]'
          : 'text-[#F5F2EB]';

  return (
    <div className="rounded-xl bg-[#11161F] p-5 hairline-border flex flex-col justify-between">
      <div>
        <div className="text-xs font-medium text-[#98A2B3]">{label}</div>
        <div className="font-display mt-2 text-2xl font-semibold text-[#F5F2EB] truncate">
          {valuation ? valuation.city.name : '—'}
        </div>
        <div className="text-xs text-[#6B7685]">
          {valuation ? valuation.city.country : ''}
        </div>
      </div>
      <div className="mt-5 pt-3 hairline-t">
        <div className={`font-mono-tabular text-lg font-semibold ${accentColor}`}>{metric}</div>
        <div className="mt-0.5 text-xs text-[#98A2B3] truncate">{subtext}</div>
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
      className={`inline-flex items-center gap-1 hover:text-[#F5F2EB] transition-colors ${
        active ? 'text-[#D4AF37]' : ''
      }`}
    >
      <span>{label}</span>
      {active && <span className="text-[10px]">{dir === 'desc' ? '↓' : '↑'}</span>}
    </button>
  );
}
