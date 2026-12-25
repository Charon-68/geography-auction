import { useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Bot, Minus, Plus, Shuffle, User } from 'lucide-react';
import { shuffle } from '../engine/auction';
import { commissionOf } from '../engine/commissions';
import { isSquadSize } from '../engine/football';
import { dailyMode, getUtcDayKey } from '../engine/daily';
import {
  CommissionId,
  Era,
  factorsOf,
  GameMode,
  Player,
  PLAYER_COLORS,
  PlayFormat,
} from '../types/game';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { CommissionPicker } from './Commission';
import { GamePicker } from './GamePicker';
import { useClub } from '../utils/clubStore';
import { Pitch } from './football/Pitch';
import { SquadSizePicker } from './football/SquadParts';
import { ShorterGame } from './ShorterGame';
import { DailyPanel, type DailyPlay } from './DailyView';
import { OnlineEntryCard } from './OnlineLobby';
import { WorldAtlasMap } from './WorldAtlasMap';
import { audio } from '../utils/sound';
import { WORDS } from '../utils/words';
import type { RoomSettings } from '../types/multiplayer';

const DEFAULT_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora', 'Elena', 'Marcus', 'Nadia', 'Leo'];
const BUDGET_STEP = 500;
const MAX_BUDGET = 50_000;
const MIN_PICKS = 2;
const MAX_PICKS = 12;
const FIELD_LABEL = 'mb-1.5 block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]';
const STEP = 'inline-flex h-9 w-8 shrink-0 min-[350px]:w-9 items-center justify-center rounded-md bg-[#E8DCC2] text-[#1F2922] transition-colors hover:bg-[#DECDA8] disabled:opacity-35 dark:bg-[#0B1117] dark:text-[#EAE3D2] dark:hover:bg-[#222F3D]';

interface StepperProps {
  /** For a screen reader: "Decrease buy-in". */
  what: string;
  isLeast: boolean;
  isMost: boolean;
  onLess: () => void;
  onMore: () => void;
  children: ReactNode;
}

function Stepper({ what, isLeast, isMost, onLess, onMore, children }: StepperProps) {
  const press = (step: () => void) => () => {
    audio.playClick();
    step();
  };
  return (
    <div className="flex items-center justify-between rounded-lg border-[1.5px] border-[#BFA988] bg-[#FCF8EE] p-1 transition-colors focus-within:border-[#1F2922] dark:border-[#324152] dark:bg-[#1C2733] dark:focus-within:border-[#D9A744]">
      <button type="button" disabled={isLeast} onClick={press(onLess)} aria-label={`Decrease ${what}`} className={STEP}>
        <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
      <span className="flex items-center">{children}</span>
      <button type="button" disabled={isMost} onClick={press(onMore)} aria-label={`Increase ${what}`} className={STEP}>
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>
    </div>
  );
}

interface SetupViewProps {
  /** With `footballers` this is Squadle's page. */
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  commission: CommissionId;
  onCommissionChange: (id: CommissionId) => void;
  hotPotato: boolean;
  onHotPotatoChange: (hotPotato: boolean) => void;
  era: Era;
  onEraChange: (era: Era) => void;
  /** Whatever the player was in the middle of. */
  resume: ReactNode;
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
  onShowOnTv: (roomCode: string) => void;
  onStart: (
    names: string[],
    mode: GameMode,
    startingBudget: number,
    picksPerPlayer: number,
    bots: boolean[]
  ) => void;
  onPlayDaily: (play: DailyPlay) => void;
}

/** An empty pitch, to show the shape of a squad. */
const YOUR_SQUAD: Player = { id: '', name: 'You', color: PLAYER_COLORS[0], balance: 0, cities: [] };

/** The auction's own page: who plays, for how much, and where. */
export function SetupView({
  mode,
  onModeChange,
  commission,
  onCommissionChange,
  hotPotato,
  onHotPotatoChange,
  era,
  onEraChange,
  resume,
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
  onShowOnTv,
  onStart,
  onPlayDaily,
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

  const { turf } = useClub().look;
  const isDaily = playFormat === 'daily';
  const isFootball = mode === 'footballers';
  const { game, Many } = WORDS[mode];
  const isCountries = !isFootball && (isDaily ? dailyMode(getUtcDayKey()) : mode) === 'countries';
  const parsedBudget = Number(budgetInput);
  const effectiveBudget = Number.isFinite(parsedBudget) && parsedBudget >= 50
    ? Math.max(50, Math.min(MAX_BUDGET, Math.round(parsedBudget / 10) * 10))
    : 1000;
  const totalLots = playerCount * picksPerPlayer;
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

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      <section className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 sm:py-8 lg:px-10 lg:py-12">
        {resume}
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <h1
              className="font-display-soft leading-[1.03] font-bold tracking-tight text-[#1F2922] dark:text-[#EAE3D2]"
              style={{ fontSize: 'clamp(2.5rem, 4.9vw, 4.15rem)' }}
            >
              {isDaily ? `Daily ${game}.` : hotPotato ? 'Hot Potato.' : `${game}.`}
            </h1>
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
              className="mt-3.5 max-sm:flex sm:mt-6 max-sm:[&>button]:grow max-sm:[&>button]:justify-center max-sm:[&>button]:px-2"
            />

            {!isDaily && (
              <div className="mt-3.5 space-y-3 sm:mt-5 sm:space-y-5">
                <GamePicker
                  hotPotato={hotPotato}
                  mode={mode}
                  era={era}
                  onChange={(change) => ('mode' in change ? onModeChange(change.mode) : 'era' in change ? onEraChange(change.era) : onHotPotatoChange(change.hotPotato))}
                />
                <CommissionPicker mode={mode} value={commission} onChange={onCommissionChange} />
              </div>
            )}

            {isFootball ? (
              <Pitch turf={turf} player={YOUR_SQUAD} size={isDaily || !isSquadSize(picksPerPlayer) ? 11 : picksPerPlayer} isLarge className="mt-6 aspect-[960/520] shadow-[4px_5px_0_rgba(31,41,34,0.12)] max-lg:hidden dark:shadow-[4px_5px_0_rgba(0,0,0,0.45)]" />
            ) : <WorldAtlasMap
              highlightIsoCode={isCountries ? 'JP' : 'IT'}
              highlightCountryName={isCountries ? 'Japan' : 'Italy'}
              className="mt-6 aspect-[960/460] shadow-[4px_5px_0_rgba(31,41,34,0.12)] max-lg:hidden dark:shadow-[4px_5px_0_rgba(0,0,0,0.45)]"
            />}
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="atlas-plate rounded-xl p-4 sm:p-8">
              {isDaily ? (
                <DailyPanel isFootball={isFootball} onPlay={onPlayDaily} />
              ) : playFormat === 'online' ? (
                <OnlineEntryCard
                  settings={{ mode, commission, hotPotato, ...(isFootball && { era }), startingBudget: effectiveBudget, citiesPerPlayer: picksPerPlayer }}
                  defaultName={onlineName || names[0] || ''}
                  initialRoomCode={initialRoomCode}
                  busy={onlineBusy}
                  error={onlineError}
                  onClearError={onClearOnlineError}
                  onCreateRoom={onCreateOnlineRoom}
                  onJoinRoom={onJoinOnlineRoom}
                  onShowOnTv={onShowOnTv}
                />
              ) : (
                <form onSubmit={handleSubmit} id="setup-form">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Players</h2>
                    <div className="flex">
                      <AtlasButton variant="ghost" size="sm" onClick={() => setBots((prev) => prev.map((_, i) => people > 1 && i > 0))}>
                        {people > 1 ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                        {people > 1 ? 'Play alone' : 'With friends'}
                      </AtlasButton>
                      <AtlasButton variant="ghost" size="sm" onClick={handleShuffleNames} aria-label="Shuffle the seats" title="Shuffle the seats" className="w-9 px-0!">
                        <Shuffle className="h-4 w-4" />
                      </AtlasButton>
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-7 gap-1 rounded-xl border-[1.5px] border-[#1F2922] bg-[#E8DCC2] p-1 sm:gap-1.5 dark:border-[#324152] dark:bg-[#0B1117]">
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
                          className={`h-9 rounded-lg font-mono-tabular text-sm font-bold transition-colors ${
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

                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:gap-2.5">
                    {Array.from({ length: playerCount }).map((_, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2 rounded-lg border-[1.5px] border-[#BFA988] bg-[#FCF8EE] py-1.5 pr-1.5 pl-2.5 transition-colors focus-within:border-[#1F2922] dark:border-[#324152] dark:bg-[#1C2733] dark:focus-within:border-[#D9A744]"
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-sm border border-[#1F2922]/50 dark:border-white/25"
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
                          className="w-full min-w-0 bg-transparent text-base font-medium text-[#1F2922] placeholder-[#8F7F63] focus:outline-none sm:text-sm dark:text-[#EAE3D2] dark:placeholder-[#6B7987]"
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
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors disabled:opacity-40 ${
                            bots[idx]
                              ? 'bg-[#1E4D6B] text-[#FAF4E6] dark:bg-[#2B6E96]'
                              : 'bg-[#E8DCC2] text-[#434B3E] hover:bg-[#DECDA8] dark:bg-[#0B1117] dark:text-[#B8B09E] dark:hover:bg-[#222F3D]'
                          }`}
                        >
                          {bots[idx] ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-2.5">
                    <div>
                      <label htmlFor="buy-in-input" className={FIELD_LABEL}>Buy-in each</label>
                      <Stepper
                        what="buy-in"
                        isLeast={effectiveBudget <= BUDGET_STEP}
                        isMost={effectiveBudget >= MAX_BUDGET}
                        onLess={() => setBudgetInput(String(Math.max(BUDGET_STEP, (Math.ceil(effectiveBudget / BUDGET_STEP) - 1) * BUDGET_STEP)))}
                        onMore={() => setBudgetInput(String(Math.min(MAX_BUDGET, (Math.floor(effectiveBudget / BUDGET_STEP) + 1) * BUDGET_STEP)))}
                      >
                        <span className="font-mono-tabular text-sm font-semibold text-[#66614F] dark:text-[#8A96A3]">$</span>
                        <input
                          id="buy-in-input"
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={budgetInput}
                          onChange={(e) => setBudgetInput(e.target.value.replace(/\D/g, ''))}
                          onBlur={() => setBudgetInput(String(Math.max(picksPerPlayer * 10, effectiveBudget)))}
                          style={{ width: `${Math.max(3, budgetInput.length)}ch` }}
                          className="bg-transparent font-mono-tabular text-base font-bold text-[#1F2922] focus:outline-none dark:text-[#EAE3D2]"
                        />
                      </Stepper>
                    </div>
                    <div>
                      <span className={`flex justify-between gap-2 whitespace-nowrap ${FIELD_LABEL}`}>
                        {isFootball ? 'Squad size' : `${Many} each`}
                        <span className="min-w-0 truncate font-medium text-[#66614F] max-[349px]:hidden dark:text-[#8A96A3]">{totalLots} in all</span>
                      </span>
                      {isFootball ? <SquadSizePicker value={picksPerPlayer} onChange={setPicksPerPlayer} /> : <Stepper
                        what="picks per player"
                        isLeast={picksPerPlayer <= MIN_PICKS}
                        isMost={picksPerPlayer >= MAX_PICKS}
                        onLess={() => setPicksPerPlayer((p) => Math.max(MIN_PICKS, p - 1))}
                        onMore={() => setPicksPerPlayer((p) => Math.min(MAX_PICKS, p + 1))}
                      >
                        <span className="font-mono-tabular text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">{picksPerPlayer}</span>
                      </Stepper>}
                    </div>
                  </div>
                  <ShorterGame isFootball={isFootball} players={playerCount} picks={picksPerPlayer} onChange={setPicksPerPlayer} />

                  <AtlasButton type="submit" aria-keyshortcuts="Enter" variant={isCountries ? 'ocean' : 'forest'} size="lg" className="mt-4 w-full text-base sm:mt-5">
                    <span>{hotPotato ? 'Start Game' : 'Start Auction'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </AtlasButton>
              </form>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Scoring Factors Index */}
      <section className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-6 lg:px-10">
        <div className="flex items-baseline justify-between gap-4 pb-5 atlas-rule-b">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Scoring Factors</h2>
          <span className="font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">{shownCommission === 'classic' ? '10 each' : '3 count'} · 100 max</span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-8 gap-y-4">
          {factorsOf(mode).map((f) => (
            <div
              key={f.key}
              className={`pb-3.5 atlas-rule-b flex items-baseline gap-2.5 ${commissionOf(shownCommission, undefined, mode).factors.includes(f) ? '' : 'opacity-60'}`}
            >
              <span className="text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{f.label}</span>
            </div>
          ))}
        </div>
        {isFootball && !isDaily && (
          <p className="mt-5 max-w-[46rem] text-sm leading-relaxed text-[#434B3E] dark:text-[#B8B09E]">
            They make the rating of a footballer. Your squad then lines up in its best formation: whoever has to play out of position is worth less, and everybody
            adds a point for each teammate from one of their clubs or their country, up to three.
          </p>
        )}
      </section>
    </div>
  );
}
