import { RotateCcw, Volume2, VolumeX, BookOpen } from 'lucide-react';
import type { GamePhase } from '../types/game';

interface TopBarProps {
  phase: GamePhase;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenRules: () => void;
  onRequestRestart: () => void;
  lotProgressText?: string;
  onStartFromHeader?: () => void;
  onScrollToSection?: (id: string) => void;
}

export function TopBar({
  phase,
  soundEnabled,
  onToggleSound,
  onOpenRules,
  onRequestRestart,
  lotProgressText,
  onStartFromHeader,
  onScrollToSection,
}: TopBarProps) {
  const isSetup = phase === 'SETUP';

  return (
    <header className="sticky top-0 z-40 h-16 w-full hairline-b bg-[#090C11]/88 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-6 lg:px-10">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={isSetup ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : onRequestRestart}
          className="font-display text-xl font-semibold tracking-tight text-[#F5F2EB] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0"
        >
          City Capital
        </button>

        {/* Zone 2: Clean single-line links or live progress text */}
        {isSetup ? (
          <nav className="hidden md:flex items-center gap-7 text-sm text-[#98A2B3]">
            <button
              type="button"
              onClick={() => onScrollToSection?.('how-it-works')}
              className="hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={() => onScrollToSection?.('scoring-factors')}
              className="hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
            >
              Scoring
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
            >
              Shortcuts
            </button>
          </nav>
        ) : (
          <div className="hidden sm:flex items-center gap-3 text-sm text-[#98A2B3] font-mono-tabular whitespace-nowrap shrink-0">
            {lotProgressText && <span>{lotProgressText}</span>}
          </div>
        )}

        {/* Zone 3: Primary action / compact game controls */}
        {isSetup ? (
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="flex h-9 w-9 items-center justify-center rounded-md text-[#98A2B3] transition-colors hover:bg-[#F5F2EB]/6 hover:text-[#F5F2EB]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onStartFromHeader}
              className="rounded-md bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#090C11] transition-colors hover:bg-[#E5C55C] whitespace-nowrap shrink-0"
            >
              Start Auction
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#98A2B3] transition-colors hover:bg-[#F5F2EB]/6 hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Rules</span>
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="flex h-9 w-9 items-center justify-center rounded-md text-[#98A2B3] transition-colors hover:bg-[#F5F2EB]/6 hover:text-[#F5F2EB]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onRequestRestart}
              className="inline-flex h-9 items-center gap-1.5 rounded-md hairline-border px-3.5 text-xs font-medium text-[#F5F2EB] transition-colors hover:bg-[#F5F2EB]/8 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New Game</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
