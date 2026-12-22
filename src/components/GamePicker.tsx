import { AtlasSegmented } from './AtlasControls';

interface GamePickerProps {
  hotPotato: boolean;
  accent: 'forest' | 'ocean';
  /** Leave out to show the choice without letting this player change it. */
  onChange?: (hotPotato: boolean) => void;
}

export function GamePicker({ hotPotato, accent, onChange }: GamePickerProps) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Game</div>
      {onChange ? (
        <AtlasSegmented<'auction' | 'potato'>
          value={hotPotato ? 'potato' : 'auction'}
          onChange={(game) => onChange(game === 'potato')}
          accent={accent}
          options={[
            { value: 'auction', label: 'Auction' },
            { value: 'potato', label: 'Hot Potato' },
          ]}
        />
      ) : (
        <div className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
          {hotPotato ? 'Hot Potato' : 'Auction'}
        </div>
      )}
      <p aria-live="polite" className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">
        {hotPotato
          ? 'Weak places only. Pay to push each one away, or get stuck with it.'
          : 'Bid for each place. The highest bidder keeps it.'}
      </p>
    </div>
  );
}
