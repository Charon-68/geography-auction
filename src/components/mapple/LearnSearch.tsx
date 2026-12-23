import { useId, useState } from 'react';
import { Search } from 'lucide-react';
import { searchCountries } from '../../engine/countryNames';
import { statusOf, type LearnRecord } from '../../engine/learn';
import { countryName, REGION_LABELS, regionCodes, type QuizRegion } from '../../engine/mapple';
import { CountryFlag } from '../CountryFlag';
import { BODY, MUTED } from '../DailyView';

interface LearnSearchProps {
  /** Listed while the box is still empty. */
  region: QuizRegion;
  record: LearnRecord;
  onPick: (code: string) => void;
}

/** Finds a country by name. Empty, it lists the region, so nobody needs the map to get around. */
export function LearnSearch({ region, record, onPick }: LearnSearchProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const codes = text.trim() ? searchCountries(text) : [...regionCodes(region)].sort((a, b) => countryName(a).localeCompare(countryName(b)));

  const pick = (code: string) => {
    onPick(code);
    setText('');
    setIsOpen(false);
    (document.activeElement as HTMLElement | null)?.blur(); // gives the keys back to the map, and the screen back on a phone
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step && codes.length > 0) {
      e.preventDefault();
      setIsOpen(true);
      const next = (active + step + codes.length) % codes.length;
      setActive(next);
      document.getElementById(`${id}-${codes[next]}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && isOpen && codes[active]) {
      e.preventDefault();
      pick(codes[active]);
    }
  };

  return (
    <div className="pointer-events-auto relative">
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-[#434B3E] dark:text-[#B8B09E]" strokeWidth={2.2} />
      <input
        type="text"
        role="combobox"
        aria-label="Find a country"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-activedescendant={isOpen && codes[active] ? `${id}-${codes[active]}` : undefined}
        aria-autocomplete="list"
        aria-keyshortcuts="F"
        value={text}
        placeholder="Find a country"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={60}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setIsOpen(true);
        }}
        onFocus={() => {
          setActive(0);
          setIsOpen(true);
        }}
        onBlur={() => setIsOpen(false)}
        onKeyDown={onKeyDown}
        className="h-12 w-full rounded-xl border-[1.5px] border-[#1F2922] bg-[#FCF8EE] pr-4 pl-11 text-base font-semibold text-[#1F2922] shadow-[2px_3px_0_rgba(31,41,34,0.22)] placeholder-[#66614F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2922]/25 dark:border-[#39485A] dark:bg-[#1C2733] dark:text-[#EAE3D2] dark:placeholder-[#9CA8B5] dark:shadow-[2px_3px_0_rgba(0,0,0,0.45)] dark:focus-visible:ring-[#D9A744]/40"
      />
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={text.trim() ? 'Countries found' : REGION_LABELS[region]}
        hidden={!isOpen || codes.length === 0}
        onMouseDown={(e) => e.preventDefault()} // keeps the focus in the box, so the list stays for the click
        className="absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[min(22rem,45svh)] overflow-y-auto rounded-xl p-1.5 atlas-plate"
      >
        {codes.map((code, i) => {
          const known = [statusOf(record.place, code) === 'known' && 'place', statusOf(record.flag, code) === 'known' && 'flag'].filter(Boolean);
          return (
            <li
              key={code}
              id={`${id}-${code}`}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(code)}
              onMouseMove={() => i !== active && setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2] ${i === active ? 'bg-[#E8DCC2] dark:bg-[#222F3D]' : ''}`}
            >
              <CountryFlag country={countryName(code)} isoCode={code} label="" className="h-4 w-6 shrink-0 rounded-[2px]" />
              <span className="min-w-0 flex-1 truncate">{countryName(code)}</span>
              {known.length > 0 && <span className={`text-xs font-medium ${BODY}`}>{known.join(' and ')} known</span>}
            </li>
          );
        })}
      </ul>
      {isOpen && codes.length === 0 && (
        <p role="status" className={`absolute inset-x-0 top-[calc(100%+6px)] z-30 rounded-xl px-4 py-3 text-sm atlas-plate ${MUTED}`}>
          No country with that name.
        </p>
      )}
    </div>
  );
}
