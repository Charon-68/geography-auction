import { MIN_BID, type AuctionGameState, type BotPersona, type City, type Player } from '../types/game';
import { getEligiblePlayers, getMinRequiredBid } from './auction';
import { asValuedBy } from './football';
import { BOTS, botLimit, createSeededRng, PERSONAS } from './daily';

/*
 * The computer players of Pass & Play. They guess a score with the same blurred judgement as the Daily's rivals and
 * never see it exactly, so a person who knows the world can beat them.
 */

/** A lot that looks worse than this share of an average one is left for somebody else. */
const JUNK = 0.35;
/**
 * How much more careful each further bidder makes a bot. With many bidders somebody always guesses too high, so prices
 * would start above what the table can keep paying, and whoever waited would get the best places late and cheaply.
 */
const PACE = 0.4;
/** In Hot Potato, how far below the deck's average a bad place scores. */
const WEAK_SPREAD = 40;
/** The same for every character: a bolder one would win twice as often as the rest. */
const PUSH_NERVE = 1.5;
/** The weak deck is narrow, so the full blur would make a bot toss a coin. */
const PUSH_BLUR = 0.7;

/** Seats the computer in the given places, as three different characters in turn. */
export function seatBots(players: Player[], isBot: boolean[]): Player[] {
  let seated = 0;
  return players.map((p, i) => (isBot[i] ? { ...p, bot: PERSONAS[seated++ % PERSONAS.length] } : p));
}

/** The guess is fixed for a lot, so thinking twice cannot change a bot's mind. */
function moodFor(state: AuctionGameState, bot: Player, city: City): () => number {
  return createSeededRng(`${state.botSeed ?? ''}:${state.lotNumber}:${city.id}:${bot.id}`);
}

/** The most this bot will pay for the current lot, or 0 if it does not want it. */
function auctionCeiling(state: AuctionGameState, bot: Player, persona: BotPersona, city: City): number {
  const open = state.citiesPerPlayer - bot.cities.length;
  const bidders = Math.max(2, getEligiblePlayers(state.players, state.citiesPerPlayer).length);
  const limit = botLimit(persona, asValuedBy(bot, city, state.citiesPerPlayer), bot.balance, open, moodFor(state, bot, city)) * (2 / bidders) ** PACE;
  if (limit < (bot.balance / open) * JUNK) return 0;
  return Math.min(limit, bot.balance - MIN_BID * (open - 1)); // keeps $10 for each other slot
}

/** The most this bot will pay to push a place away: far more for a terrible one, spread over the places still to dodge. */
function pushCeiling(state: AuctionGameState, bot: Player, persona: BotPersona, city: City): number {
  const rng = moodFor(state, bot, city);
  const seen = asValuedBy(bot, city, state.citiesPerPlayer).total + (rng() + rng() - 1) * (BOTS[persona].blur * PUSH_BLUR);
  const cards = [city, ...state.deck, ...state.reserveDeck];
  const average = cards.reduce((sum, c) => sum + c.total, 0) / cards.length;
  const dread = Math.max(0, 1 + (average - seen) / WEAK_SPREAD);
  const toGo = getEligiblePlayers(state.players, state.citiesPerPlayer).reduce(
    (sum, p) => sum + state.citiesPerPlayer - p.cities.length,
    0
  );
  const toDodge = Math.max(1, toGo - (state.citiesPerPlayer - bot.cities.length));
  return Math.min(bot.balance, (bot.balance / toDodge) * PUSH_NERVE * dread ** 2);
}

/** What the bot whose turn it is does: an amount to bid or push, or null to pass or take the place. */
export function botMove(state: AuctionGameState): number | null {
  const bot = state.players.find((p) => p.id === state.activePlayerId);
  const city = state.currentCity;
  if (state.phase !== 'BIDDING' || !city || !bot?.bot) return null;

  const least = getMinRequiredBid(state.currentBid);
  const ceiling = (state.hotPotato ? pushCeiling : auctionCeiling)(state, bot, bot.bot, city);
  if (least > ceiling || least > bot.balance) return null;

  // Far below its ceiling a bot sometimes jumps, which keeps a long auction moving. The jump gives little away.
  const room = ceiling - least;
  const whim = createSeededRng(`${state.botSeed ?? ''}:${state.lotNumber}:${state.bidHistory.length}`)();
  const jump = room >= 80 && whim < 0.55 ? 40 : room >= 30 && whim < 0.75 ? 10 : 0;
  return least + jump;
}

/** How long a bot seems to think, in milliseconds: long enough to follow, short enough not to drag. */
export function botDelay(state: AuctionGameState): number {
  return 650 + Math.round(createSeededRng(`${state.lotNumber}:${state.bidHistory.length}`)() * 600);
}
