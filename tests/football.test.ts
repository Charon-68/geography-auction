// Squadle: the football players, line-ups, decks and the cup. No server or emulator needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { shirtName } from '../src/components/football/Pitch';
import { FOOTBALLERS, POSITIONS } from '../src/data/footballers';
import { computeGameAnalytics, createNewGameState, scoreInsight } from '../src/engine/auction';
import { botMove, seatBots } from '../src/engine/bots';
import { BRIEF_IDS, commissionFor, commissionOf, isRankedMatch } from '../src/engine/commissions';
import { playCup, winnerOf } from '../src/engine/cup';
import { DAILY_PICKS, footballDailySeed, playDaily } from '../src/engine/daily';
import {
  buildSquadDeck, fitIn, footballPool, LINK_POINTS, linkBetween, MAX_LINKS, neededFirst, nearestSquadSize, openPlaces, outlookFor, pickForSquad, portfolioScore,
  SQUAD_SIZES, squadReport,
} from '../src/engine/football';
import { grantFreePicks, nextLot, passTurn, placeBid } from '../src/engine/turns';
import { FOOTBALL_FACTORS, type AuctionGameState, type City, type Era } from '../src/types/game';
import { parseSettings } from '../src/utils/settings';
import { streakAfter } from '../src/utils/footballDaily';

const byName = (name: string): City => {
  const found = FOOTBALLERS.find((f) => f.name === name);
  assert.ok(found, name);
  return found;
};
const count = (cards: City[], position: string) => cards.filter((c) => c.position === position).length;

test('every footballer is complete, listed once, and has a flag', () => {
  const flags = new Set(fs.readdirSync(new URL('../src/assets/flags', import.meta.url)));
  assert.equal(new Set(FOOTBALLERS.map((f) => f.id)).size, FOOTBALLERS.length);
  assert.equal(new Set(FOOTBALLERS.map((f) => f.name)).size, FOOTBALLERS.length);
  for (const f of FOOTBALLERS) {
    assert.equal(f.scores.length, 10, f.name);
    assert.ok(f.scores.every((s) => Number.isInteger(s) && s >= 1 && s <= 50), f.name);
    assert.equal(f.total, f.scores.reduce((a, b) => a + b, 0));
    assert.ok(flags.has(`${f.isoCode}.svg`), `${f.name}: ${f.country}`);
    assert.ok(f.clubs!.length > 0 && f.clubs!.every((c) => c && c === c.trim()) && new Set(f.clubs).size === f.clubs!.length, f.name);
    assert.notEqual(f.alsoPlays, f.position, f.name);
  }
});

test('either era alone can fill eight squads of eleven', () => {
  for (const era of ['modern', 'legends'] as Era[]) {
    for (let i = 0; i < 20; i++) {
      const { deck, reserveDeck } = buildSquadDeck(8, 11, 'classic', era);
      assert.equal(deck.length, 88);
      assert.equal(new Set([...deck, ...reserveDeck].map((c) => c.id)).size, footballPool(era).length);
    }
  }
});

test('a deck has one goalkeeper for everybody and fills every squad without a misfit', () => {
  for (const size of SQUAD_SIZES)
    for (const weakOnly of [false, true]) {
      const { deck } = buildSquadDeck(4, size, 'classic', 'all', weakOnly);
      assert.equal(deck.length, 4 * size);
      assert.equal(count(deck, 'GK'), 4);
      assert.ok(POSITIONS.every((p) => count(deck, p) >= 4), 'at least one of each for everybody');
    }
  const mean = (weakOnly: boolean) => {
    const all = Array.from({ length: 20 }, () => buildSquadDeck(4, 5, 'classic', 'all', weakOnly).deck).flat();
    return all.reduce((sum, c) => sum + c.total, 0) / all.length;
  };
  assert.ok(mean(true) < mean(false) - 40, 'Hot Potato deals the weaker ones');
});

test('out of position a footballer is worth less, the more so the further away', () => {
  const [keeper, back, forward] = [byName('Lev Yashin'), byName('Paolo Maldini'), byName('Gerd Müller')];
  assert.deepEqual([fitIn(back, 'DEF'), fitIn(back, 'MID'), fitIn(back, 'FWD'), fitIn(back, 'GK')], [1, 0.85, 0.65, 0.35]);
  assert.deepEqual([fitIn(keeper, 'GK'), fitIn(keeper, 'FWD')], [1, 0.35]);
  assert.equal(fitIn(forward, 'DEF'), 0.65);
  assert.equal(fitIn(byName('Lionel Messi'), 'MID'), 1, 'at home in two positions');
});

test('the manager finds the best formation, and a sum that adds up', () => {
  const squad = ['Lev Yashin', 'Paolo Maldini', 'Xavi', 'Gerd Müller', 'Alan Shearer'].map(byName);
  const report = squadReport(squad, 5);
  assert.equal(report.formation, '1-1-2', 'two forwards ask for two places up front');
  assert.equal(report.misfit, 0);
  assert.equal(report.total, report.ratings - report.misfit + report.chemistry);
  assert.equal(portfolioScore(squad, 5), report.total);

  const two = squadReport(['Lev Yashin', 'Dino Zoff', 'Paolo Maldini', 'Xavi', 'Gerd Müller'].map(byName), 5);
  assert.deepEqual(two.spots.filter((s) => s.fit < 1).map((s) => [s.card.name, s.fit]), [['Dino Zoff', 0.35]], 'the better goalkeeper keeps the place in goal');
});

test('against every other way to line up, none is better', () => {
  // All ways to hand out the places of the three small formations, by brute force.
  const shapes = [['GK', 'DEF', 'MID', 'MID', 'FWD'], ['GK', 'DEF', 'DEF', 'MID', 'FWD'], ['GK', 'DEF', 'MID', 'FWD', 'FWD']] as const;
  const orders = (rest: number[]): number[][] => (rest.length ? rest.flatMap((i) => orders(rest.filter((j) => j !== i)).map((o) => [i, ...o])) : [[]]);
  const all = orders([0, 1, 2, 3, 4]);
  for (let i = 0; i < 40; i++) {
    const squad = Array.from({ length: 5 }, (_, k) => FOOTBALLERS[(i * 37 + k * 71) % FOOTBALLERS.length]);
    const best = Math.max(...shapes.flatMap((shape) => all.map((o) => o.reduce((sum, card, place) => sum + squad[card].total * fitIn(squad[card], shape[place]), 0))));
    const { spots } = squadReport(squad, 5);
    assert.ok(Math.abs(spots.reduce((sum, s) => sum + s.card.total * s.fit, 0) - best) < 0.01, squad.map((c) => c.name).join());
  }
});

test('clubs and countries make links, and three of them are the most that count', () => {
  assert.equal(linkBetween(byName('Xavi'), byName('Lionel Messi')), 'Barcelona');
  assert.equal(linkBetween(byName('Harry Kane'), byName('Bobby Moore')), 'England');
  assert.equal(linkBetween(byName('Lev Yashin'), byName('Pelé')), null);
  const five = ['Carles Puyol', 'Xavi', 'Andrés Iniesta', 'Lionel Messi', 'Marc-André ter Stegen'].map(byName);
  assert.equal(squadReport(five, 5).chemistry, 5 * MAX_LINKS * LINK_POINTS);
  assert.equal(squadReport(five.slice(0, 2), 5).chemistry, 2 * LINK_POINTS, 'one link counts for both');
});

test('no line-up gives away a sealed rating', () => {
  const squad = ['Lionel Messi', 'Ashley Barnes', 'Alan Shearer', 'Lev Yashin', 'Tony Hibbert'].map(byName);
  const masked = squad.map((c) => ({ ...c, total: 0, scores: c.scores.map(() => 0) as City['scores'] }));
  const shape = (cards: City[]) => squadReport(cards, 5, () => false).spots.map((s) => [s.card.name, s.position]);
  assert.deepEqual(shape(squad), shape(masked));
  assert.equal(squadReport(squad, 5, () => false).total, 0);
});

test('the scouting report names the place and the links', () => {
  const squad = [byName('Xavi'), byName('Lev Yashin')];
  const messi = outlookFor(squad, byName('Lionel Messi'), 5)!;
  assert.equal(messi.fit, 1);
  assert.deepEqual(messi.links, [{ name: 'Xavi', through: 'Barcelona' }]);
  assert.equal(outlookFor(squad, byName('Dino Zoff'), 5)!.fit, 0.35, 'a second goalkeeper has no place');
  assert.equal(outlookFor(Array(5).fill(byName('Xavi')), byName('Pelé'), 5), null, 'a full squad needs nobody');
});

test('free footballers go where a squad has gaps, and are not the stars', () => {
  const { deck, reserveDeck } = buildSquadDeck(4, 5, 'classic');
  const had = [byName('Paolo Maldini'), byName('Xavi')];
  const notHad = (cards: City[]) => cards.filter((c) => !had.includes(c));
  const { awarded, ...left } = pickForSquad(had, 5, 3, notHad(deck), notHad(reserveDeck));
  assert.equal(awarded.length, 3);
  assert.equal(squadReport([...had, ...awarded], 5).misfit, 0);
  assert.equal(count(awarded, 'GK'), 1);
  assert.ok([...left.deck, ...left.reserveDeck].every((c) => !awarded.includes(c)));
});

test('when the deck runs short, somebody the table needs comes next', () => {
  const state = createNewGameState(['A', 'B'], 'footballers', false, false, 1000, 5);
  const outfield = ['Paolo Maldini', 'Xavi', 'Andrés Iniesta', 'Pelé'].map(byName);
  const players = state.players.map((p) => ({ ...p, cities: outfield.map((city, i) => ({ city, price: 10, lotNumber: i, isFreeAutoAward: false, bidCount: 1 })) }));
  assert.deepEqual(openPlaces(outfield, 5), { GK: 1, DEF: 0, MID: 0, FWD: 0 });
  const reserveDeck = ['George Best', 'Eusébio', 'Dino Zoff', 'Raúl'].map(byName);
  assert.deepEqual(neededFirst({ players, citiesPerPlayer: 5, deck: [], reserveDeck }).map((c) => c.name), ['Dino Zoff', 'George Best', 'Eusébio', 'Raúl']);
});

function playOut(size: number, potato: boolean, era: Era, people = 4): AuctionGameState {
  let s = createNewGameState(Array.from({ length: people }, (_, i) => `P${i}`), 'footballers', false, false, 1000, size, 'classic', potato, undefined, era);
  s = { ...s, players: seatBots(s.players, s.players.map(() => true)), botSeed: `${size}${era}` };
  for (let step = 0; s.phase !== 'REVEAL_CEREMONY'; step++) {
    assert.ok(step < 9000, 'the auction ends');
    if (s.phase === 'REVEALING') s = { ...s, phase: 'BIDDING' };
    else if (s.phase === 'BIDDING') {
      const amount = botMove(s);
      const next = amount === null ? passTurn(s) : placeBid(s, amount);
      assert.notEqual(next, s, 'a computer player always has a legal move');
      s = next;
    } else s = nextLot(s.phase === 'AUTO_AWARD' ? grantFreePicks(s) : s);
  }
  return s;
}

test('whole auctions of every size end with full squads that have a goalkeeper', () => {
  let squads = 0;
  let keepers = 0;
  for (const size of SQUAD_SIZES)
    for (const potato of [false, true]) {
      const { players, citiesPerPlayer } = playOut(size, potato, potato ? 'modern' : 'legends');
      assert.equal(citiesPerPlayer, size);
      for (const p of players) {
        assert.equal(p.cities.length, size);
        assert.ok(p.balance >= 0);
        squads++;
        if (p.cities.some((c) => c.city.position === 'GK')) keepers++;
      }
      const { standings } = computeGameAnalytics(players, size, 1000);
      for (const s of standings) assert.equal(s.totalScore, squadReport(s.player.cities.map((c) => c.city), size).total);
    }
  assert.ok(keepers >= squads * 0.75, `${keepers} of ${squads} squads have one`);
});

test('a squad has five, seven or eleven, whatever was asked for', () => {
  assert.deepEqual([2, 5, 6, 8, 9, 12].map(nearestSquadSize), [5, 5, 7, 7, 11, 11]);
  assert.equal(createNewGameState(['A', 'B'], 'footballers', false, false, 1000, 6).citiesPerPlayer, 7);
  assert.equal(createNewGameState(['A', 'B'], 'cities', false, false, 1000, 6).citiesPerPlayer, 6, 'places are as they were');
});

test('briefs belong to footballers, commissions to places, and only places are ranked', () => {
  assert.equal(commissionFor('footballers', 'heritage'), 'classic');
  assert.equal(commissionFor('footballers', 'crew'), 'classic');
  assert.equal(commissionFor('cities', 'showtime'), 'classic');
  assert.equal(commissionFor('cities', 'crew'), 'crew');
  for (const id of BRIEF_IDS) assert.equal(commissionFor('footballers', id), id);
  assert.equal(commissionOf('classic', undefined, 'footballers').factors, FOOTBALL_FACTORS);
  assert.deepEqual([isRankedMatch({ mode: 'cities', commission: 'classic' }), isRankedMatch({ mode: 'footballers', commission: 'classic' })], [true, false]);
  assert.match(scoreInsight(byName('N\'Golo Kanté')), /^Carried by Pace and power 10/);
  assert.match(scoreInsight(byName('Lev Yashin'), 'grafters'), /(Vision|Pace and power|Consistency)/);
});

test('settings remember Squadle apart from Auctionle', () => {
  const s = parseSettings(JSON.stringify({ mode: 'footballers', commission: 'showtime', brief: 'silverware', era: 'legends', squadSize: 11, footballPotato: true }));
  assert.deepEqual([s.mode, s.commission, s.brief, s.era, s.squadSize, s.footballPotato, s.hotPotato], ['cities', 'classic', 'silverware', 'legends', 11, true, false]);
  const broken = parseSettings(JSON.stringify({ brief: 'heritage', era: 'stone', squadSize: 6 }));
  assert.deepEqual([broken.brief, broken.era, broken.squadSize], ['classic', 'all', 5]);
});

test('the cup is the same on every screen, and its numbers agree', () => {
  const { players } = playOut(5, false, 'all');
  const cup = playCup(players, 5)!;
  assert.deepEqual(playCup(players, 5), cup);
  assert.notDeepEqual(playCup(players, 5, 1), cup);
  assert.equal(cup.league.length, 6, 'everybody meets everybody');
  assert.equal(cup.table.reduce((sum, r) => sum + r.scored, 0), cup.table.reduce((sum, r) => sum + r.conceded, 0));
  assert.deepEqual([cup.final.homeId, cup.final.awayId], cup.table.slice(0, 2).map((r) => r.playerId));
  assert.equal(winnerOf(cup.final), cup.winnerId);
  for (const m of [...cup.league, cup.final]) {
    assert.equal(m.goals.length, m.score[0] + m.score[1]);
    for (const g of m.goals) {
      const squad = players.find((p) => p.id === g.playerId)!.cities.map((c) => c.city.name);
      assert.ok(squad.includes(g.scorer) && (g.assist === null || (squad.includes(g.assist) && g.assist !== g.scorer)));
      assert.ok(g.minute >= 1 && g.minute <= 120);
    }
  }
  const duel = playCup(players.slice(0, 2), 5)!;
  assert.deepEqual([duel.table, duel.league], [[], []], 'two managers go straight to the final');
});

test('a final always has a winner, by penalties if it must, and the better squad wins more often', () => {
  const { players } = playOut(5, false, 'all');
  const { standings } = computeGameAnalytics(players, 5, 1000);
  const pair = [standings[0].player, standings.at(-1)!.player];
  let wins = 0;
  let shootOuts = 0;
  for (let round = 0; round < 300; round++) {
    const { final, winnerId } = playCup(pair, 5, round)!;
    assert.ok(winnerId);
    if (final.penalties) {
      shootOuts++;
      assert.equal(final.score[0], final.score[1]);
      assert.notEqual(final.penalties[0], final.penalties[1]);
    }
    if (winnerId === pair[0].id) wins++;
  }
  assert.ok(wins > 165 && wins < 300, `the champion won ${wins} of 300`);
  assert.ok(shootOuts > 0);
});

test('the Daily Squadle is one match a day for everybody, on ratings alone', () => {
  const seed = footballDailySeed('2026-12-26');
  const played = playDaily(seed, 'footballers', Array(12).fill(330));
  assert.deepEqual(played, playDaily(seed, 'footballers', Array(12).fill(330)));
  assert.equal(played.current, null);
  const [me] = played.players;
  assert.equal(me.cities.length, DAILY_PICKS);
  assert.ok(me.cities.every((c) => c.city.kind === 'footballer'));
  const mine = computeGameAnalytics(played.players, DAILY_PICKS).standings.find((s) => s.player.id === me.id)!;
  assert.equal(mine.totalScore, me.cities.reduce((sum, c) => sum + c.city.total, 0));
});

test('the streak grows by a day at a time', () => {
  assert.equal(streakAfter('2026-12-25', null), 1);
  assert.equal(streakAfter('2027-01-01', { lastDone: '2026-12-31', streak: 4 }), 5);
  assert.equal(streakAfter('2026-12-25', { lastDone: '2026-12-25', streak: 4 }), 4, 'the same day counts once');
  assert.equal(streakAfter('2026-12-25', { lastDone: '2026-12-22', streak: 4 }), 1);
});

test('shirts carry the name people know', () => {
  assert.deepEqual(
    ['Virgil van Dijk', 'Kevin De Bruyne', 'Son Heung-min', 'Pelé', 'Ronaldo Nazário', 'Lionel Messi', 'Ángel Di María'].map(shirtName),
    ['van Dijk', 'De Bruyne', 'Son', 'Pelé', 'Ronaldo', 'Messi', 'Di María']
  );
  // Within a squad of the same era, nobody should have to ask which one is meant.
  for (const era of ['modern', 'legends'] as Era[]) {
    const names = footballPool(era).map((f) => shirtName(f.name));
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  }
});
