import { Check } from 'lucide-react';
import { listedGame, type ListedId } from '../engine/tierList';
import { usePlayedToday, useTiers } from '../utils/tierSave';
import { Logo } from './GameLogo';
import { TIER_GRID, TierRows, TILE_NAME } from './tiers/TierRows';

const TILE = 'group flex h-full w-full flex-col items-center gap-1.5 rounded-lg py-2 text-center transition-colors hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]';

function Tile({ game, isPlayed, onPlayOwn }: { game: ListedId; isPlayed: boolean; onPlayOwn: (game: ListedId) => void }) {
  const { name, url, isOwn } = listedGame(game);
  const face = (
    <>
      <span className="relative">
        <Logo game={game} />
        {isPlayed && (
          <span className="absolute -right-1.5 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-[#1F2922] bg-[#2E5A3E] text-[#FCF8EE]">
            <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3.5} />
          </span>
        )}
      </span>
      <span className={TILE_NAME}>
        {name}
        {isPlayed && <span className="sr-only">, played today</span>}
        {!isOwn && <span className="sr-only">, opens in a new tab</span>}
      </span>
    </>
  );
  return isOwn ? (
    <button type="button" onClick={() => onPlayOwn(game)} className={TILE}>
      {face}
    </button>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" className={TILE}>
      {face}
    </a>
  );
}

/** Every daily game there is, in the tiers of whoever looks at it. */
export function DailyGames({ onPlayOwn }: { onPlayOwn: (game: ListedId) => void }) {
  const tiers = useTiers();
  const played = usePlayedToday();
  return (
    <TierRows tiers={tiers}>
      {(tier) => (
        <ul className={TIER_GRID}>
          {tiers[tier].map((game) => (
            <li key={game}>
              <Tile game={game} isPlayed={played.includes(game)} onPlayOwn={onPlayOwn} />
            </li>
          ))}
        </ul>
      )}
    </TierRows>
  );
}
