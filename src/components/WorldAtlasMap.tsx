import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import type { MultiPolygon, Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import worldData from 'world-atlas/countries-110m.json';
import { formatPoints } from '../engine/auction';
import { resolveFeatureIso2 } from '../data/isoNumeric';
import { getCountryIsoCode } from '../data/countryCodes';
import { mapCode } from '../data/footballers';
import type { Player } from '../types/game';
import { heartOf } from '../utils/heart';
import { CompassRoseIcon } from './AtlasControls';

export interface TerritoryOwnerInfo {
  playerName: string;
  color: string;
  items: { name: string; price: number; isFree: boolean; total?: number }[];
}

export interface AtlasRoutePoint {
  isoCode?: string;
  country?: string;
  name?: string;
}

interface WorldAtlasMapProps {
  /** ISO-2 country code to spotlight on the map (active lot or reveal spotlight). */
  highlightIsoCode?: string;
  /** Fallback country name if isoCode is missing. */
  highlightCountryName?: string;
  /** Label shown on the highlighted pin callout. */
  highlightLabel?: string;
  /** Players whose acquired territories are painted across the atlas. */
  players?: Player[];
  /** Optional ordered points for dashed expedition route connecting revealed picks. */
  routePoints?: AtlasRoutePoint[];
  /** Color of the expedition route trail. */
  routeColor?: string;
  /** Show final scores inside hover tooltip. */
  showScores?: boolean;
  /** Compact mode for inset auction card view. */
  compact?: boolean;
  /** Display subtle compass rose & coordinate frame. */
  showOrnament?: boolean;
  className?: string;
}

const MAP_WIDTH = 960;
const MAP_HEIGHT = 490;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

// Natural Earth muted terrain palette varied deterministically by country index
// so the atlas feels handcrafted and richly painted like a vintage illustrated globe.
const TERRAIN_WASH = [
  'var(--atlas-land-0)',
  'var(--atlas-land-1)',
  'var(--atlas-land-2)',
  'var(--atlas-land-3)',
  'var(--atlas-land-4)',
  'var(--atlas-land-5)',
  'var(--atlas-land-6)',
];

interface CountryFeature {
  type: 'Feature';
  id?: string | number;
  properties?: { name?: string };
  geometry: Polygon | MultiPolygon;
}

const PROJECTION = geoNaturalEarth1()
  .scale(178)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 12]);

const PATH_GEN = geoPath(PROJECTION);
const GRATICULE_PATH = PATH_GEN(geoGraticule10()) || '';

const PARSED_COUNTRIES: CountryFeature[] = (() => {
  const topo = worldData as unknown as Topology<{ countries: GeometryCollection }>;
  const fc = feature(topo, topo.objects.countries) as unknown as { features: CountryFeature[] };
  return fc.features.filter((f) => String(f.id) !== '010');
})();

const COUNTRY_PATHS = PARSED_COUNTRIES.map((f, idx) => {
  const iso2 = resolveFeatureIso2(f);
  const name = f.properties?.name || iso2 || 'Territory';
  const d = PATH_GEN(f.geometry) || '';
  const heart = heartOf(f.geometry);
  const centroid = PROJECTION(heart.at)!;
  const baseFill = TERRAIN_WASH[(idx * 7 + name.length) % TERRAIN_WASH.length];
  return { key: `${f.id ?? name}-${idx}`, iso2, name, d, heart, centroid, baseFill };
});

// A [lon, lat] inside the countries whose middle lies in a neighbour or in the sea, because they are narrow or bent.
const PIN_ANCHORS: Record<string, [number, number]> = {
  HR: [16.4, 45.6],
  HT: [-72.3, 19.1],
  IL: [34.9, 30.9],
  VN: [107.9, 13.6],
};

// Accurate [lon, lat] fallback coordinates for microstates & island territories
// omitted from the 110m coastline topology so every lot still pins accurately.
const MICROSTATE_COORDS: Record<string, [number, number]> = {
  MC: [7.42, 43.73],
  LI: [9.55, 47.14],
  SM: [12.45, 43.94],
  AD: [1.52, 42.5],
  VA: [12.45, 41.9],
  MT: [14.51, 35.89],
  SG: [103.82, 1.35],
  BH: [50.55, 26.07],
  MV: [73.22, 3.2],
  BB: [-59.54, 13.19],
  AG: [-61.8, 17.06],
  LC: [-60.98, 13.91],
  KN: [-62.78, 17.36],
  GD: [-61.68, 12.12],
  DM: [-61.37, 15.41],
  VC: [-61.2, 13.25],
  PW: [134.58, 7.51],
  WS: [-172.1, -13.76],
  TO: [-175.2, -21.18],
  FM: [158.22, 6.89],
  MH: [171.18, 7.13],
  KI: [-157.36, 1.87],
  TV: [179.2, -7.11],
  NR: [166.93, -0.52],
  MU: [57.55, -20.35],
  SC: [55.49, -4.68],
  CV: [-23.6, 16.0],
  ST: [6.61, 0.19],
  KM: [43.33, -11.65],
  FO: [-6.91, 62.01],
  CW: [-68.99, 12.17],
  PF: [-149.41, -17.68],
  CK: [-159.78, -21.23],
  GF: [-53.13, 3.93],
};

/** The [lon, lat] a country is pinned at. */
export function pinOf(code: string): [number, number] | null {
  // Two shapes can share a code, as Morocco and Western Sahara do here. The larger one is the country itself.
  const [main] = COUNTRY_PATHS.filter((c) => c.iso2 === code).sort((a, b) => b.heart.area - a.heart.area);
  return PIN_ANCHORS[code] ?? main?.heart.at ?? MICROSTATE_COORDS[code] ?? null;
}

function resolveIsoPoint(isoCode?: string, countryName?: string): [number, number] | null {
  const code = mapCode((isoCode || (countryName ? getCountryIsoCode(countryName) : '') || '').toUpperCase());
  const pin = code ? pinOf(code) : null;
  return pin && PROJECTION(pin);
}

interface ViewState {
  scale: number;
  tx: number;
  ty: number;
}

function clampView(scale: number, tx: number, ty: number): ViewState {
  const s = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale));
  if (s <= 1.001) {
    return { scale: 1, tx: 0, ty: 0 };
  }
  // Keep map anchored comfortably inside viewport edges
  const minTx = MAP_WIDTH - MAP_WIDTH * s;
  const minTy = MAP_HEIGHT - MAP_HEIGHT * s;
  return {
    scale: s,
    tx: Math.max(minTx, Math.min(0, tx)),
    ty: Math.max(minTy, Math.min(0, ty)),
  };
}

export function WorldAtlasMap({
  highlightIsoCode,
  highlightCountryName,
  highlightLabel,
  players = [],
  routePoints,
  routeColor = '#B84A35',
  showScores = false,
  compact = false,
  showOrnament = true,
  className = '',
}: WorldAtlasMapProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const hatchId = `owned-hatch-${safeId}`;
  const shadowId = `land-shadow-${safeId}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const viewRef = useRef<ViewState>(view);
  const [isDragging, setIsDragging] = useState(false);
  const [isSmooth, setIsSmooth] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const smoothTimerRef = useRef<number | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    return () => {
      if (smoothTimerRef.current) window.clearTimeout(smoothTimerRef.current);
    };
  }, []);

  const [hovered, setHovered] = useState<{
    iso2: string;
    name: string;
    svgX: number;
    svgY: number;
  } | null>(null);

  const runSmoothTransition = useCallback((next: ViewState) => {
    setIsSmooth(true);
    setView(next);
    if (smoothTimerRef.current) window.clearTimeout(smoothTimerRef.current);
    smoothTimerRef.current = window.setTimeout(() => setIsSmooth(false), 260);
  }, []);

  const zoomAtSvgPoint = useCallback(
    (factor: number, focalX = MAP_WIDTH / 2, focalY = MAP_HEIGHT / 2, smooth = false) => {
      const curr = viewRef.current;
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, curr.scale * factor));
      // Keep the geographic point beneath (focalX, focalY) pinned in place
      const worldX = (focalX - curr.tx) / curr.scale;
      const worldY = (focalY - curr.ty) / curr.scale;
      const nextTx = focalX - worldX * nextScale;
      const nextTy = focalY - worldY * nextScale;
      const clamped = clampView(nextScale, nextTx, nextTy);
      if (smooth) {
        runSmoothTransition(clamped);
      } else {
        setIsSmooth(false);
        setView(clamped);
      }
    },
    [runSmoothTransition]
  );

  const handleResetZoom = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      runSmoothTransition({ scale: 1, tx: 0, ty: 0 });
    },
    [runSmoothTransition]
  );

  // Convert a pointer/wheel client point into SVG viewBox coordinates
  const clientToSvg = useCallback((clientX: number, clientY: number): [number, number] => {
    const el = containerRef.current;
    if (!el) return [MAP_WIDTH / 2, MAP_HEIGHT / 2];
    const rect = el.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(rect.width, 1)) * MAP_WIDTH;
    const y = ((clientY - rect.top) / Math.max(rect.height, 1)) * MAP_HEIGHT;
    return [x, y];
  }, []);

  // Non-passive wheel listener so Mac trackpad two-finger swipe & pinch zoom smoothly inside the tile
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 0.1 && Math.abs(e.deltaX) < 0.1) return;
      e.preventDefault();
      e.stopPropagation();

      const [fx, fy] = clientToSvg(e.clientX, e.clientY);
      // Pinch on Mac trackpad sets ctrlKey=true with smaller deltaY; normal two-finger swipe uses larger deltaY
      const sensitivity = e.ctrlKey ? 0.012 : 0.0042;
      const delta = Math.max(-180, Math.min(180, e.deltaY));
      const factor = Math.exp(-delta * sensitivity);
      zoomAtSvgPoint(factor, fx, fy, false);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clientToSvg, zoomAtSvgPoint]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewRef.current.scale <= 1.001 || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    setIsDragging(true);
    setIsSmooth(false);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      tx: viewRef.current.tx,
      ty: viewRef.current.ty,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    const el = containerRef.current;
    if (!start || !el) return;
    const rect = el.getBoundingClientRect();
    const dxSvg = ((e.clientX - start.x) / Math.max(rect.width, 1)) * MAP_WIDTH;
    const dySvg = ((e.clientY - start.y) / Math.max(rect.height, 1)) * MAP_HEIGHT;
    setView(clampView(viewRef.current.scale, start.tx + dxSvg, start.ty + dySvg));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    const [fx, fy] = clientToSvg(e.clientX, e.clientY);
    if (viewRef.current.scale >= 3.4) {
      runSmoothTransition({ scale: 1, tx: 0, ty: 0 });
    } else {
      zoomAtSvgPoint(1.85, fx, fy, true);
    }
  };

  const activeIso = useMemo(() => {
    if (highlightIsoCode) return mapCode(highlightIsoCode.toUpperCase());
    if (highlightCountryName) return getCountryIsoCode(highlightCountryName).toUpperCase();
    return '';
  }, [highlightIsoCode, highlightCountryName]);

  // Build map from ISO-2 -> ownership list (multiple cities in the same country supported cleanly!)
  const ownershipByIso = useMemo(() => {
    const map = new Map<string, TerritoryOwnerInfo[]>();
    for (const player of players) {
      const grouped = new Map<string, { name: string; price: number; isFree: boolean; total?: number }[]>();
      for (const ac of player.cities) {
        const code = mapCode((ac.city.isoCode || getCountryIsoCode(ac.city.country) || '').toUpperCase());
        if (!code) continue;
        const arr = grouped.get(code) || [];
        arr.push({
          name: ac.city.name,
          price: ac.price,
          isFree: ac.isFreeAutoAward,
          total: ac.city.total,
        });
        grouped.set(code, arr);
      }
      grouped.forEach((items, code) => {
        const list = map.get(code) || [];
        list.push({ playerName: player.name, color: player.color, items });
        map.set(code, list);
      });
    }
    return map;
  }, [players]);

  const highlightPoint = useMemo<[number, number] | null>(() => {
    return resolveIsoPoint(activeIso, highlightCountryName);
  }, [activeIso, highlightCountryName]);

  const resolvedRoute = useMemo(() => {
    if (!routePoints || routePoints.length < 2) return [] as { x: number; y: number }[];
    const pts: { x: number; y: number }[] = [];
    for (const rp of routePoints) {
      const p = resolveIsoPoint(rp.isoCode, rp.country);
      if (p) pts.push({ x: p[0], y: p[1] });
    }
    return pts;
  }, [routePoints]);

  const routePathD = useMemo(() => {
    if (resolvedRoute.length < 2) return '';
    let d = `M ${resolvedRoute[0].x} ${resolvedRoute[0].y}`;
    for (let i = 1; i < resolvedRoute.length; i++) {
      const prev = resolvedRoute[i - 1];
      const curr = resolvedRoute[i];
      const mx = (prev.x + curr.x) / 2;
      const my = (prev.y + curr.y) / 2;
      const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      const lift = Math.min(48, dist * 0.16);
      d += ` Q ${mx} ${my - lift} ${curr.x} ${curr.y}`;
    }
    return d;
  }, [resolvedRoute]);

  const ownedMicrostatePins = useMemo(() => {
    const pins: { iso2: string; x: number; y: number; color: string; name: string }[] = [];
    const polygonIsos = new Set(COUNTRY_PATHS.map((c) => c.iso2));
    ownershipByIso.forEach((owners, iso2) => {
      if (polygonIsos.has(iso2) || !owners.length) return;
      const ll = MICROSTATE_COORDS[iso2];
      if (!ll) return;
      const projected = PROJECTION(ll);
      if (!projected) return;
      pins.push({
        iso2,
        x: projected[0],
        y: projected[1],
        color: owners[0].color,
        name: owners[0].items[0]?.name || iso2,
      });
    });
    return pins;
  }, [ownershipByIso]);

  const hoveredOwners = hovered ? ownershipByIso.get(hovered.iso2) : undefined;
  const invScale = 1 / Math.sqrt(view.scale);
  const strokeScale = 1 / view.scale;
  const isZoomed = view.scale > 1.01;

  // Map SVG point through current pan/zoom so tooltip follows the country accurately
  const tooltipPos = hovered
    ? {
        x: ((hovered.svgX * view.scale + view.tx) / MAP_WIDTH) * 100,
        y: ((hovered.svgY * view.scale + view.ty) / MAP_HEIGHT) * 100,
      }
    : null;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
      className={`group relative w-full overflow-hidden rounded-lg border-[1.5px] border-[#383226] dark:border-[#2E3B4A] atlas-ocean-lines select-none ${
        isZoomed ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
      } ${className}`}
    >
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="block h-full w-full"
        role="img"
        aria-label="Interactive zoomable Natural Earth world atlas map"
      >
        <defs>
          <pattern
            id={hatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--atlas-hatch)" strokeWidth="0.9" strokeOpacity="0.18" />
          </pattern>
          <filter id={shadowId} x="-2%" y="-2%" width="104%" height="104%">
            <feDropShadow dx="0" dy="1.2" stdDeviation="1" floodColor="var(--atlas-land-shadow)" floodOpacity="0.26" />
          </filter>
        </defs>

        <g
          transform={`translate(${view.tx}, ${view.ty}) scale(${view.scale})`}
          style={
            isSmooth
              ? { transition: 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)' }
              : undefined
          }
        >
          {/* Bathymetry graticule latitude & longitude lines */}
          <path
            d={GRATICULE_PATH}
            fill="none"
            stroke="var(--atlas-graticule)"
            strokeWidth={0.6 * strokeScale}
            strokeOpacity="0.18"
          />

          {/* Equator reference rule */}
          <line
            x1="40"
            y1={MAP_HEIGHT / 2 + 12}
            x2={MAP_WIDTH - 40}
            y2={MAP_HEIGHT / 2 + 12}
            stroke="var(--atlas-graticule)"
            strokeWidth={0.8 * strokeScale}
            strokeDasharray={`${5 * strokeScale} ${5 * strokeScale}`}
            strokeOpacity="0.28"
          />

          {/* Countries & Territories */}
          <g filter={`url(#${shadowId})`}>
            {COUNTRY_PATHS.map((c) => {
              const owners = ownershipByIso.get(c.iso2);
              const isHighlighted = Boolean(activeIso && c.iso2 === activeIso);
              const primaryOwner = owners?.[0];
              const fill = isHighlighted
                ? 'var(--atlas-highlight-fill)'
                : primaryOwner
                  ? primaryOwner.color
                  : c.baseFill;
              const stroke = isHighlighted ? 'var(--atlas-highlight-stroke)' : 'var(--atlas-land-stroke)';
              const strokeWidth = (isHighlighted ? (compact ? 2.4 : 2.1) : 0.65) * invScale;

              return (
                <g key={c.key}>
                  <path
                    d={c.d}
                    fill={fill}
                    fillOpacity={isHighlighted ? 1 : primaryOwner ? 0.88 : 0.96}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeLinejoin="round"
                    className="transition-colors duration-300"
                    onMouseEnter={() => {
                      if (!compact && Number.isFinite(c.centroid[0])) {
                        setHovered({
                          iso2: c.iso2,
                          name: c.name,
                          svgX: c.centroid[0],
                          svgY: c.centroid[1],
                        });
                      }
                    }}
                    onMouseLeave={() => {
                      if (!compact) setHovered(null);
                    }}
                  />
                  {primaryOwner && !isHighlighted && (
                    <path d={c.d} fill={`url(#${hatchId})`} pointerEvents="none" />
                  )}
                </g>
              );
            })}
          </g>

          {/* GeoGuessr-inspired Dashed Expedition Route connecting player's revealed picks */}
          {routePathD && (
            <g pointerEvents="none">
              <path
                d={routePathD}
                fill="none"
                stroke="var(--atlas-route-halo)"
                strokeWidth={3.2 * strokeScale}
                strokeOpacity="0.72"
                strokeLinecap="round"
              />
              <path
                d={routePathD}
                fill="none"
                stroke={routeColor}
                strokeWidth={1.8 * strokeScale}
                strokeDasharray={`${5 * strokeScale} ${4 * strokeScale}`}
                strokeLinecap="round"
              />
              {resolvedRoute.slice(0, -1).map((pt, idx) => (
                <circle
                  key={`route-node-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={3.5 * invScale}
                  fill={routeColor}
                  stroke="var(--atlas-route-halo)"
                  strokeWidth={1.2 * invScale}
                />
              ))}
            </g>
          )}

          {/* Owned Microstate & Small Island Pins */}
          {ownedMicrostatePins.map((pin) => (
            <circle
              key={`pin-${pin.iso2}`}
              cx={pin.x}
              cy={pin.y}
              r={(compact ? 5.5 : 5) * invScale}
              fill={pin.color}
              stroke="#FAF4E6"
              strokeWidth={1.6 * invScale}
              onMouseEnter={() => {
                if (!compact) {
                  setHovered({
                    iso2: pin.iso2,
                    name: pin.name,
                    svgX: pin.x,
                    svgY: pin.y,
                  });
                }
              }}
              onMouseLeave={() => {
                if (!compact) setHovered(null);
              }}
            />
          ))}

          {/* Active Spotlight Pin & Pulsing Surveyor Ring at Real Geographic Centroid */}
          {highlightPoint && (
            <g
              transform={`translate(${highlightPoint[0]}, ${highlightPoint[1]}) scale(${invScale})`}
              pointerEvents="none"
            >
              <circle
                r={compact ? 22 : 18}
                fill="#B84A35"
                fillOpacity="0.16"
                stroke="#B84A35"
                strokeWidth={compact ? 1.8 : 1.4}
                strokeDasharray="4 3"
                className="atlas-pulse-ring"
              />
              <circle r={compact ? 7 : 5.5} fill="#B84A35" stroke="#FAF4E6" strokeWidth="2" />
              {!compact && highlightLabel && (
                <g transform="translate(0, -19)">
                  <rect
                    x={-Math.max(40, highlightLabel.length * 4.1 + 12)}
                    y="-19"
                    width={Math.max(80, highlightLabel.length * 8.2 + 24)}
                    height="21"
                    rx="4"
                    fill="#1F2922"
                    stroke="#FAF4E6"
                    strokeWidth="1"
                  />
                  <text
                    x="0"
                    y="-4.5"
                    textAnchor="middle"
                    fill="#FAF4E6"
                    fontSize="10.5"
                    fontWeight="600"
                    fontFamily="DM Sans, sans-serif"
                  >
                    {highlightLabel}
                  </text>
                </g>
              )}
            </g>
          )}
        </g>
      </svg>

      {/* Hover-Only Vintage Atlas Zoom Controls (fade + slide smoothly on hover/focus) */}
      <div
        className={`absolute right-2.5 top-2.5 z-20 flex items-center gap-1 rounded-lg border border-[#383226]/70 dark:border-[#39485A] bg-[#FAF4E6]/92 dark:bg-[#161F29]/92 p-1 shadow-[2px_2px_0_rgba(31,41,34,0.16)] dark:shadow-[2px_2px_0_rgba(0,0,0,0.45)] transition-all duration-200 ease-out opacity-0 -translate-y-1 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:translate-y-0 group-focus-within:pointer-events-auto ${
          compact ? 'gap-0.5 p-0.5' : ''
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            zoomAtSvgPoint(1.45, MAP_WIDTH / 2, MAP_HEIGHT / 2, true);
          }}
          disabled={view.scale >= MAX_ZOOM - 0.01}
          aria-label="Zoom in map"
          title="Zoom in"
          className={`inline-flex items-center justify-center rounded-md text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors ${
            compact ? 'h-6 w-6' : 'h-7 w-7'
          }`}
        >
          <Plus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            zoomAtSvgPoint(1 / 1.45, MAP_WIDTH / 2, MAP_HEIGHT / 2, true);
          }}
          disabled={view.scale <= MIN_ZOOM + 0.01}
          aria-label="Zoom out map"
          title="Zoom out"
          className={`inline-flex items-center justify-center rounded-md text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors ${
            compact ? 'h-6 w-6' : 'h-7 w-7'
          }`}
        >
          <Minus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          onClick={handleResetZoom}
          disabled={!isZoomed}
          aria-label="Reset map zoom"
          title="Reset zoom"
          className={`inline-flex items-center justify-center rounded-md text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] disabled:opacity-30 transition-colors ${
            compact ? 'h-6 w-6' : 'h-7 w-7'
          }`}
        >
          <RotateCcw className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.2} />
        </button>
        {isZoomed && (
          <span className="pl-1 pr-1.5 font-mono-tabular text-[10px] font-bold text-[#434B3E] dark:text-[#B8B09E]">
            {view.scale.toFixed(1)}×
          </span>
        )}
      </div>

      {/* Selective Compass Rose Ornament */}
      {showOrnament && !compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-3 text-[#1E4D6B] dark:text-[#6B9AC0] opacity-75"
        >
          <CompassRoseIcon size={54} />
        </div>
      )}

      {/* Subtle Latitude Reference Tag */}
      {showOrnament && !compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 right-3 font-mono-tabular text-[10px] text-[#1E4D6B]/75 dark:text-[#7FA8C9]/75"
        >
          Natural Earth Projection
        </div>
      )}

      {/* Interactive Atlas Tooltip (zoom-aware coordinates) */}
      {!compact && hovered && tooltipPos && !isDragging && (
        <div
          className="pointer-events-none absolute z-20 min-w-[160px] max-w-[240px] -translate-x-1/2 -translate-y-full rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] bg-[#FAF4E6] dark:bg-[#161F29] px-3 py-2 text-xs text-[#1F2922] dark:text-[#EAE3D2] shadow-[2px_3px_0_rgba(31,41,34,0.22)] dark:shadow-[2px_3px_0_rgba(0,0,0,0.55)]"
          style={{
            left: `${Math.min(86, Math.max(14, tooltipPos.x))}%`,
            top: `${Math.max(18, tooltipPos.y - 3)}%`,
          }}
        >
          <div className="font-display font-semibold text-sm leading-tight">{hovered.name}</div>
          {hoveredOwners && hoveredOwners.length > 0 ? (
            <div className="mt-1.5 space-y-1 border-t border-[#CBBBA0] dark:border-[#263240] pt-1.5">
              {hoveredOwners.map((owner) => (
                <div key={owner.playerName}>
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span
                      className="inline-block h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: owner.color }}
                    />
                    <span>{owner.playerName}</span>
                  </div>
                  <div className="pl-3.5 text-[11px] text-[#434B3E] dark:text-[#B8B09E] font-mono-tabular">
                    {owner.items
                      .map((it) =>
                        showScores && it.total !== undefined
                          ? `${it.name} (${formatPoints(it.total)})`
                          : `${it.name} ${it.isFree ? 'Free' : `$${it.price}`}`
                      )
                      .join(', ')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-0.5 text-[11px] text-[#66614F] dark:text-[#8A96A3]">
              {activeIso === hovered.iso2 ? 'Currently highlighted' : 'Unclaimed territory'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
