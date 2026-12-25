import { Building2, Flame, Gavel, Globe2, Goal } from 'lucide-react';
import type { Era, GameMode } from '../types/game';
import { WORDS } from '../utils/words';
import { AtlasTiles, TileIcon } from './AtlasControls';
import { ERA_NAMES, eraHint, EraTiles } from './football/SquadParts';

interface GamePickerProps {
  hotPotato: boolean;
  mode: GameMode;
  /** Squadle: whom to deal from. */
  era?: Era;
  /** In a room the host can go from places to footballers and back. On their own pages the two stay apart. */
  isRoom?: boolean;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (change: { hotPotato: boolean } | { mode: GameMode } | { era: Era }) => void;
}

/** Which game, and with what kind of places. */
export function GamePicker({ hotPotato, mode, era = 'all', isRoom = false, onChange }: GamePickerProps) {
  const isFootball = mode === 'footballers';
  const { game, many } = WORDS[mode];
  const hint = isFootball
    ? hotPotato
      ? 'Lower ratings only. Pay to push each footballer on, or sign them for nothing.'
      : 'Bid for footballers and build a squad: a goalkeeper, a shape and some chemistry.'
    : hotPotato
      ? 'Weak places only. Pay to push each one away, or get stuck with it.'
      : 'Bid for each place. The highest bidder keeps it.';
  if (!onChange) {
    return (
      <div className="flex items-center gap-3">
        <TileIcon icon={hotPotato ? Flame : Gavel} isActive />
        <div>
          <p className="font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">
            {hotPotato ? 'Hot Potato' : game} with {many}
          </p>
          <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">
            {hint}
            {isFootball && ` ${ERA_NAMES[era]}: ${eraHint(era)}`}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className={`grid gap-2 max-[370px]:[&_span]:text-[0.6875rem] ${isRoom ? '' : `${isFootball ? 'min-[350px]:grid-cols-[4fr_5fr]' : 'min-[350px]:grid-cols-2'} min-[350px]:gap-3 sm:gap-6`}`}>
        <AtlasTiles<'auction' | 'potato'>
          label="Game"
          value={hotPotato ? 'potato' : 'auction'}
          onChange={(game) => onChange({ hotPotato: game === 'potato' })}
          options={[
            { value: 'auction', label: game, icon: isFootball ? Goal : Gavel },
            { value: 'potato', label: 'Hot Potato', icon: Flame },
          ]}
          className="grid-cols-2"
        />
        {(isRoom || !isFootball) && (
          <AtlasTiles<GameMode>
            label={isRoom ? 'Up for sale' : 'Places'}
            value={mode}
            onChange={(next) => onChange({ mode: next })}
            options={[
              { value: 'cities', label: 'Cities', icon: Building2 },
              { value: 'countries', label: 'Countries', icon: Globe2 },
              ...(isRoom ? [{ value: 'footballers' as const, label: 'Footballers', icon: Goal }] : []),
            ]}
            className={isRoom ? 'grid-cols-3' : 'grid-cols-2'}
          />
        )}
        {isFootball && <EraTiles value={era} onChange={(next) => onChange({ era: next })} />}
      </div>
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">
        {hint}
        {isFootball && ` ${eraHint(era)}`}
      </p>
    </div>
  );
}
