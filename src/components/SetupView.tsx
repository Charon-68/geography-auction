import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Shuffle } from 'lucide-react';
import { CITY_STATS } from '../data/cities';
import { COUNTRY_STATS } from '../data/countries';
import {
  CITIES_PER_PLAYER,
  FACTORS,
  GameMode,
  PLAYER_COLORS,
  STARTING_BUDGET,
} from '../types/game';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { WorldAtlasMap } from './WorldAtlasMap';
import { audio } from '../utils/sound';

const DEFAULT_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora', 'Elena', 'Marcus', 'Nadia', 'Leo'];

interface SetupViewProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  initialNames: string[];
  onStart: (names: string[], mode: GameMode) => void;
}

export function SetupView({ mode, onModeChange, initialNames, onStart }: SetupViewProps) {
  const [playerCount, setPlayerCount] = useState<number>(
    initialNames.length >= 2 && initialNames.length <= 8 ? initialNames.length : 4
  );
  const [names, setNames] = useState<string[]>(() => {
    const base = [...initialNames];
    while (base.length < 8) {
      base.push(DEFAULT_NAMES[base.length] ?? `Player ${base.length + 1}`);
    }
    return base;
  });

  const isCountries = mode === 'countries';
  const stats = isCountries ? COUNTRY_STATS : CITY_STATS;
  const unitLabel = isCountries ? 'countries' : 'cities';
  const totalLots = playerCount * CITIES_PER_PLAYER;

  const handleNameChange = (idx: number, val: string) => {
    setNames((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleShuffleNames = () => {
    setNames((prev) => {
      const active = prev.slice(0, playerCount);
      for (let i = active.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [active[i], active[j]] = [active[j], active[i]];
      }
      return [...active, ...prev.slice(playerCount)];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalNames = names
      .slice(0, playerCount)
      .map((n, i) => n.trim() || `Player ${i + 1}`);
    onStart(finalNames, mode);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left: Title, Mode Toggle & World Atlas */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-between lg:col-span-7"
          >
            <div>
              <h1
                className="font-display-soft font-bold tracking-tight text-[#1F2922] leading-[1.03]"
                style={{ fontSize: 'clamp(2.5rem, 4.9vw, 4.15rem)', textWrap: 'balance' }}
              >
                {isCountries ? 'World Countries Auction.' : 'World Cities Auction.'}
              </h1>

              <div className="mt-6">
                <AtlasSegmented<GameMode>
                  value={mode}
                  onChange={onModeChange}
                  accent={isCountries ? 'ocean' : 'forest'}
                  options={[
                    { value: 'cities', label: 'Cities', count: `${CITY_STATS.total}` },
                    { value: 'countries', label: 'Countries', count: `${COUNTRY_STATS.total}` },
                  ]}
                />
              </div>
            </div>

            <div className="mt-7">
              <WorldAtlasMap
                highlightIsoCode={isCountries ? 'JP' : 'IT'}
                highlightCountryName={isCountries ? 'Japan' : 'Italy'}
                className="aspect-[960/460] shadow-[4px_5px_0_rgba(31,41,34,0.12)]"
              />
            </div>
          </motion.div>

          {/* Right: Player Ledger */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="atlas-plate h-full rounded-xl p-6 sm:p-8 flex flex-col">
              <form
                onSubmit={handleSubmit}
                id="setup-form"
                className="flex h-full flex-col justify-between"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
                    <h2 className="font-display-soft text-2xl font-bold text-[#1F2922]">Players</h2>
                    <span className="font-mono-tabular text-xs font-medium text-[#66614F] whitespace-nowrap">
                      {totalLots} {unitLabel}
                    </span>
                  </div>

                  <div className="mt-6">
                    <div className="grid grid-cols-7 gap-1.5 rounded-xl border-[1.5px] border-[#1F2922] bg-[#E8DCC2] p-1">
                      {[2, 3, 4, 5, 6, 7, 8].map((count) => {
                        const active = count === playerCount;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => {
                              audio.playClick();
                              setPlayerCount(count);
                            }}
                            className={`h-10 rounded-lg font-mono-tabular text-sm font-bold transition-colors ${
                              active
                                ? isCountries
                                  ? 'bg-[#1E4D6B] text-[#FAF4E6] border border-[#1F2922]'
                                  : 'bg-[#2E5A3E] text-[#FAF4E6] border border-[#1F2922]'
                                : 'text-[#434B3E] hover:text-[#1F2922] hover:bg-[#FAF4E6]/70'
                            }`}
                          >
                            {count}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-6">
                    <div className="flex items-center justify-end mb-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          audio.playClick();
                          handleShuffleNames();
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D6B] hover:text-[#B84A35] transition-colors whitespace-nowrap"
                      >
                        <Shuffle className="h-3 w-3" />
                        <span>Shuffle</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {Array.from({ length: playerCount }).map((_, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2.5 rounded-lg border-[1.5px] border-[#BFA988] bg-[#FCF8EE] px-3 py-2.5 focus-within:border-[#1F2922] transition-colors"
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 shrink-0"
                            style={{ backgroundColor: PLAYER_COLORS[idx % PLAYER_COLORS.length] }}
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={names[idx] ?? ''}
                            maxLength={22}
                            onChange={(e) => handleNameChange(idx, e.target.value)}
                            placeholder={`Player ${idx + 1}`}
                            aria-label={`Player ${idx + 1} name`}
                            className="w-full bg-transparent text-sm font-medium text-[#1F2922] placeholder-[#8F7F63] focus:outline-none"
                          />
                          <span className="font-mono-tabular text-[11px] text-[#8F7F63] shrink-0">
                            {idx + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-5 atlas-rule-t">
                  <AtlasButton
                    type="submit"
                    variant={isCountries ? 'ocean' : 'forest'}
                    size="lg"
                    className="w-full text-base"
                  >
                    <span>Start Auction</span>
                    <ArrowRight className="h-4 w-4" />
                  </AtlasButton>
                </div>
              </form>
            </div>
          </motion.div>
        </div>

        {/* Minimal Numbers Strip */}
        <div className="mt-10 grid grid-cols-2 gap-y-5 gap-x-8 py-6 atlas-rule-t atlas-rule-b sm:grid-cols-4">
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922]">
              {stats.total}
            </div>
            <div className="mt-1 text-xs text-[#66614F]">
              {isCountries ? 'Countries' : 'Cities'}
            </div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922]">
              ${STARTING_BUDGET.toLocaleString()}
            </div>
            <div className="mt-1 text-xs text-[#66614F]">Budget</div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922]">
              {CITIES_PER_PLAYER}
            </div>
            <div className="mt-1 text-xs text-[#66614F]">Per player</div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922]">
              3,000
            </div>
            <div className="mt-1 text-xs text-[#66614F]">Max score</div>
          </div>
        </div>
      </section>

      {/* Scoring Factors Index */}
      <section id="scoring-factors" className="mx-auto max-w-[1440px] px-4 pt-4 pb-16 sm:px-6 lg:px-10">
        <div className="flex items-baseline justify-between gap-4 pb-5 atlas-rule-b">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922]">Scoring Factors</h2>
          <span className="font-mono-tabular text-xs text-[#66614F]">50 each · 500 max</span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-8 gap-y-4">
          {FACTORS.map((f, idx) => (
            <div key={f.key} className="pb-3.5 atlas-rule-b flex items-baseline gap-2.5">
              <span className="font-mono-tabular text-xs font-semibold text-[#B84A35]">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="text-sm font-semibold text-[#1F2922]">{f.label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
