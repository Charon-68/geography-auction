import { useState } from 'react';
import type { LeftCrew } from '../../engine/crew';
import { AtlasButton } from '../AtlasControls';
import { BODY } from '../DailyView';
import { NoteLine } from './CrewParts';

interface LeftCrewsProps {
  crews: LeftCrew[];
  isBusy: boolean;
  /** Answers whether it worked. */
  onErase: (crewId: string) => Promise<boolean>;
}

/** Crews the player has left that still have their results. */
export function LeftCrews({ crews, isBusy, onErase }: LeftCrewsProps) {
  const [asks, setAsks] = useState('');
  const [erased, setErased] = useState('');
  if (crews.length === 0 && !erased) return null;
  return (
    <section aria-label="Crews you left" className="mx-auto mt-8 max-w-xl pt-3 atlas-rule-t">
      {crews.map(({ id, name }) => (
        <div key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1">
          <p className={`text-sm ${BODY}`}>Your name and results are still in {name}.</p>
          <AtlasButton
            variant={asks === id ? 'terracotta' : 'ghost'}
            size="sm"
            disabled={isBusy}
            onClick={async () => {
              if (asks !== id) return setAsks(id);
              if (await onErase(id)) setErased(name);
              setAsks('');
            }}
          >
            {asks === id ? 'Yes, erase for good' : 'Erase them'}
          </AtlasButton>
        </div>
      ))}
      <NoteLine note={erased ? { isGood: true, text: `Nothing of yours is left in ${erased}.` } : null} />
    </section>
  );
}
