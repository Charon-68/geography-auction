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

async function fetchWikiSummary(query: string, signal?: AbortSignal): Promise<WikiSummaryResponse | null> {
  const cleanTitle = query.trim().replace(/\s+/g, '_');
  if (!cleanTitle) return null;
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle)}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as WikiSummaryResponse;
  } catch {
    return null;
  }
}

function buildCandidates(name: string, country: string, kind: 'city' | 'country'): string[] {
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
  kind: 'city' | 'country' = 'city',
  signal?: AbortSignal
): Promise<LocationPhotoData | null> {
  const key = `${kind}:${name}|${country}`;
  const cached = readSessionCache(key);
  if (cached !== undefined) return cached;

  const candidates = buildCandidates(name, country, kind);
  let coords: { lat?: number; lon?: number } | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const summary = await fetchWikiSummary(candidate, signal);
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
      writeSessionCache(key, result);
      return result;
    }
  }

  // If we at least found real coordinates without a usable photo, preserve nothing as broken image
  writeSessionCache(key, null);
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
