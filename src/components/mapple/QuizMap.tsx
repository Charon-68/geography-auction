import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { geoArea, geoCentroid, geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { motion } from 'framer-motion';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldData from 'world-atlas/countries-50m.json';
import { resolveFeatureIso2 } from '../../data/isoNumeric';
import { countryName, REGION_LABELS, regionCodes, type QuizRegion } from '../../engine/mapple';
import { openDialog, shortcutOf } from '../../utils/shortcuts';

export type Mark = 'right' | 'missed' | 'target';

const MARK_FILL: Record<Mark, string> = {
  right: 'var(--atlas-forest)',
  missed: 'var(--atlas-terracotta-btn)',
  target: 'var(--atlas-highlight-fill)',
};

const MAX_ZOOM = 24;
/** Countries that cover less than this many square pixels get a dot. */
const DOT_BELOW_PX = 28;
const TAP_REACH_PX = 16;
/** The keyboard pointer stays this far inside the map. */
const EDGE_PX = 24;
/** How many other countries stay in view when the map moves to one. */
const NEIGHBOURS = 5;

/** Longitude to centre on, and the [west, south, east, north] box to fit. East may pass 180. */
const FRAMES: Record<QuizRegion, { center: number; box: [number, number, number, number] }> = {
  world: { center: 11, box: [-168, -55, 190, 78] },
  africa: { center: 18, box: [-25, -35, 58, 38] },
  asia: { center: 88, box: [26, -11, 150, 56] },
  europe: { center: 18, box: [-24, 34, 60, 70] },
  'north-america': { center: -90, box: [-150, 7, -55, 72] },
  'south-america': { center: -60, box: [-82, -55, -34, 13] },
  oceania: { center: 165, box: [112, -47, 205, 18] },
};

/** Fills what the screen has left below the question. The world is wide and low, the continents are not. */
export function mapSize(region: QuizRegion): string {
  return region === 'world' ? 'aspect-[2/1] min-h-[250px] max-h-[max(250px,calc(100svh-370px))]' : 'h-[calc(100svh-370px)] min-h-[260px]';
}

type Land = Feature<Polygon | MultiPolygon, { name?: string }>;

const LANDS: { land: Land; code: string }[] = (() => {
  const topo = worldData as unknown as Topology<{ countries: GeometryCollection }>;
  const { features } = feature(topo, topo.objects.countries) as unknown as { features: Land[] };
  return features
    .filter((land) => String(land.id) !== '010') // Antarctica
    .map((land) => ({
      land,
      // Western Sahara is nobody's answer, so it must not light up with Morocco.
      code: String(land.id) === '732' ? '' : resolveFeatureIso2(land),
    }));
})();

/** The middle of each country's largest piece, so France is not pinned halfway to French Guiana. */
const HEARTS = (() => {
  const best = new Map<string, { area: number; at: [number, number] }>([
    ['TV', { area: 0, at: [179.2, -8.5] }], // too small for this map
  ]);
  for (const { land, code } of LANDS) {
    const pieces = land.geometry.type === 'Polygon' ? [land.geometry.coordinates] : land.geometry.coordinates;
    for (const coordinates of pieces) {
      const piece: Polygon = { type: 'Polygon', coordinates };
      const area = geoArea(piece);
      if (area > (best.get(code)?.area ?? -1)) best.set(code, { area, at: geoCentroid(piece) });
    }
  }
  return best;
})();

interface Spot {
  x: number;
  y: number;
  /** Square pixels before zooming. */
  area: number;
}

function drawRegion(region: QuizRegion, width: number, height: number) {
  const { center, box } = FRAMES[region];
  const [west, south, east, north] = box;
  const edge = Array.from({ length: 13 }, (_, i) => i / 12).flatMap((t) => {
    const [lon, lat] = [west + (east - west) * t, south + (north - south) * t];
    return [[lon, south], [lon, north], [west, lat], [east, lat]];
  });
  const pad = Math.min(16, width * 0.02);
  const projection = geoNaturalEarth1()
    .rotate([-center, 0])
    .fitExtent([[pad, pad], [width - pad, height - pad]], { type: 'MultiPoint', coordinates: edge });
  const path = geoPath(projection).digits(2);
  const spots = new Map<string, Spot>();
  const washes = new Map<string, string>();
  const shapes = LANDS.map(({ land, code }, i) => {
    if (!washes.has(code)) washes.set(code, `var(--atlas-land-${(i * 3) % 7})`); // all parts of a country match
    const area = path.area(land);
    const known = spots.get(code);
    if (known) known.area += area;
    else {
      const [x, y] = projection(HEARTS.get(code)!.at)!;
      spots.set(code, { x, y, area });
    }
    return { key: i, code, d: path(land) ?? '', wash: washes.get(code)! };
  });
  const [x, y] = projection(HEARTS.get('TV')!.at)!;
  spots.set('TV', { x, y, area: 0 });
  return { shapes, spots, graticule: path(geoGraticule10()) ?? '' };
}

interface View {
  k: number;
  x: number;
  y: number;
}
const HOME: View = { k: 1, x: 0, y: 0 };

interface LandsProps {
  shapes: ReturnType<typeof drawRegion>['shapes'];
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
            stroke={mark === 'target' ? 'var(--atlas-highlight-stroke)' : mark ? 'var(--atlas-plate)' : 'var(--atlas-land-stroke)'}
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

interface QuizMapProps {
  region: QuizRegion;
  marks: Record<string, Mark>;
  /** Names to print on the map right now, such as the last answer. */
  callouts?: { code: string; mark: Mark }[];
  /** Zooms to this country whenever it changes. */
  focus?: string;
  /** Called when a country is tapped. Without it, tapping shows the name of a marked country. */
  onPick?: (code: string) => void;
  className?: string;
}

export function QuizMap({ region, marks, callouts = [], focus, onPick, className = '' }: QuizMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>(HOME);
  const [gliding, setGliding] = useState(false);
  const [named, setNamed] = useState<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  /** Where the player was looking before the map moved to an answer. */
  const beforeFocus = useRef<View | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);

  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const drawn = useMemo(() => (size && size.w > 0 && size.h > 0 ? drawRegion(region, size.w, size.h) : null), [region, size]);
  const inPlay = useMemo(() => new Set(regionCodes(region)), [region]);

  const moveTo = useCallback(
    (next: View, glide: boolean) => {
      if (!size) return;
      const k = Math.max(1, Math.min(MAX_ZOOM, next.k));
      setGliding(glide);
      setView({
        k,
        x: Math.max(size.w * (1 - k), Math.min(0, next.x)),
        y: Math.max(size.h * (1 - k), Math.min(0, next.y)),
      });
    },
    [size]
  );

  /** Zooms while the point (px, py) stays where it is. */
  const zoomAt = useCallback(
    (factor: number, px: number, py: number, glide = false) => {
      const { k, x, y } = viewRef.current;
      const nextK = Math.max(1, Math.min(MAX_ZOOM, k * factor));
      moveTo({ k: nextK, x: px - ((px - x) / k) * nextK, y: py - ((py - y) / k) * nextK }, glide);
    },
    [moveTo]
  );

  useEffect(() => {
    setView(HOME);
    beforeFocus.current = null;
  }, [region, size]);

  useEffect(() => {
    if (!focus && beforeFocus.current) {
      moveTo(beforeFocus.current, true);
      beforeFocus.current = null;
    }
    if (!focus || !drawn || !size) return;
    const { spots } = drawn;
    const spot = spots.get(focus)!;
    beforeFocus.current ??= viewRef.current;
    // Close enough to see the shape, but with some neighbours in view: a lone island in blue says nothing.
    const distances = [...inPlay].map((code) => spots.get(code)!).map((o) => Math.hypot(o.x - spot.x, o.y - spot.y)).sort((a, b) => a - b);
    const withNeighbours = (Math.min(size.w, size.h) * 0.42) / distances[Math.min(NEIGHBOURS, distances.length - 1)];
    const k = Math.max(1, Math.min(9, 36 / Math.sqrt(Math.max(spot.area, 1)), withNeighbours));
    moveTo({ k, x: size.w / 2 - spot.x * k, y: size.h / 2 - spot.y * k }, true);
  }, [focus, drawn, size, inPlay, moveTo]);

  // React listens to the wheel passively, which cannot stop the page from scrolling.
  useEffect(() => {
    const box = boxRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (viewRef.current.k === 1 && e.deltaY > 0) return; // nothing left to zoom out of, so let the page scroll
      e.preventDefault();
      const rect = box.getBoundingClientRect();
      const delta = Math.max(-180, Math.min(180, e.deltaY));
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.012 : 0.0042)), e.clientX - rect.left, e.clientY - rect.top);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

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
  /** Only what is already answered may show its name. */
  const nameOf = (code: string | null) => (code && (marks[code] === 'right' || marks[code] === 'missed') ? code : null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    setPointer(null);
    if (pointers.current.size === 0) moved.current = false;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const from = pointers.current.get(e.pointerId);
    if (!from) {
      if (e.pointerType === 'mouse') setNamed(nameOf((e.target as Element).closest('[data-code]')?.getAttribute('data-code') ?? null));
      return;
    }
    const to = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      moved.current = true;
      const rect = e.currentTarget.getBoundingClientRect();
      const spread = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      zoomAt(spread(to) / spread(from), (to.x + other.x) / 2 - rect.left, (to.y + other.y) / 2 - rect.top);
    } else {
      if (!moved.current && Math.hypot(to.x - from.x, to.y - from.y) < 6) return; // a shaky tap is still a tap
      moved.current = true;
      const { k, x, y } = viewRef.current;
      moveTo({ k, x: x + to.x - from.x, y: y + to.y - from.y }, false);
    }
    pointers.current.set(e.pointerId, to);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId) || moved.current || e.type === 'pointercancel') return;
    const code = codeAt(e.clientX, e.clientY);
    if (onPick) {
      if (code) onPick(code);
    } else {
      setNamed(nameOf(code));
    }
  };

  /** Where the arrow keys have put the pointer, for finding countries without a mouse. */
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!onPick || !size) return;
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
        moveTo({ k, x: x - (from.x + dx - to.x), y: y - (from.y + dy - to.y) }, false);
        setPointer(to);
      } else if ((key === 'Enter' || key === 'Space') && pointer) {
        const rect = boxRef.current!.getBoundingClientRect();
        const code = codeAt(rect.left + pointer.x, rect.top + pointer.y);
        if (code) onPick(code);
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const labels = [...callouts, ...(named && !callouts.some((c) => c.code === named) ? [{ code: named, mark: marks[named] }] : [])];
  const target = Object.keys(marks).find((code) => marks[code] === 'target');
  const targetSpot = target && drawn?.spots.get(target);
  const zoomButton =
    'inline-flex h-9 w-9 items-center justify-center rounded-md text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors';

  return (
    <div
      ref={boxRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setNamed(null)}
      className={`relative w-full overflow-hidden rounded-lg border-[1.5px] border-[#383226] dark:border-[#2E3B4A] atlas-ocean-lines select-none shadow-[4px_5px_0_rgba(31,41,34,0.12)] dark:shadow-[4px_5px_0_rgba(0,0,0,0.45)] ${
        onPick ? 'cursor-crosshair' : view.k > 1 ? 'cursor-grab' : ''
      } ${className}`}
      style={{ touchAction: onPick || view.k > 1 ? 'none' : 'pan-y' }}
    >
      {drawn && size && (
        <svg width={size.w} height={size.h} className="block" role="img" aria-label={`Map: ${REGION_LABELS[region]}`}>
          <g
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
              transition: gliding ? 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)' : undefined,
            }}
          >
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

      {drawn && size && labels.map(({ code, mark }) => {
        const spot = drawn.spots.get(code)!;
        return (
          <motion.div
            key={code}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-none absolute z-10 flex items-center gap-1.5 rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-2.5 py-1 font-display text-sm font-semibold whitespace-nowrap text-[#1F2922] shadow-[2px_3px_0_rgba(31,41,34,0.22)] dark:border-[#39485A] dark:bg-[#161F29] dark:text-[#EAE3D2]"
            style={{
              left: Math.max(70, Math.min(size.w - 70, spot.x * view.k + view.x)),
              top: Math.max(26, Math.min(size.h - 12, spot.y * view.k + view.y - 14)),
              x: '-50%',
              y: '-100%',
            }}
          >
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: MARK_FILL[mark] }} />
            {countryName(code)}
          </motion.div>
        );
      })}

      {pointer && onPick && (
        <div aria-hidden="true" className="pointer-events-none absolute z-10 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-[#1F2922] bg-white/15 shadow-[0_0_0_2px_#FAF4E6] dark:border-[#E5B85B] dark:shadow-[0_0_0_2px_#0E141B]" style={{ left: pointer.x, top: pointer.y }}>
          <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#B84A35] dark:bg-[#E5B85B]" />
        </div>
      )}

      <div className="absolute right-2 bottom-2 z-10 flex flex-col rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6]/95 p-0.5 dark:border-[#39485A] dark:bg-[#161F29]/95">
        <button type="button" aria-label="Zoom in" aria-keyshortcuts="+" disabled={view.k >= MAX_ZOOM} onClick={() => size && zoomAt(1.8, pointer?.x ?? size.w / 2, pointer?.y ?? size.h / 2, true)} className={zoomButton}>
          <Plus className="h-4 w-4" strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Zoom out" aria-keyshortcuts="-" disabled={view.k <= 1} onClick={() => size && zoomAt(1 / 1.8, pointer?.x ?? size.w / 2, pointer?.y ?? size.h / 2, true)} className={zoomButton}>
          <Minus className="h-4 w-4" strokeWidth={2.4} />
        </button>
        <button type="button" aria-label="Show the whole map" aria-keyshortcuts="0" disabled={view.k <= 1} onClick={() => moveTo(HOME, true)} className={zoomButton}>
          <RotateCcw className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
