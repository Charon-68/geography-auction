import type { AuctionGameState } from './game';

/** What is counted, and what it is called on the owner's page. Nothing says who played. */
export const COUNTED = {
  visit: 'Visits',
  local: 'Auctionle, one device',
  localPotato: 'Hot Potato, one device',
  online: 'Auctionle, online',
  onlinePotato: 'Hot Potato, online',
  localSquad: 'Squadle, one device',
  onlineSquad: 'Squadle, online',
  squadDaily: 'Daily Squadle Auction',
  season: 'Squadle Season',
  seasonDaily: 'Daily Squadle Season',
  mystery: 'Daily Squadle Mystery',
  duel: 'Higher or Lower',
  daily: 'Daily Auctionle',
  quiz: 'Mapple quiz',
  quizDaily: 'Mapple Daily',
  race: 'Mapple race',
  challenge: 'Challenge',
  learn: 'Learn round',
  crew: 'Crew results',
  tv: 'TV',
  hangout: 'Hangouts opened',
  tiers: 'Tier list changed',
} as const;
export type Counted = keyof typeof COUNTED;
export type PlayStep = 'start' | 'finish';
/** What an auction counts as. Squadle has one line, whichever way round it is played. */
export function auctionCounted(where: 'local' | 'online', { mode, hotPotato }: Pick<AuctionGameState, 'mode' | 'hotPotato'>): Counted {
  return mode === 'footballers' ? `${where}Squad` : hotPotato ? `${where}Potato` : where;
}
/** The ones that have an end. */
export const GAMES_COUNTED: Counted[] = ['local', 'localPotato', 'online', 'onlinePotato', 'localSquad', 'onlineSquad', 'squadDaily', 'season', 'seasonDaily', 'mystery', 'daily', 'quiz', 'quizDaily', 'race', 'challenge'];

export interface DayCounts {
  dayKey: string;
  counts: Partial<Record<`${Counted}.${PlayStep}`, number>>;
}
/** The same crash on several devices is one note. */
export interface CrashNote {
  id: string;
  message: string;
  stack: string;
  /** The first part of the address, without codes. */
  page: string;
  browser: string;
  times: number;
  firstAt: number;
  lastAt: number;
}
export interface Notes {
  /** Oldest first. */
  days: DayCounts[];
  crashes: CrashNote[];
}
