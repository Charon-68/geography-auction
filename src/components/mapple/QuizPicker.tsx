import { ArrowUpDown, CircleSlash, Flag, Keyboard, LayoutGrid, MapPin, MousePointerClick, Waypoints } from 'lucide-react';
import {
  isQuick, MODE_LABELS, QUICK_MODES, QUIZ_MODES, QUIZ_REGIONS, REGION_LABELS, regionCodes, type QuizMode, type QuizPick, type QuizRegion,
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

interface QuizPickerProps {
  value: QuizPick;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (value: QuizPick) => void;
  /** One column, for narrow panels. */
  narrow?: boolean;
}

export function QuizPicker({ value, onChange, narrow = false }: QuizPickerProps) {
  const quick = isQuick(value.mode);
  const card = (mode: QuizMode, className: string) => {
    const { icon: Icon, hint } = MODES[mode];
    const active = mode === value.mode;
    return (
      <button
        key={mode}
        type="button"
        role="radio"
        aria-checked={active}
        tabIndex={active ? 0 : -1}
        disabled={!onChange}
        onClick={() => {
          if (active) return;
          audio.playToggle(true);
          onChange?.({ mode, region: isQuick(mode) ? 'world' : value.region });
        }}
        className={`flex items-center rounded-xl border-[1.5px] transition-colors ${className} ${
          active
            ? 'border-[#1F2922] bg-[#FFF5D6] shadow-[2px_3px_0_rgba(31,41,34,0.16)] dark:border-[#D9A744] dark:bg-[#2E2514] dark:shadow-[2px_3px_0_rgba(0,0,0,0.45)]'
            : 'border-[#CBBBA0] bg-[#FAF4E6] hover:border-[#1F2922] dark:border-[#263240] dark:bg-[#121A22] dark:hover:border-[#39485A]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] ${
            active ? 'bg-[#E2B857] text-[#161F29] dark:bg-[#D9A744]' : 'bg-[#E8DCC2] text-[#434B3E] dark:bg-[#0B1117] dark:text-[#B8B09E]'
          }`}
        >
          <Icon className="h-5 w-5" strokeWidth={2.1} />
        </span>
        {isQuick(mode) ? (
          <span className="text-sm leading-tight font-bold text-[#1F2922] sm:text-base sm:leading-tight dark:text-[#EAE3D2]">{MODE_LABELS[mode]}</span>
        ) : (
          <span className="min-w-0">
            <span className="block text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">{MODE_LABELS[mode]}</span>
            <span className={`block text-sm leading-snug ${BODY}`}>{hint}</span>
          </span>
        )}
      </button>
    );
  };
  return (
    <div>
      <div role="radiogroup" aria-label="Game" onKeyDown={moveChoice}>
        {(onChange || quick) && (
          <>
            <h3 className={`${HEADING} text-lg`}>Quick games</h3>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              {QUICK_MODES.filter((mode) => onChange || mode === value.mode).map((mode) => card(mode, 'flex-col gap-2 px-2 py-3 text-center'))}
            </div>
            <p className={`mt-2 text-sm ${BODY}`}>{quick ? MODES[value.mode].hint : 'Ten questions in two minutes, and a reason after every answer.'}</p>
          </>
        )}
        {(onChange || !quick) && (
          <>
            {onChange && <h3 className={`${HEADING} mt-5 text-lg`}>Maps and flags</h3>}
            <div className={`grid grid-cols-1 gap-2.5 ${onChange ? 'mt-2' : ''} ${narrow ? '' : 'sm:grid-cols-2'}`}>
              {QUIZ_MODES.filter((mode) => onChange || mode === value.mode).map((mode) =>
                card(mode, `gap-3 px-4 py-3 text-left ${mode === 'all' && !narrow ? 'sm:col-span-2' : ''}`)
              )}
            </div>
          </>
        )}
      </div>
      {!quick &&
        (onChange ? (
          <AtlasSegmented<QuizRegion>
            value={value.region}
            onChange={(region) => onChange({ ...value, region })}
            options={QUIZ_REGIONS.map((region) => ({ value: region, label: REGION_LABELS[region], count: String(regionCodes(region).length) }))}
            className="mt-5 flex-wrap"
          />
        ) : (
          <p className="mt-4 font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{REGION_LABELS[value.region]}</p>
        ))}
    </div>
  );
}
