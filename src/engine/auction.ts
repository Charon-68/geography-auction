import { CITIES } from '../data/cities';
import { COUNTRIES } from '../data/countries';
import { applyCommission, commissionOf } from './commissions';
import type { TasteRules } from './taste';
import { FOOTBALLERS } from '../data/footballers';
import { buildSquadDeck, nearestSquadSize, portfolioScore } from './football';
import { buildWeakDeck } from './hotPotato';
import {
  AuctionGameState,
  CITIES_PER_PLAYER,
  City,
  CityValuation,
  CommissionId,
  Era,
  FactorKey,
  FACTORS,
  GameAnalytics,
  GameMode,
  MIN_BID,
  MIN_INCREMENT,
  PLAYER_COLORS,
  Player,
  PlayerStanding,
  STARTING_BUDGET,
} from '../types/game';

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getPoolForMode(mode: GameMode): City[] {
  return mode === 'footballers' ? FOOTBALLERS : mode === 'countries' ? COUNTRIES : CITIES;
}

/**
 * Selects citiesPerPlayer * playerCount cities or countries with a balanced yet variable mix of High / Medium / Low tiers.
 */
export function buildBalancedGameDeck(
  playerCount: number,
  mode: GameMode = 'cities',
  citiesPerPlayer = CITIES_PER_PLAYER,
  commission: CommissionId = 'classic',
  taste?: TasteRules
): {
  deck: City[];
  reserveDeck: City[];
} {
  const sourcePool = applyCommission(getPoolForMode(mode), commission, taste);
  const totalNeeded = Math.max(1, Math.min(sourcePool.length, playerCount * citiesPerPlayer));
  const highPool = shuffle(sourcePool.filter((c) => c.tier === 'high'));
  const medPool = shuffle(sourcePool.filter((c) => c.tier === 'medium'));
  const lowPool = shuffle(sourcePool.filter((c) => c.tier === 'low'));

  const baseThird = Math.floor(totalNeeded / 3);
  const remainder = totalNeeded - baseThird * 3;
  const maxSwing = totalNeeded >= 9 ? Math.max(1, Math.min(3, Math.floor(totalNeeded * 0.1))) : 0;

  let highCount =
    baseThird + (maxSwing > 0 ? (Math.random() < 0.5 ? 1 : -1) * Math.floor(Math.random() * (maxSwing + 1)) : 0);
  let lowCount =
    baseThird + (maxSwing > 0 ? (Math.random() < 0.5 ? 1 : -1) * Math.floor(Math.random() * (maxSwing + 1)) : 0);
  let medCount = totalNeeded - highCount - lowCount + remainder;

  const minTier = Math.max(1, Math.min(Math.floor(totalNeeded / 3), Math.floor(totalNeeded * 0.2)));
  highCount = Math.max(minTier, Math.min(highPool.length, highCount));
  lowCount = Math.max(minTier, Math.min(lowPool.length, lowCount));
  medCount = totalNeeded - highCount - lowCount;
  if (medCount < minTier) {
    const diff = minTier - medCount;
    medCount = Math.min(medPool.length, minTier);
    highCount = Math.max(minTier, highCount - Math.ceil(diff / 2));
    lowCount = Math.max(0, totalNeeded - highCount - medCount);
  }
  if (medCount > medPool.length) {
    const overflow = medCount - medPool.length;
    medCount = medPool.length;
    const addHigh = Math.min(highPool.length - highCount, overflow);
    highCount += addHigh;
    lowCount = Math.min(lowPool.length, lowCount + (overflow - addHigh));
  }

  const chosenHigh = highPool.slice(0, highCount);
  const chosenMed = medPool.slice(0, medCount);
  const chosenLow = lowPool.slice(0, lowCount);

  const deck = shuffle([...chosenHigh, ...chosenMed, ...chosenLow]);
  const usedIds = new Set(deck.map((c) => c.id));
  const reserveDeck = shuffle(sourcePool.filter((c) => !usedIds.has(c.id)));

  return { deck, reserveDeck };
}

export function createInitialPlayers(names: string[], budget = STARTING_BUDGET): Player[] {
  return names.map((rawName, idx) => ({
    id: `player-${idx + 1}`,
    name: rawName.trim() || `Player ${idx + 1}`,
    color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
    balance: budget,
    cities: [],
  }));
}

export function getEligiblePlayers(players: Player[], targetCities = CITIES_PER_PLAYER): Player[] {
  return players.filter((p) => p.cities.length < targetCities);
}

export function getNextEligiblePlayerId(
  players: Player[],
  fromPlayerId: string,
  excludedIds: string[] = [],
  targetCities = CITIES_PER_PLAYER
): string | null {
  const startIndex = players.findIndex((p) => p.id === fromPlayerId);
  if (startIndex === -1) return null;
  const excludedSet = new Set(excludedIds);

  for (let step = 1; step <= players.length; step++) {
    const candidate = players[(startIndex + step) % players.length];
    if (candidate.cities.length < targetCities && !excludedSet.has(candidate.id)) {
      return candidate.id;
    }
  }
  return null;
}

export function getOpeningPlayerId(
  players: Player[],
  preferredPlayerId: string | null,
  targetCities = CITIES_PER_PLAYER
): string {
  if (preferredPlayerId) {
    const preferred = players.find((p) => p.id === preferredPlayerId);
    if (preferred && preferred.cities.length < targetCities) {
      return preferred.id;
    }
    const next = getNextEligiblePlayerId(players, preferredPlayerId, [], targetCities);
    if (next) return next;
  }
  const eligible = getEligiblePlayers(players, targetCities);
  if (eligible.length === 0) return players[0]?.id ?? '';
  return eligible[Math.floor(Math.random() * eligible.length)].id;
}

export function createNewGameState(
  playerNames: string[],
  mode: GameMode = 'cities',
  soundEnabled = true,
  voiceEnabled = true,
  startingBudget = STARTING_BUDGET,
  citiesPerPlayer = CITIES_PER_PLAYER,
  commission: CommissionId = 'classic',
  hotPotato = false,
  taste?: TasteRules,
  /** Squadle only: whom to deal from. */
  era: Era = 'all'
): AuctionGameState {
  const isFootball = mode === 'footballers';
  const safeBudget = Math.max(MIN_BID, Math.round(startingBudget / 10) * 10);
  const safePicks = isFootball ? nearestSquadSize(citiesPerPlayer) : Math.max(2, Math.min(12, Math.round(citiesPerPlayer)));
  const players = createInitialPlayers(playerNames, safeBudget);
  const buildDeck = hotPotato ? buildWeakDeck : buildBalancedGameDeck;
  const { deck, reserveDeck } = isFootball
    ? buildSquadDeck(players.length, nearestSquadSize(safePicks), commission, era, hotPotato)
    : buildDeck(players.length, mode, safePicks, commission, taste);
  const firstCity = deck[0] ?? null;
  const remainingDeck = deck.slice(1);
  const openingPlayerId = getOpeningPlayerId(players, null, safePicks);

  return {
    mode,
    commission,
    ...(commission === 'crew' && taste && { taste: taste.factors }),
    ...(isFootball && { era }),
    hotPotato,
    phase: 'REVEALING',
    players,
    startingBudget: safeBudget,
    citiesPerPlayer: safePicks,
    deck: remainingDeck,
    reserveDeck,
    currentCity: firstCity,
    lotNumber: 1,
    totalTargetLots: players.length * safePicks,
    soldCount: 0,
    isReplacementLot: false,
    openingPlayerId,
    activePlayerId: openingPlayerId,
    previousWinnerId: null,
    currentBid: 0,
    highestBidderId: null,
    passedPlayerIds: [],
    bidHistory: [],
    lotUndoStack: [],
    lastSold: null,
    lastUnsold: null,
    autoAwardQueue: null,
    unsoldHistory: [],
    revealedCityIds: [],
    activeRevealCityId: null,
    soundEnabled,
    voiceEnabled,
  };
}

/** Average a player can still pay for each open slot, or null once the portfolio is full. */
export function cashPerSlot(player: Player, targetCities: number): number | null {
  const open = targetCities - player.cities.length;
  return open > 0 ? Math.floor(player.balance / open) : null;
}

/**
 * Scores are stored out of 500 a lot and 50 a factor, and shown out of 100 and 10. Saved matches, signed receipts
 * and Firestore rules all use the stored scale, so convert only where a score is displayed.
 */
export function toPoints(score: number): number {
  return Math.round(score * 2) / 10;
}

export function formatPoints(score: number): string {
  return toPoints(score).toLocaleString('en-US');
}

/** One line on what helped and hurt a revealed score. */
export function scoreInsight({ scores, favour, kind }: City, commission: CommissionId = 'classic', taste?: FactorKey[]): string {
  const { factors } = commissionOf(commission, taste, kind === 'footballer' ? 'footballers' : 'cities');
  const best = factors.reduce((a, b) => (scores[b.index] > scores[a.index] ? b : a));
  const worst = factors.reduce((a, b) => (scores[b.index] < scores[a.index] ? b : a));
  return `Carried by ${best.shortLabel} ${toPoints(scores[best.index])}, held back by ${worst.shortLabel} ${toPoints(scores[worst.index])}.${favour ? ` Your crew's taps: ${favour > 0 ? '+' : '−'}${toPoints(Math.abs(favour))}.` : ''}`;
}

/** Lot ids in the order they are unsealed: players take turns, each saving their best lot for last. */
export function revealOrder(players: Player[], picks: number): string[] {
  const portfolios = players.map((p) => [...p.cities].sort((a, b) => a.city.total - b.city.total));
  return Array.from({ length: picks }, (_, slot) =>
    portfolios.flatMap((lots) => (lots[slot] ? [lots[slot].city.id] : []))
  ).flat();
}

export function getMinRequiredBid(currentBid: number): number {
  return currentBid === 0 ? MIN_BID : currentBid + MIN_INCREMENT;
}

export function validateBidAmount(
  player: Player,
  amount: number,
  currentBid: number
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    return { valid: false, reason: 'Enter a whole dollar amount' };
  }
  const minReq = getMinRequiredBid(currentBid);
  if (amount < minReq) {
    return {
      valid: false,
      reason:
        currentBid === 0 ? `Opening bid must be at least $${MIN_BID}` : `Minimum raise is $${minReq}`,
    };
  }
  if (amount > player.balance) {
    return { valid: false, reason: `Exceeds ${player.name}'s balance ($${player.balance})` };
  }
  return { valid: true };
}

export function drawNextCity(
  deck: City[],
  reserveDeck: City[]
): { city: City | null; deck: City[]; reserveDeck: City[] } {
  if (deck.length > 0) {
    return { city: deck[0], deck: deck.slice(1), reserveDeck };
  }
  if (reserveDeck.length > 0) {
    return { city: reserveDeck[0], deck: [], reserveDeck: reserveDeck.slice(1) };
  }
  return { city: null, deck: [], reserveDeck: [] };
}

export function collectCitiesForAutoAward(
  count: number,
  currentCity: City | null,
  deck: City[],
  reserveDeck: City[]
): { awarded: City[]; deck: City[]; reserveDeck: City[] } {
  const awarded: City[] = [];
  let nextDeck = [...deck];
  let nextReserve = [...reserveDeck];

  if (currentCity && awarded.length < count) {
    awarded.push(currentCity);
  }
  while (awarded.length < count) {
    const drawn = drawNextCity(nextDeck, nextReserve);
    if (!drawn.city) break;
    awarded.push(drawn.city);
    nextDeck = drawn.deck;
    nextReserve = drawn.reserveDeck;
  }
  return { awarded, deck: nextDeck, reserveDeck: nextReserve };
}

/** Free places in an auction: any of the weaker half of what is left, or saving up for a few stars would win nearly every match. */
export function pickWeakerCities(
  count: number,
  deck: City[],
  reserveDeck: City[]
): { awarded: City[]; deck: City[]; reserveDeck: City[] } {
  const left = [...deck, ...reserveDeck].sort((a, b) => a.total - b.total);
  const awarded = shuffle(left.slice(0, Math.max(count, Math.ceil(left.length / 2)))).slice(0, count);
  const isLeft = (city: City) => !awarded.includes(city);
  return { awarded, deck: deck.filter(isLeft), reserveDeck: reserveDeck.filter(isLeft) };
}

/** Score at which a lot is worth almost nothing. Fixed, so one weak lot cannot reprice all the others. */
const FAIR_VALUE_FLOOR = 125;

export function computeGameAnalytics(
  players: Player[],
  citiesPerPlayer = CITIES_PER_PLAYER,
  startingBudget = STARTING_BUDGET
): GameAnalytics {
  const maxPossible = citiesPerPlayer * 500;
  const rawStandings: PlayerStanding[] = players.map((player) => {
    const totalScore = portfolioScore(player.cities.map((ac) => ac.city), citiesPerPlayer);
    const totalSpent = startingBudget - player.balance; // not the sum of prices: in Hot Potato only the others pay
    const factorSums = FACTORS.map((f) =>
      player.cities.reduce((sum, ac) => sum + ac.city.scores[f.index], 0)
    );
    const count = Math.max(player.cities.length, 1);
    const factorAverages = factorSums.map((s) => Number((s / count).toFixed(1)));
    const sortedCities = [...player.cities].sort((a, b) => b.city.total - a.city.total);

    return {
      player,
      rank: 1,
      totalScore,
      maxPossible,
      averageScore: Number((totalScore / count).toFixed(1)),
      totalSpent,
      unspent: player.balance,
      factorSums,
      factorAverages,
      efficiency: totalSpent > 0 ? Number(((totalScore / totalSpent) * 100).toFixed(0)) : 0,
      bestCity: sortedCities[0] ?? null,
      weakestCity: sortedCities[sortedCities.length - 1] ?? null,
    };
  });

  rawStandings.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.totalSpent !== b.totalSpent) return a.totalSpent - b.totalSpent;
    return a.player.name.localeCompare(b.player.name);
  });

  rawStandings.forEach((s, idx) => {
    if (idx > 0 && s.totalScore === rawStandings[idx - 1].totalScore) {
      s.rank = rawStandings[idx - 1].rank;
    } else {
      s.rank = idx + 1;
    }
  });

  const allAcquired = players.flatMap((p) =>
    p.cities.map((ac) => ({
      ...ac,
      ownerId: p.id,
      ownerName: p.name,
      ownerColor: p.color,
    }))
  );

  const totalPoolScore = allAcquired.reduce((s, c) => s + c.city.total, 0);
  const totalMoneySpent = allAcquired.reduce((s, c) => s + c.price, 0);
  const poolAvgScore = allAcquired.length > 0 ? totalPoolScore / allAcquired.length : 300;
  const scoresOnly = allAcquired.map((c) => c.city.total);
  const poolMinScore = scoresOnly.length > 0 ? Math.min(...scoresOnly) : 150;
  const poolMaxScore = scoresOnly.length > 0 ? Math.max(...scoresOnly) : 450;

  // Fair Market Value calibrated so expected bids sum proportionally to actual game spend
  const weightOf = (c: { city: City }) => Math.max(10, c.city.total - FAIR_VALUE_FLOOR);
  const paidLots = allAcquired.filter((c) => !c.isFreeAutoAward && c.price > 0);
  const totalWeight = (paidLots.length > 0 ? paidLots : allAcquired).reduce((s, c) => s + weightOf(c), 0);
  const effectiveBudgetPool =
    totalMoneySpent > 0 ? totalMoneySpent : players.length * startingBudget;

  const allValuations: CityValuation[] = allAcquired.map((item) => {
    const fairValue = Math.round((weightOf(item) / totalWeight) * effectiveBudgetPool);
    const valueGap = fairValue - item.price;
    const scorePerHundred = item.price > 0 ? Math.round((item.city.total / item.price) * 100) : 0;

    return {
      ...item,
      fairValue,
      valueGap,
      scorePerHundred,
    };
  });

  const paidValuations = allValuations.filter((v) => !v.isFreeAutoAward && v.price > 0);

  const mvpCity =
    [...allValuations].sort((a, b) => b.city.total - a.city.total || a.price - b.price)[0] ?? null;

  const bestBargain =
    [...paidValuations].sort(
      (a, b) => b.valueGap - a.valueGap || b.scorePerHundred - a.scorePerHundred
    )[0] ?? null;

  const worstPurchase =
    [...paidValuations].sort(
      (a, b) => a.valueGap - b.valueGap || a.scorePerHundred - b.scorePerHundred
    )[0] ?? null;

  const mostExpensive =
    [...paidValuations].sort((a, b) => b.price - a.price || a.city.total - b.city.total)[0] ?? null;

  const factorLeaders = FACTORS.map((f) => {
    const sorted = [...rawStandings].sort((a, b) => b.factorSums[f.index] - a.factorSums[f.index]);
    const leader = sorted[0];
    return {
      playerId: leader?.player.id ?? '',
      playerName: leader?.player.name ?? '',
      value: leader?.factorSums[f.index] ?? 0,
    };
  });

  return {
    standings: rawStandings,
    allValuations,
    paidValuations,
    mvpCity,
    bestBargain,
    worstPurchase,
    mostExpensive,
    poolAvgScore: Number(poolAvgScore.toFixed(1)),
    poolMinScore,
    poolMaxScore,
    totalMoneySpent,
    totalPoolScore,
    factorLeaders,
  };
}
