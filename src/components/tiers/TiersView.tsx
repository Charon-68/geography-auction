import { useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Image, RotateCcw, Undo2, X } from 'lucide-react';
import { DEFAULT_TIERS, isSameTiers, listedGame, moveGame, stepGame, tierOf, TIERS, type ListedId, type Tier, type Tiers } from '../../engine/tierList';
import { countPlay } from '../../utils/notes';
import { copyPicture } from '../../utils/share';
import { audio } from '../../utils/sound';
import { drawTiers } from '../../utils/tierPicture';
import { storeTiers, useTiers } from '../../utils/tierSave';
import { AtlasButton } from '../AtlasControls';
import { BODY, HEADING } from '../DailyView';
import { Logo } from '../GameLogo';
import { TIER_COLORS, TIER_GRID, TierRows, TILE_NAME } from './TierRows';
import { useTierDrag } from './useTierDrag';

const ARROWS: Record<string, 'earlier' | 'later' | 'up' | 'down'> = { ArrowLeft: 'earlier', ArrowRight: 'later', ArrowUp: 'up', ArrowDown: 'down' };
let isCounted = false;

/** The player's own tier list, to put in order. */
export function TiersView() {
  const tiers = useTiers();
  const board = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<ListedId | null>(null);
  const [before, setBefore] = useState<Tiers | null>(null);
  const [said, setSaid] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);

  const change = (next: Tiers, moved?: ListedId) => {
    if (isSameTiers(next, tiers)) return;
    setBefore(tiers);
    storeTiers(next);
    if (!isCounted) countPlay('tiers');
    isCounted = true;
    if (!moved) return;
    const tier = tierOf(next, moved);
    audio.playPlace(moved);
    setSaid(`${listedGame(moved).name}: tier ${tier}, place ${next[tier].indexOf(moved) + 1} of ${next[tier].length}`);
  };
  const { drag, onPointerDown, isDragEnd } = useTierDrag(board, (game, { tier, index }) => change(moveGame(tiers, game, tier, index), game));

  /** Keeps the focus on a game that lands in another row, where it is a new button. */
  const step = (game: ListedId, way: 'earlier' | 'later' | 'up' | 'down') => {
    change(stepGame(tiers, game, way), game);
    requestAnimationFrame(() => {
      const tile = board.current?.querySelector<HTMLElement>(`[data-game="${game}"]`);
      tile?.focus({ preventScroll: true });
      tile?.scrollIntoView({ block: 'nearest' });
    });
  };
  const onKeyDown = (e: KeyboardEvent, game: ListedId) => {
    if (e.key === 'Escape' && chosen) {
      e.preventDefault(); // or the page closes
      setChosen(null);
      return;
    }
    const way = ARROWS[e.key];
    if (!way || chosen !== game) return;
    e.preventDefault();
    step(game, way);
  };

  const sendPicture = async () => {
    setIsDrawing(true);
    const canvas = document.createElement('canvas');
    await drawTiers(canvas, tiers, { title: 'My daily games tier list', address: window.location.host });
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    setIsDrawing(false);
    if (!blob) return;
    const how = await copyPicture(new File([blob], 'tier list.png', { type: 'image/png' }));
    setSaid(how === 'copied' ? 'Picture copied. Paste it into your chat.' : how === 'saved' ? 'Saved with your downloads.' : '');
  };

  return (
    <section className={`mx-auto max-w-[1000px] px-3 py-5 sm:px-6 sm:py-8 ${chosen ? 'pb-44' : ''}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className={`${HEADING} text-3xl leading-tight sm:text-5xl`}>My tier list</h1>
          <p className={`mt-1.5 text-base ${BODY}`}>
            <span className="pointer-coarse:hidden">Drag a game to where it belongs, or click it.</span>
            <span className="hidden pointer-coarse:inline">Hold a game and drag it, or tap it.</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {before && (
            <AtlasButton variant="paper" onClick={() => { storeTiers(before); setBefore(null); setSaid('Undone.'); }} aria-keyshortcuts="Z">
              <Undo2 className="h-4 w-4" />
              Undo
            </AtlasButton>
          )}
          {!isSameTiers(tiers, DEFAULT_TIERS) && (
            <AtlasButton variant="paper" onClick={() => { change(DEFAULT_TIERS); setSaid('Back to the first order.'); }}>
              <RotateCcw className="h-4 w-4" />
              Start over
            </AtlasButton>
          )}
          <AtlasButton variant="forest" disabled={isDrawing} onClick={() => void sendPicture()}>
            <Image className="h-4 w-4" />
            {isDrawing ? 'Drawing…' : 'Copy as picture'}
          </AtlasButton>
        </div>
      </div>
      <p role="status" className="mt-3 min-h-5 text-sm font-semibold text-[#2E5A3E] dark:text-[#6EC292]">{said}</p>

      <div ref={board} className="mt-2 select-none [-webkit-touch-callout:none]" onContextMenu={(e) => e.preventDefault()}>
        <TierRows tiers={tiers}>
          {(tier) => (
            <ul className={`${TIER_GRID} ${drag?.tier === tier ? 'bg-[#FFF5D6] dark:bg-[#2E2514]' : ''}`}>
              {tiers[tier].map((game, i) => {
                const isLast = i === tiers[tier].length - 1;
                const isBefore = drag?.tier === tier && drag.index === i;
                const isAfter = drag?.tier === tier && isLast && drag.index > i;
                return (
                  <li key={game} className="relative">
                    {(isBefore || isAfter) && <span aria-hidden="true" className={`absolute inset-y-1.5 z-10 w-1 rounded-full bg-[#B84A35] dark:bg-[#E5836B] ${isBefore ? '-left-0.5' : '-right-0.5'}`} />}
                    <button
                      type="button"
                      data-game={game}
                      aria-pressed={chosen === game}
                      onPointerDown={(e) => onPointerDown(e, game)}
                      onKeyDown={(e) => onKeyDown(e, game)}
                      onClick={() => {
                        if (isDragEnd()) return;
                        audio.playClick();
                        setChosen(chosen === game ? null : game);
                      }}
                      className={`group flex h-full w-full cursor-grab flex-col items-center gap-1.5 rounded-lg py-2 text-center transition-colors ${
                        chosen === game ? 'bg-[#E2B857] dark:bg-[#5A4520]' : 'hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]'
                      } ${drag?.game === game ? 'opacity-30' : ''}`}
                    >
                      <Logo game={game} />
                      <span className={TILE_NAME}>{listedGame(game).name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </TierRows>
      </div>

      {drag && (
        <div aria-hidden="true" style={{ left: drag.x, top: drag.y }} className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[70%] rotate-[-7deg] drop-shadow-[3px_6px_0_rgba(31,41,34,0.3)]">
          <Logo game={drag.game} className="h-16 w-16" />
        </div>
      )}
      {chosen && <Mover tiers={tiers} game={chosen} onTier={(tier) => change(moveGame(tiers, chosen, tier, tiers[tier].length), chosen)} onStep={(way) => change(stepGame(tiers, chosen, way), chosen)} onClose={() => setChosen(null)} />}
    </section>
  );
}

interface MoverProps {
  tiers: Tiers;
  game: ListedId;
  onTier: (tier: Tier) => void;
  onStep: (way: 'earlier' | 'later') => void;
  onClose: () => void;
}

/** Moves the chosen game without dragging, in reach of the thumb. */
function Mover({ tiers, game, onTier, onStep, onClose }: MoverProps) {
  const { name, about, url, isOwn } = listedGame(game);
  const here = tierOf(tiers, game);
  return (
    <div role="group" aria-label={`Move ${name}`} className="fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] dark:border-[#39485A] dark:bg-[#161F29]">
      <div className="mx-auto flex max-w-[1000px] flex-wrap items-center gap-x-5 gap-y-3">
        <Logo game={game} className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <p className={`${HEADING} truncate text-lg leading-tight`}>{name}</p>
          <p className={`truncate text-sm ${BODY}`}>{about}</p>
        </div>
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Play ${name}, opens in a new tab`} className="atlas-btn atlas-btn-paper h-10 px-3.5 text-sm">
          Play
          <ArrowUpRight className="h-4 w-4" />
        </a>
        <AtlasButton variant="ghost" aria-label="Done" onClick={onClose} className="-ml-3 w-10 px-0! sm:order-last">
          <X className="h-5 w-5" />
        </AtlasButton>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <AtlasButton variant="paper" aria-label="Move earlier" onClick={() => onStep('earlier')} className="h-11! w-11 px-0!">
            <ChevronLeft className="h-5 w-5" />
          </AtlasButton>
          {TIERS.map((tier) => {
            const [ground, ink] = TIER_COLORS[tier];
            return (
              <button
                key={tier}
                type="button"
                aria-label={`Move to tier ${tier}`}
                aria-pressed={here === tier}
                onClick={() => here !== tier && onTier(tier)}
                style={{ backgroundColor: ground, color: ink }}
                className={`h-11 w-11 rounded-lg border-[1.5px] border-[#1F2922] font-display-soft text-xl font-bold ${here === tier ? 'outline-3 outline-offset-2 outline-[#1F2922] dark:outline-[#EAE3D2]' : ''}`}
              >
                {tier}
              </button>
            );
          })}
          <AtlasButton variant="paper" aria-label="Move later" onClick={() => onStep('later')} className="h-11! w-11 px-0!">
            <ChevronRight className="h-5 w-5" />
          </AtlasButton>
        </div>
      </div>
    </div>
  );
}
