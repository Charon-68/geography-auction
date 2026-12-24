import { Building2, Flame, Gavel, Globe2 } from 'lucide-react';
import type { GameMode } from '../types/game';
import { AtlasTiles, TileIcon } from './AtlasControls';

interface GamePickerProps {
  hotPotato: boolean;
  mode: GameMode;
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (change: { hotPotato: boolean } | { mode: GameMode }) => void;
}

/** Which game, and with what kind of places. */
export function GamePicker({ hotPotato, mode, onChange }: GamePickerProps) {
  const hint = hotPotato ? 'Weak places only. Pay to push each one away, or get stuck with it.' : 'Bid for each place. The highest bidder keeps it.';
  if (!onChange) {
    return (
      <div className="flex items-center gap-3">
        <TileIcon icon={hotPotato ? Flame : Gavel} isActive />
        <div>
          <p className="font-display-soft text-xl leading-tight font-bold text-[#1F2922] dark:text-[#EAE3D2]">
            {hotPotato ? 'Hot Potato' : 'Auctionle'} with {mode}
          </p>
          <p className="text-sm text-[#434B3E] dark:text-[#B8B09E]">{hint}</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="grid gap-2 max-[370px]:[&_span]:text-[0.6875rem] min-[350px]:grid-cols-2 min-[350px]:gap-3 sm:gap-6">
        <AtlasTiles<'auction' | 'potato'>
          label="Game"
          value={hotPotato ? 'potato' : 'auction'}
          onChange={(game) => onChange({ hotPotato: game === 'potato' })}
          options={[
            { value: 'auction', label: 'Auctionle', icon: Gavel },
            { value: 'potato', label: 'Hot Potato', icon: Flame },
          ]}
          className="grid-cols-2"
        />
        <AtlasTiles<GameMode>
          label="Places"
          value={mode}
          onChange={(next) => onChange({ mode: next })}
          options={[
            { value: 'cities', label: 'Cities', icon: Building2 },
            { value: 'countries', label: 'Countries', icon: Globe2 },
          ]}
          className="grid-cols-2"
        />
      </div>
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">{hint}</p>
    </div>
  );
}
