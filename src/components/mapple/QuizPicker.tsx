import { ArrowUpDown, CircleSlash, Flag, Keyboard, LayoutGrid, MapPin, MousePointerClick, Waypoints } from 'lucide-react';
import {
  isQuick, MODE_LABELS, QUICK_MODES, QUIZ_MODES, QUIZ_REGIONS, REGION_LABELS, titleOf, type QuizMode, type QuizPick, type QuizRegion,
} from '../../engine/mapple';
import { AtlasSegmented, AtlasTiles, TileIcon } from '../AtlasControls';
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
        <TileIcon icon={MODES[value.mode].icon} isActive />
        <div>
          <p className={`${HEADING} text-xl leading-tight`}>{titleOf(value)}</p>
          <p className={`text-sm ${BODY}`}>{hint}</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <AtlasTiles<QuizMode>
        label="Game"
        value={value.mode}
        onChange={(mode) => onChange({ mode, region: isQuick(mode) ? 'world' : value.region })}
        options={ALL_MODES.map((mode) => ({ value: mode, label: MODE_LABELS[mode], icon: MODES[mode].icon }))}
        className="grid-cols-3 min-[350px]:grid-cols-4"
      />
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
