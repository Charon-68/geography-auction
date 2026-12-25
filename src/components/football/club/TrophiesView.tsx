import { Trophy as TrophyIcon } from 'lucide-react';
import { TROPHIES } from '../../../engine/club';
import { useClub } from '../../../utils/clubStore';
import { BODY, formatDay, MUTED } from '../../DailyView';
import { Meter, PAGE, PageHead, STRONG } from './parts';

/** The cabinet: what was won, and how far the rest is. */
export function TrophiesView() {
  const club = useClub();
  const won = TROPHIES.filter((t) => club.trophies[t.id]);
  return (
    <div className={PAGE}>
      <PageHead title="Trophies">
        <p className={`font-mono-tabular text-lg font-bold ${STRONG}`}>{won.length} / {TROPHIES.length}</p>
      </PageHead>
      <ul className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {[...won, ...TROPHIES.filter((t) => !club.trophies[t.id])].map((t) => {
          const day = club.trophies[t.id];
          const [now, of] = t.progress?.(club) ?? [0, 1];
          return (
            <li key={t.id} className={`flex gap-3 rounded-xl px-4 py-3 ${day ? 'atlas-plate' : 'atlas-plate-soft'}`}>
              <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] ${day ? 'border-[#1F2922] bg-[#E2B857] text-[#161F29] dark:border-[#39485A] dark:bg-[#D9A744]' : 'border-dashed border-[#A69577] text-[#66614F] dark:border-[#39485A] dark:text-[#8A96A3]'}`}>
                <TrophyIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className={`text-base leading-tight font-semibold ${STRONG}`}>{t.name}</h2>
                <p className={`text-sm ${BODY}`}>{t.text}</p>
                {day ? <p className={`mt-0.5 text-xs ${MUTED}`}>{formatDay(day)}</p> : of > 1 && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <Meter share={now / of} className="flex-1" />
                    <span className={`font-mono-tabular text-xs ${BODY}`}>{now}/{of}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
