import { ArrowUpDown, CircleSlash, Flag, Keyboard, LayoutGrid, MapPin, MousePointerClick, Waypoints } from 'lucide-react';
import {
  isQuick, MODE_LABELS, QUICK_MODES, QUIZ_MODES, QUIZ_REGIONS, REGION_LABELS, titleOf, type QuizMode, type QuizPick, type QuizRegion,
} from '../../engine/mapple';
import { moveChoice } from '../../utils/shortcuts';
import { audio } from '../../utils/sound';
import { AtlasSegmented } from '../AtlasControls';
import { BODY, HEADING } from '../DailyView';

const MODES: Record<QuizMode, { icon: typeof Flag; hint: string }> = {
  all: { icon: Keyboard, hint: 'Type every country. The map fills in as you go.' },
  find: { icon: MousePointerClick, hint: 'You get a country. Tap it on the map.' },
  name: { icon: MapPin, hint: 'A country lights up. Type its name.' },
  flag: { icon: Flag, hint: 'You see a flag. Type whose it is.' },
  pick: { icon: LayoutGrid, hint: 'You get a country. Choose its flag from four.' },
  border: { icon: Waypoints, hint: 'Pick the country that shares a border.' },
  odd: { icon: CircleSlash, hint: 'Three belong together. Find the fourth.' },
  order: { icon: ArrowUpDown, hint: 'Put countries in order, one at a time.' },
};

const ALL_MODES: QuizMode[] = [...QUIZ_MODES, ...QUICK_MODES];

function ModeIcon({ mode, isActive }: { mode: QuizMode; isActive: boolean }) {
  const { icon: Icon } = MODES[mode];
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] ${
        isActive ? 'bg-[#E2B857] text-[#161F29] dark:bg-[#D9A744]' : 'bg-[#E8DCC2] text-[#434B3E] dark:bg-[#0B1117] dark:text-[#B8B09E]'
      }`}
    >
      <Icon className="h-5 w-5" strokeWidth={2.1} />
    </span>
  );
}

interface QuizPickerProps {
  value: QuizPick;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (value: QuizPick) => void;
}

export function QuizPicker({ value, onChange }: QuizPickerProps) {
  const { hint } = MODES[value.mode];
  if (!onChange) {
    return (
      <div className="flex items-center gap-3">
        <ModeIcon mode={value.mode} isActive />
        <div>
          <p className={`${HEADING} text-xl leading-tight`}>{titleOf(value)}</p>
          <p className={`text-sm ${BODY}`}>{hint}</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div role="radiogroup" aria-label="Game" onKeyDown={moveChoice} className="grid grid-cols-3 gap-2 min-[350px]:grid-cols-4 sm:gap-2.5">
        {ALL_MODES.map((mode, i) => {
          const isActive = mode === value.mode;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => {
                if (isActive) return;
                audio.playPick(i);
                onChange({ mode, region: isQuick(mode) ? 'world' : value.region });
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl border-[1.5px] px-1 py-2.5 transition-colors ${
                isActive
                  ? 'border-[#1F2922] bg-[#FFF5D6] shadow-[2px_3px_0_rgba(31,41,34,0.16)] dark:border-[#D9A744] dark:bg-[#2E2514] dark:shadow-[2px_3px_0_rgba(0,0,0,0.45)]'
                  : 'border-[#CBBBA0] bg-[#FAF4E6] hover:border-[#1F2922] dark:border-[#263240] dark:bg-[#121A22] dark:hover:border-[#39485A]'
              }`}
            >
              <ModeIcon mode={mode} isActive={isActive} />
              <span className="flex flex-1 items-center text-xs leading-tight font-bold text-[#1F2922] sm:text-sm sm:leading-tight dark:text-[#EAE3D2]">{MODE_LABELS[mode]}</span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className={`mt-2.5 text-sm ${BODY}`}>{hint}</p>
      {!isQuick(value.mode) && (
        <AtlasSegmented<QuizRegion>
          value={value.region}
          onChange={(region) => onChange({ ...value, region })}
          options={QUIZ_REGIONS.map((region) => ({ value: region, label: REGION_LABELS[region] }))}
          className="mt-4 flex-wrap max-sm:[&>button]:px-2"
        />
      )}
    </div>
  );
}
