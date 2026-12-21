import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Shuffle } from 'lucide-react';
import { CITY_STATS } from '../data/cities';
import { CITIES_PER_PLAYER, FACTORS, PLAYER_COLORS, STARTING_BUDGET } from '../types/game';

const HERO_IMG = '/src/assets/images/city_capital_hero_1797846665001.jpg';

const DEFAULT_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora', 'Elena', 'Marcus', 'Nadia', 'Leo'];

interface SetupViewProps {
  initialNames: string[];
  onStart: (names: string[]) => void;
}

export function SetupView({ initialNames, onStart }: SetupViewProps) {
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
  const [imgError, setImgError] = useState(false);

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
    onStart(finalNames);
  };

  const totalLots = playerCount * CITIES_PER_PLAYER;

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Hero & Live Setup Split */}
      <section className="relative overflow-hidden hairline-b">
        {/* Atmospheric Dusk Skyline Backdrop */}
        <div className="absolute inset-0 z-0">
          {!imgError ? (
            <img
              src={HERO_IMG}
              alt="Aerial skyline of a global metropolis at blue hour"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover object-center opacity-55"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#0F1826] via-[#090C11] to-[#1A140B]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#090C11] via-[#090C11]/82 to-[#090C11]/68" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090C11] via-transparent to-[#090C11]/55" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1440px] px-6 py-14 lg:px-10 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Editorial Headline Column */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col justify-between lg:col-span-7"
            >
              <div>
                <p className="text-sm text-[#D4AF37] font-medium tracking-wide">
                  Live Local Multiplayer Auction
                </p>
                <h1
                  className="font-display mt-4 font-semibold tracking-tight text-[#F5F2EB] leading-[1.06]"
                  style={{ fontSize: 'clamp(2.75rem, 5.2vw, 4.5rem)', textWrap: 'balance' }}
                >
                  Bid blindly on the world’s greatest cities.
                </h1>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-[#C7CDD8]">
                  Gather around one laptop for an IPL-style bidding war. Only the city name and
                  country hit the stage—every score stays sealed across ten realistic factors until
                  the final hammer drops.
                </p>
              </div>

              <div className="mt-12 pt-8 hairline-t">
                <div className="grid grid-cols-2 gap-y-6 gap-x-8 sm:grid-cols-4">
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#F5F2EB]">
                      {CITY_STATS.total}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">World cities</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#F5F2EB]">
                      ${STARTING_BUDGET.toLocaleString()}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Starting purse</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#F5F2EB]">
                      {CITIES_PER_PLAYER}
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Cities per team</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-2xl font-semibold text-[#F5F2EB]">
                      3,000
                    </div>
                    <div className="mt-1 text-xs text-[#98A2B3]">Max team score</div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Right Column: Clean Auction Table Setup Card */}
            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <form
                onSubmit={handleSubmit}
                id="setup-form"
                className="flex h-full flex-col justify-between rounded-xl bg-[#11161F]/92 p-6 sm:p-8 hairline-border backdrop-blur-md"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 pb-5 hairline-b">
                    <h2 className="font-display text-2xl font-semibold text-[#F5F2EB]">
                      Configure Table
                    </h2>
                    <span className="font-mono-tabular text-xs text-[#98A2B3] whitespace-nowrap">
                      {totalLots} cities drawn
                    </span>
                  </div>

                  {/* Player Count Selector */}
                  <div className="mt-6">
                    <label className="block text-xs font-medium text-[#98A2B3] mb-2.5">
                      Number of Players
                    </label>
                    <div className="grid grid-cols-7 gap-1.5 rounded-lg bg-[#090C11] p-1">
                      {[2, 3, 4, 5, 6, 7, 8].map((count) => {
                        const active = count === playerCount;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setPlayerCount(count)}
                            className={`h-10 rounded-md font-mono-tabular text-sm font-semibold transition-colors ${
                              active
                                ? 'bg-[#D4AF37] text-[#090C11]'
                                : 'text-[#98A2B3] hover:text-[#F5F2EB] hover:bg-[#F5F2EB]/6'
                            }`}
                          >
                            {count}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Player Names Grid */}
                  <div className="mt-6">
                    <div className="flex items-center justify-between mb-2.5">
                      <label className="text-xs font-medium text-[#98A2B3]">
                        Player Names
                      </label>
                      <button
                        type="button"
                        onClick={handleShuffleNames}
                        className="inline-flex items-center gap-1.5 text-xs text-[#98A2B3] hover:text-[#D4AF37] transition-colors whitespace-nowrap"
                      >
                        <Shuffle className="h-3 w-3" />
                        <span>Shuffle order</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {Array.from({ length: playerCount }).map((_, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2.5 rounded-lg bg-[#090C11] px-3 py-2 hairline-border focus-within:border-[#D4AF37]/70 transition-colors"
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
                            className="w-full bg-transparent text-sm text-[#F5F2EB] placeholder-[#6B7685] focus:outline-none"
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
                    <span>Starting bid $10 · Increment $10</span>
                    <span>No timer</span>
                  </div>
                  <button
                    type="submit"
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 text-sm font-semibold text-[#090C11] transition-all hover:bg-[#E5C55C] active:scale-[0.99]"
                  >
                    <span>Start Auction</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Editorial Rules Overview */}
      <section id="how-it-works" className="mx-auto max-w-[1440px] px-6 py-16 lg:px-10">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
          <div>
            <p className="font-mono-tabular text-xs text-[#D4AF37]">01</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-[#F5F2EB]">
              Balanced Mystery Pool
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Each session draws a fresh, balanced mix of famous capitals, regional hubs, and
              lesser-known wildcards from {CITY_STATS.total} real cities across{' '}
              {CITY_STATS.regions.length} world regions.
            </p>
          </div>
          <div>
            <p className="font-mono-tabular text-xs text-[#D4AF37]">02</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-[#F5F2EB]">
              Live IPL-Style Bidding
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Previous winners open the next lot. Raise by $10 increments or enter custom jumps,
              pass out strategically, or let everyone pass to discard a city for a replacement.
            </p>
          </div>
          <div>
            <p className="font-mono-tabular text-xs text-[#D4AF37]">03</p>
            <h3 className="font-display mt-2 text-xl font-semibold text-[#F5F2EB]">
              Dramatic Score Reveal
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#98A2B3]">
              Once every portfolio holds six cities, unseal every hidden rating one by one. Inspect
              radar comparisons, MVP city, best bargain, worst purchase, and unsold gems.
            </p>
          </div>
        </div>
      </section>

      {/* The 10 Hidden Factors */}
      <section
        id="scoring-factors"
        className="mx-auto max-w-[1440px] px-6 pb-20 lg:px-10"
      >
        <div className="pt-14 hairline-t">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-3xl font-semibold text-[#F5F2EB]">
                Ten Equal Factors
              </h2>
              <p className="mt-2 text-sm text-[#98A2B3] max-w-xl">
                Every city is credibly rated out of 50 per factor — rewards sharp global judgment
                while letting underrated gems shine in specific categories.
              </p>
            </div>
            <p className="font-mono-tabular text-sm text-[#98A2B3]">
              500 max / city · 3,000 max / team
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-8 gap-y-5">
            {FACTORS.map((f, idx) => (
              <div key={f.key} className="pb-4 hairline-b">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-tabular text-xs text-[#D4AF37]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="font-mono-tabular text-xs text-[#6B7685]">50 pts</span>
                </div>
                <p className="mt-2 text-sm font-medium text-[#F5F2EB]">{f.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
