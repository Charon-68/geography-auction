import type { City, CityTier, Era, Position, RawFootballers } from '../types/game';
import { getCountryIsoCode } from './countryCodes';
import { LEGENDS } from './footballersLegends';
import { MODERN } from './footballersModern';

export const POSITIONS: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
export const POSITION_NAMES: Record<Position, string> = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };

/**
 * Football nations that are no country of their own on the map. England and Scotland have flags with made-up codes
 * (see the flags' README); Wales and Northern Ireland show the Union Flag.
 */
const HOME_NATIONS: Record<string, string> = { England: 'XE', Scotland: 'XS', Wales: 'GB', 'Northern Ireland': 'GB' };

/** The code the map knows a flag's country by. */
export const mapCode = (code: string): string => (code === 'XE' || code === 'XS' ? 'GB' : code);

function build(era: Exclude<Era, 'all'>, raw: RawFootballers): City[] {
  return POSITIONS.flatMap((position) =>
    raw[position].map(([name, country, clubText, scores, alsoPlays]) => {
      const clubs = clubText.split(', ');
      return {
        id: `fb-${name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
        name,
        country,
        region: `${POSITION_NAMES[position]} · ${clubs[0]}`,
        tier: 'medium' as CityTier,
        scores: scores as City['scores'],
        total: scores.reduce((sum, s) => sum + s, 0),
        isoCode: HOME_NATIONS[country] ?? getCountryIsoCode(country),
        kind: 'footballer' as const,
        position,
        ...(alsoPlays && { alsoPlays }),
        clubs,
        era,
      };
    })
  );
}

function withTiers(all: City[]): City[] {
  const totals = all.map((c) => c.total).sort((a, b) => a - b);
  const low = totals[Math.floor(totals.length * 0.3)];
  const high = totals[Math.floor(totals.length * 0.75)];
  return all.map((c) => ({ ...c, tier: c.total >= high ? 'high' : c.total <= low ? 'low' : 'medium' }));
}

export const FOOTBALLERS: City[] = withTiers([...build('modern', MODERN), ...build('legends', LEGENDS)]);
