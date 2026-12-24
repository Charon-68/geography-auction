import { COUNTRIES } from '../data/countries';
import { COUNTRY_FACTS } from '../data/countryFacts';
import { seededShuffle } from './daily';
import type { Question, QuickMode } from './mapple';

type Rng = () => number;

const NAMES = new Map(COUNTRIES.map((c) => [c.isoCode!, c.name]));
const CONTINENTS = new Map(COUNTRIES.map((c) => [c.isoCode!, c.region]));
/** Best known first, by the game's own scores for tourism and influence. */
const BY_FAME = [...COUNTRIES].sort((a, b) => b.scores[7] + b.scores[8] - a.scores[7] - a.scores[8]).map((c) => c.isoCode!);

/** Pairs that no question is about: the border is disputed, overseas, too new, too short for our map or not what people know. */
export const NOT_ASKED: ReadonlySet<string> = new Set([
  'BR-FR', 'FR-SR', 'ES-MA', 'CU-US', 'CA-DK', 'FR-NL', 'ES-GB', 'CY-GB', 'AL-RS', 'AF-IN', 'MA-MR', 'NA-ZW', 'MY-SG', 'BH-SA', 'BW-ZM',
]);
/** Only on the Caspian Sea: a coast to some, none to others. */
const CASPIAN = ['AZ', 'KZ', 'TM'];
/** An island on the map, with a land border in real life. */
const NOT_ALONE = ['CU', 'CY'];
const TWO_CONTINENTS = ['RU', 'TR', 'EG', 'KZ', 'CY', 'GE', 'AM', 'AZ', 'ID', 'TL'];
/** How far apart two figures in one list must be. Sources differ by up to 1.3 times on the size of a country. */
export const MIN_RATIO = 1.4;

const facts = (code: string) => COUNTRY_FACTS[code];
const isAsked = (a: string, b: string) => !NOT_ASKED.has(a < b ? `${a}-${b}` : `${b}-${a}`);
const neighboursOf = (code: string) => facts(code).neighbours.filter((other) => isAsked(code, other));
/** Neighbours of the neighbours: the wrong answers that take some thought. */
const nearOf = (code: string) =>
  [...new Set(neighboursOf(code).flatMap(neighboursOf))].filter((c) => c !== code && !facts(code).neighbours.includes(c) && isAsked(code, c));

function borderQuestions(rng: Rng): Question[] {
  const used = new Set<string>();
  const isFree = (code: string) => !used.has(code);
  return Array.from({ length: 10 }, (_, i) => {
    const pool = BY_FAME.slice(0, i < 3 ? 40 : i < 7 ? 90 : undefined);
    const of = seededShuffle(pool.filter((c) => isFree(c) && neighboursOf(c).some(isFree)), rng)[0];
    const right = seededShuffle(neighboursOf(of).filter(isFree), rng);
    const code = right.find((c) => pool.includes(c)) ?? right[0];
    const near = seededShuffle(nearOf(of), rng).slice(0, i < 3 ? 1 : i < 7 ? 2 : 3);
    const far = seededShuffle(pool.filter((c) => c !== of && !facts(of).neighbours.includes(c) && isAsked(of, c)), rng);
    used.add(of).add(code);
    return { kind: 'border', of, code, options: seededShuffle([code, ...new Set([...near, ...far])].slice(0, 4), rng) };
  });
}

const RULES: NonNullable<Question['rule']>[] = [
  'landlocked', 'landlocked', 'coast', 'alone', 'alone', 'continent', 'continent', 'continent', 'touch', 'touch',
];

function oddQuestions(rng: Rng): Question[] {
  const used = new Set<string>();
  return seededShuffle(RULES, rng).map((rule, i) => {
    let pool = BY_FAME.slice(0, i < 3 ? 90 : i < 7 ? 130 : undefined).filter((c) => !used.has(c));
    let of: string | undefined;
    let fits: (code: string) => boolean;
    if (rule === 'continent') {
      pool = pool.filter((c) => !TWO_CONTINENTS.includes(c));
      of = seededShuffle([...new Set(CONTINENTS.values())], rng).find((name) => pool.filter((c) => CONTINENTS.get(c) === name).length >= 3)!;
      fits = (c) => CONTINENTS.get(c) === of;
    } else if (rule === 'touch') {
      const middle = seededShuffle(pool.filter((c) => neighboursOf(c).filter((o) => !used.has(o)).length >= 3), rng)[0];
      of = middle;
      pool = BY_FAME.filter((c) => !used.has(c) && c !== middle && isAsked(c, middle));
      fits = (c) => facts(middle).neighbours.includes(c);
    } else {
      pool = pool.filter((c) => !(rule === 'alone' ? NOT_ALONE : CASPIAN).includes(c));
      fits = (c) => (rule === 'alone' ? facts(c).neighbours.length === 0 : facts(c).landlocked === (rule === 'landlocked'));
    }
    const three = seededShuffle(pool.filter(fits), rng).slice(0, 3);
    const others = seededShuffle(pool.filter((c) => !fits(c)), rng);
    const near = rule === 'touch' ? nearOf(of!) : [];
    const code = others.find((c) => near.includes(c)) ?? others[0];
    [code, ...three].forEach((c) => used.add(c));
    return { kind: 'odd', rule, code, options: seededShuffle([code, ...three], rng), ...(of && { of }) };
  });
}

function orderQuestions(rng: Rng): Question[] {
  const used = new Set<string>();
  return (['size', 'people'] as const).flatMap((by) => {
    const value = (code: string) => facts(code)[by];
    const isClear = (a: string, b: string) => Math.max(value(a), value(b)) >= MIN_RATIO * Math.min(value(a), value(b));
    const placed: string[] = [];
    const questions: Question[] = [];
    for (let i = 0; i < 6; i++) {
      const code = seededShuffle(BY_FAME.slice(0, i < 4 ? 60 : 110), rng).find((c) => !used.has(c) && placed.every((other) => isClear(c, other)))!;
      const below = placed.findIndex((other) => value(other) < value(code));
      // The first country of a round is there to compare with.
      if (i > 0) questions.push({ kind: 'order', by, code, placed: [...placed], answer: placed[below] ?? code });
      placed.splice(below < 0 ? placed.length : below, 0, code);
      used.add(code);
    }
    return questions;
  });
}

const MAKERS: Record<QuickMode, (rng: Rng) => Question[]> = { border: borderQuestions, odd: oddQuestions, order: orderQuestions };

/** The ten questions of a quick game. Changing how `rng` is used changes games already started. */
export function quickQuestions(mode: QuickMode, rng: Rng): Question[] {
  return MAKERS[mode](rng);
}

const nameOf = (code: string) => NAMES.get(code)!;

export function promptOf({ kind, code, of = '', rule }: Question): string {
  if (kind === 'border') return `Which of these touches ${nameOf(of)}?`;
  if (kind === 'order') return `Where does ${nameOf(code)} go?`;
  switch (rule) {
    case 'landlocked':
      return 'Three of these have no coast. Which one does?';
    case 'coast':
      return 'Three of these have a coast. Which one does not?';
    case 'alone':
      return 'Three of these have no land border. Which one does?';
    case 'touch':
      return `Three of these touch ${nameOf(of)}. Which one does not?`;
    default:
      return `Three of these are in ${of}. Which one is not?`;
  }
}

function listNeighbours(code: string): string {
  const names = neighboursOf(code).map(nameOf);
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/** Why the right answer is right. */
export function reasonOf({ kind, code, of = '', rule, by = 'size' }: Question): string {
  const name = nameOf(code);
  if (kind === 'border') return `${name} touches ${nameOf(of)}.`;
  if (kind === 'order') return `${name}: ${figureOf(code, by)}.`;
  switch (rule) {
    case 'landlocked':
      return `${name} has a coast.`;
    case 'coast':
      return `${name} has no coast.`;
    case 'alone':
      return `${name} touches ${listNeighbours(code)}.`;
    case 'touch':
      return `${name} does not touch ${nameOf(of)}.`;
    default:
      return `${name} is in ${CONTINENTS.get(code)}.`;
  }
}

const FIGURES = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 });

/** "583,000 km²" or "57.5 million people". */
export function figureOf(code: string, by: 'size' | 'people'): string {
  const value = facts(code)[by];
  if (by === 'size') return `${FIGURES.format(value)} km²`;
  // Three digits first, so 999,999 becomes a million and not "1,000,000".
  const people = Number(value.toPrecision(3));
  if (people >= 1e9) return `${FIGURES.format(people / 1e9)} billion people`;
  return people >= 1e6 ? `${FIGURES.format(people / 1e6)} million people` : `${FIGURES.format(people)} people`;
}
