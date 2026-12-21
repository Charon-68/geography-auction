export type FactorKey =
  | 'economy'
  | 'infrastructure'
  | 'beauty'
  | 'qol'
  | 'safety'
  | 'culture'
  | 'tech'
  | 'tourism'
  | 'influence'
  | 'climate';

export interface FactorMeta {
  key: FactorKey;
  label: string;
  shortLabel: string;
  index: number;
}

export const FACTORS: FactorMeta[] = [
  { key: 'economy', label: 'Economy and wealth', shortLabel: 'Economy', index: 0 },
  { key: 'infrastructure', label: 'Infrastructure and transport', shortLabel: 'Infrastructure', index: 1 },
  { key: 'beauty', label: 'Beauty and architecture', shortLabel: 'Beauty', index: 2 },
  { key: 'qol', label: 'Quality of life', shortLabel: 'Quality of life', index: 3 },
  { key: 'safety', label: 'Safety and stability', shortLabel: 'Safety', index: 4 },
  { key: 'culture', label: 'Culture and heritage', shortLabel: 'Culture', index: 5 },
  { key: 'tech', label: 'Technology and innovation', shortLabel: 'Technology', index: 6 },
  { key: 'tourism', label: 'Tourism and entertainment', shortLabel: 'Tourism', index: 7 },
  { key: 'influence', label: 'Global influence', shortLabel: 'Influence', index: 8 },
  { key: 'climate', label: 'Climate and environment', shortLabel: 'Climate', index: 9 },
];

export type CityTier = 'high' | 'medium' | 'low';

export type RawCityTuple = [
  name: string,
  country: string,
  region: string,
  scores: [number, number, number, number, number, number, number, number, number, number]
];

export interface City {
  id: string;
  name: string;
  country: string;
  region: string;
  tier: CityTier;
  scores: [number, number, number, number, number, number, number, number, number, number];
  total: number;
}

export interface AcquiredCity {
  city: City;
  price: number;
  lotNumber: number;
  isFreeAutoAward: boolean;
  bidCount: number;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  balance: number;
  cities: AcquiredCity[];
}

export interface BidEntry {
  playerId: string;
  playerName: string;
  amount: number;
  type: 'bid' | 'pass';
}

export interface LotUndoSnapshot {
  currentBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  activePlayerId: string;
  bidHistory: BidEntry[];
}

export interface UnsoldCity {
  city: City;
  lotNumber: number;
  isReplacement: boolean;
}

export type GamePhase =
  | 'SETUP'
  | 'REVEALING'
  | 'BIDDING'
  | 'SOLD_BANNER'
  | 'UNSOLD_BANNER'
  | 'AUTO_AWARD'
  | 'REVEAL_CEREMONY'
  | 'RESULTS';

export interface AuctionGameState {
  phase: GamePhase;
  players: Player[];
  startingBudget: number;
  citiesPerPlayer: number;
  deck: City[];
  reserveDeck: City[];
  currentCity: City | null;
  lotNumber: number;
  totalTargetLots: number;
  soldCount: number;
  isReplacementLot: boolean;
  // Turn tracking
  openingPlayerId: string;
  activePlayerId: string;
  previousWinnerId: string | null;
  // Active lot bidding state
  currentBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  bidHistory: BidEntry[];
  lotUndoStack: LotUndoSnapshot[];
  // Transient banner records
  lastSold: {
    city: City;
    playerId: string;
    playerName: string;
    price: number;
    wasAutoAward: boolean;
    lotNumber: number;
  } | null;
  lastUnsold: City | null;
  autoAwardQueue: {
    playerId: string;
    playerName: string;
    cities: City[];
    reason: 'last_eligible' | 'no_funds';
  } | null;
  unsoldHistory: UnsoldCity[];
  // Endgame reveal tracking
  revealedCityIds: string[];
  soundEnabled: boolean;
}

export interface CityValuation extends AcquiredCity {
  ownerId: string;
  ownerName: string;
  ownerColor: string;
  fairValue: number;
  valueGap: number; // score-implied fair value minus price paid (higher = better bargain)
  scorePerHundred: number; // score per $100 spent (for paid cities)
}

export interface PlayerStanding {
  player: Player;
  rank: number;
  totalScore: number;
  maxPossible: number;
  averageScore: number;
  totalSpent: number;
  unspent: number;
  factorSums: number[];
  factorAverages: number[];
  efficiency: number; // totalScore / max(totalSpent, 1) * 100
  bestCity: AcquiredCity | null;
  weakestCity: AcquiredCity | null;
}

export interface GameAnalytics {
  standings: PlayerStanding[];
  allValuations: CityValuation[];
  paidValuations: CityValuation[];
  mvpCity: CityValuation | null;
  bestBargain: CityValuation | null;
  worstPurchase: CityValuation | null;
  mostExpensive: CityValuation | null;
  poolAvgScore: number;
  poolMinScore: number;
  poolMaxScore: number;
  totalMoneySpent: number;
  totalPoolScore: number;
  factorLeaders: { playerId: string; playerName: string; value: number }[];
}

export const PLAYER_COLORS = [
  '#D4AF37', // Champagne Gold
  '#5A9AD6', // Cerulean Slate
  '#3BA682', // Jade Teal
  '#D47A57', // Terracotta Copper
  '#9C7EC4', // Amethyst Dusk
  '#C9A26B', // Warm Brass
  '#6AB0B8', // Glacial Teal
  '#C76D7E', // Dusty Rose
];

export const STARTING_BUDGET = 1000;
export const CITIES_PER_PLAYER = 6;
export const MIN_BID = 10;
export const MIN_INCREMENT = 10;
