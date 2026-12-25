import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { BADGES, COLORS, MAX_NAME, TURFS, type Look, type Unlock } from '../../../engine/club';
import { audio } from '../../../utils/sound';
import { AtlasButton, FIELD } from '../../AtlasControls';
import { BODY, HEADING } from '../../DailyView';
import { Modal } from '../../Modal';
import { Pitch } from '../Pitch';
import { BADGE_ICONS, Crest } from './Crest';
import { LockMark, STRONG } from './parts';

interface PickerProps {
  label: string;
  options: Unlock[];
  value: string;
  level: number;
  onChange: (id: string) => void;
  children: (option: Unlock) => ReactNode;
}

function Picker({ label, options, value, level, onChange, children }: PickerProps) {
  return (
    <fieldset className="mt-5">
      <legend className={`text-sm font-semibold ${STRONG}`}>{label}</legend>
      <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
        {options.map((option) => {
          const isLocked = option.level > level;
          const isActive = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isActive}
              disabled={isLocked}
              aria-label={isLocked ? `${option.name}, from level ${option.level}` : option.name}
              onClick={() => {
                audio.playClick();
                onChange(option.id);
              }}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] px-1 py-1.5 text-xs font-semibold transition-colors ${STRONG} ${
                isActive ? 'border-[#1F2922] bg-[#FFF5D6] dark:border-[#D9A744] dark:bg-[#2E2514]' : 'border-[#CBBBA0] bg-[#FAF4E6] dark:border-[#263240] dark:bg-[#121A22]'
              }`}
            >
              {isLocked ? (
                <span className={`flex items-center gap-1 ${BODY}`}>
                  <LockMark /> Level {option.level}
                </span>
              ) : (
                children(option)
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Name, crest and pitch. What is still locked says from which level. */
export function LookDialog({ open, look, level, onClose, onSave }: { open: boolean; look: Look; level: number; onClose: () => void; onSave: (look: Look) => void }) {
  return (
    <Modal open={open} onClose={onClose} label="Your club" className="max-w-xl p-5 sm:p-7">
      <Form look={look} level={level} onClose={onClose} onSave={onSave} />
    </Modal>
  );
}

function Form({ look, level, onClose, onSave }: Omit<Parameters<typeof LookDialog>[0], 'open'>) {
  const [draft, setDraft] = useState(look);
  const change = (part: Partial<Look>) => setDraft((d) => ({ ...d, ...part }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
        onClose();
      }}
    >
      <div className="flex items-center gap-4">
        <Crest look={draft} className="h-20 w-[4.4rem]" />
        <label className={`min-w-0 flex-1 text-sm font-semibold ${STRONG}`}>
          Name of your club
          <input value={draft.name} maxLength={MAX_NAME} placeholder="Unnamed FC" autoComplete="off" data-autofocus onChange={(e) => change({ name: e.target.value })} className={`${FIELD} mt-1.5 h-11 placeholder-[#7A6D53] dark:placeholder-[#8A96A3]`} />
        </label>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 self-start px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      <h2 className={`${HEADING} sr-only`}>Your club</h2>
      <Picker label="Crest" options={BADGES} value={draft.badge} level={level} onChange={(badge) => change({ badge })}>
        {({ id, name }) => {
          const Icon = BADGE_ICONS[id];
          return (<><Icon aria-hidden="true" className="h-5 w-5" />{name}</>);
        }}
      </Picker>
      <Picker label="Colour" options={COLORS} value={draft.color} level={level} onChange={(color) => change({ color })}>
        {({ id, name }) => (<><span aria-hidden="true" className="h-5 w-5 rounded-full border border-[#1F2922]/50 dark:border-white/30" style={{ backgroundColor: id }} />{name}</>)}
      </Picker>
      <Picker label="Pitch" options={TURFS} value={draft.turf} level={level} onChange={(turf) => change({ turf })}>
        {({ id, name }) => (<><Pitch player={NOBODY} size={5} turf={id} isBare className="h-7 w-12" />{name}</>)}
      </Picker>
      <AtlasButton type="submit" size="lg" className="mt-6 w-full">Save</AtlasButton>
    </form>
  );
}
const NOBODY = { id: '', name: '', color: '', balance: 0, cities: [] };
