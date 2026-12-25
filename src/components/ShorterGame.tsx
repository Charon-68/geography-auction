import { audio } from '../utils/sound';

/** More lots than this keep a table busy for well over half an hour. */
const LONG_MATCH = 30;
const SHORT_MATCH = 24;
const SMALLEST_SQUAD = 5;

/** Offers a big group fewer places each. Shows nothing while the match is short enough. */
export function ShorterGame({ players, picks, isFootball = false, onChange }: { players: number; picks: number; isFootball?: boolean; onChange: (picks: number) => void }) {
  if (players * picks <= LONG_MATCH || (isFootball && picks <= SMALLEST_SQUAD)) return null;
  const fewer = isFootball ? SMALLEST_SQUAD : Math.floor(SHORT_MATCH / players);
  return (
    <button
      type="button"
      onClick={() => {
        audio.playClick();
        onChange(fewer);
      }}
      className="mt-2.5 min-h-9 w-full rounded-lg border-[1.5px] border-dashed border-[#BFA988] px-3 py-1.5 text-sm font-medium text-[#434B3E] transition-colors hover:border-[#1F2922] dark:border-[#324152] dark:text-[#B8B09E] dark:hover:border-[#D9A744]"
    >
      {players * picks} lots take long. <strong className="text-[#1F2922] underline underline-offset-2 dark:text-[#EAE3D2]">Play {fewer} {isFootball ? 'a side' : 'each'}</strong>
    </button>
  );
}
