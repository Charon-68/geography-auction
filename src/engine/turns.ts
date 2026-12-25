import { MIN_BID, MIN_INCREMENT, type AuctionGameState, type BidEntry, type LotUndoSnapshot, type Player } from '../types/game';
import {
  collectCitiesForAutoAward,
  drawNextCity,
  getEligiblePlayers,
  getNextEligiblePlayerId,
  pickWeakerCities,
  validateBidAmount,
} from './auction';
import { isSquadSize, neededFirst, pickForSquad } from './football';
import { nextOpenerId, pushLot, takeLot } from './hotPotato';

/*
 * One move of a match in, the next state out. Pass & Play and the server both play through these, so the rules cannot
 * drift apart. A move that is not allowed returns the same object, and nothing here plays a sound or starts a clock.
 */

const entry = (player: Player, amount: number): BidEntry => ({
  playerId: player.id,
  playerName: player.name,
  amount,
  type: amount > 0 ? 'bid' : 'pass',
});

/** Hands the current lot to its buyer. */
export function sellLot(state: AuctionGameState, winnerId: string, price: number, bidHistory: BidEntry[]): AuctionGameState {
  const city = state.currentCity;
  const winner = state.players.find((p) => p.id === winnerId);
  if (!city || !winner) return state;
  const { lotNumber } = state;
  const bidCount = bidHistory.filter((b) => b.type === 'bid').length;
  return {
    ...state,
    phase: 'SOLD_BANNER',
    players: state.players.map((p) =>
      p === winner
        ? { ...p, balance: p.balance - price, cities: [...p.cities, { city, price, lotNumber, isFreeAutoAward: false, bidCount }] }
        : p
    ),
    soldCount: state.soldCount + 1,
    previousWinnerId: winnerId,
    currentBid: price,
    highestBidderId: winnerId,
    bidHistory,
    lotUndoStack: [],
    lastSold: { city, playerId: winnerId, playerName: winner.name, price, wasAutoAward: false, lotNumber },
    lastUnsold: null,
  };
}

/** Nobody wanted the current lot: a replacement comes next. */
export function shelveLot(state: AuctionGameState, passedPlayerIds: string[], bidHistory: BidEntry[]): AuctionGameState {
  const city = state.currentCity;
  if (!city) return state;
  return {
    ...state,
    phase: 'UNSOLD_BANNER',
    passedPlayerIds,
    bidHistory,
    lotUndoStack: [],
    lastUnsold: city,
    lastSold: null,
    unsoldHistory: [...state.unsoldHistory, { city, lotNumber: state.lotNumber, isReplacement: state.isReplacementLot }],
  };
}

/** The active player bids. Anyone who cannot top it passes at once, and with nobody left the lot is sold. */
export function placeBid(state: AuctionGameState, amount: number): AuctionGameState {
  if (state.hotPotato) return pushLot(state, amount);
  const bidder = state.players.find((p) => p.id === state.activePlayerId);
  if (state.phase !== 'BIDDING' || !state.currentCity || !bidder) return state;
  if (!validateBidAmount(bidder, amount, state.currentBid).valid) return state;

  const bidHistory = [...state.bidHistory, entry(bidder, amount)];
  const passedPlayerIds = [...state.passedPlayerIds];
  let from = bidder.id;
  for (;;) {
    const nextId = getNextEligiblePlayerId(state.players, from, [...passedPlayerIds, bidder.id], state.citiesPerPlayer);
    const next = state.players.find((p) => p.id === nextId);
    if (!next) return sellLot({ ...state, passedPlayerIds }, bidder.id, amount, bidHistory);
    if (next.balance >= amount + MIN_INCREMENT) {
      return { ...state, currentBid: amount, highestBidderId: bidder.id, passedPlayerIds, activePlayerId: next.id, bidHistory };
    }
    passedPlayerIds.push(next.id);
    bidHistory.push(entry(next, 0));
    from = next.id;
  }
}

/** The active player passes, or in Hot Potato takes the place. */
export function passTurn(state: AuctionGameState): AuctionGameState {
  if (state.hotPotato) return takeLot(state);
  const passer = state.players.find((p) => p.id === state.activePlayerId);
  if (state.phase !== 'BIDDING' || !state.currentCity || !passer) return state;

  const passedPlayerIds = [...state.passedPlayerIds, passer.id];
  const bidHistory = [...state.bidHistory, entry(passer, 0)];
  const leader = state.highestBidderId;
  const nextId = getNextEligiblePlayerId(
    state.players,
    passer.id,
    leader ? [...passedPlayerIds, leader] : passedPlayerIds,
    state.citiesPerPlayer
  );
  if (nextId) return { ...state, passedPlayerIds, activePlayerId: nextId, bidHistory };
  return leader ? sellLot(state, leader, state.currentBid, bidHistory) : shelveLot(state, passedPlayerIds, bidHistory);
}

/** With nobody ever bidding, a match would run through the whole atlas. */
const MAX_UNSOLD_IN_A_ROW = 10;

function isStuck({ players, unsoldHistory }: AuctionGameState): boolean {
  const lastBought = Math.max(0, ...players.flatMap((p) => p.cities.filter((c) => !c.isFreeAutoAward).map((c) => c.lotNumber)));
  return unsoldHistory.filter((u) => u.lotNumber > lastBought).length >= MAX_UNSOLD_IN_A_ROW;
}

/**
 * Moves on from a settled lot: the next one, free picks for whoever is left, or the reveal.
 * Nobody would ever bid again if all who still need places are away, so they fill up for free too, unless a lot was
 * just sold: then one more is drawn, which is their time to come back. The same goes for a table that wants nothing.
 */
export function nextLot(state: AuctionGameState, awayIds: string[] = []): AuctionGameState {
  const wasUnsold = state.phase === 'UNSOLD_BANNER';
  const { players, citiesPerPlayer } = state;
  const eligible = getEligiblePlayers(players, citiesPerPlayer);
  const reveal: Partial<AuctionGameState> = {
    phase: 'REVEAL_CEREMONY',
    currentCity: null,
    autoAwardQueue: null,
    revealedCityIds: [],
    activeRevealCityId: null,
  };
  if (eligible.length === 0) return { ...state, ...reveal };

  const fillsUp = eligible.length === 1 || isStuck(state) || (state.phase !== 'SOLD_BANNER' && eligible.every((p) => awayIds.includes(p.id)));
  if (fillsUp || eligible.every((p) => p.balance < MIN_BID)) {
    const taker = [...eligible].sort((a, b) => a.cities.length - b.cities.length)[0];
    const count = fillsUp ? citiesPerPlayer - taker.cities.length : 1;
    const { awarded, deck, reserveDeck } = state.mode === 'footballers' && isSquadSize(citiesPerPlayer)
      ? pickForSquad(taker.cities.map((c) => c.city), citiesPerPlayer, count, state.deck, state.reserveDeck)
      : state.hotPotato
      ? collectCitiesForAutoAward(count, null, state.deck, state.reserveDeck) // all of them are weak
      : pickWeakerCities(count, state.deck, state.reserveDeck);
    return {
      ...state,
      phase: 'AUTO_AWARD',
      deck,
      reserveDeck,
      currentCity: null,
      autoAwardQueue: {
        playerId: taker.id,
        playerName: taker.name,
        cities: awarded,
        reason: fillsUp ? 'last_eligible' : 'no_funds',
      },
      bidHistory: [],
      passedPlayerIds: [],
      currentBid: 0,
      highestBidderId: null,
    };
  }

  const { city, deck, reserveDeck } = drawNextCity(state.deck, state.mode === 'footballers' ? neededFirst(state) : state.reserveDeck);
  if (!city) return { ...state, ...reveal, deck, reserveDeck };
  const openingPlayerId = nextOpenerId(state, players, wasUnsold);
  return {
    ...state,
    phase: 'REVEALING',
    deck,
    reserveDeck,
    lotNumber: state.lotNumber + 1,
    currentCity: city,
    isReplacementLot: wasUnsold,
    openingPlayerId,
    activePlayerId: openingPlayerId,
    currentBid: 0,
    highestBidderId: null,
    passedPlayerIds: [],
    bidHistory: [],
    lotUndoStack: [],
    lastSold: null,
    lastUnsold: null,
    autoAwardQueue: null,
  };
}

/** Puts the waiting free picks in their owner's portfolio. */
export function grantFreePicks(state: AuctionGameState): AuctionGameState {
  if (state.phase !== 'AUTO_AWARD' || !state.autoAwardQueue) return state;
  const { playerId, cities } = state.autoAwardQueue;
  const picks = cities.map((city, i) => ({
    city,
    price: 0,
    lotNumber: state.lotNumber + 1 + i,
    isFreeAutoAward: true,
    bidCount: 0,
  }));
  return {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? { ...p, cities: [...p.cities, ...picks] } : p)),
    soldCount: state.soldCount + cities.length,
    lotNumber: state.lotNumber + cities.length,
    autoAwardQueue: null,
  };
}

/** Pass & Play: remembers where the lot stood before a move, so it can be undone while the lot is open. */
export function withUndo(before: AuctionGameState, after: AuctionGameState): AuctionGameState {
  if (after === before || after.phase !== 'BIDDING') return after;
  const { currentBid, highestBidderId, passedPlayerIds, activePlayerId, bidHistory } = before;
  const step: LotUndoSnapshot = { currentBid, highestBidderId, passedPlayerIds, activePlayerId, bidHistory };
  return { ...after, lotUndoStack: [...before.lotUndoStack, step] };
}

/** The last step a person took. A computer player's moves are undone along with it, or it would only repeat them. */
function undoIndex(state: AuctionGameState): number {
  return state.lotUndoStack.findLastIndex((step) => !state.players.find((p) => p.id === step.activePlayerId)?.bot);
}

export const canUndo = (state: AuctionGameState): boolean => state.phase === 'BIDDING' && undoIndex(state) >= 0;

export function undoTurn(state: AuctionGameState): AuctionGameState {
  if (!canUndo(state)) return state;
  const i = undoIndex(state);
  return { ...state, ...state.lotUndoStack[i], lotUndoStack: state.lotUndoStack.slice(0, i) };
}
