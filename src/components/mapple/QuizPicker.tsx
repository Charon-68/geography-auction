import { Flag, Keyboard, LayoutGrid, MapPin, MousePointerClick } from 'lucide-react';
import { MODE_LABELS, QUIZ_MODES, QUIZ_REGIONS, REGION_LABELS, regionCodes, type QuizMode, type QuizPick, type QuizRegion } from '../../engine/mapple';
import { moveChoice } from '../../utils/shortcuts';
import { audio } from '../../utils/sound';
import { AtlasSegmented } from '../AtlasControls';
import { BODY } from '../DailyView';

const MODES: Record<QuizMode, { icon: typeof Flag; hint: string }> = {
  all: { icon: Keyboard, hint: 'Type every country. The map fills in as you go.' },
  find: { icon: MousePointerClick, hint: 'You get a country. Tap it on the map.' },
  name: { icon: MapPin, hint: 'A country lights up. Type its name.' },
  flag: { icon: Flag, hint: 'You see a flag. Type whose it is.' },
  pick: { icon: LayoutGrid, hint: 'You get a country. Choose its flag from four.' },
};

interface QuizPickerProps {
  value: QuizPick;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (value: QuizPick) => void;
  /** One column, for narrow panels. */
  narrow?: boolean;
}

export function QuizPicker({ value, onChange, narrow = false }: QuizPickerProps) {
  return (
    <div>
      <div role="radiogroup" aria-label="Game" onKeyDown={moveChoice} className={`grid grid-cols-1 gap-2.5 ${narrow ? '' : 'sm:grid-cols-2'}`}>
        {QUIZ_MODES.filter((mode) => onChange || mode === value.mode).map((mode) => {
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
                onChange?.({ ...value, mode });
              }}
              className={`flex items-center gap-3 rounded-xl border-[1.5px] px-4 py-3 text-left transition-colors ${mode === 'all' && !narrow ? 'sm:col-span-2' : ''} ${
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
              <span className="min-w-0">
                <span className="block text-base font-bold text-[#1F2922] dark:text-[#EAE3D2]">{MODE_LABELS[mode]}</span>
                <span className={`block text-sm leading-snug ${BODY}`}>{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {onChange ? (
        <AtlasSegmented<QuizRegion>
          value={value.region}
          onChange={(region) => onChange({ ...value, region })}
          options={QUIZ_REGIONS.map((region) => ({ value: region, label: REGION_LABELS[region], count: String(regionCodes(region).length) }))}
          className="mt-5 flex-wrap"
        />
      ) : (
        <p className="mt-4 font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{REGION_LABELS[value.region]}</p>
      )}
    </div>
  );
}
