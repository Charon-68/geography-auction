import { CITIES_PART_1 } from './citiesPart1';
import { CITIES_PART_2 } from './citiesPart2';
import { getCountryIsoCode } from './countryCodes';
import type { City, CityTier, RawCityTuple } from '../types/game';

function buildCityDatabase(): City[] {
  const seen = new Set<string>();
  const uniqueRaw: { tuple: RawCityTuple; total: number }[] = [];

  for (const tuple of [...CITIES_PART_1, ...CITIES_PART_2]) {
    const key = `${tuple[0].toLowerCase().trim()}__${tuple[1].toLowerCase().trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const sanitizedScores = tuple[3].map((s) =>
      Math.max(1, Math.min(50, Math.round(s)))
    ) as [number, number, number, number, number, number, number, number, number, number];

    const total = sanitizedScores.reduce((acc, v) => acc + v, 0);
    uniqueRaw.push({
      tuple: [tuple[0], tuple[1], tuple[2], sanitizedScores],
      total,
    });
  }

  // Top ~25% = high, Middle ~45% = medium, Bottom ~30% = low
  const totalsSorted = [...uniqueRaw].map((x) => x.total).sort((a, b) => a - b);
  const lowCutoff = totalsSorted[Math.floor(totalsSorted.length * 0.3)] ?? 290;
  const highCutoff = totalsSorted[Math.floor(totalsSorted.length * 0.75)] ?? 370;

  return uniqueRaw.map((entry, idx) => {
    const [name, country, region, scores] = entry.tuple;
    let tier: CityTier = 'medium';
    if (entry.total >= highCutoff) {
      tier = 'high';
    } else if (entry.total <= lowCutoff) {
      tier = 'low';
    }
    const slug = `${name}-${country}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      id: `${slug}-${idx}`,
      name,
      country,
      region,
      tier,
      scores,
      total: entry.total,
      isoCode: getCountryIsoCode(country),
      kind: 'city',
    };
  });
}

export const CITIES: City[] = buildCityDatabase();

export const CITY_STATS = {
  total: CITIES.length,
  high: CITIES.filter((c) => c.tier === 'high').length,
  medium: CITIES.filter((c) => c.tier === 'medium').length,
  low: CITIES.filter((c) => c.tier === 'low').length,
  regions: Array.from(new Set(CITIES.map((c) => c.region))),
};
