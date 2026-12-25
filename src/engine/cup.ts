import type { Player } from '../types/game';
import { createSeededRng } from './daily';
import { squadReport, isSquadSize, type LineUpSpot } from './football';

/*
 * After a Squadle auction the squads play each other. It is a bonus: the auction is won on ratings, the cup on ratings
 * and luck. Everything follows from the squads and a round number, so every screen of a room sees the same cup.
 */

export interface CupGoal {
  minute: number;
  /** The manager whose squad scored. */
  playerId: string;
  scorer: string;
  assist: string | null;
}

export interface CupMatch {
  homeId: string;
  awayId: string;
  score: [home: number, away: number];
  goals: CupGoal[];
  /** Only in a final that was level after extra time. */
  penalties?: [home: number, away: number];
}

export interface CupRow {
  playerId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  points: number;
}

export interface Cup {
  /** Best first. Empty with two managers, who go straight to the final. */
  table: CupRow[];
  league: CupMatch[];
  final: CupMatch;
  winnerId: string;
  topScorer: { name: string; playerId: string; goals: number } | null;
}

export interface Side {
  id: string;
  spots: LineUpSpot[];
  attack: number;
  defence: number;
}

const ATTACK = { GK: 0, DEF: 0.15, MID: 0.55, FWD: 1 };
const DEFENCE = { GK: 1, DEF: 0.8, MID: 0.35, FWD: 0 };
const SCORES = { GK: 0.01, DEF: 0.15, MID: 0.5, FWD: 1 };
const ASSISTS = { GK: 0.03, DEF: 0.35, MID: 1, FWD: 0.7 };
/** Goals an average attack scores against an average defence. */
const USUAL_GOALS = 1.4;
/** The lower, the surer the better squad wins. */
const LUCK = 150;

export function sideOf(player: Player, size: number): Side {
  const cards = player.cities.map((c) => c.city);
  const { spots, chemistry } = squadReport(cards, isSquadSize(size) ? size : 5);
  const average = (weights: typeof ATTACK) => {
    const total = spots.reduce((sum, s) => sum + weights[s.position], 0);
    return total > 0 ? spots.reduce((sum, s) => sum + weights[s.position] * s.card.total * s.fit, 0) / total : 0;
  };
  const spirit = chemistry / Math.max(1, cards.length);
  return { id: player.id, spots, attack: average(ATTACK) + spirit, defence: average(DEFENCE) + spirit };
}

/** One of the squad, more likely the higher `weight` says. */
function draw(spots: LineUpSpot[], weight: (spot: LineUpSpot) => number, rng: () => number): LineUpSpot | null {
  let left = rng() * spots.reduce((sum, s) => sum + weight(s), 0);
  return spots.find((s) => (left -= weight(s)) <= 0) ?? spots.at(-1) ?? null;
}

/** Knuth's way to a Poisson number: how often something happens that happens `mean` times on average. */
function howMany(mean: number, rng: () => number): number {
  const limit = Math.exp(-mean);
  let n = 0;
  for (let p = rng(); p > limit && n < 9; p *= rng()) n++;
  return n;
}

function goalsOf(side: Side, against: Side, from: number, to: number, rng: () => number): CupGoal[] {
  const mean = Math.max(0.15, Math.min(4.5, USUAL_GOALS * Math.exp((side.attack - against.defence) / LUCK))) * ((to - from) / 90);
  return Array.from({ length: howMany(mean, rng) }, () => {
    const scorer = draw(side.spots, (s) => SCORES[s.position] * s.card.scores[3] ** 1.5, rng);
    const others = side.spots.filter((s) => s !== scorer);
    const assist = rng() < 0.72 ? draw(others, (s) => ASSISTS[s.position] * s.card.scores[1] ** 1.5, rng) : null;
    return { minute: from + 1 + Math.floor(rng() * (to - from)), playerId: side.id, scorer: scorer?.card.name ?? '', assist: assist?.card.name ?? null };
  });
}

/** Five each, then one each until somebody misses alone. */
function shootOut(rng: () => number): [number, number] {
  const score: [number, number] = [0, 0];
  for (let kick = 1; kick <= 30; kick++) {
    if (rng() < 0.76) score[0]++;
    if (kick <= 5 && Math.abs(score[0] - score[1]) > 5 - kick + 1) break;
    if (rng() < 0.76) score[1]++;
    if (kick >= 5 ? score[0] !== score[1] : Math.abs(score[0] - score[1]) > 5 - kick) break;
  }
  if (score[0] === score[1]) score[rng() < 0.5 ? 0 : 1]++;
  return score;
}

export function playMatch(home: Side, away: Side, rng: () => number, isFinal = false): CupMatch {
  const goals = [...goalsOf(home, away, 0, 90, rng), ...goalsOf(away, home, 0, 90, rng)];
  const scoreOf = (): [number, number] => [goals.filter((g) => g.playerId === home.id).length, goals.filter((g) => g.playerId === away.id).length];
  const isLevel = () => scoreOf()[0] === scoreOf()[1];
  if (isFinal && isLevel()) goals.push(...goalsOf(home, away, 90, 120, rng), ...goalsOf(away, home, 90, 120, rng));
  goals.sort((a, b) => a.minute - b.minute);
  return { homeId: home.id, awayId: away.id, score: scoreOf(), goals, ...(isFinal && isLevel() && { penalties: shootOut(rng) }) };
}

export function winnerOf({ homeId, awayId, score, penalties }: CupMatch): string | null {
  const [home, away] = penalties ?? score;
  return home === away ? null : home > away ? homeId : awayId;
}

export function tableOf(ids: string[], matches: CupMatch[]): CupRow[] {
  const rows = ids.map((playerId): CupRow => {
    const row = { playerId, played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0, points: 0 };
    for (const match of matches) {
      if (match.homeId !== playerId && match.awayId !== playerId) continue;
      const [own, other] = match.homeId === playerId ? match.score : [match.score[1], match.score[0]];
      row.played++;
      row.scored += own;
      row.conceded += other;
      if (own > other) row.won++;
      else if (own === other) row.drawn++;
      else row.lost++;
    }
    return { ...row, points: row.won * 3 + row.drawn };
  });
  return rows.sort((a, b) => b.points - a.points || b.scored - b.conceded - (a.scored - a.conceded) || b.scored - a.scored); // level rows stay in seat order
}

/** Everybody plays everybody once, and the best two meet in the final. */
export function playCup(players: Player[], size: number, round = 0): Cup | null {
  const sides = players.filter((p) => p.cities.length > 0).map((p) => sideOf(p, size));
  if (sides.length < 2) return null;
  const rng = createSeededRng(`squadle-cup:${round}:${players.map((p) => p.cities.map((c) => c.city.id).join()).join('|')}`);
  const league = sides.length === 2 ? [] : sides.flatMap((home, i) => sides.slice(i + 1).map((away) => playMatch(home, away, rng)));
  const table = league.length > 0 ? tableOf(sides.map((s) => s.id), league) : [];
  const [first, second] = table.length > 0 ? table.slice(0, 2).map((row) => sides.find((s) => s.id === row.playerId)!) : sides;
  const final = playMatch(first, second, rng, true);

  const tally = new Map<string, { name: string; playerId: string; goals: number }>();
  for (const { scorer, playerId } of [...league, final].flatMap((m) => m.goals)) {
    const key = `${playerId}:${scorer}`;
    tally.set(key, { name: scorer, playerId, goals: (tally.get(key)?.goals ?? 0) + 1 });
  }
  const topScorer = [...tally.values()].reduce<Cup['topScorer']>((best, s) => (s.goals > (best?.goals ?? 0) ? s : best), null);
  return { table, league, final, winnerId: winnerOf(final)!, topScorer };
}
