import { geoArea, geoCentroid, geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { feature, neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldData from 'world-atlas/countries-50m.json';
import { resolveFeatureIso2 } from '../../data/isoNumeric';
import type { QuizRegion } from '../../engine/mapple';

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

type Land = Feature<Polygon | MultiPolygon, { name?: string }>;

const topo = worldData as unknown as Topology<{ countries: GeometryCollection }>;

// Western Sahara is nobody's answer, so it must not light up with Morocco.
const codeOf = (land: { id?: string | number; properties?: { name?: string } }) => (String(land.id) === '732' ? '' : resolveFeatureIso2(land));

const LANDS: { land: Land; code: string }[] = (feature(topo, topo.objects.countries) as unknown as { features: Land[] }).features
  .filter((land) => String(land.id) !== '010') // Antarctica
  .map((land) => ({ land, code: codeOf(land) }));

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

/** Where a country's own name belongs, for those whose middle lies in a neighbour or an ocean away from most of its people. */
export const NAME_ANCHORS: Record<string, [number, number]> = {
  IL: [34.9, 30.9],
  KI: [173, 1.4],
  NO: [9.5, 61.3],
  VN: [107.9, 13.6],
};

/** A flat position for ordering countries by distance. Samoa and Tonga count as east of Fiji, not west of Hawaii. */
export function placeOf(code: string): { code: string; x: number; y: number } {
  const [lon, lat] = NAME_ANCHORS[code] ?? HEARTS.get(code)!.at;
  return { code, x: lon < -168 ? lon + 360 : lon, y: -lat };
}

let borders: Map<string, string[]> | null = null;

/** The countries that share a land border with this one. */
export function neighboursOf(code: string): readonly string[] {
  if (!borders) {
    const { geometries } = topo.objects.countries;
    const codes = geometries.map((g) => codeOf(g as Parameters<typeof codeOf>[0]));
    const found = new Map<string, Set<string>>();
    neighbors(geometries).forEach((others, i) => {
      const mine = found.get(codes[i]) ?? new Set<string>();
      others.forEach((j) => codes[j] && codes[j] !== codes[i] && mine.add(codes[j]));
      found.set(codes[i], mine);
    });
    borders = new Map([...found].map(([c, others]) => [c, [...others]]));
  }
  return borders.get(code) ?? [];
}

export interface Spot {
  x: number;
  y: number;
  /** Square pixels before zooming. */
  area: number;
}

/** Room kept free at the edges for whatever lies on top of the map. */
export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

function frameEdge(region: QuizRegion, maxEast = Infinity): [number, number][] {
  const [west, south, boxEast, north] = FRAMES[region].box;
  const east = Math.min(boxEast, maxEast);
  return Array.from({ length: 13 }, (_, i) => i / 12).flatMap((t): [number, number][] => {
    const [lon, lat] = [west + (east - west) * t, south + (north - south) * t];
    return [[lon, south], [lon, north], [west, lat], [east, lat]];
  });
}

/** `anchors` moves the point a country is found and labelled at. */
export function drawRegion(region: QuizRegion, width: number, height: number, inset?: Inset, anchors: Record<string, [number, number]> = {}) {
  const pad = Math.min(16, width * 0.02);
  const { top, right, bottom, left } = inset ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const projection = geoNaturalEarth1()
    .rotate([-FRAMES[region].center, 0])
    .fitExtent([[left + pad, top + pad], [width - right - pad, height - bottom - pad]], { type: 'MultiPoint', coordinates: frameEdge(region) });
  const path = geoPath(projection).digits(2);
  const spots = new Map<string, Spot>();
  const washes = new Map<string, string>();
  const spotOf = (code: string, area: number): Spot => {
    const [x, y] = projection(anchors[code] ?? HEARTS.get(code)!.at)!;
    return { x, y, area };
  };
  const shapes = LANDS.map(({ land, code }, i) => {
    if (!washes.has(code)) washes.set(code, `var(--atlas-land-${(i * 3) % 7})`); // all parts of a country match
    const area = path.area(land);
    const known = spots.get(code);
    if (known) known.area += area;
    else spots.set(code, spotOf(code, area));
    return { key: i, code, d: path(land) ?? '', wash: washes.get(code)! };
  });
  spots.set('TV', spotOf('TV', 0));

  /** The box around a continent on this drawing, for flying to it on the world map. */
  const boundsOf = (continent: QuizRegion) => {
    const points = frameEdge(continent, FRAMES[region].center + 179).map((at) => projection(at)!);
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  return { shapes, spots, boundsOf, graticule: path(geoGraticule10()) ?? '' };
}

export type Drawn = ReturnType<typeof drawRegion>;
