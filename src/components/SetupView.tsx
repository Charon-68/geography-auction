import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Bot, Gavel, MapPin, Minus, Plus, Shuffle, User, Users, type LucideIcon } from 'lucide-react';
import { CITY_STATS } from '../data/cities';
import { COUNTRY_STATS } from '../data/countries';
import { shuffle } from '../engine/auction';
import { COMMISSIONS } from '../engine/commissions';
import { DAILY_BUDGET, DAILY_PICKS, dailyMode, getUtcDayKey } from '../engine/daily';
import {
  AuctionGameState,
  CommissionId,
  FACTORS,
  GameMode,
  PLAYER_COLORS,
  PlayFormat,
} from '../types/game';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { CommissionPicker } from './Commission';
import { GamePicker } from './GamePicker';
import { DailyGames } from './DailyGames';
import { DailyPanel, type DailyPlay } from './DailyView';
import { HowToPlay } from './HowToPlay';
import { OnlineEntryCard } from './OnlineLobby';
import { describeMatch, ResumeCard } from './ResumeCard';
import { WorldAtlasMap } from './WorldAtlasMap';
import { audio } from '../utils/sound';
import type { GameId } from '../engine/crew';
import type { RoomSettings } from '../types/multiplayer';

const DEFAULT_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora', 'Elena', 'Marcus', 'Nadia', 'Leo'];
const BUDGET_PRESETS = [500, 1000, 1500, 2000];
const MIN_PICKS = 2;
const MAX_PICKS = 12;

interface SetupViewProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  commission: CommissionId;
  onCommissionChange: (id: CommissionId) => void;
  hotPotato: boolean;
  onHotPotatoChange: (hotPotato: boolean) => void;
  /** A match this browser left unfinished. */
  unfinished: AuctionGameState | null;
  onResume: () => void;
  onDiscard: () => void;
  /** An online room this browser still has a seat in. */
  lastRoomCode: string | null;
  onRejoinRoom: () => void;
  onForgetRoom: () => void;
  initialBots: boolean[];
  onlineName: string;
  initialNames: string[];
  initialBudget: number;
  initialPicksPerPlayer: number;
  playFormat: PlayFormat;
  onPlayFormatChange: (format: PlayFormat) => void;
  initialRoomCode?: string;
  onlineBusy: boolean;
  onlineError: string | null;
  onClearOnlineError: () => void;
  onCreateOnlineRoom: (playerName: string, settings: Partial<RoomSettings>) => void;
  onJoinOnlineRoom: (roomCode: string, playerName: string) => void;
  onStart: (
    names: string[],
    mode: GameMode,
    startingBudget: number,
    picksPerPlayer: number,
    bots: boolean[]
  ) => void;
  onPlayDaily: (play: DailyPlay) => void;
  onOpenMapple: () => void;
  onOpenCrew: () => void;
  /** Under the name of Crew: what it is, or how far today is. */
  crewNote: string;
  /** Opens one of Meridian's own daily games. */
  onPlayOwn: (game: GameId) => void;
}

function GameCard({ icon: Icon, name, note, onOpen }: { icon: LucideIcon; name: string; note: string; onOpen: () => void }) {
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      onClick={() => {
        audio.playClick();
        onOpen();
      }}
      className="atlas-plate group flex w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left sm:px-5"
    >
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] bg-[#E2B857] text-[#161F29] dark:border-[#39485A] dark:bg-[#D9A744]">
        <Icon className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">{name}</span>
        <span className="block text-sm text-[#434B3E] dark:text-[#B8B09E]">{note}</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-[#1F2922] transition-transform group-hover:translate-x-1 dark:text-[#EAE3D2]" />
    </motion.button>
  );
}

export function SetupView({
  mode,
  onModeChange,
  commission,
  onCommissionChange,
  hotPotato,
  onHotPotatoChange,
  unfinished,
  onResume,
  onDiscard,
  lastRoomCode,
  onRejoinRoom,
  onForgetRoom,
  initialBots,
  onlineName,
  initialNames,
  initialBudget,
  initialPicksPerPlayer,
  playFormat,
  onPlayFormatChange,
  initialRoomCode = '',
  onlineBusy,
  onlineError,
  onClearOnlineError,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onStart,
  onPlayDaily,
  onOpenMapple,
  onOpenCrew,
  crewNote,
  onPlayOwn,
}: SetupViewProps) {
  const [playerCount, setPlayerCount] = useState<number>(
    initialNames.length >= 2 && initialNames.length <= 8 ? initialNames.length : 4
  );
  const [budgetInput, setBudgetInput] = useState<string>(String(initialBudget));
  const [picksPerPlayer, setPicksPerPlayer] = useState<number>(
    Math.max(MIN_PICKS, Math.min(MAX_PICKS, initialPicksPerPlayer))
  );
  const [names, setNames] = useState<string[]>(() => {
    const base = [...initialNames];
    while (base.length < 8) {
      base.push(DEFAULT_NAMES[base.length] ?? `Player ${base.length + 1}`);
    }
    return base;
  });

  const [bots, setBots] = useState<boolean[]>(() => Array.from({ length: 8 }, (_, i) => initialBots[i] ?? false));
  const people = bots.slice(0, playerCount).filter((b) => !b).length;

  const handlePlayerCount = (count: number) => {
    setPlayerCount(count);
    // Somebody has to play.
    setBots((prev) => (prev.slice(0, count).every(Boolean) ? prev.map((b, i) => b && i > 0) : prev));
  };

  const isDaily = playFormat === 'daily';
  const isCountries = (isDaily ? dailyMode(getUtcDayKey()) : mode) === 'countries';
  const stats = isCountries ? COUNTRY_STATS : CITY_STATS;
  const unitLabel = isCountries ? 'countries' : 'cities';
  const parsedBudget = Number(budgetInput);
  const effectiveBudget = Number.isFinite(parsedBudget) && parsedBudget >= 50
    ? Math.max(50, Math.min(50000, Math.round(parsedBudget / 10) * 10))
    : 1000;
  const totalLots = playerCount * picksPerPlayer;
  const shownPicks = isDaily ? DAILY_PICKS : picksPerPlayer;
  const shownCommission = isDaily ? 'classic' : commission;

  const handleNameChange = (idx: number, val: string) => {
    setNames((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleShuffleNames = () => {
    const seats = shuffle(names.slice(0, playerCount).map((name, i) => ({ name, bot: bots[i] })));
    setNames([...seats.map((seat) => seat.name), ...names.slice(playerCount)]);
    setBots([...seats.map((seat) => seat.bot), ...bots.slice(playerCount)]);
  };

  const toggleBot = (idx: number) => setBots((prev) => prev.map((b, i) => (i === idx ? !b : b)));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalNames = names
      .slice(0, playerCount)
      .map((n, i) => n.trim() || `Player ${i + 1}`);
    const safeMinBudget = Math.max(picksPerPlayer * 10, effectiveBudget);
    onStart(finalNames, mode, safeMinBudget, picksPerPlayer, bots.slice(0, playerCount));
  };

  const showAuction = () => {
    const title = document.getElementById('auction')!;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ behavior: 'smooth' });
  };
  const dailyGames = <DailyGames onPlayOwn={onPlayOwn} />;

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        {lastRoomCode && (
          <ResumeCard
            title={`You still have a seat in room ${lastRoomCode}`}
            detail="Your place is kept while the room is open."
            action="Rejoin"
            onResume={onRejoinRoom}
            onDiscard={onForgetRoom}
          />
        )}
        {unfinished && (
          <ResumeCard
            title="Carry on where you stopped?"
            detail={describeMatch(unfinished)}
            action="Resume match"
            onResume={onResume}
            onDiscard={onDiscard}
          />
        )}

        <div className="mb-8 grid gap-3 lg:grid-cols-3 lg:gap-4">
          <GameCard icon={Gavel} name="Auction" note="Bid for cities and countries." onOpen={showAuction} />
          <GameCard icon={MapPin} name="Mapple" note="The country quiz: names, places on the map and flags." onOpen={onOpenMapple} />
          <GameCard icon={Users} name="Crew" note={crewNote} onOpen={onOpenCrew} />
        </div>

        {/* Whoever comes with a room code wants the room first. */}
        {!initialRoomCode && dailyGames}

        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left: Title, Mode Toggle & World Atlas */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-start lg:col-span-7"
          >
            <div>
              <h1
                id="auction"
                tabIndex={-1}
                className="scroll-mt-20 outline-none font-display-soft font-bold tracking-tight text-[#1F2922] dark:text-[#EAE3D2] leading-[1.03]"
                style={{ fontSize: 'clamp(2.5rem, 4.9vw, 4.15rem)', textWrap: 'balance' }}
              >
                {isDaily ? 'Daily Meridian.' : `World ${isCountries ? 'Countries' : 'Cities'} ${hotPotato ? 'Hot Potato' : 'Auction'}.`}
              </h1>

              {!isDaily && <>
              <div className="mt-6">
                <GamePicker hotPotato={hotPotato} onChange={onHotPotatoChange} accent={isCountries ? 'ocean' : 'forest'} />
              </div>

              <div className="mt-5">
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

              <div className="mt-5">
                <CommissionPicker
                  value={commission}
                  onChange={onCommissionChange}
                  accent={isCountries ? 'ocean' : 'forest'}
                />
              </div>
              </>}
            </div>

            <div className="mt-7">
              <WorldAtlasMap
                highlightIsoCode={isCountries ? 'JP' : 'IT'}
                highlightCountryName={isCountries ? 'Japan' : 'Italy'}
                className="aspect-[960/460] shadow-[4px_5px_0_rgba(31,41,34,0.12)] dark:shadow-[4px_5px_0_rgba(0,0,0,0.45)]"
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
              <div className="mb-5">
                <AtlasSegmented<PlayFormat>
                  value={playFormat}
                  onChange={(next) => {
                    onClearOnlineError();
                    onPlayFormatChange(next);
                  }}
                  accent={isCountries ? 'ocean' : 'forest'}
                  options={[
                    { value: 'local', label: 'Pass & Play' },
                    { value: 'online', label: 'Online Room' },
                    { value: 'daily', label: 'Daily' },
                  ]}
                  className="[&>button]:px-2 sm:[&>button]:px-3.5"
                />
              </div>

              {!isDaily && <HowToPlay guide={hotPotato ? 'hotPotato' : 'auction'} className="mb-5 self-start" />}

              {isDaily ? (
                <DailyPanel onPlay={onPlayDaily} />
              ) : playFormat === 'online' ? (
                <OnlineEntryCard
                  settings={{ mode, commission, hotPotato, startingBudget: effectiveBudget, citiesPerPlayer: picksPerPlayer }}
                  defaultName={onlineName || names[0] || ''}
                  initialRoomCode={initialRoomCode}
                  busy={onlineBusy}
                  error={onlineError}
                  onClearError={onClearOnlineError}
                  onCreateRoom={onCreateOnlineRoom}
                  onJoinRoom={onJoinOnlineRoom}
                />
              ) : (
                <form
                  onSubmit={handleSubmit}
                  id="setup-form"
                  className="flex h-full flex-col justify-between"
                >
                <div>
                  <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
                    <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Players</h2>
                    <span className="font-mono-tabular text-xs font-medium text-[#66614F] dark:text-[#8A96A3] whitespace-nowrap">
                      {totalLots} {unitLabel}
                    </span>
                  </div>

                  <div className="mt-6">
                    <div className="grid grid-cols-7 gap-1.5 rounded-xl border-[1.5px] border-[#1F2922] dark:border-[#324152] bg-[#E8DCC2] dark:bg-[#0B1117] p-1">
                      {[2, 3, 4, 5, 6, 7, 8].map((count) => {
                        const active = count === playerCount;
                        return (
                          <button
                            key={count}
                            type="button"
                            aria-label={`${count} players`}
                            aria-pressed={active}
                            onClick={() => {
                              audio.playClick();
                              handlePlayerCount(count);
                            }}
                            className={`h-10 rounded-lg font-mono-tabular text-sm font-bold transition-colors ${
                              active
                                ? isCountries
                                  ? 'bg-[#1E4D6B] dark:bg-[#2B6E96] text-[#FAF4E6] border border-[#1F2922] dark:border-white/15'
                                  : 'bg-[#2E5A3E] dark:bg-[#3E7C58] text-[#FAF4E6] border border-[#1F2922] dark:border-white/15'
                                : 'text-[#434B3E] dark:text-[#9CA8B5] hover:text-[#1F2922] dark:hover:text-[#EAE3D2] hover:bg-[#FAF4E6]/70 dark:hover:bg-[#1C2733]'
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
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D6B] dark:text-[#7BB4D6] hover:text-[#A03D2A] dark:hover:text-[#E5B85B] transition-colors whitespace-nowrap"
                      >
                        <Shuffle className="h-3 w-3" />
                        <span>Shuffle</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {Array.from({ length: playerCount }).map((_, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2.5 rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] px-3 py-2.5 focus-within:border-[#1F2922] dark:focus-within:border-[#D9A744] transition-colors"
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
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
                            className="w-full bg-transparent text-sm font-medium text-[#1F2922] dark:text-[#EAE3D2] placeholder-[#8F7F63] dark:placeholder-[#6B7987] focus:outline-none"
                          />
                          <button
                            type="button"
                            role="switch"
                            aria-checked={bots[idx]}
                            aria-label={`Computer plays seat ${idx + 1}`}
                            title={bots[idx] ? 'Played by the computer' : 'Played by a person'}
                            disabled={!bots[idx] && people === 1}
                            onClick={() => {
                              audio.playClick();
                              toggleBot(idx);
                            }}
                            className={`-my-1 -mr-1.5 inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                              bots[idx]
                                ? 'bg-[#1E4D6B] text-[#FAF4E6] dark:bg-[#2B6E96]'
                                : 'bg-[#E8DCC2] text-[#434B3E] hover:bg-[#DECDA8] dark:bg-[#0B1117] dark:text-[#B8B09E] dark:hover:bg-[#222F3D]'
                            }`}
                          >
                            {bots[idx] ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                            {bots[idx] ? 'Computer' : 'Person'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {people > 1 && (
                    <p className="mt-3 text-xs text-[#66614F] dark:text-[#8A96A3]">
                      Playing alone? Tap <strong className="font-semibold">Person</strong> on the other seats and the computer takes them.
                    </p>
                  )}

                  {/* Shared Buy-in & Picks Per Player */}
                  <div className="mt-6 pt-5 atlas-rule-t grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="buy-in-input" className="block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-1.5">
                        Buy-in each
                      </label>
                      <div className="flex items-center rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] focus-within:border-[#1F2922] dark:focus-within:border-[#D9A744] transition-colors">
                        <span className="pl-3 font-mono-tabular text-sm font-semibold text-[#66614F] dark:text-[#8A96A3]">
                          $
                        </span>
                        <input
                          id="buy-in-input"
                          type="number"
                          min={Math.max(100, picksPerPlayer * 10)}
                          max={50000}
                          step={50}
                          value={budgetInput}
                          onChange={(e) => setBudgetInput(e.target.value)}
                          onBlur={() => setBudgetInput(String(Math.max(picksPerPlayer * 10, effectiveBudget)))}
                          className="h-10 w-full bg-transparent px-2 font-mono-tabular text-sm font-bold text-[#1F2922] dark:text-[#EAE3D2] focus:outline-none"
                        />
                      </div>
                      <div className="mt-1.5 flex items-center gap-1">
                        {BUDGET_PRESETS.map((amt) => {
                          const active = effectiveBudget === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => {
                                audio.playClick();
                                setBudgetInput(String(amt));
                              }}
                              className={`flex-1 rounded-md py-1 font-mono-tabular text-[11px] font-semibold transition-colors ${
                                active
                                  ? 'bg-[#1F2922] dark:bg-[#D9A744] text-[#FAF4E6] dark:text-[#161F29]'
                                  : 'bg-[#E8DCC2] dark:bg-[#0B1117] text-[#434B3E] dark:text-[#9CA8B5] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D]'
                              }`}
                            >
                              ${amt >= 1000 ? `${amt / 1000}k` : amt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-1.5">
                        {isCountries ? 'Countries each' : 'Cities each'}
                      </span>
                      <div className="flex items-center justify-between rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] p-1 h-[43px]">
                        <button
                          type="button"
                          disabled={picksPerPlayer <= MIN_PICKS}
                          onClick={() => {
                            audio.playClick();
                            setPicksPerPlayer((p) => Math.max(MIN_PICKS, p - 1));
                          }}
                          aria-label="Decrease picks per player"
                          className="inline-flex h-8 w-9 items-center justify-center rounded-md bg-[#E8DCC2] dark:bg-[#0B1117] text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>
                        <span className="font-mono-tabular text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                          {picksPerPlayer}
                        </span>
                        <button
                          type="button"
                          disabled={picksPerPlayer >= MAX_PICKS}
                          onClick={() => {
                            audio.playClick();
                            setPicksPerPlayer((p) => Math.min(MAX_PICKS, p + 1));
                          }}
                          aria-label="Increase picks per player"
                          className="inline-flex h-8 w-9 items-center justify-center rounded-md bg-[#E8DCC2] dark:bg-[#0B1117] text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>
                      </div>
                      <div className="mt-1.5 text-center font-mono-tabular text-[11px] text-[#66614F] dark:text-[#8A96A3]">
                        {totalLots} total {unitLabel}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-5 atlas-rule-t">
                  <AtlasButton
                    type="submit"
                    aria-keyshortcuts="Enter"
                    variant={isCountries ? 'ocean' : 'forest'}
                    size="lg"
                    className="w-full text-base"
                  >
                    <span>{hotPotato ? 'Start Game' : 'Start Auction'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </AtlasButton>
                </div>
              </form>
              )}
            </div>
          </motion.div>
        </div>

        {initialRoomCode && <div className="mt-10">{dailyGames}</div>}

        {/* Minimal Numbers Strip */}
        <div className="mt-10 grid grid-cols-2 gap-y-5 gap-x-8 py-6 atlas-rule-t atlas-rule-b sm:grid-cols-4">
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              {stats.total}
            </div>
            <div className="mt-1 text-xs text-[#66614F] dark:text-[#8A96A3]">
              {isCountries ? 'Countries' : 'Cities'}
            </div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              ${(isDaily ? DAILY_BUDGET : effectiveBudget).toLocaleString()}
            </div>
            <div className="mt-1 text-xs text-[#66614F] dark:text-[#8A96A3]">Buy-in</div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              {shownPicks}
            </div>
            <div className="mt-1 text-xs text-[#66614F] dark:text-[#8A96A3]">Per player</div>
          </div>
          <div>
            <div className="font-mono-tabular text-3xl font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
              {(shownPicks * 100).toLocaleString()}
            </div>
            <div className="mt-1 text-xs text-[#66614F] dark:text-[#8A96A3]">Max score</div>
          </div>
        </div>
      </section>

      {/* Scoring Factors Index */}
      <section id="scoring-factors" className="mx-auto max-w-[1440px] px-4 pt-4 pb-16 sm:px-6 lg:px-10">
        <div className="flex items-baseline justify-between gap-4 pb-5 atlas-rule-b">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Scoring Factors</h2>
          <span className="font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">{shownCommission === 'classic' ? '10 each' : '3 count'} · 100 max</span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-8 gap-y-4">
          {FACTORS.map((f, idx) => (
            <div
              key={f.key}
              className={`pb-3.5 atlas-rule-b flex items-baseline gap-2.5 ${COMMISSIONS[shownCommission].factors.includes(f) ? '' : 'opacity-60'}`}
            >
              <span className="font-mono-tabular text-xs font-semibold text-[#A03D2A] dark:text-[#D9A744]">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{f.label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
