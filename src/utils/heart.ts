import { geoArea, geoCentroid } from 'd3-geo';
import type { MultiPolygon, Polygon } from 'geojson';

export interface Heart {
  /** Size of the piece on the globe, to tell which of two shapes is the larger. */
  area: number;
  /** Longitude and latitude. */
  at: [number, number];
}

/** The middle of a country's largest piece, so France is not pinned halfway to French Guiana. */
export function heartOf(shape: Polygon | MultiPolygon): Heart {
  const pieces = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
  return pieces
    .map((coordinates): Heart => {
      const piece: Polygon = { type: 'Polygon', coordinates };
      return { area: geoArea(piece), at: geoCentroid(piece) };
    })
    .reduce((best, heart) => (heart.area > best.area ? heart : best));
}
