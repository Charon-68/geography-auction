import { GAME_IDS, gameInfo, isOwnGame, type GameId } from './crew';

/*
 * Every daily game we link to, and the tiers each player sorts them into. Crew picks its wildcards from `GAMES` in
 * crew.ts, and adding one there changes weeks already played, so games that are only on the tier list live here.
 */

interface ExtraGame {
  name: string;
  url: string;
  about: string;
  /** A lower number is the better result: tries, guesses, steps. */
  fewer?: true;
  /** Friends can play it in one lobby on its own site. */
  together?: true;
}

const EXTRA_GAMES = {
  filmlink: { name: 'FilmLink', url: 'https://www.filmlink.io/daily', about: 'Link two films through the people in them', fewer: true },
  krillionunlimited: { name: 'Krillion Unlimited', url: 'https://playdaily.org/krillion', about: 'Krillion as often as you like, alone or in a live room', together: true },
  wordrush: { name: 'Word Rush', url: 'https://wordrush-b452.onrender.com/', about: 'Race your friends to the same hidden word', together: true },
  spotle: { name: 'Spotle', url: 'https://spotle.io/', about: 'Name the music artist in ten tries', fewer: true },
  dailyorbs: { name: 'Daily Orbs', url: 'https://dailyorbs.com/', about: 'Four short puzzles: trivia, words, geography, science' },
  chesspuzzle: { name: 'Chess Puzzle', url: 'https://www.chess.com/daily-chess-puzzle', about: 'Find the best moves in today\u2019s position' },
  spellingbee: { name: 'Spelling Bee', url: 'https://www.spellingbeat.org/play-with-friends/', about: 'Hear a word, spell it, beat your friends', together: true },
  semantle: { name: 'Semantle', url: 'https://semantle.com/', about: 'Find the secret word by how close yours is in meaning', fewer: true },
  mathler: { name: 'Mathler', url: 'https://www.mathler.com/', about: 'Find the sum that makes the number', fewer: true },
  redactle: { name: 'Redactle', url: 'https://redactle.net/', about: 'Uncover a blacked-out Wikipedia article', fewer: true },
  dordle: { name: 'Dordle', url: 'https://zaratustra.itch.io/dordle', about: 'Two Wordles at once', fewer: true },
  actorle: { name: 'Actorle', url: 'https://actorle.com/', about: 'Name the actor from their films', fewer: true },
  moviedle: { name: 'Moviedle', url: 'https://moviedle.xyz/', about: 'Name the film as its cast is revealed', fewer: true },
  wheretaken: { name: 'WhereTaken', url: 'https://wheretaken.teuteuf.fr/', about: 'Guess the country of a photo', fewer: true },
  foodle: { name: 'Foodle', url: 'https://food-le.com/', about: 'Wordle with food', fewer: true },
  pokedle: { name: 'Pokedle', url: 'https://pokedle.net/', about: 'Guess the Pok\u00e9mon of the day', fewer: true },
  loldle: { name: 'LoLdle', url: 'https://loldle.net/', about: 'Guess the League of Legends champion', fewer: true },
  squirdle: { name: 'Squirdle', url: 'https://squirdle.fireblend.com/daily.html', about: 'Guess the Pok\u00e9mon by type, size and generation', fewer: true },
  hurdle: { name: 'Hurdle', url: 'https://www.arkadium.com/games/hurdle/', about: 'Five Wordles in a row, each answer opens the next' },
  squadle: { name: 'Daily Squadle', url: '/football/daily', about: 'Today\u2019s sealed auction of footballers' },
  sedecordle: { name: 'Sedecordle', url: 'https://www.sedecordle.com/', about: 'Sixteen Wordles at once', fewer: true },
  duotrigordle: { name: 'Duotrigordle', url: 'https://duotrigordle.com/', about: 'Thirty-two Wordles at once', fewer: true },
  primel: { name: 'Primel', url: 'https://converged.yt/primel/', about: 'Wordle with prime numbers', fewer: true },
  numberle: { name: 'Numberle', url: 'https://numberle.org/', about: 'Guess the equation in six tries', fewer: true },
  wordhurdle: { name: 'Word Hurdle', url: 'https://solitaired.com/wordhurdle', about: 'Wordle with six letters', fewer: true },
  weaver: { name: 'Weaver', url: 'https://wordwormdormdork.com/', about: 'Turn one word into another, a letter at a time', fewer: true },
  factle: { name: 'Factle', url: 'https://frontofficesports.com/trivia/factle/', about: 'Put the top five in order', fewer: true },
  artle: { name: 'Artle', url: 'https://www.nga.gov/artle', about: 'Name the artist from four works', fewer: true },
  gamedle: { name: 'Gamedle', url: 'https://www.gamedle.wtf/', about: 'Name the video game from its cover', fewer: true },
  mapgame: { name: 'MapGame', url: 'https://mapgame.net/', about: 'Find the hidden country on the map', fewer: true },
} satisfies Record<string, ExtraGame>;
type ExtraId = keyof typeof EXTRA_GAMES;

export type ListedId = GameId | ExtraId;
export interface ListedGame {
  name: string;
  url: string;
  about: string;
  /** Opens on Huhdle itself. */
  isOwn: boolean;
  together: boolean;
}

/** wikiparty is a race between friends too, but it is one of Crew's games. */
const TOGETHER: readonly string[] = ['wikiparty'];
export const LISTED_IDS: ListedId[] = [...GAME_IDS, ...(Object.keys(EXTRA_GAMES) as ExtraId[])];
const LISTED = new Set<unknown>(LISTED_IDS);
export const isListed = (raw: unknown): raw is ListedId => LISTED.has(raw);
export const isCrewGame = (id: ListedId): id is GameId => !Object.hasOwn(EXTRA_GAMES, id);
/** For a game that only the tier list has: whether fewer is better. */
export const isFewerBetter = (id: ListedId) => !isCrewGame(id) && Boolean((EXTRA_GAMES[id] as ExtraGame).fewer);

export function listedGame(id: ListedId): ListedGame {
  if (!isCrewGame(id)) {
    const game: ExtraGame = EXTRA_GAMES[id];
    return { name: game.name, url: game.url, about: game.about, isOwn: game.url.startsWith('/'), together: Boolean(game.together) };
  }
  const { name, url, about } = gameInfo(id);
  return { name, url, about, isOwn: isOwnGame(id), together: TOGETHER.includes(id) };
}

export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type Tier = (typeof TIERS)[number];
export type Tiers = Record<Tier, ListedId[]>;
/** Where a game goes that nobody has placed yet. */
const UNPLACED: Tier = 'C';

/** Everything that is not named here follows at the end of C. */
const FIRST_TIERS: Tiers = {
  S: ['filmlink', 'geoguessr', 'krillionunlimited', 'krillion', 'whentaken', 'songless', 'wordle', 'wikiparty', 'framed', 'wordrush', 'waffle', 'contexto'],
  A: ['travle', 'farflung', 'spotle', 'dailyorbs', 'timeguessr', 'worldle', 'globle', 'chesspuzzle'],
  B: ['spellingbee', 'flagle', 'bandle', 'guessthegame', 'semantle', 'mathler', 'tradle', 'redactle'],
  C: ['connections', 'dordle', 'actorle', 'moviedle', 'wheretaken', 'chronophoto', 'foodle', 'pokedle', 'loldle', 'squirdle', 'hurdle'],
  D: ['cluesbysam', 'sedecordle', 'duotrigordle', 'primel', 'numberle', 'wordhurdle', 'weaver', 'factle', 'artle', 'gamedle', 'mapgame'],
};

/** Reads tiers from a browser or a message. Unknown and double games go, and a game that is missing lands in C. */
export function parseTiers(raw: unknown): Tiers {
  const from = (typeof raw === 'object' && raw !== null ? raw : FIRST_TIERS) as Partial<Record<Tier, unknown>>;
  const seen = new Set<ListedId>();
  const take = (list: unknown) => (Array.isArray(list) ? list : []).filter((id): id is ListedId => isListed(id) && !seen.has(id) && Boolean(seen.add(id)));
  const tiers = Object.fromEntries(TIERS.map((tier) => [tier, take(from[tier])])) as Tiers;
  tiers[UNPLACED].push(...LISTED_IDS.filter((id) => !seen.has(id)));
  return tiers;
}

export const DEFAULT_TIERS: Tiers = parseTiers(null);

export const tierOf = (tiers: Tiers, id: ListedId): Tier => TIERS.find((tier) => tiers[tier].includes(id)) ?? UNPLACED;

/** Puts a game in front of the one that stands at `index` now. */
export function moveGame(tiers: Tiers, id: ListedId, tier: Tier, index: number): Tiers {
  const from = tierOf(tiers, id);
  const old = tiers[from].indexOf(id);
  const to = from === tier && old < index ? index - 1 : index;
  const without = { ...tiers, [from]: tiers[from].filter((g) => g !== id) };
  const list = [...without[tier]];
  list.splice(Math.max(0, Math.min(to, list.length)), 0, id);
  return { ...without, [tier]: list };
}

/** One step with the keyboard: along the row, and over its ends into the next one; or to the same place a row up or down. */
export function stepGame(tiers: Tiers, id: ListedId, step: 'earlier' | 'later' | 'up' | 'down'): Tiers {
  const tier = tierOf(tiers, id);
  const row = TIERS.indexOf(tier);
  const index = tiers[tier].indexOf(id);
  const above = TIERS[row - 1];
  const below = TIERS[row + 1];
  if (step === 'up') return above ? moveGame(tiers, id, above, index) : tiers;
  if (step === 'down') return below ? moveGame(tiers, id, below, index) : tiers;
  if (step === 'earlier') return index > 0 ? moveGame(tiers, id, tier, index - 1) : above ? moveGame(tiers, id, above, tiers[above].length) : tiers;
  return index < tiers[tier].length - 1 ? moveGame(tiers, id, tier, index + 2) : below ? moveGame(tiers, id, below, 0) : tiers;
}

export const isSameTiers = (a: Tiers, b: Tiers) => TIERS.every((tier) => a[tier].join() === b[tier].join());

export interface SharedTiers {
  tiers: Tiers;
  /** The game they disagree on most, with the two furthest apart. */
  argument: { game: ListedId; high: { id: string; tier: Tier }; low: { id: string; tier: Tier } } | null;
}

/** The tier list of a group: each game in the tier its members give it on average. */
export function shareTiers(lists: { id: string; tiers: Tiers }[]): SharedTiers {
  if (lists.length === 0) return { tiers: DEFAULT_TIERS, argument: null };
  // A place inside the row counts as a part of a tier, so the order within a row is shared as well.
  const scores = lists.map(({ tiers }) => new Map(TIERS.flatMap((tier, row) => tiers[tier].map((id, i) => [id, row + i / tiers[tier].length] as const))));
  const ranked = LISTED_IDS.map((game) => ({
    game,
    mean: scores.reduce((sum, of) => sum + of.get(game)!, 0) / lists.length,
    tier: TIERS[Math.round(lists.reduce((sum, { tiers }) => sum + TIERS.indexOf(tierOf(tiers, game)), 0) / lists.length)],
  })).sort((a, b) => a.mean - b.mean);
  const tiers = Object.fromEntries(TIERS.map((tier) => [tier, ranked.filter((r) => r.tier === tier).map((r) => r.game)])) as Tiers;

  let argument: SharedTiers['argument'] = null;
  let widest = 1; // one tier apart is no argument
  for (const { game } of ranked) {
    const rows = lists.map(({ id, tiers: theirs }) => ({ id, tier: tierOf(theirs, game) })).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
    const gap = TIERS.indexOf(rows.at(-1)!.tier) - TIERS.indexOf(rows[0].tier);
    if (gap <= widest) continue;
    widest = gap;
    argument = { game, high: rows[0], low: rows.at(-1)! };
  }
  return { tiers, argument };
}
