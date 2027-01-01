import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { TIERS, type ListedId, type Tier } from '../../engine/tierList';

export interface Drop {
  tier: Tier;
  /** In front of the game that stands here now. */
  index: number;
}
export interface Drag extends Drop {
  game: ListedId;
  x: number;
  y: number;
}

/** A finger has to rest this long, or it scrolls the page. */
const HOLD_MS = 220;
const START_PX = 6;
const EDGE_PX = 90;

/** The place a pointer is over, measured on the page itself. */
function dropAt(board: HTMLElement, x: number, y: number): Drop | null {
  const rows = [...board.querySelectorAll<HTMLElement>('[data-tier]')];
  const away = (row: HTMLElement) => {
    const { top, bottom } = row.getBoundingClientRect();
    return y < top ? top - y : y > bottom ? y - bottom : 0;
  };
  const row = rows.sort((a, b) => away(a) - away(b))[0];
  const tier = TIERS.find((t) => t === row?.dataset.tier);
  if (!tier) return null;
  const tiles = [...row.querySelectorAll<HTMLElement>('[data-game]')];
  const index = tiles.findIndex((tile) => {
    const { top, bottom, left, width } = tile.getBoundingClientRect();
    return y < top || (y <= bottom && x < left + width / 2);
  });
  return { tier, index: index < 0 ? tiles.length : index };
}

/** Dragging with a mouse at once, with a finger after a short hold. A plain tap stays a click. */
export function useTierDrag(board: RefObject<HTMLElement | null>, onDrop: (game: ListedId, drop: Drop) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = useRef<Drag | null>(null);
  const stop = useRef(() => {});
  /** The click that follows a drag is not one. */
  const justDropped = useRef(false);

  const show = (next: Drag | null) => {
    now.current = next;
    setDrag(next);
  };

  useEffect(() => {
    // Once a game is held, the page must not scroll under it. React's own listeners cannot prevent that.
    const hold = (e: TouchEvent) => now.current && e.preventDefault();
    const element = board.current;
    element?.addEventListener('touchmove', hold, { passive: false });
    return () => {
      element?.removeEventListener('touchmove', hold);
      stop.current();
    };
  }, [board]);

  const onPointerDown = (e: PointerEvent, game: ListedId) => {
    if (e.button !== 0 || now.current) return;
    justDropped.current = false;
    const { pointerId, clientX, clientY } = e;
    const isTouch = e.pointerType === 'touch';
    let [x, y] = [clientX, clientY];
    let frame = 0;

    const follow = () => {
      const drop = board.current && dropAt(board.current, x, y);
      if (drop) show({ game, x, y, ...drop });
    };
    const scroll = () => {
      const by = y < EDGE_PX + 64 ? y - EDGE_PX - 64 : y > window.innerHeight - EDGE_PX ? y - window.innerHeight + EDGE_PX : 0;
      if (by) {
        window.scrollBy({ top: by / 6, behavior: 'instant' });
        follow();
      }
      frame = requestAnimationFrame(scroll);
    };
    const begin = () => {
      if (isTouch) navigator.vibrate?.(12);
      follow();
      frame = requestAnimationFrame(scroll);
    };
    const timer = isTouch ? window.setTimeout(begin, HOLD_MS) : 0;

    const move = (to: globalThis.PointerEvent) => {
      if (to.pointerId !== pointerId) return;
      [x, y] = [to.clientX, to.clientY];
      if (now.current) follow();
      else if (Math.hypot(x - clientX, y - clientY) > START_PX) {
        if (isTouch) end(); // it scrolls
        else begin();
      }
    };
    const end = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      if (now.current) show(null);
    };
    const up = (to: globalThis.PointerEvent) => {
      if (to.pointerId !== pointerId) return;
      const last = now.current;
      end();
      if (!last) return;
      justDropped.current = true;
      onDrop(game, last);
    };
    const cancel = (to: globalThis.PointerEvent) => to.pointerId === pointerId && end();
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape' || !now.current) return;
      k.preventDefault();
      k.stopPropagation();
      justDropped.current = true;
      end();
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };

  /** Whether this click only ended a drag. */
  const isDragEnd = () => {
    const was = justDropped.current;
    justDropped.current = false;
    return was;
  };
  return { drag, onPointerDown, isDragEnd };
}
