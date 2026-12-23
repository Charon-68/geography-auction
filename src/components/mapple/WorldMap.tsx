import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { interpolateZoom } from 'd3-interpolate';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { QuizRegion } from '../../engine/mapple';
import { DOT_BELOW_PX } from '../../utils/mapLabels';
import { openDialog, shortcutOf } from '../../utils/shortcuts';
import { drawRegion, type Drawn, type Inset } from './worldData';

/** The pan and zoom map that the quizzes and the Learn page share. */

export type Mark = 'right' | 'missed' | 'target' | 'known' | 'learning';

export const MARK_FILL: Record<Mark, string> = {
  right: 'var(--atlas-forest)',
  missed: 'var(--atlas-terracotta-btn)',
  target: 'var(--atlas-highlight-fill)',
  known: 'color-mix(in srgb, var(--atlas-forest) 42%, var(--atlas-land-0))',
  learning: 'color-mix(in srgb, var(--atlas-highlight-fill) 45%, var(--atlas-land-0))',
};

const TAP_REACH_PX = 16;
/** The keyboard pointer stays this far inside the map. */
const EDGE_PX = 24;
const DOUBLE_TAP_MS = 300;

export interface View {
  k: number;
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
const HOME: View = { k: 1, x: 0, y: 0 };

/** `glide` for small steps, `drift` after letting go of a drag, `fly` to travel: out, across and in again. */
export type Motion = 'jump' | 'glide' | 'drift' | 'fly';
const EASE = {
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2),
};
const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface WorldMapState {
  boxRef: RefObject<HTMLDivElement | null>;
  size: Size | null;
  drawn: Drawn | null;
  view: View;
  viewRef: RefObject<View>;
  maxZoom: number;
  moveTo: (next: View, motion: Motion) => void;
  /** Zooms while the point (px, py) stays where it is. */
  zoomAt: (factor: number, px: number, py: number, motion?: Motion) => void;
}

interface WorldMapOptions {
  maxZoom?: number;
  insetOf?: (size: Size) => Inset;
  anchors?: Record<string, [number, number]>;
}

/** Keep `insetOf` and `anchors` constant: a new one redraws every coastline. */
export function useWorldMap(region: QuizRegion, { maxZoom = 24, insetOf, anchors }: WorldMapOptions = {}): WorldMapState {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View>(HOME);
  const viewRef = useRef(view);
  /** Where a running movement will end. */
  const goal = useRef(view);
  const frame = useRef(0);

  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () =>
      setSize((old) => (old?.w === box.clientWidth && old.h === box.clientHeight ? old : { w: box.clientWidth, h: box.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  const inset = useMemo(() => (size && insetOf ? insetOf(size) : undefined), [size, insetOf]);
  const drawn = useMemo(
    () => (size && size.w > 0 && size.h > 0 ? drawRegion(region, size.w, size.h, inset, anchors) : null),
    [region, size, inset, anchors]
  );

  const show = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const moveTo = useCallback(
    (next: View, motion: Motion) => {
      if (!size) return;
      cancelAnimationFrame(frame.current);
      const { w, h } = size;
      const keepIn = (v: View): View => {
        const k = Math.max(1, Math.min(maxZoom, v.k));
        return {
          k,
          x: Math.max(w * (1 - k) - (inset?.right ?? 0), Math.min(inset?.left ?? 0, v.x)),
          y: Math.max(h * (1 - k) - (inset?.bottom ?? 0), Math.min(inset?.top ?? 0, v.y)),
        };
      };
      const to = keepIn(next);
      goal.current = to;
      if (motion === 'jump' || prefersStill()) return show(to);
      const from = viewRef.current;
      const lens = ({ k, x, y }: View): [number, number, number] => [(w / 2 - x) / k, (h / 2 - y) / k, w / k];
      const path = interpolateZoom(lens(from), lens(to));
      const flyAt = (t: number): View => {
        const [cx, cy, width] = path(t);
        const k = w / width;
        return { k, x: w / 2 - cx * k, y: h / 2 - cy * k };
      };
      // A straight line keeps a zoomed point still, and a drift from zooming out on the way.
      const slideAt = (t: number): View => ({ k: from.k + (to.k - from.k) * t, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      const at = motion === 'fly' ? flyAt : slideAt;
      const ms = motion === 'fly' ? Math.max(520, Math.min(1500, path.duration * 0.8)) : motion === 'drift' ? 620 : 380;
      const ease = motion === 'fly' ? EASE.inOut : EASE.out;
      let start = 0;
      const step = (now: number) => {
        start ||= now;
        const t = Math.min(1, (now - start) / ms);
        show(t === 1 ? to : keepIn(at(ease(t))));
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [size, inset, maxZoom, show]
  );

  const zoomAt = useCallback(
    (factor: number, px: number, py: number, motion: Motion = 'jump') => {
      // Quick presses add up instead of starting over from wherever the last one had got to.
      const { k, x, y } = motion === 'jump' ? viewRef.current : goal.current;
      const nextK = Math.max(1, Math.min(maxZoom, k * factor));
      moveTo({ k: nextK, x: px - ((px - x) / k) * nextK, y: py - ((py - y) / k) * nextK }, motion);
    },
    [moveTo, maxZoom]
  );

  useEffect(() => {
    cancelAnimationFrame(frame.current);
    goal.current = HOME;
    show(HOME);
  }, [region, size, show]);

  // React listens to the wheel passively, which cannot stop the page from scrolling.
  useEffect(() => {
    const box = boxRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (viewRef.current.k === 1 && e.deltaY > 0) return; // nothing left to zoom out of, so let the page scroll
      e.preventDefault();
      const rect = box.getBoundingClientRect();
      const delta = Math.max(-180, Math.min(180, e.deltaY));
      const isNotch = !e.ctrlKey && Math.abs(e.deltaY) >= 100; // a mouse wheel jumps, a trackpad already glides
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.012 : 0.0042)), e.clientX - rect.left, e.clientY - rect.top, isNotch ? 'glide' : 'jump');
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  return { boxRef, size, drawn, view, viewRef, maxZoom, moveTo, zoomAt };
}

interface LandsProps {
  shapes: Drawn['shapes'];
  inPlay: ReadonlySet<string>;
  marks: Record<string, Mark>;
}

/** Kept apart from the zoom, so that dragging never redraws 240 outlines. */
const Lands = memo(function Lands({ shapes, inPlay, marks }: LandsProps) {
  return (
    <>
      {shapes.map(({ key, code, d, wash }) => {
        const mark = marks[code];
        const playable = inPlay.has(code);
        return (
          <path
            key={key}
            d={d}
            data-code={playable ? code : undefined}
            fill={mark ? MARK_FILL[mark] : playable ? wash : 'var(--atlas-track)'}
            fillOpacity={mark || playable ? 1 : 0.55}
            stroke={mark === 'target' ? 'var(--atlas-highlight-stroke)' : mark === 'right' || mark === 'missed' ? 'var(--atlas-plate)' : 'var(--atlas-land-stroke)'}
            strokeOpacity={playable ? 0.85 : 0.3}
            strokeWidth={mark === 'target' ? 2 : 0.7}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className={`transition-[fill] duration-300 ${playable && !mark ? 'hover:brightness-95 dark:hover:brightness-150' : ''}`}
          />
        );
      })}
    </>
  );
});

interface MapCanvasProps {
  map: WorldMapState;
  label: string;
  inPlay: ReadonlySet<string>;
  marks: Record<string, Mark>;
  /** The country under a tap, or null for the sea. */
  onTap: (code: string | null) => void;
  onHover?: (code: string | null) => void;
  /** Lets the arrow keys move a pointer, and Enter tap with it. */
  pointing?: boolean;
  /** Google Maps manners: a drag drifts on, a double tap zooms in, and the map always takes the finger. */
  roams?: boolean;
  /** Rings the country marked `target`. */
  pulse?: boolean;
  className?: string;
  zoomClassName?: string;
  /** Drawn over the map, in screen pixels. */
  children?: ReactNode;
}

export function MapCanvas({
  map, label, inPlay, marks, onTap, onHover, pointing = false, roams = false, pulse = true, className = '', zoomClassName = 'right-2 bottom-2', children,
}: MapCanvasProps) {
  const { boxRef, size, drawn, view, viewRef, maxZoom, moveTo, zoomAt } = map;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  /** Speed of the drag in pixels per millisecond. */
  const speed = useRef({ x: 0, y: 0, at: 0 });
  const lastTap = useRef({ x: 0, y: 0, at: 0 });

  const codeAt = (clientX: number, clientY: number): string | null => {
    const hit = document.elementFromPoint(clientX, clientY)?.closest('[data-code]')?.getAttribute('data-code');
    if (hit || !drawn) return hit ?? null;
    // Just beside a small island still means that island.
    const rect = boxRef.current!.getBoundingClientRect();
    const { k, x, y } = viewRef.current;
    let nearest: string | null = null;
    let reach = TAP_REACH_PX;
    for (const code of inPlay) {
      const spot = drawn.spots.get(code)!;
      const distance = Math.hypot(spot.x * k + x - (clientX - rect.left), spot.y * k + y - (clientY - rect.top));
      if (spot.area * k * k < DOT_BELOW_PX * 8 && distance < reach) [nearest, reach] = [code, distance];
    }
    return nearest;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    setPointer(null);
    if (pointers.current.size === 0) moved.current = false;
    if (roams) moveTo(viewRef.current, 'jump'); // a touch stops the drift
    speed.current = { x: 0, y: 0, at: e.timeStamp };
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const from = pointers.current.get(e.pointerId);
    if (!from) {
      if (e.pointerType === 'mouse') onHover?.((e.target as Element).closest('[data-code]')?.getAttribute('data-code') ?? null);
      return;
    }
    const to = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      moved.current = true;
      const rect = e.currentTarget.getBoundingClientRect();
      const spread = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      zoomAt(spread(to) / spread(from), (to.x + other.x) / 2 - rect.left, (to.y + other.y) / 2 - rect.top);
      speed.current = { x: 0, y: 0, at: e.timeStamp };
    } else {
      if (!moved.current && Math.hypot(to.x - from.x, to.y - from.y) < 6) return; // a shaky tap is still a tap
      moved.current = true;
      const { k, x, y } = viewRef.current;
      moveTo({ k, x: x + to.x - from.x, y: y + to.y - from.y }, 'jump');
      const ms = Math.max(1, e.timeStamp - speed.current.at);
      const blend = (old: number, now: number) => old * 0.6 + (now / ms) * 0.4;
      speed.current = { x: blend(speed.current.x, to.x - from.x), y: blend(speed.current.y, to.y - from.y), at: e.timeStamp };
    }
    pointers.current.set(e.pointerId, to);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId) || e.type === 'pointercancel') return;
    if (moved.current) {
      const { x: vx, y: vy, at } = speed.current;
      if (roams && pointers.current.size === 0 && e.timeStamp - at < 60 && Math.hypot(vx, vy) > 0.25) {
        const { k, x, y } = viewRef.current;
        moveTo({ k, x: x + vx * 207, y: y + vy * 207 }, 'drift'); // a third of the drift's 620 ms, so it starts at the speed of the finger
      }
      return;
    }
    if (roams) {
      const { x, y, at } = lastTap.current;
      const isDouble = e.timeStamp - at < DOUBLE_TAP_MS && Math.hypot(e.clientX - x, e.clientY - y) < 24;
      lastTap.current = { x: e.clientX, y: e.clientY, at: isDouble ? 0 : e.timeStamp };
      if (isDouble) {
        const rect = e.currentTarget.getBoundingClientRect();
        return zoomAt(2, e.clientX - rect.left, e.clientY - rect.top, 'glide');
      }
    }
    onTap(codeAt(e.clientX, e.clientY));
  };

  /** Where the arrow keys have put the pointer, for finding countries without a mouse. */
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!pointing || !size) return;
    const onKey = (e: KeyboardEvent) => {
      if (openDialog()) return;
      const key = shortcutOf(e, document.activeElement);
      const from = pointer ?? { x: size.w / 2, y: size.h / 2 };
      const step = e.repeat ? 16 : 8;
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
      if (dx || dy) {
        const to = { x: Math.max(EDGE_PX, Math.min(size.w - EDGE_PX, from.x + dx)), y: Math.max(EDGE_PX, Math.min(size.h - EDGE_PX, from.y + dy)) };
        // At the edge the map moves instead.
        const { k, x, y } = viewRef.current;
        moveTo({ k, x: x - (from.x + dx - to.x), y: y - (from.y + dy - to.y) }, 'jump');
        setPointer(to);
      } else if ((key === 'Enter' || key === 'Space') && pointer) {
        const rect = boxRef.current!.getBoundingClientRect();
        const code = codeAt(rect.left + pointer.x, rect.top + pointer.y);
        if (code) onTap(code);
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const target = Object.keys(marks).find((code) => marks[code] === 'target');
  const targetSpot = pulse && target ? drawn?.spots.get(target) : undefined;
  const zoomButton =
    'inline-flex h-9 w-9 items-center justify-center rounded-md text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors';
  const zoomFromButton = (factor: number) => size && zoomAt(factor, pointer?.x ?? size.w / 2, pointer?.y ?? size.h / 2, 'glide');

  return (
    <div
      ref={boxRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => onHover?.(null)}
      className={`relative w-full overflow-hidden atlas-ocean-lines select-none ${
        pointing && !roams ? 'cursor-crosshair' : view.k > 1 || roams ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`}
      style={{ touchAction: pointing || roams || view.k > 1 ? 'none' : 'pan-y' }}
    >
      {drawn && size && (
        <svg width={size.w} height={size.h} className="block" role="img" aria-label={label}>
          <g style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
            <path d={drawn.graticule} fill="none" stroke="var(--atlas-graticule)" strokeWidth={0.6} strokeOpacity={0.18} vectorEffect="non-scaling-stroke" />
            <Lands shapes={drawn.shapes} inPlay={inPlay} marks={marks} />
            {[...inPlay].map((code) => {
              const { x, y, area } = drawn.spots.get(code)!;
              if (area * view.k * view.k >= DOT_BELOW_PX) return null;
              const mark = marks[code];
              return (
                <circle
                  key={code}
                  data-code={code}
                  cx={x}
                  cy={y}
                  r={(size.w < 500 ? 2.4 : size.w < 800 ? 3 : 4) / view.k}
                  fill={mark ? MARK_FILL[mark] : 'var(--atlas-plate)'}
                  stroke="var(--atlas-land-stroke)"
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {targetSpot && (
              <circle
                className="atlas-pulse-ring pointer-events-none"
                cx={targetSpot.x}
                cy={targetSpot.y}
                r={Math.max(14 / view.k, Math.min(60 / view.k, Math.sqrt(targetSpot.area) * 0.75))}
                fill="none"
                stroke="var(--atlas-highlight-stroke)"
                strokeWidth={2.4}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        </svg>
      )}

      {children}

      {pointer && pointing && (
        <div aria-hidden="true" className="pointer-events-none absolute z-10 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-[#1F2922] bg-white/15 shadow-[0_0_0_2px_#FAF4E6] dark:border-[#E5B85B] dark:shadow-[0_0_0_2px_#0E141B]" style={{ left: pointer.x, top: pointer.y }}>
          <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#B84A35] dark:bg-[#E5B85B]" />
        </div>
      )}

      <div className={`absolute z-10 flex flex-col rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6]/95 p-0.5 dark:border-[#39485A] dark:bg-[#161F29]/95 ${zoomClassName}`}>
        <button type="button" aria-label="Zoom in" aria-keyshortcuts="+" disabled={view.k >= maxZoom} onClick={() => zoomFromButton(1.8)} className={zoomButton}>
          <Plus className="h-4 w-4" strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Zoom out" aria-keyshortcuts="-" disabled={view.k <= 1} onClick={() => zoomFromButton(1 / 1.8)} className={zoomButton}>
          <Minus className="h-4 w-4" strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Show the whole map" aria-keyshortcuts="0" disabled={view.k <= 1} onClick={() => moveTo(HOME, 'fly')} className={zoomButton}>
          <RotateCcw className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}

/** How many other countries stay in view when the map moves to one. */
const NEIGHBOURS = 5;

/**
 * Close enough to see the shape, about `shapePx` wide, but with some neighbours in view: a lone island in blue says nothing.
 * `reach` is the shorter side of the map.
 */
export function zoomFor(code: string, drawn: Drawn, among: Iterable<string>, reach: number, { max = 9, shapePx = 36 } = {}): number {
  const spot = drawn.spots.get(code)!;
  const distances = [...among].map((c) => drawn.spots.get(c)!).map((o) => Math.hypot(o.x - spot.x, o.y - spot.y)).sort((a, b) => a - b);
  const withNeighbours = (reach * 0.42) / distances[Math.min(NEIGHBOURS, distances.length - 1)];
  return Math.max(1, Math.min(max, shapePx / Math.sqrt(Math.max(spot.area, 1)), withNeighbours));
}
