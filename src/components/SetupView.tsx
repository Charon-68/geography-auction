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
import { GlassPanel, GlassSegmented, JellyButton } from './LiquidGlass';
import { MeridianMark } from './MeridianLogo';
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
  const accentHex = isCountries ? '#5AC8FA' : '#D4AF37';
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
      {/* Hero & Liquid Glass Setup Split (floats directly over 3D pitch-black starfield globe) */}
      <section className="relative">
        <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
            {/* Editorial Headline Column */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col justify-between lg:col-span-7"
            >
              <div>
                <div className="inline-flex items-center gap-2.5 text-sm font-medium" style={{ color: accentHex }}>
                  <MeridianMark size={20} accent={accentHex} />
                  <span>{isCountries ? 'Sovereign Nations Edition' : 'Global Metropolises Edition'}</span>
                </div>
                <h1
                  className="font-display mt-5 font-semibold tracking-tight text-white leading-[1.04]"
                  style={{ fontSize: 'clamp(2.85rem, 5.6vw, 4.75rem)', textWrap: 'balance' }}
                >
                  {isCountries
                    ? 'Own the nations that shape the globe.'
                    : 'Bid blindly on the world’s greatest cities.'}
                </h1>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-[#C7CDD8]">
                  Gather around one laptop for a live 3D liquid-glass auction. Watch the flag rise,
                  hear the gavel count <em>“1, 2, 3 — Sold!”</em>, and unseal every hidden rating
                  against its fair expected bid.
                </p>

                {/* Prominent Cities / Countries Liquid Glass Toggle */}
                <div className="mt-8">
                  <div className="text-xs text-[#98A2B3] mb-2.5">Auction Mode</div>
                  <GlassSegmented<GameMode>
                    value={mode}
                    onChange={onModeChange}
                    layoutId="setup-mode-switch"
                    accent={isCountries ? 'cyan' : 'gold'}
                    options={[
                      { value: 'cities', label: 'Cities', badge: `${CITY_STATS.total}` },
                      { value: 'countries', label: 'Countries', badge: `${COUNTRY_STATS.total}` },
                    ]}
                  />
                </div>
              </div>

              <div className="mt-12 pt-8 hairline-t">
                <div className="grid grid-cols-2 gap-y-6 gap-x-8 sm:grid-cols-4">
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-white">
                      {stats.total}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">
                      {isCountries ? 'Countries' : 'World cities'}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-white">
                      ${STARTING_BUDGET.toLocaleString()}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Starting purse</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-white">
                      {CITIES_PER_PLAYER}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Picks per player</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-white">
                      3,000
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Max team score</div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Right Column: Liquid Glass Table Setup */}
            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <GlassPanel accent={isCountries ? 'cyan' : 'gold'} className="h-full p-6 sm:p-8">
                <form
                  onSubmit={handleSubmit}
                  id="setup-form"
                  className="flex h-full flex-col justify-between"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-4 pb-5 hairline-b">
                      <h2 className="font-display text-2xl font-semibold text-white">
                        Configure Table
                      </h2>
                      <span className="font-mono-tabular text-xs text-[#98A2B3] whitespace-nowrap">
                        {totalLots} {unitLabel} drawn
                      </span>
                    </div>

                    {/* Player Count Selector */}
                    <div className="mt-6">
                      <label className="block text-xs font-medium text-[#98A2B3] mb-2.5">
                        Number of Players
                      </label>
                      <div className="grid grid-cols-7 gap-1.5 rounded-2xl bg-black/55 p-1 border border-white/[0.08]">
                        {[2, 3, 4, 5, 6, 7, 8].map((count) => {
                          const active = count === playerCount;
                          return (
                            <motion.button
                              key={count}
                              type="button"
                              whileTap={{ scaleX: 1.09, scaleY: 0.88 }}
                              transition={{ type: 'spring', stiffness: 600, damping: 18 }}
                              onClick={() => {
                                audio.playClick();
                                setPlayerCount(count);
                              }}
                              className={`h-10 rounded-xl font-mono-tabular text-sm font-semibold transition-colors ${
                                active
                                  ? isCountries
                                    ? 'bg-gradient-to-b from-[#8CE0FF] to-[#46B8F2] text-[#04101A]'
                                    : 'bg-gradient-to-b from-[#F5D97D] to-[#C89D28] text-[#090C11]'
                                  : 'text-[#98A2B3] hover:text-white hover:bg-white/[0.08]'
                              }`}
                            >
                              {count}
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Player Names Grid */}
                    <div className="mt-6">
                      <div className="flex items-center justify-between mb-2.5">
                        <label className="text-xs font-medium text-[#98A2B3]">Player Names</label>
                        <button
                          type="button"
                          onClick={() => {
                            audio.playClick();
                            handleShuffleNames();
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-[#98A2B3] hover:text-white transition-colors whitespace-nowrap"
                        >
                          <Shuffle className="h-3 w-3" />
                          <span>Shuffle order</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {Array.from({ length: playerCount }).map((_, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2.5 rounded-xl bg-black/55 px-3 py-2.5 border border-white/[0.1] focus-within:border-white/35 transition-colors"
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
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
                              className="w-full bg-transparent text-sm text-white placeholder-[#6B7685] focus:outline-none"
                            />
                            <span className="font-mono-tabular text-[11px] text-[#6B7685] shrink-0">
                              P{idx + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 pt-5 hairline-t">
                    <div className="mb-4 flex items-center justify-between text-xs text-[#98A2B3]">
                      <span>Start $10 · Increment $10</span>
                      <span>Voice & Gavel FX</span>
                    </div>
                    <JellyButton
                      type="submit"
                      variant={isCountries ? 'cyan' : 'primary'}
                      size="lg"
                      className="w-full"
                    >
                      <span>Start {isCountries ? 'Countries' : 'Cities'} Auction</span>
                      <ArrowRight className="h-4 w-4" />
                    </JellyButton>
                  </div>
                </form>
              </GlassPanel>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Editorial Rules Overview */}
      <section id="how-it-works" className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <GlassPanel className="p-6" accent="neutral">
            <p className="font-mono-tabular text-xs" style={{ color: accentHex }}>01</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-white">
              Dual World Databases
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Flip instantly between {CITY_STATS.total} world cities and {COUNTRY_STATS.total}{' '}
              sovereign countries, each balanced across high, medium, and wildcard tiers.
            </p>
          </GlassPanel>
          <GlassPanel className="p-6" accent="neutral">
            <p className="font-mono-tabular text-xs" style={{ color: accentHex }}>02</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-white">
              Real Auction Drama
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Every lot reveals with its flag behind the glass. Live auctioneer audio counts “1,
              2, 3 — Sold!” while remaining auto-picks reveal one by one with suspense.
            </p>
          </GlassPanel>
          <GlassPanel className="p-6" accent="neutral">
            <p className="font-mono-tabular text-xs" style={{ color: accentHex }}>03</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-white">
              Fair Bid Comparison
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Each unsealed score spotlights the active lot and displays the expected fair bid in
              brackets right beside what you actually paid for instant brag rights.
            </p>
          </GlassPanel>
        </div>
      </section>

      {/* The 10 Hidden Factors */}
      <section id="scoring-factors" className="mx-auto max-w-[1440px] px-4 pb-20 sm:px-6 lg:px-10">
        <GlassPanel className="p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-6 hairline-b">
            <div>
              <h2 className="font-display text-3xl font-semibold text-white">
                Ten Equal Factors
              </h2>
              <p className="mt-2 text-sm text-[#98A2B3] max-w-xl">
                Every city and country is credibly rated out of 50 per factor — rewarding sharp
                global knowledge while letting dark-horse picks surge in key categories.
              </p>
            </div>
            <p className="font-mono-tabular text-sm text-[#98A2B3]">
              500 max / lot · 3,000 max / team
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-8 gap-y-5">
            {FACTORS.map((f, idx) => (
              <div key={f.key} className="pb-4 hairline-b">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-tabular text-xs" style={{ color: accentHex }}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="font-mono-tabular text-xs text-[#6B7685]">50 pts</span>
                </div>
                <p className="mt-2 text-sm font-medium text-[#F5F2EB]">{f.label}</p>
              </div>
            ))}
          </div>
        </GlassPanel>
      </section>
    </div>
  );
}
