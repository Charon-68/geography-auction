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
import { ChevronDown, ChevronUp, RotateCcw, Settings2, Shuffle, Trophy } from 'lucide-react';
import type { AuctionGameState, CityValuation } from '../types/game';
import { FACTORS } from '../types/game';
import { computeGameAnalytics } from '../engine/auction';
import { CountryFlag } from './CountryFlag';
import { LocationPostcard } from './LocationPostcard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { audio } from '../utils/sound';
import { clearMatchHistory, loadMatchHistory, type SavedMatchRecord } from '../utils/history';

interface ResultsViewProps {
  state: AuctionGameState;
  onPlayAgain: () => void;
  onRematchShuffled: () => void;
  onEditSetup: () => void;
  onlineMode?: boolean;
  isHost?: boolean;
}

type ExplorerTab = 'cities' | 'factors' | 'unsold';
type CitySortKey = 'total' | 'price' | 'valueGap' | 'lotNumber';

export function ResultsView({
  state,
  onPlayAgain,
  onRematchShuffled,
  onEditSetup,
  onlineMode = false,
  isHost = true,
}: ResultsViewProps) {
  const isCountries = state.mode === 'countries';
  const primaryVariant = isCountries ? 'ocean' : 'forest';
  const accentHex = isCountries ? '#1E4D6B' : '#B84A35';
  const unitSingular = isCountries ? 'Country' : 'City';
  const unitPlural = isCountries ? 'Countries' : 'Cities';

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
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10 lg:py-12">
      {/* Champion Header */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between pb-8 atlas-rule-b">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: accentHex }}>
            <Trophy className="h-4 w-4" />
            <span>
              {isTie ? 'Photo finish · Tie-break winner' : `${unitSingular} Atlas Champion`}
            </span>
          </div>
          <h1
            className="font-display-soft mt-2 font-bold text-[#1F2922] leading-[1.03]"
            style={{ fontSize: 'clamp(2.65rem, 5vw, 4.25rem)' }}
          >
            {champion?.player.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#434B3E]">
            <span className="font-mono-tabular">
              <strong className="text-xl text-[#1F2922]">
                {champion?.totalScore.toLocaleString()}
              </strong>{' '}
              / {maxPossibleScore.toLocaleString()} pts
            </span>
            <span aria-hidden="true" className="text-[#A69577]">·</span>
            <span className="font-mono-tabular">
              Avg {champion?.averageScore} / {unitSingular.toLowerCase()}
            </span>
            <span aria-hidden="true" className="text-[#A69577]">·</span>
            <span className="font-mono-tabular">${champion?.totalSpent} spent</span>
            <span aria-hidden="true" className="text-[#A69577]">·</span>
            <span className="font-mono-tabular text-[#66614F]">
              ${champion?.unspent} left
            </span>
          </div>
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
              <AtlasButton variant={primaryVariant} size="md" onClick={onPlayAgain}>
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </AtlasButton>
            </>
          ) : (
            <span className="text-sm font-semibold text-[#434B3E]">Waiting for host…</span>
          )}
        </div>
      </div>

      {/* Completed Territory Ownership World Atlas */}
      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922]">
            Completed World Territory Map
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#434B3E]">
            {analytics.standings.map((s) => (
              <span key={s.player.id} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/50"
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
          className="aspect-[960/440] shadow-[4px_5px_0_rgba(31,41,34,0.12)]"
        />
      </section>

      {/* Standings Ledger Table */}
      <div className="mt-8 atlas-plate rounded-xl overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="atlas-rule-b bg-[#EFE5CE]/60 text-xs font-semibold text-[#434B3E]">
            <tr>
              <th className="px-5 py-3.5">Rank</th>
              <th className="px-5 py-3.5">Player</th>
              <th className="px-5 py-3.5 text-right">Total Score</th>
              <th className="px-5 py-3.5 text-right">Avg / Pick</th>
              <th className="px-5 py-3.5 text-right">Spent</th>
              <th className="px-5 py-3.5 text-right">Unspent</th>
              <th className="px-5 py-3.5 text-right">Pts / $100</th>
              <th className="px-5 py-3.5">Strongest {unitSingular}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBBBA0]/60">
            {analytics.standings.map((s) => (
              <tr key={s.player.id} className="hover:bg-[#EFE5CE]/40 transition-colors">
                <td className="px-5 py-3.5 font-mono-tabular font-semibold text-[#66614F]">
                  #{s.rank}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-sm border border-[#1F2922]/50 shrink-0"
                      style={{ backgroundColor: s.player.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[#1F2922]">{s.player.name}</span>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular font-bold text-[#1F2922]">
                  {s.totalScore.toLocaleString()}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E]">
                  {s.averageScore}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E]">
                  ${s.totalSpent}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular text-[#66614F]">
                  ${s.unspent}
                </td>
                <td className="px-5 py-3.5 text-right font-mono-tabular font-semibold text-[#2E5A3E]">
                  {s.efficiency}
                </td>
                <td className="px-5 py-3.5 text-xs text-[#434B3E]">
                  {s.bestCity ? (
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag
                        country={s.bestCity.city.country}
                        isoCode={s.bestCity.city.isoCode}
                        className="h-3 w-4 rounded-[1px] border border-[#1F2922]/20"
                      />
                      <span className="font-medium text-[#1F2922]">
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
      </div>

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
                kind={isCountries ? 'country' : 'city'}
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
              <div className="text-sm font-medium text-[#434B3E]">
                {analytics.mvpCity.ownerName} ·{' '}
                {analytics.mvpCity.isFreeAutoAward ? '$0 Free' : `$${analytics.mvpCity.price}`}
              </div>
              <div className="font-mono-tabular text-right">
                <span className="text-xl font-bold text-[#1F2922]">
                  {analytics.mvpCity.city.total}
                </span>{' '}
                <span className="text-sm font-semibold" style={{ color: accentHex }}>
                  (${analytics.mvpCity.fairValue})
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="lg:col-span-7 grid grid-cols-1 gap-5 sm:grid-cols-3">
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
                ? `${analytics.mostExpensive.ownerName} · ${analytics.mostExpensive.city.total} ($${analytics.mostExpensive.fairValue})`
                : ''
            }
          />
        </div>
      </section>

      {/* Natural Earth Styled Charts */}
      <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="atlas-plate rounded-xl p-6 lg:col-span-5">
          <div className="mb-4">
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922]">Portfolio Scores</h2>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamBarData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                <CartesianGrid stroke="rgba(31,41,34,0.12)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#434B3E', fontSize: 12 }}
                  axisLine={{ stroke: '#8F7F63' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, maxPossibleScore]}
                  tick={{ fill: '#66614F', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(31,41,34,0.06)' }}
                  contentStyle={{
                    backgroundColor: '#FAF4E6',
                    border: '1.5px solid #1F2922',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#1F2922',
                  }}
                  formatter={(val) => [`${Number(val).toLocaleString()} pts`, 'Total Score']}
                />
                <Bar dataKey="score" radius={[4, 4, 0, 0]} maxBarSize={54} stroke="#1F2922" strokeWidth={1}>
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
              <h2 className="font-display-soft text-xl font-bold text-[#1F2922]">10-Factor Profile</h2>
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
                        ? 'border-[#1F2922] bg-[#E8DCC2] text-[#1F2922]'
                        : 'border-[#CBBBA0] text-[#66614F] hover:text-[#1F2922]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40"
                      style={{ backgroundColor: active ? s.player.color : '#CBBBA0' }}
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
                <PolarGrid stroke="rgba(31,41,34,0.18)" />
                <PolarAngleAxis dataKey="factor" tick={{ fill: '#434B3E', fontSize: 11 }} />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 50]}
                  tick={{ fill: '#66614F', fontSize: 10 }}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FAF4E6',
                    border: '1.5px solid #1F2922',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#1F2922',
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
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Scatter Plot */}
      <div className="mt-6 atlas-plate rounded-xl p-6">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922]">
              Price vs. Score
            </h2>
          </div>
          <div className="text-xs font-mono-tabular font-semibold text-[#434B3E]">
            Avg {analytics.poolAvgScore} · Total ${analytics.totalMoneySpent.toLocaleString()}
          </div>
        </div>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 20, left: -4, bottom: 16 }}>
              <CartesianGrid stroke="rgba(31,41,34,0.12)" />
              <XAxis
                type="number"
                dataKey="price"
                name="Price"
                unit="$"
                tick={{ fill: '#434B3E', fontSize: 11 }}
                axisLine={{ stroke: '#8F7F63' }}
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
                tick={{ fill: '#434B3E', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <ZAxis range={[105, 105]} />
              <ReferenceLine
                y={analytics.poolAvgScore}
                stroke="#B84A35"
                strokeDasharray="4 4"
                strokeOpacity={0.65}
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: 'rgba(31,41,34,0.35)' }}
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
                    <div className="rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6] p-3 text-xs shadow-[2px_3px_0_rgba(31,41,34,0.2)]">
                      <div className="font-display text-sm font-bold text-[#1F2922]">{d.name}</div>
                      <div className="text-[#66614F]">
                        {isCountries ? d.ownerName : `${d.country} · ${d.ownerName}`}
                      </div>
                      <div className="mt-2 space-y-1 font-mono-tabular">
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F]">Score:</span>
                          <span className="font-bold text-[#1F2922]">{d.score} / 500</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F]">Paid:</span>
                          <span className="text-[#1F2922]">{d.isFree ? '$0 Free' : `$${d.price}`}</span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-[#66614F]">Expected Bid:</span>
                          <span className="font-bold" style={{ color: accentHex }}>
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
                    stroke="#1F2922"
                    strokeWidth={1}
                    fillOpacity={0.92}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Tabbed Explorer */}
      <section className="mt-10">
        <div className="flex flex-col gap-4 pb-4 atlas-rule-b sm:flex-row sm:items-center sm:justify-between">
          <AtlasSegmented<ExplorerTab>
            value={activeTab}
            onChange={setActiveTab}
            accent={isCountries ? 'ocean' : 'forest'}
            options={[
              { value: 'cities', label: `${unitSingular}-Wise` },
              { value: 'factors', label: 'Factor Matrix' },
              { value: 'unsold', label: 'Passed', count: `${state.unsoldHistory.length}` },
            ]}
          />

          {activeTab === 'cities' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlayerFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  playerFilter === 'all'
                    ? 'bg-[#1F2922] text-[#FAF4E6]'
                    : 'text-[#434B3E] hover:bg-[#E8DCC2]'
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
                      ? 'bg-[#1F2922] text-[#FAF4E6]'
                      : 'text-[#434B3E] hover:bg-[#E8DCC2]'
                  }`}
                >
                  {s.player.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {activeTab === 'cities' && (
          <div className="mt-4 atlas-plate rounded-xl overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="atlas-rule-b bg-[#EFE5CE]/60 text-xs font-semibold text-[#434B3E]">
                <tr>
                  <th className="px-5 py-3.5">{unitSingular}</th>
                  <th className="px-5 py-3.5">Owner</th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Lot" active={sortKey === 'lotNumber'} dir={sortDir} onClick={() => handleSort('lotNumber')} />
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Score (Est.)" active={sortKey === 'total'} dir={sortDir} onClick={() => handleSort('total')} />
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Paid" active={sortKey === 'price'} dir={sortDir} onClick={() => handleSort('price')} />
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <SortHeader label="Value Gap" active={sortKey === 'valueGap'} dir={sortDir} onClick={() => handleSort('valueGap')} />
                  </th>
                  <th className="w-10 px-3 py-3.5" aria-label="Expand details" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBBBA0]/60">
                {filteredCities.map((item) => {
                  const isOpen = expandedCityId === item.city.id;
                  return (
                    <Fragment key={item.city.id}>
                      <tr
                        onClick={() => {
                          audio.playClick();
                          setExpandedCityId(isOpen ? null : item.city.id);
                        }}
                        className="cursor-pointer hover:bg-[#EFE5CE]/40 transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CountryFlag
                              country={item.city.country}
                              isoCode={item.city.isoCode}
                              className="h-4 w-6 rounded-[2px] border border-[#1F2922]/25 shrink-0"
                            />
                            <div>
                              <div className="font-semibold text-[#1F2922]">{item.city.name}</div>
                              <div className="text-xs text-[#66614F]">
                                {isCountries ? item.city.region : `${item.city.country} · ${item.city.region}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 text-xs font-medium text-[#434B3E]">
                            <span
                              className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40 shrink-0"
                              style={{ backgroundColor: item.ownerColor }}
                              aria-hidden="true"
                            />
                            <span>{item.ownerName}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-xs text-[#66614F]">
                          #{item.lotNumber}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                          <span className="font-bold text-[#1F2922]">{item.city.total}</span>
                          <span className="ml-1.5 text-xs font-semibold" style={{ color: accentHex }}>
                            (${item.fairValue})
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-[#434B3E]">
                          {item.isFreeAutoAward ? '$0 Free' : `$${item.price}`}
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-mono-tabular font-semibold ${
                            item.valueGap > 0
                              ? 'text-[#2E5A3E]'
                              : item.valueGap < 0
                                ? 'text-[#B84A35]'
                                : 'text-[#66614F]'
                          }`}
                        >
                          {item.valueGap >= 0 ? `+$${item.valueGap}` : `-$${Math.abs(item.valueGap)}`}
                        </td>
                        <td className="px-3 py-3.5 text-[#66614F]">
                          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#EFE5CE]/45">
                          <td colSpan={7} className="px-5 py-5">
                            <div className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
                              {FACTORS.map((f) => {
                                const val = item.city.scores[f.index];
                                return (
                                  <div key={f.key}>
                                    <div className="flex items-center justify-between text-xs mb-1">
                                      <span className="text-[#434B3E] truncate pr-2">{f.shortLabel}</span>
                                      <span className="font-mono-tabular font-bold text-[#1F2922]">{val}</span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#D7C9AC]">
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
          <div className="mt-4 atlas-plate rounded-xl overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="atlas-rule-b bg-[#EFE5CE]/60 text-xs font-semibold text-[#434B3E]">
                <tr>
                  <th className="px-5 py-3.5">Factor (max {maxFactorScore} / team)</th>
                  {analytics.standings.map((s) => (
                    <th key={s.player.id} className="px-5 py-3.5 text-right">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/40"
                          style={{ backgroundColor: s.player.color }}
                          aria-hidden="true"
                        />
                        <span>{s.player.name}</span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBBBA0]/60">
                {FACTORS.map((f) => {
                  const leaderVal = analytics.factorLeaders[f.index]?.value ?? -1;
                  return (
                    <tr key={f.key} className="hover:bg-[#EFE5CE]/35 transition-colors">
                      <td className="px-5 py-3.5 font-semibold text-[#1F2922]">{f.label}</td>
                      {analytics.standings.map((s) => {
                        const val = s.factorSums[f.index];
                        const avg = s.factorAverages[f.index];
                        const isLeader = val === leaderVal;
                        return (
                          <td key={s.player.id} className="px-5 py-3.5 text-right font-mono-tabular">
                            <span
                              className={isLeader ? 'font-bold' : 'text-[#434B3E]'}
                              style={isLeader ? { color: accentHex } : undefined}
                            >
                              {val}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[#66614F]">({avg})</span>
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
              <p className="text-sm text-[#434B3E]">
                Every lot found a buyer — zero {unitPlural.toLowerCase()} went unsold.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {state.unsoldHistory.map((item) => (
                  <div
                    key={`${item.city.id}-${item.lotNumber}`}
                    className="flex items-center justify-between rounded-lg border border-[#CBBBA0] bg-[#FCF8EE] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag
                        country={item.city.country}
                        isoCode={item.city.isoCode}
                        className="h-4 w-6 rounded-[2px] border border-[#1F2922]/20 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-base font-bold text-[#1F2922]">
                          {item.city.name}
                        </div>
                        <div className="text-xs text-[#66614F]">
                          {isCountries ? item.city.region : item.city.country} · Lot #{item.lotNumber}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-base font-bold" style={{ color: accentHex }}>
                        {item.city.total}
                      </div>
                      <div className="text-[11px] text-[#66614F]">/ 500</div>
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
            <h2 className="font-display-soft text-xl font-bold text-[#1F2922]">
              Past Champions
            </h2>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                clearMatchHistory();
                setHistoryRecords([]);
              }}
              className="text-xs font-medium text-[#66614F] hover:text-[#B84A35] transition-colors"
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
                  <div className="font-semibold text-sm text-[#1F2922] truncate">
                    {rec.championName}
                  </div>
                  <div className="text-[#66614F] truncate">
                    {rec.playedAt} · {rec.mode === 'countries' ? 'Countries' : 'Cities'} · {rec.playerCount}p
                  </div>
                </div>
                <div className="text-right font-mono-tabular shrink-0">
                  <div className="font-bold text-sm text-[#1F2922]">
                    {rec.championScore.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[#66614F] truncate max-w-[90px]">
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
      ? 'text-[#2E5A3E]'
      : tone === 'terracotta'
        ? 'text-[#B84A35]'
        : 'text-[#1E4D6B]';

  return (
    <div className="atlas-plate-soft rounded-xl p-5 flex flex-col justify-between">
      <div>
        <div className={`text-xs font-bold ${toneColor}`}>{label}</div>
        <div className="mt-3 flex items-center gap-2.5">
          {valuation && (
            <CountryFlag
              country={valuation.city.country}
              isoCode={valuation.city.isoCode}
              className="h-4 w-6 rounded-[2px] border border-[#1F2922]/25 shrink-0"
            />
          )}
          <div className="font-display-soft text-2xl font-bold text-[#1F2922] truncate">
            {valuation ? valuation.city.name : '—'}
          </div>
        </div>
        <div className="mt-1 text-xs text-[#66614F]">
          {valuation ? valuation.city.country : ''}
        </div>
      </div>
      <div className="mt-6 pt-3 atlas-rule-t">
        <div className={`font-mono-tabular text-lg font-bold ${toneColor}`}>{metric}</div>
        <div className="mt-0.5 text-xs text-[#434B3E]">{subtext}</div>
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
      className={`inline-flex items-center gap-1 hover:text-[#1F2922] transition-colors ${
        active ? 'text-[#B84A35]' : ''
      }`}
    >
      <span>{label}</span>
      {active && <span className="text-[10px]">{dir === 'desc' ? '↓' : '↑'}</span>}
    </button>
  );
}
