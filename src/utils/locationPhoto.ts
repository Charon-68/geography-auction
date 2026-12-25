export interface LocationPhotoData {
  url: string;
  title: string;
  extract?: string;
  lat?: number;
  lon?: number;
  attribution: string;
  isFallbackCountry?: boolean;
}

const MEMORY_CACHE = new Map<string, LocationPhotoData | null>();
const STORAGE_PREFIX = 'meridian_photo_v2:';

function readSessionCache(key: string): LocationPhotoData | null | undefined {
  if (MEMORY_CACHE.has(key)) return MEMORY_CACHE.get(key);
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as LocationPhotoData | null;
    MEMORY_CACHE.set(key, parsed);
    return parsed;
  } catch {
    return undefined;
  }
}

function writeSessionCache(key: string, value: LocationPhotoData | null): void {
  MEMORY_CACHE.set(key, value);
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota limits
  }
}

interface WikiSummaryResponse {
  title?: string;
  extract?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  originalimage?: { source?: string; width?: number; height?: number };
  coordinates?: { lat?: number; lon?: number };
}

/** Wikimedia serves these widths and refuses others (https://www.mediawiki.org/wiki/Common_thumbnail_sizes). */
const PHOTO_WIDTHS = [960, 500];

/** The sharpest version that is still a small download, or null when there is no photograph. */
export function pickGoodImageUrl(data: WikiSummaryResponse): string | null {
  const thumb = data.thumbnail?.source;
  if (thumb) {
    // Avoid SVG flag/map thumbnails when a real photograph is desired
    if (/\.svg(\?|$)/i.test(thumb)) return null;
    const width = PHOTO_WIDTHS.find((w) => w < (data.originalimage?.width ?? 0)); // nothing is scaled up
    return width ? thumb.replace(/\/\d+px-/, `/${width}px-`) : thumb;
  }
  const orig = data.originalimage?.source;
  if (orig && !/\.svg(\?|$)/i.test(orig)) {
    return orig;
  }
  return null;
}

/** Null when there is no such article, undefined when the answer did not come. */
async function fetchWikiSummary(query: string, signal?: AbortSignal): Promise<WikiSummaryResponse | null | undefined> {
  const cleanTitle = query.trim().replace(/\s+/g, '_');
  if (!cleanTitle) return null;
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return res.status === 404 ? null : undefined;
    return (await res.json()) as WikiSummaryResponse;
  } catch {
    return undefined;
  }
}

/** Places whose own name leads to another article, or to one without a photo. */
export const EXACT_ARTICLES: Record<string, string> = {
  Ayutthaya: 'Phra Nakhon Si Ayutthaya (city)',
  Baños: 'Baños de Agua Santa',
  Bath: 'Bath, Somerset',
  Bobodioulasso: 'Bobo-Dioulasso',
  Boulder: 'Boulder, Colorado',
  Burlington: 'Burlington, Vermont',
  Charleston: 'Charleston, South Carolina',
  'El Nido': 'El Nido, Palawan',
  Flagstaff: 'Flagstaff, Arizona',
  'Hoi An': 'Hội An (city)',
  Madison: 'Madison, Wisconsin',
  Musanze: 'Ruhengeri',
  Napa: 'Napa, California',
  Portland: 'Portland, Oregon',
  Providence: 'Providence, Rhode Island',
  'Santa Fe': 'Santa Fe, New Mexico',
  Savannah: 'Savannah, Georgia',
  Siwa: 'Siwa Oasis',
  Takayama: 'Takayama, Gifu',
  Toliara: 'Archdiocese of Toliara', // its cathedral
};

/** Footballers who share their name with somebody or something else. */
export const FOOTBALLER_ARTICLES: Record<string, string> = {
  'Adama Traoré': 'Adama Traoré (footballer, born 1996)',
  Alisson: 'Alisson Becker',
  'Carlos Alberto': 'Carlos Alberto Torres',
  'Danny Murphy': 'Danny Murphy (footballer, born 1977)',
  Didi: 'Didi (footballer, born 1928)',
  Ederson: 'Ederson (footballer, born 1993)',
  Falcão: 'Paulo Roberto Falcão',
  Fred: 'Fred (footballer, born 1993)',
  Gavi: 'Gavi (footballer)',
  Jorginho: 'Jorginho (footballer, born December 1991)',
  'Kim Min-jae': 'Kim Min-jae (footballer)',
  Kleberson: 'Kléberson',
  'Luis Suárez': 'Luis Suárez (Uruguayan footballer)',
  Marcelo: 'Marcelo (footballer, born 1988)',
  'Nick Pope': 'Nick Pope (footballer)',
  'Phil Jones': 'Phil Jones (footballer, born 1992)',
  Raúl: 'Raúl (footballer)',
  Rodri: 'Rodri (footballer, born 1996)',
  'Ronaldo Nazário': 'Ronaldo (Brazilian footballer)',
  'Tony Adams': 'Tony Adams (footballer)',
  Xavi: 'Xavi (footballer, born 1980)',
  Zico: 'Zico (footballer)',
  'Éric Djemba-Djemba': 'Eric Djemba-Djemba',
};

export type PhotoKind = 'city' | 'country' | 'footballer';

function buildCandidates(name: string, country: string, kind: PhotoKind): string[] {
  if (kind === 'footballer') return [FOOTBALLER_ARTICLES[name] ?? name]; // without a photo the flag stays, never another picture
  if (kind === 'country') {
    const list = [name];
    if (name === 'Georgia') list.unshift('Georgia (country)');
    if (name === 'Congo') list.unshift('Republic of the Congo');
    if (name === 'Micronesia') list.unshift('Federated States of Micronesia');
    if (name === 'Gambia') list.unshift('The Gambia');
    if (name === 'Bahamas') list.unshift('The Bahamas');
    if (name === 'Palestine') list.unshift('State of Palestine');
    if (name === 'Cabo Verde') list.push('Cape Verde');
    if (name === 'Timor-Leste') list.push('East Timor');
    return list;
  }
  if (Object.hasOwn(EXACT_ARTICLES, name)) return [EXACT_ARTICLES[name], country];
  const cityClean = name.replace(/,\s*[A-Za-z\s]+$/, '').trim();
  const candidates = [`${cityClean}, ${country}`, name, cityClean];
  if (country && country !== name) candidates.push(country);
  return [...new Set(candidates)];
}

/**
 * Fetches an authentic, CC-licensed geographic photograph from Wikipedia's public REST API.
 * Gracefully falls back to the country photograph, then returns null so callers can display
 * an illustrated cartographic plate with zero broken images.
 */
export async function fetchLocationPhoto(
  name: string,
  country: string,
  kind: PhotoKind = 'city',
  signal?: AbortSignal
): Promise<LocationPhotoData | null> {
  const key = `${kind}:${name}|${country}`;
  const cached = readSessionCache(key);
  if (cached !== undefined) return cached;

  const candidates = buildCandidates(name, country, kind);
  let coords: { lat?: number; lon?: number } | undefined;
  let isCertain = true;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const summary = await fetchWikiSummary(candidate, signal);
    if (summary === undefined) isCertain = false; // it may work the next time, so nothing is remembered
    if (!summary) continue;

    if (!coords && summary.coordinates?.lat !== undefined && summary.coordinates?.lon !== undefined) {
      coords = summary.coordinates;
    }

    const imgUrl = pickGoodImageUrl(summary);
    if (imgUrl) {
      // Skip tiny disambiguation/placeholder icons
      const result: LocationPhotoData = {
        url: imgUrl,
        title: summary.title || candidate,
        extract: summary.extract,
        lat: summary.coordinates?.lat ?? coords?.lat,
        lon: summary.coordinates?.lon ?? coords?.lon,
        attribution: 'Wikimedia Commons / Wikipedia',
        isFallbackCountry: kind === 'city' && candidate === country,
      };
      if (isCertain) writeSessionCache(key, result);
      return result;
    }
  }

  // If we at least found real coordinates without a usable photo, preserve nothing as broken image
  if (isCertain) writeSessionCache(key, null);
  return null;
}

/** Format decimal lat/lon into crisp cartographic DMS-style readout (e.g. 35.7° N · 139.7° E). */
export function formatCoords(lat?: number, lon?: number): string {
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return '';
  }
  const latStr = `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr} · ${lonStr}`;
}
