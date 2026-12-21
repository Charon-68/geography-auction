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
import { CountryFlag } from './CountryFlag';
import { GlassPanel, GlassSegmented, JellyButton } from './LiquidGlass';
import { audio } from '../utils/sound';

interface ResultsViewProps {
  state: AuctionGameState;
  onPlayAgain: () => void;
  onEditSetup: () => void;
}

type ExplorerTab = 'cities' | 'factors' | 'unsold';
type CitySortKey = 'total' | 'price' | 'valueGap' | 'lotNumber';

export function ResultsView({ state, onPlayAgain, onEditSetup }: ResultsViewProps) {
  const isCountries = state.mode === 'countries';
  const accentHex = isCountries ? '#5AC8FA' : '#D4AF37';
  const unitSingular = isCountries ? 'Country' : 'City';
  const unitPlural = isCountries ? 'Countries' : 'Cities';

  const analytics = useMemo(
    () => computeGameAnalytics(state.players, state.citiesPerPlayer),
    [state.players, state.citiesPerPlayer]
  );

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
        score: s.totalScore,
        spent: s.totalSpent,
        avg: s.averageScore,
        color: s.player.color,
      })),
    [analytics.standings]
  );

  const radarData = useMemo(() => {
    return FACTORS.map((f) => {
      const point: Record<string, string | number> = { factor: f.shortLabel };
      analytics.standings.forEach((s) => {
        point[s.player.id] = s.factorAverages[f.index];
      });
      return point;
    });
  }, [analytics.standings]);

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
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10 lg:py-14">
      {/* Champion Banner */}
      <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between pb-10 hairline-b">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <div
            className="flex items-center gap-2 text-xs font-medium tracking-[0.2em] uppercase"
            style={{ color: accentHex }}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>
              {isTie ? 'Photo Finish · Tie-Break Winner' : `${unitSingular} Auction Champion`}
            </span>
          </div>
          <h1
            className="font-display mt-3 font-semibold text-white leading-[1.03]"
            style={{ fontSize: 'clamp(2.75rem, 5.2vw, 4.5rem)' }}
          >
            {champion?.player.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#C7CDD8]">
            <span className="font-mono-tabular">
              <strong className="text-xl" style={{ color: accentHex }}>
                {champion?.totalScore.toLocaleString()}
              </strong>{' '}
              / 3,000 pts
            </span>
            <span aria-hidden="true" className="text-[#6B7685]">·</span>
            <span className="font-mono-tabular">
              Avg {champion?.averageScore} / {unitSingular.toLowerCase()}
            </span>
            <span aria-hidden="true" className="text-[#6B7685]">·</span>
            <span className="font-mono-tabular">${champion?.totalSpent} spent</span>
            <span aria-hidden="true" className="text-[#6B7685]">·</span>
            <span className="font-mono-tabular text-[#98A2B3]">
              ${champion?.unspent} unspent ($0 value)
            </span>
          </div>
        </motion.div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <JellyButton variant="glass" size="md" onClick={onEditSetup}>
            <Settings2 className="h-4 w-4" />
            <span>Edit Players / Mode</span>
          </JellyButton>
          <JellyButton
            variant={isCountries ? 'cyan' : 'primary'}
            size="md"
            onClick={onPlayAgain}
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </JellyButton>
        </div>
      </div>

      {/* Standings Liquid Glass Table */}
      <GlassPanel className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="hairline-b text-xs text-[#98A2B3]">
            <tr>
              <th className="px-5 py-3.5 font-medium">Rank</th>
              <th className="px-5 py-3.5 font-medium">Player</th>
              <th className="px-5 py-3.5 font-medium text-right">Total Score</th>
              <th className="px-5 py-3.5 font-medium text-right">Avg / Pick</th>
              <th className="px-5 py-3.5 font-medium text-right">Spent</th>
              <th className="px-5 py-3.5 font-medium text-right">Unspent</th>
              <th className="px-5 py-3.5 font-medium text-right">Pts / $100</th>
              <th className="px-5 py-3.5 font-medium">Strongest {unitSingular}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {analytics.standings.map((s) => (
              <tr key={s.player.id} className="hover:bg-white/[0.03] transition-colors">
                <td className="px-5 py-3.5 font-mono-tabular text-[#98A2B3]">#{s.rank}</td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.player.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-white">{s.player.name}</span>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular font-semibold text-white">
                  {s.totalScore.toLocaleString()}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                  {s.averageScore}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                  ${s.totalSpent}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#7F8A9C]">
                  ${s.unspent}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular" style={{ color: accentHex }}>
                  {s.efficiency}
                </td>
                <td className="px-5 py-3.5 text-xs text-[#C7CDD8]">
                  {s.bestCity ? (
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag
                        country={s.bestCity.city.country}
                        isoCode={s.bestCity.city.isoCode}
                        className="h-3 w-4 rounded-[1px]"
                      />
                      <span>
                        {s.bestCity.city.name} ({s.bestCity.city.total})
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
      </GlassPanel>

      {/* Highlight Awards Row */}
      <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <AwardCard
          label={`MVP ${unitSingular}`}
          accent="gold"
          valuation={analytics.mvpCity}
          metric={analytics.mvpCity ? `${analytics.mvpCity.city.total} ($${analytics.mvpCity.fairValue})` : '—'}
          subtext={
            analytics.mvpCity
              ? `${analytics.mvpCity.ownerName} · Paid ${
                  analytics.mvpCity.isFreeAutoAward ? '$0 Free' : `$${analytics.mvpCity.price}`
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
              ? `+$${analytics.bestBargain.valueGap} surplus`
              : '—'
          }
          subtext={
            analytics.bestBargain
              ? `${analytics.bestBargain.ownerName} · Paid $${analytics.bestBargain.price} vs ($${analytics.bestBargain.fairValue})`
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
              ? `${analytics.worstPurchase.ownerName} · Paid $${analytics.worstPurchase.price} vs ($${analytics.worstPurchase.fairValue})`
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
              ? `${analytics.mostExpensive.ownerName} · ${analytics.mostExpensive.city.total} ($${analytics.mostExpensive.fairValue})`
              : ''
          }
        />
      </section>

      {/* Visual Analytics Charts */}
      <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <GlassPanel className="p-6 lg:col-span-5">
          <div className="mb-5">
            <h2 className="font-display text-xl font-semibold text-white">Portfolio Scores</h2>
            <p className="mt-1 text-xs text-[#98A2B3]">
              Combined rating out of 3,000 points across 6 {unitPlural.toLowerCase()}
            </p>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamBarData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#98A2B3', fontSize: 12 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 3000]}
                  tick={{ fill: '#6B7685', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  contentStyle={{
                    backgroundColor: '#05070C',
                    border: '1px solid rgba(255,255,255,0.16)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#F5F2EB',
                  }}
                  formatter={(val) => [`${Number(val).toLocaleString()} pts`, 'Total Score']}
                />
                <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {teamBarData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassPanel>

        <GlassPanel className="p-6 lg:col-span-7">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">10-Factor Profile</h2>
              <p className="mt-1 text-xs text-[#98A2B3]">
                Average rating out of 50 per factor. Toggle players to compare.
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
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white/[0.12] text-white border border-white/25'
                        : 'text-[#7F8A9C] hover:text-white border border-white/[0.08]'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? s.player.color : '#4F5967' }}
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
                <PolarGrid stroke="rgba(255,255,255,0.1)" />
                <PolarAngleAxis dataKey="factor" tick={{ fill: '#98A2B3', fontSize: 11 }} />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 50]}
                  tick={{ fill: '#6B7685', fontSize: 10 }}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#05070C',
                    border: '1px solid rgba(255,255,255,0.16)',
                    borderRadius: '10px',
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
        </GlassPanel>
      </section>

      {/* Scatter Plot */}
      <GlassPanel className="mt-6 p-6">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Actual Price vs. True Score
            </h2>
            <p className="mt-1 text-xs text-[#98A2B3]">
              Upper-left lots delivered the highest value per dollar. Dashed line shows game
              average ({analytics.poolAvgScore}).
            </p>
          </div>
          <div className="text-xs font-mono-tabular text-[#7F8A9C]">
            Market spend: ${analytics.totalMoneySpent.toLocaleString()}
          </div>
        </div>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 20, left: -4, bottom: 16 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" />
              <XAxis
                type="number"
                dataKey="price"
                name="Price"
                unit="$"
                tick={{ fill: '#98A2B3', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                tickLine={false}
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
              <ZAxis range={[95, 95]} />
              <ReferenceLine
                y={analytics.poolAvgScore}
                stroke={isCountries ? 'rgba(90,200,250,0.4)' : 'rgba(212,175,55,0.4)'}
                strokeDasharray="4 4"
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }}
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
                    <div className="rounded-xl bg-[#05070C] p-3 text-xs border border-white/15 shadow-xl">
                      <div className="font-display text-sm font-semibold text-white">{d.name}</div>
                      <div className="text-[#98A2B3]">
                        {isCountries ? d.ownerName : `${d.country} · ${d.ownerName}`}
                      </div>
                      <div className="mt-2 space-y-1 font-mono-tabular">
                        <div className="flex justify-between gap-5">
                          <span className="text-[#98A2B3]">Score:</span>
                          <span className="text-white font-semibold">{d.score} / 500</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#98A2B3]">Paid:</span>
                          <span className="text-white">{d.isFree ? '$0 Free' : `$${d.price}`}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#98A2B3]">Expected Bid:</span>
                          <span style={{ color: accentHex }}>($ {d.fairValue})</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Scatter data={scatterData}>
                {scatterData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.ownerColor} fillOpacity={0.92} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </GlassPanel>

      {/* Detailed Tabbed Explorer */}
      <section className="mt-10">
        <div className="flex flex-col gap-4 pb-4 hairline-b sm:flex-row sm:items-center sm:justify-between">
          <GlassSegmented<ExplorerTab>
            value={activeTab}
            onChange={setActiveTab}
            layoutId="results-tab-switch"
            accent={isCountries ? 'cyan' : 'gold'}
            options={[
              { id: 'cities', value: 'cities', label: `${unitSingular}-Wise` } as { value: ExplorerTab; label: string },
              { id: 'factors', value: 'factors', label: 'Factor Matrix' } as { value: ExplorerTab; label: string },
              {
                id: 'unsold',
                value: 'unsold',
                label: 'Passed',
                badge: `${state.unsoldHistory.length}`,
              } as { value: ExplorerTab; label: string; badge: string },
            ]}
          />

          {activeTab === 'cities' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlayerFilter('all')}
                className={`rounded-lg px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                  playerFilter === 'all'
                    ? 'bg-white/[0.12] text-white border border-white/25'
                    : 'text-[#98A2B3] hover:text-white'
                }`}
              >
                All
              </button>
              {analytics.standings.map((s) => (
                <button
                  key={s.player.id}
                  type="button"
                  onClick={() => setPlayerFilter(s.player.id)}
                  className={`rounded-lg px-3 py-1 text-xs transition-colors whitespace-nowrap ${
                    playerFilter === s.player.id
                      ? 'bg-white/[0.12] text-white border border-white/25'
                      : 'text-[#98A2B3] hover:text-white'
                  }`}
                >
                  {s.player.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {activeTab === 'cities' && (
          <GlassPanel className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="hairline-b text-xs text-[#98A2B3]">
                <tr>
                  <th className="px-5 py-3.5 font-medium">{unitSingular}</th>
                  <th className="px-5 py-3.5 font-medium">Owner</th>
                  <th className="px-5 py-3.5 font-medium text-right">
                    <SortHeader label="Lot" active={sortKey === 'lotNumber'} dir={sortDir} onClick={() => handleSort('lotNumber')} />
                  </th>
                  <th className="px-5 py-3.5 font-medium text-right">
                    <SortHeader label="Score (Est.)" active={sortKey === 'total'} dir={sortDir} onClick={() => handleSort('total')} />
                  </th>
                  <th className="px-5 py-3.5 font-medium text-right">
                    <SortHeader label="Paid" active={sortKey === 'price'} dir={sortDir} onClick={() => handleSort('price')} />
                  </th>
                  <th className="px-5 py-3.5 font-medium text-right">
                    <SortHeader label="Value Gap" active={sortKey === 'valueGap'} dir={sortDir} onClick={() => handleSort('valueGap')} />
                  </th>
                  <th className="w-10 px-3 py-3.5" aria-label="Expand details" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredCities.map((item) => {
                  const isOpen = expandedCityId === item.city.id;
                  return (
                    <Fragment key={item.city.id}>
                      <tr
                        onClick={() => {
                          audio.playClick();
                          setExpandedCityId(isOpen ? null : item.city.id);
                        }}
                        className="cursor-pointer hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CountryFlag
                              country={item.city.country}
                              isoCode={item.city.isoCode}
                              className="h-4 w-6 rounded-[2px] border border-white/15 shrink-0"
                            />
                            <div>
                              <div className="font-medium text-white">{item.city.name}</div>
                              <div className="text-xs text-[#7F8A9C]">
                                {isCountries ? item.city.region : `${item.city.country} · ${item.city.region}`}
                              </div>
                            </div>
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
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-xs text-[#7F8A9C]">
                          #{item.lotNumber}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                          <span className="font-semibold text-white">{item.city.total}</span>
                          <span className="ml-1.5 text-xs" style={{ color: accentHex }}>
                            (${item.fairValue})
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-[#C7CDD8]">
                          {item.isFreeAutoAward ? '$0 Free' : `$${item.price}`}
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-mono-tabular font-medium ${
                            item.valueGap > 0
                              ? 'text-[#3BA682]'
                              : item.valueGap < 0
                                ? 'text-[#F29C99]'
                                : 'text-[#98A2B3]'
                          }`}
                        >
                          {item.valueGap >= 0 ? `+$${item.valueGap}` : `-$${Math.abs(item.valueGap)}`}
                        </td>
                        <td className="px-3 py-3.5 text-[#7F8A9C]">
                          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-black/50">
                          <td colSpan={7} className="px-5 py-5">
                            <div className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
                              {FACTORS.map((f) => {
                                const val = item.city.scores[f.index];
                                return (
                                  <div key={f.key}>
                                    <div className="flex items-center justify-between text-xs mb-1">
                                      <span className="text-[#98A2B3] truncate pr-2">{f.shortLabel}</span>
                                      <span className="font-mono-tabular font-medium text-white">{val}</span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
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
          </GlassPanel>
        )}

        {activeTab === 'factors' && (
          <GlassPanel className="mt-4 overflow-x-auto">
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
              <tbody className="divide-y divide-white/[0.06]">
                {FACTORS.map((f) => {
                  const leaderVal = analytics.factorLeaders[f.index]?.value ?? -1;
                  return (
                    <tr key={f.key} className="hover:bg-white/[0.025] transition-colors">
                      <td className="px-5 py-3.5 text-white font-medium">{f.label}</td>
                      {analytics.standings.map((s) => {
                        const val = s.factorSums[f.index];
                        const avg = s.factorAverages[f.index];
                        const isLeader = val === leaderVal;
                        return (
                          <td key={s.player.id} className="px-5 py-3.5 text-right font-mono-tabular">
                            <span
                              className={isLeader ? 'font-semibold' : 'text-[#C7CDD8]'}
                              style={isLeader ? { color: accentHex } : undefined}
                            >
                              {val}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[#7F8A9C]">({avg})</span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </GlassPanel>
        )}

        {activeTab === 'unsold' && (
          <GlassPanel className="mt-4 p-6">
            {state.unsoldHistory.length === 0 ? (
              <p className="text-sm text-[#98A2B3]">
                Every lot found a buyer — zero {unitPlural.toLowerCase()} went unsold.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {state.unsoldHistory.map((item) => (
                  <div
                    key={`${item.city.id}-${item.lotNumber}`}
                    className="flex items-center justify-between rounded-xl bg-black/55 px-4 py-3 border border-white/[0.1]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag
                        country={item.city.country}
                        isoCode={item.city.isoCode}
                        className="h-4 w-6 rounded-[2px] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-base font-medium text-white">
                          {item.city.name}
                        </div>
                        <div className="text-xs text-[#7F8A9C]">
                          {isCountries ? item.city.region : item.city.country} · Lot #{item.lotNumber}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-base font-semibold" style={{ color: accentHex }}>
                        {item.city.total}
                      </div>
                      <div className="text-[11px] text-[#7F8A9C]">/ 500</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassPanel>
        )}
      </section>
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
          ? 'text-[#F29C99]'
          : 'text-white';

  return (
    <GlassPanel className="p-5 flex flex-col justify-between">
      <div>
        <div className="text-xs font-medium text-[#98A2B3]">{label}</div>
        <div className="mt-2 flex items-center gap-2.5">
          {valuation && (
            <CountryFlag
              country={valuation.city.country}
              isoCode={valuation.city.isoCode}
              className="h-4 w-6 rounded-[2px] border border-white/15 shrink-0"
            />
          )}
          <div className="font-display text-2xl font-semibold text-white truncate">
            {valuation ? valuation.city.name : '—'}
          </div>
        </div>
        <div className="mt-0.5 text-xs text-[#7F8A9C]">
          {valuation ? valuation.city.country : ''}
        </div>
      </div>
      <div className="mt-5 pt-3 hairline-t">
        <div className={`font-mono-tabular text-lg font-semibold ${accentColor}`}>{metric}</div>
        <div className="mt-0.5 text-xs text-[#98A2B3] truncate">{subtext}</div>
      </div>
    </GlassPanel>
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
      className={`inline-flex items-center gap-1 hover:text-white transition-colors ${
        active ? 'text-[#D4AF37]' : ''
      }`}
    >
      <span>{label}</span>
      {active && <span className="text-[10px]">{dir === 'desc' ? '↓' : '↑'}</span>}
    </button>
  );
}
