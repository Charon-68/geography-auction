import { MapPin } from 'lucide-react';
import { GAME_IDS, gameInfo, isOwnGame, SLOTS, type GameId } from '../engine/crew';
import { audio } from '../utils/sound';

/** Each game's own logo, by the address of its file. */
const LOGOS = import.meta.glob<string>('../assets/games/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
/** Word games first, then maps, then the rest. */
const IN_ORDER = SLOTS.flatMap((slot) => GAME_IDS.filter((game) => gameInfo(game).slot === slot));
const TILE = 'group flex h-full w-full flex-col items-center gap-1.5 rounded-lg py-2 text-center transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]';

/** Mapple has the pin of its button; FactMap has no logo to show, so it gets the pin too. */
function Logo({ game }: { game: GameId }) {
  const src = game === 'meridian' ? '/icon-192.png' : LOGOS[`../assets/games/${game}.webp`];
  return (
    <span
      aria-hidden="true"
      className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-[1.5px] border-[#1F2922] text-[#161F29] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110 dark:border-[#39485A] ${src ? 'bg-[#FCF8EE]' : 'bg-[#E2B857] dark:bg-[#D9A744]'}`}
    >
      {src ? <img src={src} alt="" width={96} height={96} loading="lazy" className="h-full w-full" /> : <MapPin className="h-5 w-5" strokeWidth={2.2} />}
    </span>
  );
}

function Tile({ game, onPlayOwn }: { game: GameId; onPlayOwn: (game: GameId) => void }) {
  const { name, url } = gameInfo(game);
  const isOwn = isOwnGame(game);
  const face = (
    <>
      <Logo game={game} />
      <span className="text-xs leading-tight font-semibold tracking-tight text-[#1F2922] dark:text-[#EAE3D2]">
        {name}
        {!isOwn && <span className="sr-only">, opens in a new tab</span>}
      </span>
    </>
  );
  return isOwn ? (
    <button
      type="button"
      onClick={() => {
        audio.playClick();
        onPlayOwn(game);
      }}
      className={TILE}
    >
      {face}
    </button>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" className={TILE}>
      {face}
    </a>
  );
}

/** Every daily game there is, as a sheet of logos. */
export function DailyGames({ onPlayOwn }: { onPlayOwn: (game: GameId) => void }) {
  return (
    <ul className="grid grid-cols-3 min-[350px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-8">
      {IN_ORDER.map((game) => (
        <li key={game}>
          <Tile game={game} onPlayOwn={onPlayOwn} />
        </li>
      ))}
    </ul>
  );
}
