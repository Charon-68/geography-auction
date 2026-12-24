import { geoAzimuthalEqualArea, type GeoProjection } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import { feature, neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldData from 'world-atlas/countries-110m.json';
import { iso, type Box, type Ring } from './pen';

type Land = Feature<Polygon | MultiPolygon>;

const world = worldData as unknown as Topology<{ countries: GeometryCollection<{ name?: string }>; land: GeometryCollection }>;
const polygonsOf = ({ geometry }: Land): Position[][][] => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);

/** All coasts, with half of the points and without small islands: enough for a globe the size of a coin. */
export const COASTS: MultiPolygon = {
  type: 'MultiPolygon',
  coordinates: feature(world, world.objects.land)
    .features.flatMap((land) => polygonsOf(land as Land))
    .map(([coast]) => coast)
    .filter((coast) => coast.length > 12)
    .map((coast) => [[...coast.filter((_, i) => i % 2 === 0 && i < coast.length - 1), coast[0]]]),
};

const SOUTH_AMERICA = '032 068 076 152 170 218 328 600 604 740 858 862 250'.split(' ');
const AFRICA =
  '012 024 072 108 120 140 148 178 180 204 226 231 232 262 266 270 288 324 384 404 426 430 434 450 454 466 478 504 508 516 562 566 624 646 686 694 706 710 716 728 729 732 748 768 788 800 818 834 854 894'.split(' ');

export interface PuzzlePiece {
  rings: Ring[];
  /** Which of the puzzle's colours it has. Neighbours never share one. */
  color: number;
  /** Room it takes on the screen when it lies on the table. */
  box: Box;
}

/** Thickness of a wooden country. */
export const PLANK = 0.055;

function room(rings: Ring[]): Box {
  const spots = rings.flat().map(([x, y]) => iso([x, y]));
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys) - PLANK, Math.max(...xs), Math.max(...ys)];
}

function puzzle(ids: string[], center: [number, number], size: number): PuzzlePiece[] {
  const { geometries } = world.objects.countries;
  const chosen = geometries.filter((g) => ids.includes(String(g.id)) || (ids === AFRICA && (g.properties as { name?: string } | undefined)?.name === 'Somaliland'));
  const beside = neighbors(chosen);
  const colors: number[] = [];
  chosen.forEach((_, i) => {
    const taken = new Set(beside[i].map((j) => colors[j]));
    colors[i] = [i % 5, 0, 1, 2, 3, 4].find((c) => !taken.has(c)) ?? 0;
  });
  // French Guiana belongs to France, whose other parts are far away.
  const near = ([[lon]]: Position[]) => ids !== SOUTH_AMERICA || lon < -30;
  const lands = chosen.map((g) => polygonsOf(feature(world, g) as Land).filter(([coast]) => near([coast[0]])));
  const projection: GeoProjection = geoAzimuthalEqualArea()
    .rotate([-center[0], -center[1]])
    .fitExtent([[-size, -size], [size, size]], { type: 'MultiPolygon', coordinates: lands.flat() });
  return lands
    .map((land, i) => {
      const rings = land.map(([coast]) => coast.slice(1).map((p) => northUp(projection(p as [number, number])!)));
      return { color: colors[i], rings, box: room(rings) };
    })
    .sort((a, b) => depth(a) - depth(b));
}

/** Turned by an eighth, so that north is at the top of the screen. */
const northUp = ([u, v]: [number, number]): [number, number] => [(u + v) * Math.SQRT1_2, (v - u) * Math.SQRT1_2];

/** Pieces are drawn from the back of the tile to the front. */
const depth = ({ rings: [ring] }: PuzzlePiece) => ring.reduce((sum, [x, y]) => sum + x + y, 0) / ring.length;

export const southAmerica = () => puzzle(SOUTH_AMERICA, [-60, -20], 0.8);
export const africa = () => puzzle(AFRICA, [18, 2], 0.72);
