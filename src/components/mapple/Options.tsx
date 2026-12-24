import { countryName, type Question } from '../../engine/mapple';
import { CountryFlag } from '../CountryFlag';

interface OptionsProps {
  question: Question;
  /** What was picked, once an answer is in. */
  given: string | null;
  onPick: (code: string) => void;
  onNext: () => void;
}

/** Four countries to choose from, on the keys 1 to 4. Turns into the answer once one is picked. */
export function Options({ question: { kind, code: right, options = [] }, given, onPick, onNext }: OptionsProps) {
  const isOver = given !== null;
  const showsNames = isOver || kind !== 'pick';
  /** Under a map there is only room for a small flag beside the name. */
  const isLow = kind === 'border';
  return (
    <div
      className={
        isLow
          ? 'mt-3 grid grid-cols-2 gap-2.5 sm:mt-4 sm:grid-cols-4'
          : 'mx-auto mt-4 grid w-full max-w-[max(320px,calc(150svh-650px))] grid-cols-2 gap-3 sm:gap-4' // both rows fit the screen
      }
    >
      {options.map((code, i) => {
        const isAnswer = isOver && code === right;
        const isWrong = isOver && !isAnswer && code === given;
        const isDim = isOver && !isAnswer && !isWrong; // the flag fades, the name stays readable
        return (
          <button
            key={code}
            type="button"
            aria-label={showsNames ? countryName(code) : `Flag ${i + 1}`}
            aria-keyshortcuts={isOver ? undefined : String(i + 1)}
            onClick={() => (isOver ? onNext() : onPick(code))}
            className={`atlas-btn whitespace-normal! ${
              isLow ? 'min-h-12 justify-start! gap-2.5! px-2.5! py-1.5 text-left' : 'h-auto! flex-col gap-2! p-2.5! sm:p-3!'
            } ${isAnswer ? 'atlas-btn-forest' : isWrong ? 'atlas-btn-terracotta' : 'atlas-btn-paper'} ${isDim ? 'border-[var(--atlas-border-rule)]! shadow-none!' : ''}`}
          >
            <CountryFlag country="" isoCode={code} label="" className={`${isLow ? 'h-6 w-9 shrink-0' : 'aspect-[3/2] h-auto w-full'} ${isDim ? 'opacity-45' : ''}`} />
            <span className={kind === 'pick' ? 'text-xs sm:text-sm' : 'min-w-0 text-sm leading-tight text-balance sm:text-base sm:leading-tight'}>
              {showsNames ? countryName(code) : i + 1}
            </span>
          </button>
        );
      })}
    </div>
  );
}
