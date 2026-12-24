import type { ReactNode } from 'react';
import { Gavel, MapPin, Users, type LucideIcon } from 'lucide-react';
import type { GameId } from '../engine/crew';
import type { CrewToday } from '../utils/crewSave';
import { audio } from '../utils/sound';
import { DailyGames } from './DailyGames';
import { HEADING, MUTED } from './DailyView';

interface OptionProps {
  icon: LucideIcon;
  name: string;
  onOpen: () => void;
  children?: ReactNode;
}

function Option({ icon: Icon, name, onOpen, children }: OptionProps) {
  return (
    <button
      type="button"
      onClick={() => {
        audio.playClick();
        onOpen();
      }}
      className="group relative flex flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[#1F2922] bg-[#E8DCC2] p-2.5 transition-colors hover:bg-[#DECDA8] lg:gap-2.5 dark:border-[#39485A] dark:bg-[#1C2733] dark:hover:bg-[#222F3D]"
    >
      <span
        aria-hidden="true"
        className="flex h-11 w-11 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] bg-[#E2B857] text-[#161F29] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110 lg:h-14 lg:w-14 dark:border-[#39485A] dark:bg-[#D9A744]"
      >
        <Icon className="h-5 w-5 lg:h-6 lg:w-6" strokeWidth={2.2} />
      </span>
      <span className={`${HEADING} text-lg leading-tight lg:text-xl`}>{name}</span>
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
  onOpenMapple: () => void;
  onOpenCrew: () => void;
  /** Opens one of Meridian's own daily games. */
  onPlayOwn: (game: GameId) => void;
}

/** The start screen: every game there is, one tap away, and nothing to read. */
export function HomeView({ resume, crewToday, onOpenAuction, onOpenMapple, onOpenCrew, onPlayOwn }: HomeViewProps) {
  return (
    <div className="mx-auto max-w-[1120px] px-3 py-5 sm:px-6 lg:py-10">
      {resume}
      <section aria-labelledby="daily-games" className="atlas-plate rounded-xl p-3 sm:p-6 lg:p-8">
        <h1 id="daily-games" className={`${HEADING} text-2xl max-sm:pl-1 lg:text-3xl`}>
          Daily games
        </h1>
        <div className="mt-3 grid gap-4 sm:mt-5 lg:grid-cols-[11rem_1fr] lg:gap-6">
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-1">
            <Option icon={Gavel} name="Auction" onOpen={onOpenAuction} />
            <Option icon={MapPin} name="Mapple" onOpen={onOpenMapple} />
            <Option icon={Users} name="Crew" onOpen={onOpenCrew}>
              {crewToday && (
                <span className={`font-mono-tabular text-xs font-semibold absolute top-1.5 right-2 ${MUTED}`}>
                  {crewToday.played}/{crewToday.total}
                  <span className="sr-only"> played today</span>
                </span>
              )}
            </Option>
          </div>
          <DailyGames onPlayOwn={onPlayOwn} />
        </div>
      </section>
    </div>
  );
}
