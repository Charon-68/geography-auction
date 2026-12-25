import { COUNTRIES } from '../data/countries';
import { FOOTBALLERS } from '../data/footballers';
import type { City } from '../types/game';
import { createSeededRng, seededShuffle } from './daily';

/* One footballer to find, by comparing them with others: country, position, clubs, era and rating. */

export const GUESSES = 8;
/** After this many wrong guesses the first letter is given away. */
export const HINT_AFTER = 5;

/** `yes` is the same, `near` has something of it, and the rating says which way to go. */
export type Verdict = 'yes' | 'near' | 'no' | 'up' | 'down';
export interface Clues {
  country: Verdict;
  position: Verdict;
  club: Verdict;
  era: Verdict;
  rating: Verdict;
}
export const CLUES = ['country', 'position', 'club', 'era', 'rating'] as const;

const HOME = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland']);
/** Georgia plays its football in Europe, whatever the atlas says. */
export const continentOf = (country: string): string =>
  HOME.has(country) || country === 'Georgia' ? 'Europe' : (COUNTRIES.find((c) => c.name === country)?.region ?? '');

/** A rating this close, out of 500, counts as the same. */
const SAME_RATING = 10;

export function compare(guess: City, answer: City): Clues {
  const roles = (c: City) => [c.position, c.alsoPlays].filter(Boolean);
  const gap = answer.total - guess.total;
  return {
    country: guess.country === answer.country ? 'yes' : continentOf(guess.country) === continentOf(answer.country) ? 'near' : 'no',
    position: guess.position === answer.position ? 'yes' : roles(guess).some((r) => roles(answer).includes(r)) ? 'near' : 'no',
    club: guess.clubs![0] === answer.clubs![0] ? 'yes' : guess.clubs!.some((c) => answer.clubs!.includes(c)) ? 'near' : 'no',
    era: guess.era === answer.era ? 'yes' : 'no',
    rating: Math.abs(gap) <= SAME_RATING ? 'yes' : gap > 0 ? 'up' : 'down',
  };
}

/** Nobody has to know a substitute goalkeeper. */
const KNOWN = FOOTBALLERS.filter((f) => f.tier !== 'low');
const DAY_MS = 86_400_000;

const FIRST_DAY = Date.parse('2026-12-25');

/** Everybody comes up once before anybody comes up again. */
export function mysteryOf(dayKey: string): City {
  const day = Math.floor((Date.parse(dayKey) - FIRST_DAY) / DAY_MS) + 1000 * KNOWN.length; // never negative
  const cycle = Math.floor(day / KNOWN.length);
  return seededShuffle(KNOWN, createSeededRng(`squadle-mystery-v1:${cycle}`))[day % KNOWN.length];
}

/** For practice. */
export const randomMystery = (random: () => number = Math.random): City => KNOWN[Math.floor(random() * KNOWN.length)];

export type MysteryStatus = 'open' | 'found' | 'lost';
export function statusOf(guesses: string[], answer: City): MysteryStatus {
  return guesses.includes(answer.id) ? 'found' : guesses.length >= GUESSES ? 'lost' : 'open';
}

export const byId = (id: string): City | undefined => FOOTBALLERS.find((f) => f.id === id);

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ı/g, 'i').replace(/[^a-z0-9 ]/g, '');

/** Footballers whose name has a word that starts with what was typed. Accents do not matter. */
export function findFootballers(typed: string, without: readonly string[] = [], max = 6): City[] {
  const text = plain(typed).trim();
  if (!text) return [];
  return FOOTBALLERS.filter((f) => !without.includes(f.id))
    .map((f) => ({ f, name: plain(f.name) }))
    .filter(({ name }) => name.startsWith(text) || name.includes(` ${text}`))
    .sort((a, b) => Number(b.name.startsWith(text)) - Number(a.name.startsWith(text)) || b.f.total - a.f.total)
    .slice(0, max)
    .map(({ f }) => f);
}

const SQUARE: Record<Verdict, string> = { yes: '🟩', near: '🟨', no: '⬛', up: '🔼', down: '🔽' };

export function mysteryShareText(guesses: string[], answer: City, dayKey: string, url: string): string {
  const isFound = statusOf(guesses, answer) === 'found';
  return [
    `Squadle Mystery · ${dayKey} · ${isFound ? guesses.length : 'X'}/${GUESSES}`,
    ...guesses.map((id) => {
      const clues = compare(byId(id)!, answer);
      return CLUES.map((clue) => SQUARE[clues[clue]]).join('');
    }),
    url,
  ].join('\n');
}
