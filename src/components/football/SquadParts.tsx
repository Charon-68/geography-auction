import { History, Link2, Star, Users, type LucideIcon } from 'lucide-react';
import { ERAS, footballPool, isSquadSize, outlookFor, SQUAD_SIZES, type SquadSize } from '../../engine/football';
import { POSITION_NAMES } from '../../data/footballers';
import type { City, Era, Player } from '../../types/game';
import { moveChoice } from '../../utils/shortcuts';
import { audio } from '../../utils/sound';
import { AtlasTiles } from '../AtlasControls';

export const ERA_NAMES: Record<Era, string> = { all: 'All', modern: 'Modern', legends: 'Legends' };
const ERA_ICONS: Record<Era, LucideIcon> = { all: Users, modern: Star, legends: History };
export const eraHint = (era: Era): string =>
  `${footballPool(era).length} footballers${era === 'modern' ? ' who made their name since 2010' : era === 'legends' ? ' who made their name before 2010' : ', from Yashin to Yamal'}.`;

export function EraTiles({ value, onChange }: { value: Era; onChange: (era: Era) => void }) {
  return <AtlasTiles<Era> label="Footballers" value={value} onChange={onChange} options={ERAS.map((era) => ({ value: era, label: ERA_NAMES[era], icon: ERA_ICONS[era] }))} className="grid-cols-3" />;
}

/** Five, seven or eleven a side. */
export function SquadSizePicker({ value, onChange }: { value: number; onChange: (size: SquadSize) => void }) {
  return (
    <div role="radiogroup" aria-label="Squad size" onKeyDown={moveChoice} className="grid grid-cols-3 gap-1 rounded-lg border-[1.5px] border-[#BFA988] bg-[#FCF8EE] p-1 dark:border-[#324152] dark:bg-[#1C2733]">
      {SQUAD_SIZES.map((size, i) => {
        const isActive = size === value;
        return (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={`${size} a side`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => {
              if (isActive) return;
              audio.playPick(i);
              onChange(size);
            }}
            className={`h-9 rounded-md font-mono-tabular text-base font-bold transition-colors ${
              isActive ? 'bg-[#2E5A3E] text-[#FAF4E6] dark:bg-[#3E7C58]' : 'text-[#434B3E] hover:bg-[#E8DCC2] dark:text-[#B8B09E] dark:hover:bg-[#222F3D]'
            }`}
          >
            {size}
          </button>
        );
      })}
    </div>
  );
}

const WHERE = { GK: 'in goal', DEF: 'in defence', MID: 'in midfield', FWD: 'up front' };

/** What this footballer would do for this player's squad. Everything in it is public: positions, clubs and countries. */
export function SquadOutlook({ card, player, size, isOwn, className = '' }: { card: City; player: Player; size: number; isOwn: boolean; className?: string }) {
  if (!isSquadSize(size) || !card.position) return null;
  const squad = player.cities.map((c) => c.city).filter((c) => c.id !== card.id);
  const outlook = outlookFor(squad, card, size);
  const roles = [card.position, card.alsoPlays].flatMap((p) => (p ? [POSITION_NAMES[p]] : [])).join(', also ');
  return (
    <section aria-label="Scouting report" className={`atlas-plate-soft rounded-lg px-4 py-2.5 text-sm text-[#434B3E] dark:text-[#B8B09E] ${className}`}>
      <p>
        <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{roles}.</strong> Known from {new Intl.ListFormat('en-GB').format(card.clubs ?? [])}.
      </p>
      {outlook && (
        <p className="mt-1">
          <strong className={outlook.fit === 1 ? 'text-[#2E5A3E] dark:text-[#6EC292]' : 'text-[#A03D2A] dark:text-[#E5836B]'}>
            {isOwn ? 'You have' : `${player.name} has`} {outlook.fit === 1 ? `a place ${WHERE[outlook.position]}` : `only a place ${WHERE[outlook.position]}, at ${Math.round(outlook.fit * 100)}%`}
.
          </strong>
          {outlook.links.length > 0 ? (
            <>
              {' '}
              <span className="sr-only">Links with</span>
              <Link2 aria-hidden="true" className="-mt-0.5 inline h-4 w-4 text-[#8B5A2B] dark:text-[#E5B85B]" /> {outlook.links.slice(0, 3).map(({ name, through }) => `${name} (${through})`).join(', ')}
              {outlook.links.length > 3 && ` and ${outlook.links.length - 3} more`}
            </>
          ) : (
            squad.length > 0 && ' No links yet.'
          )}
        </p>
      )}
    </section>
  );
}
