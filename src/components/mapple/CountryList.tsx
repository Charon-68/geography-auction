import { continentOf, countryName, QUIZ_REGIONS, REGION_LABELS, type Quiz } from '../../engine/mapple';
import { CountryFlag } from '../CountryFlag';
import { BODY, HEADING, MUTED } from '../DailyView';

interface CountryListProps {
  /** A quiz that asks for every country of its region. */
  quiz: Quiz;
  answers: string[];
  /** Lists the missing ones too, once the game is over. */
  showMissed?: boolean;
  className?: string;
}

/** The answers by continent, as on the big quiz sites. */
export function CountryList({ quiz, answers, showMissed = false, className = '' }: CountryListProps) {
  const found = new Set(answers);
  const continents = QUIZ_REGIONS.filter((r) => r !== 'world' && (quiz.region === 'world' || quiz.region === r));
  return (
    <section aria-label="Countries by continent" className={`atlas-plate rounded-xl p-4 sm:p-5 ${className}`}>
      <div className={showMissed ? 'gap-x-8 sm:columns-2 lg:columns-3' : ''}>
        {continents.map((continent) => {
          const codes = quiz.codes.filter((code) => continentOf(code) === continent);
          const right = codes.filter((code) => found.has(code));
          const shown = (showMissed ? [...codes] : right).sort((a, b) => countryName(a).localeCompare(countryName(b)));
          return (
            <div key={continent} className="mb-4 last:mb-0">
              <div className="flex items-baseline justify-between gap-3 pb-1.5 atlas-rule-b">
                <h3 className={`${HEADING} text-lg`}>{REGION_LABELS[continent]}</h3>
                <span className={`font-mono-tabular text-xs font-semibold ${MUTED}`}>
                  {right.length} / {codes.length}
                </span>
              </div>
              <ul className={`mt-2 text-sm ${showMissed ? '' : 'grid grid-cols-2 gap-x-3'} ${BODY}`}>
                {shown.map((code) => {
                  const isMissed = !found.has(code);
                  return (
                    <li key={code} className="flex break-inside-avoid items-center gap-2 py-0.5">
                      <CountryFlag country={countryName(code)} isoCode={code} label="" className="h-3 w-[18px] shrink-0 rounded-[1px]" />
                      <span className={`min-w-0 truncate ${isMissed ? 'font-semibold text-[#B84A35] dark:text-[#E5836B]' : ''}`}>
                        {countryName(code)}
                        {isMissed && <span className="sr-only"> (missed)</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
