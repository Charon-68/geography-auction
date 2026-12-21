import { CITIES } from '../data/cities';
import {
  AuctionGameState,
  CITIES_PER_PLAYER,
  City,
  CityValuation,
  FACTORS,
  GameAnalytics,
  MIN_BID,
  MIN_INCREMENT,
  PLAYER_COLORS,
  Player,
  PlayerStanding,
  STARTING_BUDGET,
} from '../types/game';

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Selects 6 * playerCount cities with a balanced yet variable mix of High / Medium / Low tiers.
 * Returns both the primary auction deck and a large shuffled replacement reserve deck.
 */
export function buildBalancedGameDeck(playerCount: number): {
  deck: City[];
  reserveDeck: City[];
} {
  const totalNeeded = playerCount * CITIES_PER_PLAYER;
  const highPool = shuffle(CITIES.filter((c) => c.tier === 'high'));
  const medPool = shuffle(CITIES.filter((c) => c.tier === 'medium'));
  const lowPool = shuffle(CITIES.filter((c) => c.tier === 'low'));

  // Variable jitter around balanced 1/3 each so every game feels distinct
  const baseThird = Math.floor(totalNeeded / 3);
  const remainder = totalNeeded - baseThird * 3;
  const maxSwing = Math.max(1, Math.min(3, Math.floor(totalNeeded * 0.1)));

  let highCount = baseThird + (Math.random() < 0.5 ? 1 : -1) * Math.floor(Math.random() * (maxSwing + 1));
  let lowCount = baseThird + (Math.random() < 0.5 ? 1 : -1) * Math.floor(Math.random() * (maxSwing + 1));
  let medCount = totalNeeded - highCount - lowCount + remainder;

  // Keep distribution reasonably balanced (each tier at least ~20% of pool)
  const minTier = Math.max(2, Math.floor(totalNeeded * 0.2));
  highCount = Math.max(minTier, Math.min(highPool.length, highCount));
  lowCount = Math.max(minTier, Math.min(lowPool.length, lowCount));
  medCount = totalNeeded - highCount - lowCount;
  if (medCount < minTier) {
    const diff = minTier - medCount;
    medCount = minTier;
    highCount = Math.max(minTier, highCount - Math.ceil(diff / 2));
    lowCount = totalNeeded - highCount - medCount;
  }

  const chosenHigh = highPool.slice(0, highCount);
  const chosenMed = medPool.slice(0, medCount);
  const chosenLow = lowPool.slice(0, lowCount);

  const deck = shuffle([...chosenHigh, ...chosenMed, ...chosenLow]);
  const usedIds = new Set(deck.map((c) => c.id));
  const reserveDeck = shuffle(CITIES.filter((c) => !usedIds.has(c.id)));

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
  soundEnabled = true
): AuctionGameState {
  const players = createInitialPlayers(playerNames, STARTING_BUDGET);
  const { deck, reserveDeck } = buildBalancedGameDeck(players.length);
  const firstCity = deck[0] ?? null;
  const remainingDeck = deck.slice(1);
  const openingPlayerId = getOpeningPlayerId(players, null, CITIES_PER_PLAYER);

  return {
    phase: 'REVEALING',
    players,
    startingBudget: STARTING_BUDGET,
    citiesPerPlayer: CITIES_PER_PLAYER,
    deck: remainingDeck,
    reserveDeck,
    currentCity: firstCity,
    lotNumber: 1,
    totalTargetLots: players.length * CITIES_PER_PLAYER,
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
    soundEnabled,
  };
}

export function getMinRequiredBid(currentBid: number): number {
  return currentBid === 0 ? MIN_BID : currentBid + MIN_INCREMENT;
}

export function canPlayerAffordNextBid(player: Player, currentBid: number): boolean {
  return player.balance >= getMinRequiredBid(currentBid);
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
      reason: currentBid === 0 ? `Opening bid must be at least $${MIN_BID}` : `Minimum raise is $${minReq}`,
    };
  }
  if (amount > player.balance) {
    return { valid: false, reason: `Exceeds ${player.name}'s balance ($${player.balance})` };
  }
  return { valid: true };
}

/**
 * Draw next city from main deck, or from reserveDeck if main deck is exhausted.
 */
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

/**
 * Ensures enough cities remain across deck + reserveDeck to award to the final eligible player.
 */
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

/**
 * Compute comprehensive end-game standings, fair values, bargains, worst purchases, and factor leaders.
 */
export function computeGameAnalytics(players: Player[], citiesPerPlayer = CITIES_PER_PLAYER): GameAnalytics {
  const maxPossible = citiesPerPlayer * 500;
  const rawStandings: PlayerStanding[] = players.map((player) => {
    const totalScore = player.cities.reduce((sum, ac) => sum + ac.city.total, 0);
    const totalSpent = player.cities.reduce((sum, ac) => sum + ac.price, 0);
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

  // Rank descending by totalScore, tie-break by lower totalSpent (more efficient), then name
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

  // Compute competitive Fair Market Value based on each city's relative score above baseline
  // scaled so total fair value equals total paid dollars across the game (zero-sum surplus model!)
  const baseline = Math.max(80, poolMinScore - 55);
  const totalAboveBaseline = allAcquired.reduce((s, c) => s + Math.max(10, c.city.total - baseline), 0);
  const effectiveBudgetPool = totalMoneySpent > 0 ? totalMoneySpent : players.length * STARTING_BUDGET;

  const allValuations: CityValuation[] = allAcquired.map((item) => {
    const relativeWeight = Math.max(10, item.city.total - baseline) / Math.max(totalAboveBaseline, 1);
    const fairValue = Math.round(relativeWeight * effectiveBudgetPool);
    const valueGap = fairValue - item.price;
    const scorePerHundred = item.price > 0 ? Math.round((item.city.total / item.price) * 100) : 0;

    return {
      ...item,
      fairValue,
      valueGap,
      scorePerHundred,
    };
  });

  // Paid-only valuations for fair Best Bargain & Worst Purchase honors
  const paidValuations = allValuations.filter((v) => !v.isFreeAutoAward && v.price > 0);

  const mvpCity =
    [...allValuations].sort((a, b) => b.city.total - a.city.total || a.price - b.price)[0] ?? null;

  const bestBargain =
    [...paidValuations].sort((a, b) => b.valueGap - a.valueGap || b.scorePerHundred - a.scorePerHundred)[0] ??
    null;

  const worstPurchase =
    [...paidValuations].sort((a, b) => a.valueGap - b.valueGap || a.scorePerHundred - b.scorePerHundred)[0] ??
    null;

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
