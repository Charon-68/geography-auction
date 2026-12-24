import type { AuctionGameState, BidEntry, City, CommissionId, GameMode, Player } from '../types/game';
import { getNextEligiblePlayerId, getOpeningPlayerId, getPoolForMode, shuffle, validateBidAmount } from './auction';
import { applyCommission } from './commissions';
import type { TasteRules } from './taste';

/** Share of the pool, from the weakest up, that a Hot Potato deck is drawn from. */
const WEAK_SHARE = 0.4;

export function buildWeakDeck(
  playerCount: number,
  mode: GameMode,
  citiesPerPlayer: number,
  commission: CommissionId,
  taste?: TasteRules
): { deck: City[]; reserveDeck: City[] } {
  const pool = applyCommission(getPoolForMode(mode), commission, taste);
  const needed = playerCount * citiesPerPlayer;
  const weakest = [...pool].sort((a, b) => a.total - b.total).slice(0, Math.max(needed, Math.ceil(pool.length * WEAK_SHARE)));
  const cards = shuffle(weakest);
  return { deck: cards.slice(0, needed), reserveDeck: cards.slice(needed) };
}

/** What each player stands to pay: their last push, not the sum of them. */
export function lastPushes(history: BidEntry[]): Map<string, number> {
  return new Map(history.filter((e) => e.type === 'bid').map((e) => [e.playerId, e.amount]));
}

/** The active player pushes the place on to the next one, who receives it at once if they cannot push further. */
export function pushLot(state: AuctionGameState, amount: number): AuctionGameState {
  const pusher = state.players.find((p) => p.id === state.activePlayerId);
  if (state.phase !== 'BIDDING' || !pusher || !validateBidAmount(pusher, amount, state.currentBid).valid) return state;
  const nextId = getNextEligiblePlayerId(state.players, pusher.id, [pusher.id], state.citiesPerPlayer);
  const next = state.players.find((p) => p.id === nextId);
  if (!next) return state;
  const pushed: AuctionGameState = {
    ...state,
    currentBid: amount,
    highestBidderId: pusher.id,
    activePlayerId: next.id,
    bidHistory: [...state.bidHistory, { playerId: pusher.id, playerName: pusher.name, amount, type: 'bid' }],
  };
  return validateBidAmount(next, amount + 10, amount).valid ? pushed : takeLot(pushed);
}

/** The active player receives the place and pays nothing. Everyone else pays their last push to the bank. */
export function takeLot(state: AuctionGameState): AuctionGameState {
  const taker = state.players.find((p) => p.id === state.activePlayerId);
  const city = state.currentCity;
  if (state.phase !== 'BIDDING' || !taker || !city) return state;
  const owed = lastPushes(state.bidHistory);
  const bidCount = state.bidHistory.filter((e) => e.type === 'bid').length;
  return {
    ...state,
    phase: 'SOLD_BANNER',
    players: state.players.map((p) =>
      p.id === taker.id
        ? { ...p, cities: [...p.cities, { city, price: 0, lotNumber: state.lotNumber, isFreeAutoAward: false, bidCount }] }
        : { ...p, balance: p.balance - (owed.get(p.id) ?? 0) }
    ),
    soldCount: state.soldCount + 1,
    previousWinnerId: taker.id,
    bidHistory: [...state.bidHistory, { playerId: taker.id, playerName: taker.name, amount: 0, type: 'pass' }],
    lotUndoStack: [],
    lastSold: {
      city, playerId: taker.id, playerName: taker.name, price: 0, wasAutoAward: false, lotNumber: state.lotNumber,
    },
    lastUnsold: null,
  };
}

/** Who starts the next lot. In an auction the last winner does; in Hot Potato the start moves round the table. */
export function nextOpenerId(state: AuctionGameState, players: Player[], wasUnsold: boolean): string {
  const next = state.hotPotato && getNextEligiblePlayerId(players, state.openingPlayerId, [], state.citiesPerPlayer);
  return next || getOpeningPlayerId(players, wasUnsold ? state.openingPlayerId : state.previousWinnerId, state.citiesPerPlayer);
}
