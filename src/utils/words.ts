import type { GameMode } from '../types/game';

interface Words {
  /** The game these lots belong to. */
  game: 'Auctionle' | 'Squadle';
  one: string;
  many: string;
  One: string;
  Many: string;
  /** The colour of its buttons. */
  accent: 'forest' | 'ocean';
  /** What the photo search calls a lot. */
  kind: 'city' | 'country' | 'footballer';
}

/** What the lots of a match are called. The people at the table are the players, so those on the cards are footballers. */
export const WORDS: Record<GameMode, Words> = {
  cities: { game: 'Auctionle', one: 'city', many: 'cities', One: 'City', Many: 'Cities', accent: 'forest', kind: 'city' },
  countries: { game: 'Auctionle', one: 'country', many: 'countries', One: 'Country', Many: 'Countries', accent: 'ocean', kind: 'country' },
  footballers: { game: 'Squadle', one: 'footballer', many: 'footballers', One: 'Footballer', Many: 'Footballers', accent: 'forest', kind: 'footballer' },
};
