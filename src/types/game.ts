export type PlayFormat = 'local' | 'online' | 'daily';
export type GameMode = 'cities' | 'countries';

/** `crew` is a crew's own taste, and only exists in rooms opened for that crew. */
export type CommissionId = 'classic' | 'heritage' | 'escape' | 'refuge' | 'crew';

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
  isoCode?: string;
  kind?: 'city' | 'country';
  /** What a crew's own taps add to `total`, or take from it. */
  favour?: number;
}

export interface AcquiredCity {
  city: City;
  price: number;
  lotNumber: number;
  isFreeAutoAward: boolean;
  bidCount: number;
}

export type BotPersona = 'shark' | 'bargain' | 'wildcard';

export interface Player {
  id: string;
  name: string;
  color: string;
  balance: number;
  cities: AcquiredCity[];
  /** Pass & Play only: the computer plays this seat. See `engine/bots.ts`. */
  bot?: BotPersona;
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

export type GoingCall = null | 'going-once' | 'going-twice' | 'going-three';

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
  mode: GameMode;
  commission: CommissionId;
  /** What counts in the `crew` commission. */
  taste?: FactorKey[];
  /** Players pay to push each place away; the first to stop receives it. See `engine/hotPotato.ts`. */
  hotPotato: boolean;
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
  /** Online only: everyone sends one secret maximum, so `activePlayerId` is empty. */
  isSealedLot?: boolean;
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
  activeRevealCityId: string | null;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  /** Pass & Play with computer players: what their guesses are drawn from. */
  botSeed?: string;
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
  '#B84A35', // Terracotta Ink
  '#1E4D6B', // Nautical Blue
  '#2E5A3E', // Forest Pine
  '#C6922C', // Mustard Ochre
  '#6E4C6A', // Plum Heather
  '#3B7A75', // Mineral Teal
  '#8B5A2B', // Saddle Umber
  '#A8584D', // Brick Rose
];

export const STARTING_BUDGET = 1000;
export const CITIES_PER_PLAYER = 6;
export const MIN_BID = 10;
export const MIN_INCREMENT = 10;
