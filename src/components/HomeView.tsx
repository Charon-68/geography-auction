import { useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ListOrdered, Pause, Play } from 'lucide-react';
import type { ListedId } from '../engine/tierList';
import type { Look } from '../tabletop/scene';
import type { PieceName } from '../tabletop/pieces';
import type { CrewToday } from '../utils/crewSave';
import { getUtcDayKey } from '../engine/daily';
import { useClub } from '../utils/clubStore';
import { loadSettings, storeSettings } from '../utils/settings';
import { audio } from '../utils/sound';
import { AtlasButton } from './AtlasControls';
import { DailyGames } from './DailyGames';
import { HEADING, MUTED } from './DailyView';
import { PieceArt, Tabletop } from './Tabletop';

interface OptionProps {
  piece: PieceName;
  name: string;
  /** Colour of the button, like the tiles on the table. */
  tile: string;
  look: Look;
  className?: string;
  onOpen: () => void;
  children?: ReactNode;
}

function Option({ piece, name, tile, look, className = 'col-span-2', onOpen, children }: OptionProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`atlas-tile group relative flex flex-col items-center justify-end rounded-xl px-1 pt-1.5 pb-2 min-[420px]:col-span-1 lg:pb-2.5 ${className} ${tile}`}
    >
      <PieceArt piece={piece} look={look} className="h-[4.75rem] w-[4.75rem] transition-transform duration-200 group-hover:scale-105 lg:h-[6.25rem] lg:w-24" />
      <span className={`${HEADING} text-lg leading-tight max-[359px]:text-base lg:text-xl`}>{name}</span>
      {children}
    </button>
  );
}

interface HomeViewProps {
  /** Whatever the player was in the middle of. */
  resume: ReactNode;
  /** Null without a crew. */
  crewToday: CrewToday | null;
  onOpenAuction: () => void;
  onOpenFootball: () => void;
  onOpenMapple: () => void;
  onOpenCrew: () => void;
  onOpenHangout: () => void;
  onOpenTiers: () => void;
  /** Opens one of our own daily games. */
  onPlayOwn: (game: ListedId) => void;
  night: boolean;
}

/** The start screen: every game there is, one tap away, and nothing to read. */
export function HomeView({ resume, crewToday, onOpenAuction, onOpenFootball, onOpenMapple, onOpenCrew, onOpenHangout, onOpenTiers, onPlayOwn, night }: HomeViewProps) {
  const club = useClub();
  const hasClub = Object.keys(club.days).length > 0;
  const panel = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion() ?? false;
  const [paused, setPaused] = useState(() => loadSettings().stillTable);
  const look: Look = { night, still: paused || reducedMotion };
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] flex-col justify-center px-3 pt-24 pb-28 sm:px-6 lg:py-14">
      <Tabletop look={look} cover={panel} />
      <div className="mx-auto w-full max-w-[56rem]">
        {resume}
        <section ref={panel} aria-labelledby="daily-games" className="atlas-slab rounded-2xl p-3 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h1 id="daily-games" className={`${HEADING} text-2xl max-sm:pl-1 lg:text-3xl`}>
              Daily games
            </h1>
            <AtlasButton variant="paper" onClick={onOpenTiers}>
              <ListOrdered className="h-4 w-4" />
              Rearrange
            </AtlasButton>
          </div>
          <div className="mt-3 grid gap-4 sm:mt-4 lg:grid-cols-[9rem_1fr] lg:gap-5">
            <div className="grid grid-cols-6 gap-2 self-start min-[420px]:grid-cols-5 sm:gap-3 lg:grid-cols-1">
              <Option piece="gavel" name="Auctionle" tile="bg-[#EFCFC4] dark:bg-[#33292F]" look={look} onOpen={onOpenAuction} />
              <Option piece="football" name="Squadle" tile="bg-[#C5DCE4] dark:bg-[#22303A]" look={look} onOpen={onOpenFootball}>
                {hasClub && (
                  <span className={`font-mono-tabular text-xs font-semibold absolute top-1.5 right-2 ${MUTED}`}>
                    {club.days[getUtcDayKey()]?.done?.length ?? 0}/3
                    <span className="sr-only"> dailies done</span>
                  </span>
                )}
              </Option>
              <Option piece="globe" name="Mapple" tile="bg-[#EBCB85] dark:bg-[#322D25]" look={look} onOpen={onOpenMapple} />
              <Option piece="podium" name="Crew" tile="bg-[#C9D8BB] dark:bg-[#22302B]" look={look} className="col-span-3" onOpen={onOpenCrew}>
                {crewToday && (
                  <span className={`font-mono-tabular text-xs font-semibold absolute top-1.5 right-2 ${MUTED}`}>
                    {crewToday.played}/{crewToday.total}
                    <span className="sr-only"> played today</span>
                  </span>
                )}
              </Option>
              <Option piece="signpost" name="Hangout" tile="bg-[#DCCBDD] dark:bg-[#2D2838]" look={look} className="col-span-3" onOpen={onOpenHangout} />
            </div>
            <DailyGames onPlayOwn={onPlayOwn} />
          </div>
        </section>
      </div>
      {!reducedMotion && (
        <button
          type="button"
          aria-label={paused ? 'Move the background' : 'Stop the background'}
          onClick={() => {
            audio.playClick();
            storeSettings({ stillTable: !paused });
            setPaused(!paused);
          }}
          className="atlas-tile absolute right-3 bottom-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#FAF4E6] text-[#1F2922] sm:right-6 dark:bg-[#161F29] dark:text-[#EAE3D2]"
        >
          {paused ? <Play aria-hidden="true" className="h-4 w-4" /> : <Pause aria-hidden="true" className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
