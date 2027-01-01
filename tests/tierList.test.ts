import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAME_IDS } from '../src/engine/crew';
import { DEFAULT_TIERS, isSameTiers, LISTED_IDS, listedGame, moveGame, parseTiers, shareTiers, stepGame, tierOf, TIERS, type Tiers } from '../src/engine/tierList';

const all = (tiers: Tiers) => TIERS.flatMap((tier) => tiers[tier]);
const isWhole = (tiers: Tiers) => assert.deepEqual([...all(tiers)].sort(), [...LISTED_IDS].sort());

test('the first tier list has the order the owner gave, and everything else in C', () => {
  const names = (tier: 'S' | 'A' | 'B' | 'C' | 'D') => DEFAULT_TIERS[tier].map((id) => listedGame(id).name);
  assert.deepEqual(names('S'), ['FilmLink', 'GeoGuessr Daily', 'Krillion Unlimited', 'Krillion', 'WhenTaken', 'Songless', 'Wordle', 'WikiParty', 'Framed', 'Word Rush', 'Waffle', 'Contexto']);
  assert.deepEqual(names('A'), ['Travle', 'Farflung', 'Spotle', 'Daily Orbs', 'TimeGuessr', 'Worldle', 'Globle', 'Chess Puzzle']);
  assert.deepEqual(names('B'), ['Spelling Bee', 'Flagle', 'Bandle', 'Guess The Game', 'Semantle', 'Mathler', 'Tradle', 'Redactle']);
  assert.deepEqual(names('C').slice(0, 11), ['Connections', 'Dordle', 'Actorle', 'Moviedle', 'WhereTaken', 'Chronophoto', 'Foodle', 'Pokedle', 'LoLdle', 'Squirdle', 'Hurdle']);
  assert.deepEqual(names('D'), ['Clues by Sam', 'Sedecordle', 'Duotrigordle', 'Primel', 'Numberle', 'Word Hurdle', 'Weaver', 'Factle', 'Artle', 'Gamedle', 'MapGame']);
  for (const id of ['strands', 'nerdle', 'mapple', 'meridian', 'squadle'] as const) assert.equal(tierOf(DEFAULT_TIERS, id), 'C');
  isWhole(DEFAULT_TIERS);
});

test('every address is a safe link of its own', () => {
  const urls = LISTED_IDS.map((id) => listedGame(id).url);
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) assert.match(url, /^(https:\/\/|\/[a-z])/);
  assert.equal(new Set(LISTED_IDS.map((id) => listedGame(id).name)).size, LISTED_IDS.length);
  assert.ok(GAME_IDS.every((id) => LISTED_IDS.includes(id)));
});

test('a saved list survives rubbish, doubles and games that are new', () => {
  const read = parseTiers({ S: ['wordle', 'wordle', 'gone', 7, null], D: ['wordle', 'framed'], X: ['globle'] });
  assert.deepEqual(read.S, ['wordle']);
  assert.deepEqual(read.D, ['framed']);
  assert.ok(read.C.includes('globle'));
  isWhole(read);
  for (const raw of [null, undefined, 'x', [], {}]) isWhole(parseTiers(raw));
  assert.ok(isSameTiers(parseTiers(JSON.parse(JSON.stringify(DEFAULT_TIERS))), DEFAULT_TIERS));
});

test('a game goes in front of the one it is dropped on', () => {
  assert.deepEqual(moveGame(DEFAULT_TIERS, 'filmlink', 'S', 3).S.slice(0, 4), ['geoguessr', 'krillionunlimited', 'filmlink', 'krillion']);
  assert.deepEqual(moveGame(DEFAULT_TIERS, 'krillion', 'S', 0).S.slice(0, 2), ['krillion', 'filmlink']);
  assert.ok(isSameTiers(moveGame(DEFAULT_TIERS, 'filmlink', 'S', 0), DEFAULT_TIERS));
  assert.ok(isSameTiers(moveGame(DEFAULT_TIERS, 'filmlink', 'S', 1), DEFAULT_TIERS));
  const moved = moveGame(DEFAULT_TIERS, 'mapgame', 'A', 99);
  assert.equal(moved.A.at(-1), 'mapgame');
  isWhole(moved);
});

test('the keyboard walks a game through all tiers and back', () => {
  let tiers = DEFAULT_TIERS;
  for (let i = 0; i < LISTED_IDS.length + 10; i++) tiers = stepGame(tiers, 'filmlink', 'later');
  assert.equal(tiers.D.at(-1), 'filmlink');
  for (let i = 0; i < LISTED_IDS.length + 10; i++) tiers = stepGame(tiers, 'filmlink', 'earlier');
  assert.ok(isSameTiers(tiers, DEFAULT_TIERS));
  assert.equal(tierOf(stepGame(tiers, 'filmlink', 'down'), 'filmlink'), 'A');
  assert.equal(stepGame(tiers, 'filmlink', 'up'), tiers);
});

test('a group shares one list and hears about its biggest argument', () => {
  const ada = moveGame(DEFAULT_TIERS, 'wordle', 'D', 0);
  const { tiers, argument } = shareTiers([{ id: 'ada', tiers: ada }, { id: 'bo', tiers: DEFAULT_TIERS }]);
  isWhole(tiers);
  assert.equal(tierOf(tiers, 'wordle'), 'B');
  assert.deepEqual(argument, { game: 'wordle', high: { id: 'bo', tier: 'S' }, low: { id: 'ada', tier: 'D' } });
  assert.equal(shareTiers([{ id: 'ada', tiers: ada }]).argument, null);
  assert.ok(isSameTiers(shareTiers([{ id: 'bo', tiers: DEFAULT_TIERS }]).tiers, DEFAULT_TIERS));
});
