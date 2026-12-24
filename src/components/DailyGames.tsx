import { ArrowRight, ArrowUpRight, MapPin } from 'lucide-react';
import { GAME_IDS, gameInfo, isOwnGame, SLOTS, type GameId, type Slot } from '../engine/crew';
import { audio } from '../utils/sound';
import { BODY, HEADING, MUTED } from './DailyView';

const GROUPS: Record<Slot, string> = { word: 'Word games', map: 'Map games', wild: 'More games' };
/** Each game's own logo, by the address of its file. */
const LOGOS = import.meta.glob<string>('../assets/games/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const TILE = 'group flex h-full min-h-11 w-full items-center gap-2 rounded-lg py-1.5 pl-2 sm:gap-3 sm:py-2 sm:pr-2 text-left transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]';

/** Mapple has the pin of its card above; FactMap has no logo to show, so it gets the pin too. */
function Logo({ game }: { game: GameId }) {
  const src = game === 'meridian' ? '/icon-192.png' : LOGOS[`../assets/games/${game}.webp`];
  return (
    <span
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border-[1.5px] border-[#1F2922] text-[#161F29] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110 sm:h-11 sm:w-11 dark:border-[#39485A] ${src ? 'bg-[#FCF8EE]' : 'bg-[#E2B857] dark:bg-[#D9A744]'}`}
    >
      {src ? <img src={src} alt="" width={96} height={96} loading="lazy" className="h-full w-full" /> : <MapPin className="h-5 w-5" strokeWidth={2.2} />}
    </span>
  );
}

function Tile({ game, onPlayOwn }: { game: GameId; onPlayOwn: (game: GameId) => void }) {
  const { name, url } = gameInfo(game);
  const isOwn = isOwnGame(game);
  const Arrow = isOwn ? ArrowRight : ArrowUpRight;
  const words = (
    <>
      <Logo game={game} />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9rem] leading-snug font-semibold sm:text-base text-[#1F2922] dark:text-[#EAE3D2]">{name}</span>
        {!isOwn && <span className="sr-only">Opens in a new tab</span>}
      </span>
      <Arrow aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 max-sm:hidden ${MUTED}`} />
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
      {words}
    </button>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" className={TILE}>
      {words}
    </a>
  );
}

/** Every daily game there is, each one tap away. */
export function DailyGames({ onPlayOwn }: { onPlayOwn: (game: GameId) => void }) {
  return (
    <section aria-labelledby="daily-games" className="atlas-plate mb-8 rounded-xl p-4 sm:p-6">
      <h2 id="daily-games" className={`${HEADING} text-2xl`}>
        Daily games
      </h2>
      <p className={`mt-1 text-sm ${BODY}`}>{GAME_IDS.length} games with a new puzzle every day. Tap one to play.</p>
      {SLOTS.map((slot) => (
        <div key={slot} className="mt-4 pt-3 atlas-rule-t">
          <h3 className={`${HEADING} text-lg`}>{GROUPS[slot]}</h3>
          <ul className="-mx-2 mt-1 grid grid-cols-2 max-[340px]:grid-cols-1 sm:gap-x-3 lg:grid-cols-4">
            {GAME_IDS.filter((game) => gameInfo(game).slot === slot).map((game) => (
              <li key={game}>
                <Tile game={game} onPlayOwn={onPlayOwn} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
