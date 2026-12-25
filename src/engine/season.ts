import { FOOTBALLERS, POSITIONS } from '../data/footballers';
import type { City, Player, Position } from '../types/game';
import { playMatch, sideOf, tableOf, type CupMatch, type CupRow, type Side } from './cup';
import { createSeededRng, seededShuffle } from './daily';
import { FORMATIONS, squadReport, type SquadReport } from './football';

/*
 * A season: draft eleven footballers from lists of three without seeing a rating, then play fourteen matches. All of it
 * follows from the seed and the player's choices, so a run is stored as its choices, and a friend can get the same one.
 */

export const DIVISIONS = ['Top Flight', 'First Division', 'Second Division', 'County League', 'Town League', 'Park League'] as const;
/** 0 is the best. Everybody starts in the park. */
export const LOWEST_DIVISION = DIVISIONS.length - 1;
/** The Daily Season is played here by everybody. */
export const DAILY_DIVISION = 2;
export const SEASON_FORMATIONS = FORMATIONS[11];
/** How good the squads of a division are, as an average rating out of 500, from the top down. */
const LEVEL = [392, 378, 364, 344, 316, 286];
export const ROUNDS = 11;
export const OFFERS = 3;
export const MATCHDAYS = 14;
const SEATS = 8;
/** Before these the player chooses a plan. The last one decides many a season. */
export const BIG_MATCHES = [3, 8, 13];
/** The window opens before this matchday. */
export const WINDOW_BEFORE = 7;
export const PROMOTED = 3;
export const RELEGATED = 2;

/** Each beats the next, and the last beats the first. */
export const PLANS = ['attack', 'control', 'counter'] as const;
export type Plan = (typeof PLANS)[number];
export const PLAN_NAMES: Record<Plan, string> = { attack: 'All-out attack', control: 'Keep the ball', counter: 'Counter-attack' };
/** Attack runs into the counter, the counter has nothing to hit against a side that keeps the ball, and that side cannot live with the attack. */
export const beats = (plan: Plan): Plan => PLANS[(PLANS.indexOf(plan) + 1) % 3];
/** How often out of ten a rival keeps to its habit. */
export const HABIT = 7;
const PLAN_WON = 45;
const PLAN_LOST = -30;

export interface SeasonRun {
  seed: string;
  division: number;
  /** Which of `SEASON_FORMATIONS`. */
  formation: number;
  /** The offer taken in each round so far, 0 to 2. */
  picks: number[];
  /** The round whose list was sent back, once a season. */
  redrawn: number | null;
  /** The round in which the captain was signed. */
  captain: number | null;
  /** Null until the window opens, `false` if it closed without a deal, or who came for whom. */
  deal: { offer: number; out: number } | false | null;
  plans: Plan[];
  /** Set for the Daily Season. */
  dayKey?: string;
  /** The points a friend had with the same season. */
  target?: number;
}

export const newRun = (seed: string, division: number, formation: number, more: Pick<SeasonRun, 'dayKey' | 'target'> = {}): SeasonRun => ({
  seed, division, formation, picks: [], redrawn: null, captain: null, deal: null, plans: [], ...more,
});

export function dailyRun(dayKey: string): SeasonRun {
  const seed = `squadle-season-v1:${dayKey}`;
  return newRun(seed, DAILY_DIVISION, Math.floor(createSeededRng(`${seed}:shape`)() * SEASON_FORMATIONS.length), { dayKey });
}

const isIndex = (raw: unknown, size: number): raw is number => Number.isInteger(raw) && (raw as number) >= 0 && (raw as number) < size;

/** Whether something stored is a run this version can go on with. */
export function isRun(raw: unknown): raw is SeasonRun {
  const run = raw as Partial<SeasonRun> | null;
  return (
    typeof run?.seed === 'string' &&
    run.seed.length <= 60 &&
    isIndex(run.division, DIVISIONS.length) &&
    isIndex(run.formation, SEASON_FORMATIONS.length) &&
    Array.isArray(run.picks) && run.picks.length <= ROUNDS && run.picks.every((p) => isIndex(p, OFFERS)) &&
    (run.redrawn === null || isIndex(run.redrawn, ROUNDS)) &&
    (run.captain === null || isIndex(run.captain, ROUNDS)) &&
    (run.deal === null || run.deal === false || (isIndex(run.deal?.offer, OFFERS) && isIndex(run.deal?.out, ROUNDS))) &&
    Array.isArray(run.plans) && run.plans.length <= BIG_MATCHES.length && run.plans.every((p) => PLANS.includes(p))
  );
}

/** The position each round is about, in a different order every season. */
export function roundsOf({ seed, formation }: Pick<SeasonRun, 'seed' | 'formation'>): Position[] {
  const [DEF, MID, FWD] = SEASON_FORMATIONS[formation].split('-').map(Number);
  const places = { GK: 1, DEF, MID, FWD };
  return seededShuffle(POSITIONS.flatMap((p) => Array<Position>(places[p]).fill(p)), createSeededRng(`${seed}:rounds`));
}

/** Everybody of a position in the order the scouts find them. */
const foundAt = (seed: string, position: Position) =>
  seededShuffle(FOOTBALLERS.filter((f) => f.position === position), createSeededRng(`${seed}:${position}`));

/** The three on offer in a round. They do not depend on what was picked before, so friends really get the same lists. */
export function offersIn(run: SeasonRun, round: number): City[] {
  const rounds = roundsOf(run);
  const position = rounds[round];
  const turn = rounds.slice(0, round).filter((p) => p === position).length;
  const found = foundAt(run.seed, position);
  return run.redrawn === round ? found.slice(-OFFERS) : found.slice(turn * OFFERS, (turn + 1) * OFFERS);
}

/** Who is for sale halfway: one for each line, none of them seen before. */
export function windowOffers(run: SeasonRun): City[] {
  return (['DEF', 'MID', 'FWD'] as const).map((p) => foundAt(run.seed, p).at(-OFFERS - 1)!);
}

export const squadOf = (run: SeasonRun): City[] => run.picks.map((pick, round) => offersIn(run, round)[pick]);

/** The squad after the window. */
export function finalSquadOf(run: SeasonRun): City[] {
  const { deal } = run;
  return deal ? squadOf(run).map((card, i) => (i === deal.out ? windowOffers(run)[deal.offer] : card)) : squadOf(run);
}

const CLUBS = [
  'Harbour Town', 'Millbrook', 'Old Quarry', 'Eastgate', 'Lakeside', 'Northmoor', 'Kingsferry', 'Saltmarsh', 'Ironbridge Works', 'Fenwick Vale', 'Redcliff', 'Highfield Park',
  'Stonewall Rovers', 'Greenhithe', 'Westbury Lane', 'Coldwater', 'Riverside', 'Ashdown', 'Blackthorn', 'Summerhill',
];
/** The player's own seat in the table. */
export const YOU = 'you';

export interface Rival {
  id: string;
  name: string;
  habit: Plan;
}

const sideFrom = (id: string, cards: City[]): Side =>
  sideOf({ id, name: id, color: '', balance: 0, cities: cards.map((city) => ({ city, price: 0, lotNumber: 0, isFreeAutoAward: false, bidCount: 0 })) } satisfies Player, 11);

function rivalsOf(run: SeasonRun): (Rival & { side: Side })[] {
  const rng = createSeededRng(`${run.seed}:${run.division}:rivals`);
  const names = seededShuffle(CLUBS, rng);
  const mine = new Set([...squadOf(run), ...finalSquadOf(run)].map((c) => c.id));
  const free = FOOTBALLERS.filter((f) => !mine.has(f.id));
  const taken = new Set<string>();
  return Array.from({ length: SEATS - 1 }, (_, i) => {
    const target = LEVEL[run.division] + (i - 3) * 9; // some are better than others
    const [DEF, MID, FWD] = SEASON_FORMATIONS[Math.floor(rng() * SEASON_FORMATIONS.length)].split('-').map(Number);
    const cards = POSITIONS.flatMap((position) => {
      const wanted = { GK: 1, DEF, MID, FWD }[position];
      return Array.from({ length: wanted }, () => {
        const aim = target + (rng() - 0.5) * 120;
        const card = free.filter((f) => f.position === position && !taken.has(f.id)).reduce((a, b) => (Math.abs(b.total - aim) < Math.abs(a.total - aim) ? b : a));
        taken.add(card.id);
        return card;
      });
    });
    const id = `r${i}`;
    return { id, name: names[i], habit: PLANS[Math.floor(rng() * 3)], side: sideFrom(id, cards) };
  });
}

/** Who meets whom on each matchday: everybody twice, once at home. */
function fixtures(): [string, string][][] {
  const ids = [YOU, ...Array.from({ length: SEATS - 1 }, (_, i) => `r${i}`)];
  const half = Array.from({ length: SEATS - 1 }, (_, day) => {
    const ring = [ids[0], ...ids.slice(1).map((_, i) => ids[1 + ((i + day) % (SEATS - 1))])];
    return Array.from({ length: SEATS / 2 }, (_, i): [string, string] => ((day + i) % 2 ? [ring[i], ring[SEATS - 1 - i]] : [ring[SEATS - 1 - i], ring[i]]));
  });
  return [...half, ...half.map((day) => day.map(([home, away]): [string, string] => [away, home]))];
}
const FIXTURES = fixtures();

export interface Played {
  match: CupMatch;
  rival: Rival;
  /** The rival's plan in a big match. */
  theirs?: Plan;
}

export type SeasonStage = 'draft' | 'captain' | 'window' | 'plan' | 'done';

export interface SeasonState {
  stage: SeasonStage;
  rivals: Rival[];
  /** The player's own matches so far, in order. */
  played: Played[];
  /** Best first, as it stands. */
  table: CupRow[];
  /** The rival of the big match that waits for a plan. */
  next: { rival: Rival; isHome: boolean } | null;
}

/** The captain counts twice when the squad is weighed. */
function mySide(cards: City[], captain: City | undefined): Side {
  const side = sideFrom(YOU, cards);
  const spot = side.spots.find((s) => s.card === captain);
  if (!spot) return side;
  const lift = ((spot.card.total * spot.fit - 330) * 1.6) / cards.length;
  return { ...side, attack: side.attack + lift, defence: side.defence + lift };
}

/** Plays as far as the choices reach. */
export function playSeason(run: SeasonRun): SeasonState {
  if (run.picks.length < ROUNDS) return { stage: 'draft', rivals: [], played: [], table: [], next: null };
  const rivals = rivalsOf(run);
  const sides = new Map(rivals.map((r) => [r.id, r.side]));
  const results: CupMatch[] = [];
  const played: Played[] = [];
  const plain = (r: Rival): Rival => ({ id: r.id, name: r.name, habit: r.habit });
  const stateAt = (stage: SeasonStage, next: SeasonState['next'] = null): SeasonState => ({ stage, rivals: rivals.map(plain), played, table: tableOf([YOU, ...rivals.map((r) => r.id)], results), next });
  if (run.captain === null) return stateAt('captain');

  const first = squadOf(run);
  const last = finalSquadOf(run);
  const before = mySide(first, first[run.captain]);
  const after = mySide(last, last[run.captain]);
  let big = 0;
  for (const [day, matches] of FIXTURES.entries()) {
    if (day === WINDOW_BEFORE && run.deal === null) return stateAt('window');
    const isBig = BIG_MATCHES.includes(day);
    const [myHome, myAway] = matches.find((m) => m.includes(YOU))!;
    const rival = rivals.find((r) => r.id === (myHome === YOU ? myAway : myHome))!;
    if (isBig && big >= run.plans.length) return stateAt('plan', { rival: plain(rival), isHome: myHome === YOU });
    for (const [homeId, awayId] of matches) {
      const rng = createSeededRng(`${run.seed}:${run.division}:${day}:${homeId}`);
      const isMine = homeId === YOU || awayId === YOU;
      let own = day < WINDOW_BEFORE ? before : after;
      let theirs: Plan | undefined;
      if (isMine && isBig) {
        const plan = run.plans[big++];
        const others = PLANS.filter((p) => p !== rival.habit);
        theirs = rng() * 10 < HABIT ? rival.habit : others[Math.floor(rng() * 2)];
        const lift = beats(plan) === theirs ? PLAN_WON : beats(theirs) === plan ? PLAN_LOST : 0;
        own = { ...own, attack: own.attack + lift, defence: own.defence + lift };
      }
      const side = (id: string) => (id === YOU ? own : sides.get(id)!);
      const match = playMatch(side(homeId), side(awayId), rng);
      results.push(match);
      if (isMine) played.push({ match, rival: plain(rival), ...(theirs && { theirs }) });
    }
  }
  return stateAt('done');
}

/** W, D or L of a match, for the player. */
export function outcomeOf({ homeId, score }: CupMatch): 'W' | 'D' | 'L' {
  const [own, other] = homeId === YOU ? score : [score[1], score[0]];
  return own > other ? 'W' : own === other ? 'D' : 'L';
}

export interface SeasonSummary {
  row: CupRow;
  place: number;
  /** Where the career goes on. */
  nextDivision: number;
  report: SquadReport;
  squad: City[];
  /** The player's scorers, best first. */
  scorers: { card: City; goals: number; assists: number }[];
}

export function summaryOf(run: SeasonRun, state = playSeason(run)): SeasonSummary | null {
  if (state.stage !== 'done') return null;
  const place = state.table.findIndex((r) => r.playerId === YOU) + 1;
  const squad = finalSquadOf(run);
  const goals = state.played.flatMap(({ match }) => match.goals.filter((g) => g.playerId === YOU));
  const everybody = [...new Set([...squad, ...squadOf(run)])];
  const scorers = everybody
    .map((card) => ({ card, goals: goals.filter((g) => g.scorer === card.name).length, assists: goals.filter((g) => g.assist === card.name).length }))
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || b.card.total - a.card.total);
  return {
    row: state.table[place - 1],
    place,
    nextDivision: place <= PROMOTED ? Math.max(0, run.division - 1) : place > SEATS - RELEGATED ? Math.min(LOWEST_DIVISION, run.division + 1) : run.division,
    report: squadReport(squad, 11, () => true),
    squad,
    scorers,
  };
}

/** A season in a link: enough for the same lists and the same rivals. */
export function challengeCode(run: SeasonRun, points: number): string {
  return [run.seed, run.division, run.formation, points].join('-');
}
export function readChallengeCode(raw: string): SeasonRun | null {
  const match = /^([a-z0-9]{6,16})-([0-5])-([0-5])-(\d{1,2})$/.exec(raw);
  return match && Number(match[4]) <= MATCHDAYS * 3 ? newRun(match[1], Number(match[2]), Number(match[3]), { target: Number(match[4]) }) : null;
}
