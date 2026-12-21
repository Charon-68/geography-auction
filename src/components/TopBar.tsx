import { RotateCcw, Volume2, VolumeX, BookOpen, Mic, MicOff } from 'lucide-react';
import type { GameMode, GamePhase } from '../types/game';
import { MeridianMark } from './MeridianLogo';
import { JellyButton } from './LiquidGlass';

interface TopBarProps {
  phase: GamePhase;
  mode: GameMode;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  onToggleSound: () => void;
  onToggleVoice: () => void;
  onOpenRules: () => void;
  onRequestRestart: () => void;
  lotProgressText?: string;
  onStartFromHeader?: () => void;
  onScrollToSection?: (id: string) => void;
}

export function TopBar({
  phase,
  mode,
  soundEnabled,
  voiceEnabled,
  onToggleSound,
  onToggleVoice,
  onOpenRules,
  onRequestRestart,
  lotProgressText,
  onStartFromHeader,
  onScrollToSection,
}: TopBarProps) {
  const isSetup = phase === 'SETUP';
  const accent = mode === 'countries' ? '#5AC8FA' : '#D4AF37';

  return (
    <header className="sticky top-0 z-40 h-16 w-full liquid-glass-bar">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-10">
        {/* Zone 1: Meridian Logo + Single-line Wordmark */}
        <button
          type="button"
          onClick={isSetup ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : onRequestRestart}
          className="inline-flex items-center gap-2.5 text-[#F5F2EB] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0"
        >
          <MeridianMark size={26} accent={accent} />
          <span className="font-display text-xl font-semibold tracking-tight">Meridian</span>
        </button>

        {/* Zone 2: Clean single-line links or live progress text */}
        {isSetup ? (
          <nav className="hidden md:flex items-center gap-7 text-sm text-[#98A2B3]">
            <button
              type="button"
              onClick={() => onScrollToSection?.('how-it-works')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={() => onScrollToSection?.('scoring-factors')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Scoring
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Shortcuts
            </button>
          </nav>
        ) : (
          <div className="hidden sm:flex items-center gap-3 text-xs text-[#C7CDD8] font-mono-tabular whitespace-nowrap shrink-0">
            {lotProgressText && <span>{lotProgressText}</span>}
          </div>
        )}

        {/* Zone 3: Audio/Voice toggles + primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <JellyButton
            variant="ghost"
            size="sm"
            silent
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? 'Disable auctioneer voice' : 'Enable auctioneer voice'}
            title={voiceEnabled ? 'Auctioneer voice ON' : 'Auctioneer voice OFF'}
            className="h-9 w-9 px-0 text-[#98A2B3]"
          >
            {voiceEnabled ? <Mic className="h-4 w-4 text-[#F5F2EB]" /> : <MicOff className="h-4 w-4" />}
          </JellyButton>
          <JellyButton
            variant="ghost"
            size="sm"
            silent
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            title={soundEnabled ? 'Sound effects ON' : 'Sound effects OFF'}
            className="h-9 w-9 px-0 text-[#98A2B3]"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-[#F5F2EB]" /> : <VolumeX className="h-4 w-4" />}
          </JellyButton>

          {isSetup ? (
            <JellyButton
              variant={mode === 'countries' ? 'cyan' : 'primary'}
              size="sm"
              onClick={onStartFromHeader}
            >
              Start Auction
            </JellyButton>
          ) : (
            <>
              <JellyButton
                variant="ghost"
                size="sm"
                onClick={onOpenRules}
                className="hidden sm:inline-flex"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Rules</span>
              </JellyButton>
              <JellyButton variant="glass" size="sm" onClick={onRequestRestart}>
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Game</span>
              </JellyButton>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
