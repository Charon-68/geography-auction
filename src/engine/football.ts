import { FOOTBALLERS, POSITIONS } from '../data/footballers';
import type { AuctionGameState, City, CommissionId, Era, Player, Position } from '../types/game';
import { getEligiblePlayers, shuffle } from './auction';
import { applyCommission } from './commissions';

/*
 * What makes Squadle more than an auction of names: a squad needs a goalkeeper and a shape. The manager in here always
 * picks the best line-up, so nobody has to arrange anything, but a player out of position is worth less, and players who
 * share a club or a country are worth a little more. Everything else is the same auction as with cities.
 */

export const ERAS: Era[] = ['all', 'modern', 'legends'];
export const isEra = (raw: unknown): raw is Era => ERAS.includes(raw as Era);

/** Outfield shapes by the number of players in a squad. The goalkeeper comes on top. */
export const FORMATIONS = {
  5: ['1-2-1', '2-1-1', '1-1-2'],
  7: ['2-3-1', '3-2-1', '2-2-2', '3-1-2'],
  11: ['4-3-3', '4-4-2', '3-5-2', '4-5-1', '3-4-3', '5-3-2'],
} as const;
export type SquadSize = keyof typeof FORMATIONS;
export const SQUAD_SIZES: SquadSize[] = [5, 7, 11];
/** The Daily hands out three players a side, too few for a line-up: there only the ratings count. */
export const isSquadSize = (picks: number): picks is SquadSize => SQUAD_SIZES.includes(picks as SquadSize);
export const nearestSquadSize = (picks: number): SquadSize => (picks <= 5 ? 5 : picks <= 8 ? 7 : 11);

type Shape = Record<Position, number>;
const shapeOf = (formation: string): Shape => {
  const [DEF, MID, FWD] = formation.split('-').map(Number);
  return { GK: 1, DEF, MID, FWD };
};

/** Points out of 500 for each link, and the most links that count for one player. */
export const LINK_POINTS = 5;
export const MAX_LINKS = 3;

/** How much of a rating is left in a position: all of it, or less the further away it is from home. */
export function fitIn(card: City, position: Position): number {
  if (card.position === position || card.alsoPlays === position) return 1;
  if (card.position === 'GK' || position === 'GK') return 0.35;
  const steps = (from: Position) => Math.abs(POSITIONS.indexOf(from) - POSITIONS.indexOf(position));
  return Math.min(steps(card.position!), card.alsoPlays ? steps(card.alsoPlays) : 9) === 1 ? 0.85 : 0.65;
}

/** What two players have in common, or null. */
export function linkBetween(a: City, b: City): string | null {
  const club = a.clubs?.find((c) => b.clubs?.includes(c));
  return club ?? (a.country === b.country ? a.country : null);
}

export interface LineUpSpot {
  card: City;
  position: Position;
  fit: number;
  /** Teammates who share a club or a country. Only the first few count. */
  links: number;
}

export interface SquadReport {
  formation: string;
  spots: LineUpSpot[];
  /** Places nobody fills yet, in this formation. */
  open: Shape;
  /** Sum of the ratings, before anything else counts. */
  ratings: number;
  /** What players out of position cost, as a number from 0 up. */
  misfit: number;
  chemistry: number;
  /** Never more than a full squad of perfect players. */
  total: number;
}

/** A sealed card counts as an average one, or the line-up would give away who is good. */
const UNKNOWN = 300;

/** The best way to line up these players in one formation, by what is left of their ratings. */
function fill(cards: City[], shape: Shape, worth: (card: City) => number): { value: number; positions: Position[] } {
  interface Step {
    value: number;
    position: Position;
    before: Step | null;
  }
  const room = POSITIONS.map((p) => shape[p]);
  // A state is how many of each position are taken, as the digits of one number to the base 8.
  let states = new Map<number, Step | null>([[0, null]]);
  for (const card of cards) {
    const rating = worth(card);
    const values = POSITIONS.map((position) => rating * fitIn(card, position));
    const next: typeof states = new Map();
    for (const [taken, before] of states) {
      for (const [i, position] of POSITIONS.entries()) {
        if (((taken >> (3 * i)) & 7) === room[i]) continue;
        const value = (before?.value ?? 0) + values[i];
        const key = taken + (1 << (3 * i));
        if (value > (next.get(key)?.value ?? -1)) next.set(key, { value, position, before });
      }
    }
    states = next;
  }
  let step = [...states.values()].reduce((best, s) => ((s?.value ?? 0) > (best?.value ?? 0) ? s : best));
  const value = step?.value ?? 0;
  const positions: Position[] = [];
  for (; step; step = step.before) positions.unshift(step.position);
  return { value, positions };
}

/** Lines up a squad, whole or not, and adds it up. `isOpen` says which ratings may be used. */
export function squadReport(cards: City[], size: SquadSize, isOpen: (card: City) => boolean = (card) => card.total > 0, onlyShape?: Shape): SquadReport {
  const worth = (card: City) => (isOpen(card) ? card.total : UNKNOWN);
  const formations: readonly string[] = onlyShape ? [`${onlyShape.DEF}-${onlyShape.MID}-${onlyShape.FWD}`] : FORMATIONS[size];
  const best = formations
    .map((formation) => ({ formation, ...fill(cards, shapeOf(formation), worth) }))
    .reduce((a, b) => (b.value > a.value + 0.001 ? b : a));
  const open = shapeOf(best.formation);
  const spots = cards.map((card, i): LineUpSpot => {
    const position = best.positions[i];
    open[position]--;
    const links = cards.filter((other) => other !== card && linkBetween(card, other)).length;
    return { card, position, fit: fitIn(card, position), links };
  });
  const counting = spots.filter(({ card }) => isOpen(card));
  const ratings = counting.reduce((sum, { card }) => sum + card.total, 0);
  const played = counting.reduce((sum, { card, fit }) => sum + Math.round(card.total * fit), 0);
  const known = counting.map(({ card }) => card);
  const chemistry = known.reduce((sum, card) => sum + LINK_POINTS * Math.min(MAX_LINKS, known.filter((other) => other !== card && linkBetween(card, other)).length), 0);
  return { formation: best.formation, spots, open, ratings, misfit: ratings - played, chemistry, total: Math.min(size * 500, played + chemistry) };
}

const isSquad = (cards: City[], picks: number): picks is SquadSize => isSquadSize(picks) && cards.every((c) => c.kind === 'footballer');

/** What a player's lots add up to: the squad's score with footballers, the plain sum with places. */
export function portfolioScore(cards: City[], picks: number): number {
  return cards.length > 0 && isSquad(cards, picks) ? squadReport(cards, picks).total : cards.reduce((sum, c) => sum + c.total, 0);
}

/** The line-up behind a score, or null where there is none. */
export function reportFor(cards: City[], picks: number, isOpen?: (card: City) => boolean): SquadReport | null {
  return isSquad(cards, picks) ? squadReport(cards, picks, isOpen) : null;
}

/** What one more player would mean for a squad. Built from what everybody can see, never from ratings. */
export interface Outlook {
  position: Position;
  fit: number;
  /** Squad mates the player has something in common with. */
  links: { name: string; through: string }[];
}

/** Null once the squad is full. */
export function outlookFor(squad: City[], card: City, size: SquadSize): Outlook | null {
  if (squad.length >= size) return null;
  const { spots } = squadReport([...squad, card], size, () => false);
  const { position, fit } = spots.at(-1)!;
  return { position, fit, links: squad.flatMap((mate) => ((through) => (through ? [{ name: mate.name, through }] : []))(linkBetween(card, mate))) };
}

/** The same card with the rating it would have in this squad, for a computer player to judge. */
export function asValuedBy(player: Player, card: City, picks: number): City {
  const outlook = card.kind === 'footballer' && isSquadSize(picks) && outlookFor(player.cities.map((c) => c.city), card, picks);
  if (!outlook) return card;
  return { ...card, total: Math.round(card.total * outlook.fit) + 2 * LINK_POINTS * Math.min(MAX_LINKS, outlook.links.length) }; // a link counts at both ends
}

export const footballPool = (era: Era = 'all'): City[] => (era === 'all' ? FOOTBALLERS : FOOTBALLERS.filter((f) => f.era === era));

/** Share of each position, from the weakest up, that a Hot Potato deck is drawn from. */
const WEAK_SHARE = 0.4;

/**
 * A deck with exactly as many of each position as the table can line up, so there is one goalkeeper for everybody and no
 * second one. Within a position a third each comes from the best, the middle and the rest.
 */
export function buildSquadDeck(playerCount: number, size: SquadSize, commission: CommissionId, era: Era = 'all', weakOnly = false): { deck: City[]; reserveDeck: City[] } {
  const pool = applyCommission(footballPool(era), commission);
  const shapes = shuffle([...FORMATIONS[size]]);
  const deck = POSITIONS.flatMap((position) => {
    const needed = Array.from({ length: playerCount }, (_, i) => shapeOf(shapes[i % shapes.length])[position]).reduce((a, b) => a + b, 0);
    const ranked = pool.filter((c) => c.position === position).sort((a, b) => b.total - a.total);
    if (weakOnly) return shuffle(ranked.slice(-Math.max(needed, Math.ceil(ranked.length * WEAK_SHARE)))).slice(0, needed);
    const third = Math.ceil(ranked.length / 3);
    const tiers = [0, 1, 2].map((i) => shuffle(ranked.slice(i * third, (i + 1) * third)));
    const start = Math.floor(Math.random() * 3); // or the only goalkeeper of a short deck would always be a great one
    return Array.from({ length: needed }, (_, i) => {
      const order = [0, 1, 2].map((k) => tiers[(start + i + k) % 3]);
      return order.find((tier) => tier.length > 0)!.pop()!;
    });
  });
  const used = new Set(deck.map((c) => c.id));
  return { deck: shuffle(deck), reserveDeck: shuffle(pool.filter((c) => !used.has(c.id))) };
}

/** How many of each position this squad still has room for. */
export function openPlaces(cards: City[], size: SquadSize): Shape {
  return squadReport(cards, size, () => false).open;
}

/** Once lots have gone unsold, the deck runs short. Whoever comes out of the reserve is somebody a squad still needs. */
export function neededFirst(state: Pick<AuctionGameState, 'players' | 'citiesPerPlayer' | 'deck' | 'reserveDeck'>): City[] {
  const { players, citiesPerPlayer: size, deck, reserveDeck } = state;
  if (deck.length > 0 || !isSquadSize(size)) return reserveDeck;
  const open = getEligiblePlayers(players, size).map((p) => openPlaces(p.cities.map((c) => c.city), size));
  const i = reserveDeck.findIndex((c) => open.some((places) => places[c.position!] > 0));
  return i > 0 ? [reserveDeck[i], ...reserveDeck.slice(0, i), ...reserveDeck.slice(i + 1)] : reserveDeck;
}

/** Free players for the places still open in a squad, each from the weaker half of their position. */
export function pickForSquad(cards: City[], size: SquadSize, count: number, deck: City[], reserveDeck: City[]): { awarded: City[]; deck: City[]; reserveDeck: City[] } {
  const awarded: City[] = [];
  const left = [...deck, ...reserveDeck];
  while (awarded.length < count && awarded.length < left.length) {
    const open = openPlaces([...cards, ...awarded], size);
    const free = left.filter((c) => !awarded.includes(c)).sort((a, b) => a.total - b.total);
    const wanted = POSITIONS.filter((p) => open[p] > 0).map((p) => free.filter((c) => c.position === p)).find((group) => group.length > 0) ?? free;
    awarded.push(shuffle(wanted.slice(0, Math.ceil(wanted.length / 2)))[0]);
  }
  const isLeft = (c: City) => !awarded.includes(c);
  return { awarded, deck: deck.filter(isLeft), reserveDeck: reserveDeck.filter(isLeft) };
}
