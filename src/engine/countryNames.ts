import { COUNTRIES } from '../data/countries';

/** Other names players type. The name the game shows is always accepted as well. */
const ALIASES: Record<string, string[]> = {
  AE: ['UAE', 'Emirates'],
  AG: ['Antigua', 'Barbuda'],
  BA: ['Bosnia'],
  BN: ['Brunei Darussalam'],
  CD: ['DRC', 'DR Congo', 'Congo DR', 'Congo Kinshasa', 'Democratic Republic Congo', 'Zaire'],
  CF: ['CAR'],
  CG: ['Congo', 'Congo Brazzaville', 'Congo Republic', 'Republic Congo'],
  CI: ["Cote d'Ivoire"],
  CN: ['PRC', "People's Republic of China"],
  CV: ['Cape Verde'],
  CZ: ['Czech Republic'],
  FM: ['FSM', 'Federated States of Micronesia'],
  GB: ['UK', 'Great Britain', 'Britain'],
  IE: ['Republic of Ireland', 'Eire'],
  KG: ['Kyrgyz Republic'],
  KN: ['St Kitts'],
  KP: ['DPRK'],
  KR: ['ROK', 'Republic of Korea'],
  LK: ['Ceylon'],
  MK: ['Macedonia', 'FYROM'],
  MM: ['Burma'],
  NL: ['Holland'],
  NZ: ['NZ'],
  PG: ['PNG', 'New Guinea'],
  PS: ['State of Palestine'],
  RU: ['Russian Federation'],
  SA: ['KSA'],
  SD: ['North Sudan'],
  SK: ['Slovak Republic'],
  ST: ['Sao Tome'],
  SZ: ['Swaziland'],
  TL: ['East Timor'],
  TR: ['Turkiye'],
  TT: ['Trinidad', 'Tobago'],
  TW: ['ROC', 'Republic of China'],
  US: ['USA', 'US', 'United States of America', 'America'],
  VA: ['Vatican', 'Holy See'],
  VC: ['St Vincent'],
};

/** Letters only, so accents, case, spaces, "the" and "Saint" or "St." make no difference. */
function nameKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.'’]/g, '')
    .replace(/[^a-z]+/g, ' ')
    .replace(/\bthe\b/g, ' ')
    .replace(/ /g, '')
    .replace(/^the/, '')
    .replace(/^saint/, 'st');
}

const CODE_BY_KEY = new Map<string, string>();
const NAME_BY_CODE = new Map(COUNTRIES.map((c) => [c.isoCode!, c.name]));
for (const { name, isoCode } of COUNTRIES) {
  for (const accepted of [name, ...(ALIASES[isoCode!] ?? [])]) {
    CODE_BY_KEY.set(nameKey(accepted), isoCode!);
    CODE_BY_KEY.set(nameKey(accepted.replace(/ and /g, ' ')), isoCode!);
  }
}

/** First words that players cut to one letter. */
const INITIALS: Record<string, string[]> = { d: ['Democratic'], e: ['East', 'Equatorial'], n: ['North'], s: ['South'] };

/** The country with exactly this name, or null. An initial stands for its word, or "S. Sudan" would pass for a typo in Sudan. */
export function exactCountry(text: string): string | null {
  const [, initial = '', rest] = /^\s*([a-z])[.\s]+([a-z]{2}.*)/i.exec(text) ?? [];
  const spellings = [text, ...(INITIALS[initial.toLowerCase()] ?? []).map((word) => `${word} ${rest}`)];
  return spellings.map((spelling) => CODE_BY_KEY.get(nameKey(spelling))).find((code) => code) ?? null;
}

/** Whether more typing could still lead to a country: "nigeri" can, "nigerp" cannot. */
export function continuesName(text: string): boolean {
  const key = nameKey(text);
  return key !== '' && [...CODE_BY_KEY.keys()].some((name) => name.length > key.length && name.startsWith(key));
}

/** Edits between two words; swapping two neighbouring letters counts as one. */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** Like `exactCountry`, but forgives one typo from 5 letters and two from 9, if only one country is that close. */
export function guessCountry(text: string): string | null {
  const exact = exactCountry(text);
  const key = nameKey(text);
  if (exact || key.length < 5) return exact;
  let best = key.length >= 9 ? 2 : 1;
  const close = new Set<string>();
  for (const [name, code] of CODE_BY_KEY) {
    if (name.length < 5 || Math.abs(name.length - key.length) > best) continue;
    const distance = editDistance(key, name);
    if (distance > best) continue;
    if (distance < best) close.clear();
    best = distance;
    close.add(code);
  }
  return close.size === 1 ? [...close][0] : null;
}

/** Countries for a search box: names that start with the text, then names that contain it, then a likely typo. */
export function searchCountries(text: string): string[] {
  const key = nameKey(text);
  if (key === '') return [];
  const starts = new Set<string>();
  const contains = new Set<string>();
  for (const [name, code] of CODE_BY_KEY) {
    if (name.startsWith(key)) starts.add(code);
    else if (key.length > 1 && name.includes(key)) contains.add(code);
  }
  const byName = (codes: Set<string>) => [...codes].sort((a, b) => NAME_BY_CODE.get(a)!.localeCompare(NAME_BY_CODE.get(b)!));
  const found = [...new Set([...byName(starts), ...byName(contains)])];
  const guess = found.length === 0 ? guessCountry(text) : null;
  return guess ? [guess] : found;
}
