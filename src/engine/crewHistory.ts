import {
  addDays, clock, daysOf, dayClosesAt, GAME_IDS, gameInfo, gamesOf, isWeekClosed, nextChoiceWeek, nightView, SEASON_WEEKS, seasonTable, weekOf, weekTable,
  type Crew, type CrewWeek, type GameId, type Result, type SeasonRow, type WeekRow,
} from './crew';

/* Everything a crew remembers: how each friend plays, who won what, and the titles of the last week. */

const RECENT_DAYS = 14;
/** So many earlier weeks make an average worth climbing above. */
const WEEKS_FOR_AVERAGE = 2;

export interface FriendStats {
  uid: string;
  /** The last 14 days, oldest first, with how many of the three games they played. */
  recent: { dayKey: string; played: number }[];
  /** Days in a row with at least one game. Today does not break it. */
  streak: number;
  /** In each game's own terms. The average leaves out failed puzzles and is missing when there is nothing else. */
  games: { game: GameId; played: number; failed: number; average?: string; best?: string }[];
  /** The viewer against them, over every game both have played. Missing on the viewer's own page. */
  versus?: { won: number; lost: number; tied: number };
}
export interface Titles {
  monday: string;
  /** Most points. */
  crown: string[];
  points: number;
  /** Played all 21 games. */
  everyPort: string[];
  /** Furthest above their own average, and by how much. */
  climber: string[];
  climb: number;
}
export interface CrewHistory {
  friends: FriendStats[];
  records: { uid: string; name: string; seasons: number; weeks: number; nights: number }[];
  /** Missing until the first week has closed. */
  titles?: Titles;
  /** Finished seasons, the latest first. */
  seasons: { number: number; weeks: string[]; rows: SeasonRow[] }[];
}

/** Every week from the crew's first to the one going on now. */
export function allWeeks(crew: Crew, now: number): string[] {
  const weeks: string[] = [];
  for (let week = crew.startedWeek; week < nextChoiceWeek(now); week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

const winnersOf = (rows: { uid: string; place: number; points: number }[]) => rows.filter((r) => r.place === 1 && r.points > 0).map((r) => r.uid);

/** An average of values, turned back into the number that game shows. */
function averageText(game: GameId, mean: number): string {
  const { fewer, isTime, max } = gameInfo(game);
  const shown = game === 'meridian' ? mean / 5 : fewer === undefined ? mean : fewer - mean;
  return isTime ? clock(Math.round(shown)) : shown.toLocaleString('en-US', { maximumFractionDigits: max <= 30 ? 1 : 0 });
}

function titlesOf(crew: Crew, weeks: Record<string, CrewWeek>, tables: { week: string; rows: WeekRow[] }[]): Titles | undefined {
  const last = tables.at(-1);
  if (!last) return undefined;
  const { week, rows } = last;
  const games = gamesOf(crew, week);
  const climbs = rows.map(({ uid, points }) => {
    const earlier = tables.slice(0, -1).flatMap((t) => t.rows.filter((r) => r.uid === uid && r.points > 0).map((r) => r.points));
    const isRanked = points > 0 && earlier.length >= WEEKS_FOR_AVERAGE;
    return { uid, climb: isRanked ? Math.round((points - earlier.reduce((a, b) => a + b, 0) / earlier.length) * 10) / 10 : 0 };
  });
  const climb = Math.max(0, ...climbs.map((c) => c.climb));
  return {
    monday: week,
    crown: winnersOf(rows),
    points: rows[0]?.points ?? 0,
    everyPort: rows.map((r) => r.uid).filter((uid) => daysOf(week).every((day) => games.every((game) => weeks[week]?.results[day]?.[game]?.[uid]))),
    climber: climb > 0 ? climbs.filter((c) => c.climb === climb).map((c) => c.uid) : [],
    climb,
  };
}

/** `today` is the date on the viewer's calendar. What is still sealed for the viewer stays out of everything here. */
export function crewHistory(crew: Crew, weeks: Record<string, CrewWeek>, viewer: string, today: string, now: number): CrewHistory {
  const closed = allWeeks(crew, now).filter((week) => isWeekClosed(week, now));
  const tables = closed.map((week) => ({ week, rows: weekTable(crew, week, weeks[week], now) }));
  const seasons = Array.from({ length: Math.floor(closed.length / SEASON_WEEKS) }, (_, i) => {
    const its = closed.slice(i * SEASON_WEEKS, (i + 1) * SEASON_WEEKS);
    return { number: i + 1, weeks: its, rows: seasonTable(crew, its, weeks, now).filter((r) => r.points > 0) };
  }).reverse();
  const nights = Object.values(weeks).flatMap((week) => week.nights.map(nightView));

  const visible = Object.values(weeks).flatMap(({ results }) =>
    Object.entries(results).flatMap(([day, games]) =>
      (Object.entries(games) as [GameId, Record<string, Result>][])
        .filter(([, all]) => all[viewer] || now >= dayClosesAt(day))
        .map(([game, all]) => ({ game, all }))
    )
  );
  const playedOn = (uid: string, day: string) => Object.values(weeks[weekOf(day)]?.results[day] ?? {}).filter((all) => all[uid]).length;

  const friendStats = (uid: string): FriendStats => {
    let streak = 0;
    for (let day = playedOn(uid, today) ? today : addDays(today, -1); playedOn(uid, day); day = addDays(day, -1)) streak++;
    const games = GAME_IDS.flatMap((game) => {
      const theirs = visible.flatMap((v) => (v.game === game && v.all[uid] ? [v.all[uid]] : []));
      const solved = theirs.filter((r): r is Result & { value: number } => r.value !== null);
      if (theirs.length === 0) return [];
      const best = solved.reduce<(typeof solved)[number] | null>((top, r) => (top && top.value >= r.value ? top : r), null);
      const mean = solved.reduce((sum, r) => sum + r.value, 0) / solved.length;
      return [{ game, played: theirs.length, failed: theirs.length - solved.length, ...(best && { average: averageText(game, mean), best: best.text }) }];
    });
    const versus = { won: 0, lost: 0, tied: 0 };
    for (const { all } of visible) {
      if (!all[viewer] || !all[uid]) continue;
      const lead = (all[viewer].value ?? -Infinity) - (all[uid].value ?? -Infinity);
      versus[lead > 0 ? 'won' : lead < 0 ? 'lost' : 'tied']++; // two failed puzzles give NaN, which is a tie too
    }
    return {
      uid,
      recent: Array.from({ length: RECENT_DAYS }, (_, i) => addDays(today, i - RECENT_DAYS + 1)).map((dayKey) => ({ dayKey, played: playedOn(uid, dayKey) })),
      streak,
      games: games.sort((a, b) => b.played - a.played),
      ...(uid !== viewer && { versus }),
    };
  };

  const count = (won: string[][], uid: string) => won.filter((uids) => uids.includes(uid)).length;
  return {
    friends: crew.members.map((m) => friendStats(m.uid)),
    records: crew.members
      .map(({ uid, name, left }) => ({
        uid,
        name,
        left,
        seasons: count(seasons.map((s) => winnersOf(s.rows)), uid),
        weeks: count(tables.map((t) => winnersOf(t.rows)), uid),
        nights: count(nights.map((n) => n.winners), uid),
      }))
      .filter((r) => !r.left || r.seasons + r.weeks + r.nights > 0)
      .map(({ left: _, ...record }) => record)
      .sort((a, b) => b.seasons - a.seasons || b.weeks - a.weeks || b.nights - a.nights),
    titles: titlesOf(crew, weeks, tables),
    seasons,
  };
}
