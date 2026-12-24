import { ArrowLeft, Keyboard, RotateCcw, SlidersHorizontal, Volume2, VolumeX, BookOpen, Moon, Sun, Cloud } from 'lucide-react';
import type { GameMode, GamePhase } from '../types/game';
import { MeridianMark } from './MeridianLogo';
import { AtlasButton } from './AtlasControls';

interface TopBarProps {
  phase: GamePhase;
  mode: GameMode;
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onOpenSound: () => void;
  /** Left out where the auction rules do not apply. */
  onOpenRules?: () => void;
  onOpenCloud: () => void;
  onOpenShortcuts: () => void;
  accountInitial?: string | null;
  onRequestRestart: () => void;
  lotProgressText?: string;
  hideHeaderStart?: boolean;
  /** The start screen, which has nothing to start, leave or look up. */
  isHome: boolean;
  /** The page before this one, for pages that lead back without a question. */
  backTo?: 'Meridian' | 'Auction' | 'Mapple' | 'Crew';
  restartLabel?: string;
  onStartFromHeader?: () => void;
  onScrollToSection?: (id: string) => void;
}

export function TopBar({
  phase,
  mode,
  theme,
  soundEnabled,
  onToggleTheme,
  onToggleSound,
  onOpenSound,
  onOpenRules,
  onOpenCloud,
  onOpenShortcuts,
  accountInitial = null,
  onRequestRestart,
  lotProgressText,
  hideHeaderStart = false,
  isHome,
  backTo,
  restartLabel = 'New Game',
  onStartFromHeader,
  onScrollToSection,
}: TopBarProps) {
  const isSetup = phase === 'SETUP' && !isHome;
  const markAccent = mode === 'countries' ? '#2B6E96' : '#C95B44';

  return (
    <header className="sticky top-0 z-40 h-16 w-full atlas-header">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 max-[380px]:gap-2 sm:gap-8 px-4 sm:px-6 lg:px-10">
        {/* Zone 1: Single-line brand mark */}
        {backTo ? (
          <AtlasButton variant="paper" silent onClick={onRequestRestart} aria-label={`Back to ${backTo}`} className="shrink-0 pl-2.5!">
            <ArrowLeft className="h-4 w-4" />
            <MeridianMark size={24} accent={markAccent} className={isSetup ? 'max-[350px]:hidden' : ''} />
            <span className={isSetup ? 'max-sm:hidden' : ''}>
              <span className="max-sm:hidden">Back to </span>
              {backTo}
            </span>
          </AtlasButton>
        ) : (
          <button
            type="button"
            onClick={isHome ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : onRequestRestart}
            className="inline-flex items-center gap-2.5 text-[#1F2922] dark:text-[#EAE3D2] transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
          >
            <MeridianMark size={28} accent={markAccent} />
            <span className="font-display-soft text-2xl font-bold tracking-tight max-sm:sr-only">Meridian</span>
          </button>
        )}

        {/* Zone 2: Clean single-line navigation links or live game progress */}
        {isSetup && !lotProgressText ? (
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#434B3E] dark:text-[#B8B09E]">
            <button
              type="button"
              onClick={() => onScrollToSection?.('scoring-factors')}
              className="hover:text-[#1F2922] dark:hover:text-[#EAE3D2] hover:underline underline-offset-4 decoration-[#B84A35] dark:decoration-[#D9A744] transition-colors whitespace-nowrap shrink-0"
            >
              Scoring Factors
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              aria-keyshortcuts="R"
              className="hover:text-[#1F2922] dark:hover:text-[#EAE3D2] hover:underline underline-offset-4 decoration-[#B84A35] dark:decoration-[#D9A744] transition-colors whitespace-nowrap shrink-0"
            >
              Rules
            </button>
          </nav>
        ) : (
          <div className="hidden sm:flex items-center gap-2.5 text-xs font-medium text-[#434B3E] dark:text-[#B8B09E] font-mono-tabular whitespace-nowrap shrink-0">
            {lotProgressText && <span>{lotProgressText}</span>}
          </div>
        )}

        {/* Zone 3: Account + Theme + Audio controls + primary action */}
        <div className="flex items-center gap-1.5 max-[380px]:gap-0 sm:gap-2 shrink-0">
          <AtlasButton
            variant="ghost"
            size="sm"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            aria-keyshortcuts="?"
            title="Keyboard shortcuts (?)"
            className="h-11 w-11 px-0 max-lg:hidden! [@media(pointer:coarse)]:hidden!" // no keyboard to speak of
          >
            <Keyboard className="h-[21px] w-[21px] text-[#1F2922] dark:text-[#EAE3D2]" strokeWidth={2} />
          </AtlasButton>
          <AtlasButton
            variant="ghost"
            size="sm"
            silent
            onClick={onOpenCloud}
            aria-keyshortcuts="L"
            aria-label="Open leaderboard and cloud ledger"
            title={accountInitial ? 'Synced account & leaderboard (L)' : 'Leaderboard & optional sign-in (L)'}
            className="h-11 w-11 px-0"
          >
            {accountInitial ? (
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1E4D6B] dark:bg-[#2B6E96] text-xs font-bold text-[#FAF4E6] ring-1 ring-[#1F2922]/20 dark:ring-white/25">
                {accountInitial}
              </span>
            ) : (
              <Cloud className="h-[20px] w-[20px] text-[#1F2922] dark:text-[#EAE3D2]" strokeWidth={2.1} />
            )}
          </AtlasButton>
          <AtlasButton
            variant="ghost"
            size="sm"
            silent
            onClick={onToggleTheme}
            aria-keyshortcuts="T"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode (T)' : 'Dark mode (T)'}
            className="h-11 w-11 px-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-[20px] w-[20px] text-[#E5B85B]" strokeWidth={2.2} />
            ) : (
              <Moon className="h-[20px] w-[20px] text-[#1F2922]" strokeWidth={2.2} />
            )}
          </AtlasButton>
          <AtlasButton
            variant="ghost"
            size="sm"
            onClick={onOpenSound}
            aria-keyshortcuts="V"
            aria-label="Music, voice and vibration"
            title="Music, voice and vibration (V)"
            className="h-11 w-11 px-0"
          >
            <SlidersHorizontal className="h-[20px] w-[20px] text-[#1F2922] dark:text-[#EAE3D2]" strokeWidth={2.1} />
          </AtlasButton>
          <AtlasButton
            variant="ghost"
            size="sm"
            silent
            onClick={onToggleSound}
            aria-keyshortcuts="M"
            aria-label={soundEnabled ? 'Mute all sound' : 'Turn sound on'}
            title={soundEnabled ? 'Sound on (M)' : 'Sound off (M)'}
            className="h-11 w-11 px-0"
          >
            {soundEnabled ? (
              <Volume2 className="h-[22px] w-[22px] text-[#1F2922] dark:text-[#EAE3D2]" strokeWidth={2.2} />
            ) : (
              <VolumeX className="h-[22px] w-[22px] text-[#66614F] dark:text-[#8A96A3]" strokeWidth={2} />
            )}
          </AtlasButton>

          {isSetup ? (
            !hideHeaderStart ? (
              <AtlasButton
                variant={mode === 'countries' ? 'ocean' : 'forest'}
                size="sm"
                onClick={onStartFromHeader}
              >
                Start
              </AtlasButton>
            ) : (
              <AtlasButton variant="ghost" size="sm" onClick={onOpenRules} aria-keyshortcuts="R" className="max-sm:hidden!">
                <BookOpen className="h-3.5 w-3.5" />
                <span>Rules</span>
              </AtlasButton>
            )
          ) : (
            <>
              {onOpenRules && (
                <AtlasButton
                  variant="ghost"
                  size="sm"
                  onClick={onOpenRules}
                  aria-keyshortcuts="R"
                  className="max-sm:hidden!" // plain `hidden` loses to .atlas-btn
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Rules</span>
                </AtlasButton>
              )}
              {!backTo && !isHome && (
                <AtlasButton variant="paper" size="sm" onClick={onRequestRestart} aria-label={restartLabel}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{restartLabel}</span>
                </AtlasButton>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
