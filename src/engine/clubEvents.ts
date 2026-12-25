import type { AuctionGameState, GameAnalytics } from '../types/game';
import type { ClubEvent } from './club';
import { reportFor } from './football';

/** The most that counts as next to nothing. */
const BARGAIN = 20;

/** What a finished Squadle auction means for the club of the player in this seat, or null for other games. */
export function clubEventOf(state: AuctionGameState, { standings }: GameAnalytics, playerId: string | null | undefined, isOnline: boolean): ClubEvent | null {
  const mine = standings.find((s) => s.player.id === playerId);
  if (state.mode !== 'footballers' || !mine) return null;
  const cards = mine.player.cities.map((c) => c.city);
  const report = reportFor(cards, state.citiesPerPlayer);
  if (!report) return null;
  return {
    type: 'auction',
    won: mine === standings[0],
    signed: cards.map((c) => c.id),
    size: state.citiesPerPlayer,
    isOnline,
    hotPotato: state.hotPotato,
    misfit: report.misfit,
    chemistry: report.chemistry,
    noKeeper: !cards.some((c) => c.position === 'GK'),
    // Nothing has a price in Hot Potato, and with a brief the rating is another one than in the album.
    bargain: state.hotPotato || state.commission !== 'classic' ? 0 : Math.max(0, ...mine.player.cities.filter((c) => !c.isFreeAutoAward && c.price <= BARGAIN).map((c) => c.city.total)),
  };
}
