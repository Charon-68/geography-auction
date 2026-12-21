import { useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { GeoPermissibleObjects } from 'd3-geo';
import worldData from 'world-atlas/countries-110m.json';
import { resolveFeatureIso2 } from '../data/isoNumeric';
import { getCountryIsoCode } from '../data/countryCodes';
import type { Player } from '../types/game';
import { CompassRoseIcon } from './AtlasControls';

export interface TerritoryOwnerInfo {
  playerName: string;
  color: string;
  items: { name: string; price: number; isFree: boolean; total?: number }[];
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

// Natural Earth muted terrain palette varied deterministically by country index
// so the atlas feels handcrafted and richly painted like a vintage illustrated globe.
const TERRAIN_WASH = [
  '#C9D3B0', // soft meadow sage
  '#D8CFAF', // warm savannah sand
  '#BBC8A1', // moss hillside
  '#E0D5B8', // sunlit steppe cream
  '#C2CCB0', // olive plain
  '#D2C5A1', // desert parchment
  '#B4C49F', // pine foothill
];

interface CountryFeature {
  type: 'Feature';
  id?: string | number;
  properties?: { name?: string };
  geometry: GeoPermissibleObjects;
}

const PROJECTION = geoNaturalEarth1()
  .scale(178)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 12]);

const PATH_GEN = geoPath(PROJECTION);
const GRATICULE_PATH = PATH_GEN(geoGraticule10()) || '';

const PARSED_COUNTRIES: CountryFeature[] = (() => {
  const topo = worldData as unknown as Topology<{ countries: GeometryCollection }>;
  const fc = feature(topo, topo.objects.countries) as unknown as { features: CountryFeature[] };
  return fc.features.filter((f) => String(f.id) !== '010'); // Hide Antarctica for tighter balanced world framing
})();

const COUNTRY_PATHS = PARSED_COUNTRIES.map((f, idx) => {
  const iso2 = resolveFeatureIso2(f);
  const name = f.properties?.name || iso2 || 'Territory';
  const d = PATH_GEN(f.geometry) || '';
  const centroid = PATH_GEN.centroid(f.geometry);
  const baseFill = TERRAIN_WASH[(idx * 7 + name.length) % TERRAIN_WASH.length];
  return { key: `${f.id ?? name}-${idx}`, iso2, name, d, centroid, baseFill };
});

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

export function WorldAtlasMap({
  highlightIsoCode,
  highlightCountryName,
  highlightLabel,
  players = [],
  showScores = false,
  compact = false,
  showOrnament = true,
  className = '',
}: WorldAtlasMapProps) {
  const [hovered, setHovered] = useState<{
    iso2: string;
    name: string;
    x: number;
    y: number;
  } | null>(null);

  const activeIso = useMemo(() => {
    if (highlightIsoCode) return highlightIsoCode.toUpperCase();
    if (highlightCountryName) return getCountryIsoCode(highlightCountryName).toUpperCase();
    return '';
  }, [highlightIsoCode, highlightCountryName]);

  // Build map from ISO-2 -> ownership list (multiple cities in the same country supported cleanly!)
  const ownershipByIso = useMemo(() => {
    const map = new Map<string, TerritoryOwnerInfo[]>();
    for (const player of players) {
      const grouped = new Map<string, { name: string; price: number; isFree: boolean; total?: number }[]>();
      for (const ac of player.cities) {
        const code = (ac.city.isoCode || getCountryIsoCode(ac.city.country) || '').toUpperCase();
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
    if (!activeIso) return null;
    const found = COUNTRY_PATHS.find((c) => c.iso2 === activeIso);
    if (found && Number.isFinite(found.centroid[0]) && Number.isFinite(found.centroid[1])) {
      return [found.centroid[0], found.centroid[1]];
    }
    const ll = MICROSTATE_COORDS[activeIso];
    if (ll) {
      const projected = PROJECTION(ll);
      if (projected) return [projected[0], projected[1]];
    }
    return null;
  }, [activeIso]);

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

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg border-[1.5px] border-[#383226] atlas-ocean-lines select-none ${className}`}
    >
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="block h-full w-full"
        role="img"
        aria-label="Interactive Natural Earth world atlas map"
      >
        <defs>
          {/* Subtle crosshatch pattern applied over claimed player territories */}
          <pattern
            id="owned-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="#1F2922" strokeWidth="0.9" strokeOpacity="0.18" />
          </pattern>
          {/* Subtle coastline outer vignette */}
          <filter id="land-shadow" x="-2%" y="-2%" width="104%" height="104%">
            <feDropShadow dx="0" dy="1.2" stdDeviation="1" floodColor="#1E4D6B" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* Bathymetry graticule latitude & longitude lines */}
        <path
          d={GRATICULE_PATH}
          fill="none"
          stroke="#1E4D6B"
          strokeWidth="0.6"
          strokeOpacity="0.18"
        />

        {/* Equator reference rule */}
        <line
          x1="40"
          y1={MAP_HEIGHT / 2 + 12}
          x2={MAP_WIDTH - 40}
          y2={MAP_HEIGHT / 2 + 12}
          stroke="#1E4D6B"
          strokeWidth="0.8"
          strokeDasharray="5 5"
          strokeOpacity="0.26"
        />

        {/* Countries & Territories */}
        <g filter="url(#land-shadow)">
          {COUNTRY_PATHS.map((c) => {
            const owners = ownershipByIso.get(c.iso2);
            const isHighlighted = Boolean(activeIso && c.iso2 === activeIso);
            const primaryOwner = owners?.[0];
            const fill = isHighlighted
              ? '#E2B857'
              : primaryOwner
                ? primaryOwner.color
                : c.baseFill;
            const stroke = isHighlighted ? '#B84A35' : '#3E3A2D';
            const strokeWidth = isHighlighted ? (compact ? 2.4 : 2.1) : 0.65;

            return (
              <g key={c.key}>
                <path
                  d={c.d}
                  fill={fill}
                  fillOpacity={isHighlighted ? 1 : primaryOwner ? 0.88 : 0.96}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                  className="transition-colors duration-300 cursor-pointer"
                  onMouseEnter={() => {
                    if (!compact && Number.isFinite(c.centroid[0])) {
                      setHovered({
                        iso2: c.iso2,
                        name: c.name,
                        x: (c.centroid[0] / MAP_WIDTH) * 100,
                        y: (c.centroid[1] / MAP_HEIGHT) * 100,
                      });
                    }
                  }}
                  onMouseLeave={() => {
                    if (!compact) setHovered(null);
                  }}
                />
                {primaryOwner && !isHighlighted && (
                  <path d={c.d} fill="url(#owned-hatch)" pointerEvents="none" />
                )}
              </g>
            );
          })}
        </g>

        {/* Owned Microstate & Small Island Pins */}
        {ownedMicrostatePins.map((pin) => (
          <circle
            key={`pin-${pin.iso2}`}
            cx={pin.x}
            cy={pin.y}
            r={compact ? 5.5 : 5}
            fill={pin.color}
            stroke="#FAF4E6"
            strokeWidth="1.6"
            className="cursor-pointer"
            onMouseEnter={() => {
              if (!compact) {
                setHovered({
                  iso2: pin.iso2,
                  name: pin.name,
                  x: (pin.x / MAP_WIDTH) * 100,
                  y: (pin.y / MAP_HEIGHT) * 100,
                });
              }
            }}
            onMouseLeave={() => {
              if (!compact) setHovered(null);
            }}
          />
        ))}

        {/* Active Spotlight Pin & Surveyor Ring at Real Geographic Centroid */}
        {highlightPoint && (
          <g transform={`translate(${highlightPoint[0]}, ${highlightPoint[1]})`} pointerEvents="none">
            <circle
              r={compact ? 22 : 17}
              fill="#B84A35"
              fillOpacity="0.16"
              stroke="#B84A35"
              strokeWidth={compact ? 1.8 : 1.4}
              strokeDasharray="4 3"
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
      </svg>

      {/* Selective Compass Rose Ornament */}
      {showOrnament && !compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-3 text-[#1E4D6B] opacity-75"
        >
          <CompassRoseIcon size={54} />
        </div>
      )}

      {/* Subtle Latitude Reference Tag */}
      {showOrnament && !compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 right-3 font-mono-tabular text-[10px] text-[#1E4D6B]/75"
        >
          Natural Earth Projection
        </div>
      )}

      {/* Interactive Atlas Tooltip */}
      {!compact && hovered && (
        <div
          className="pointer-events-none absolute z-20 min-w-[160px] max-w-[240px] -translate-x-1/2 -translate-y-full rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-3 py-2 text-xs text-[#1F2922] shadow-[2px_3px_0_rgba(31,41,34,0.22)]"
          style={{
            left: `${Math.min(86, Math.max(14, hovered.x))}%`,
            top: `${Math.max(18, hovered.y - 3)}%`,
          }}
        >
          <div className="font-display font-semibold text-sm leading-tight">{hovered.name}</div>
          {hoveredOwners && hoveredOwners.length > 0 ? (
            <div className="mt-1.5 space-y-1 border-t border-[#CBBBA0] pt-1.5">
              {hoveredOwners.map((owner) => (
                <div key={owner.playerName}>
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span
                      className="inline-block h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: owner.color }}
                    />
                    <span>{owner.playerName}</span>
                  </div>
                  <div className="pl-3.5 text-[11px] text-[#434B3E] font-mono-tabular">
                    {owner.items
                      .map((it) =>
                        showScores && it.total !== undefined
                          ? `${it.name} (${it.total})`
                          : `${it.name} ${it.isFree ? 'Free' : `$${it.price}`}`
                      )
                      .join(', ')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-0.5 text-[11px] text-[#66614F]">
              {activeIso === hovered.iso2 ? 'Currently highlighted' : 'Unclaimed territory'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
