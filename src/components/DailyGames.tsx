import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { GAME_IDS, gameInfo, isOwnGame, SLOTS, type GameId, type Slot } from '../engine/crew';
import { audio } from '../utils/sound';
import { BODY, HEADING, MUTED } from './DailyView';

const GROUPS: Record<Slot, string> = { word: 'Word games', map: 'Map games', wild: 'More games' };
// On a phone only the names fit: with a line about each, forty games are five screens long.
const TILE = 'flex h-full min-h-11 w-full items-center gap-1 rounded-lg px-2 py-1.5 sm:items-start sm:gap-1.5 sm:py-2 text-left transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]';

function Tile({ game, onPlayOwn }: { game: GameId; onPlayOwn: (game: GameId) => void }) {
  const { name, about, url } = gameInfo(game);
  const isOwn = isOwnGame(game);
  const Arrow = isOwn ? ArrowRight : ArrowUpRight;
  const words = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.95rem] leading-snug font-semibold sm:text-base text-[#1F2922] dark:text-[#EAE3D2]">{name}</span>
        <span className={`text-sm leading-snug max-sm:hidden sm:block ${MUTED}`}>{about}</span>
        {!isOwn && <span className="sr-only">Opens in a new tab</span>}
      </span>
      <Arrow aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 sm:mt-1 ${MUTED}`} />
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
          <ul className="-mx-2 mt-1 grid grid-cols-2 sm:gap-x-3 lg:grid-cols-4">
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
