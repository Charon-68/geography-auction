import { useEffect, useState } from 'react';
import type { Day, FriendView, HangoutView, Mark } from '../../engine/hangout';
import type { ListedId } from '../../engine/tierList';
import { PLAYER_COLORS } from '../../types/game';
import { localDay } from '../../utils/crewSave';
import { inkOn } from '../crew/CrewParts';
import type { HangoutActions } from './useHangout';

const FRIEND_COLORS = [...PLAYER_COLORS, '#4A4F8A', '#5F6B2A', '#8A2F57', '#3F4A44'];
export const colorOfFriend = ({ color }: Pick<FriendView, 'color'>) => FRIEND_COLORS[color % FRIEND_COLORS.length];

/** What every part of the room needs. */
export interface RoomProps extends HangoutActions {
  view: HangoutView;
  me: string;
  dayKey: string;
  day: Day;
  /** Friends, with this player first. */
  friends: FriendView[];
}
export const nameIn = (view: HangoutView, id: string, me: string) => (id === me ? 'You' : view.friends.find((f) => f.id === id)?.name ?? 'Someone');

interface SealProps {
  friend: FriendView;
  className?: string;
  /** Only an outline: not played yet. */
  isEmpty?: boolean;
}
/** A friend as a round seal with an initial. Their name stands next to it, or in its place for a screen reader. */
export function Seal({ friend, className = 'h-7 w-7 text-xs', isEmpty = false }: SealProps) {
  const color = colorOfFriend(friend);
  return (
    <span
      aria-hidden="true"
      style={isEmpty ? undefined : { backgroundColor: color, color: inkOn(color) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] font-bold leading-none ${
        isEmpty ? 'border-dashed border-[#8F7F63] text-[#66614F] dark:border-[#5A6B7D] dark:text-[#8A96A3]' : 'border-[#1F2922] dark:border-[#05080B]'
      } ${className}`}
    >
      {[...friend.name][0]?.toUpperCase()}
    </span>
  );
}

/** Who has played a game and who has not, with results. */
export function PlayedBy({ friends, marks = {}, crowns, me }: { friends: FriendView[]; marks?: Record<string, Mark>; crowns: string[]; me: string }) {
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="Who has played it">
      {friends.map((friend) => {
        const mark = marks[friend.id];
        const name = friend.id === me ? 'You' : friend.name;
        const isBest = crowns.includes(friend.id);
        return (
          <li key={friend.id} title={`${name}: ${mark ? mark.text ?? 'played' : 'not played yet'}`} className={`inline-flex items-center rounded-full ${mark?.text ? 'border border-[#CBBBA0] bg-[#FAF4E6] pr-2 dark:border-[#39485A] dark:bg-[#0E141B]' : ''}`}>
            <Seal friend={friend} isEmpty={!mark} className="h-6 w-6 text-[0.7rem]" />
            <span className="sr-only">{name}: {mark ? 'played' : 'not played yet'}</span>
            {mark?.text && (
              <span className={`ml-1 font-mono-tabular text-xs ${isBest ? 'font-bold text-[#2E5A3E] dark:text-[#6EC292]' : 'font-medium text-[#434B3E] dark:text-[#B8B09E]'}`}>
                {mark.text}
                {isBest && <span className="sr-only">, the best</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The time on the server's clock, a few times a second while `isOn`. */
export function useServerTime(offset: number, isOn: boolean): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!isOn) return;
    const tick = () => setNow(Date.now() + offset);
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [offset, isOn]);
  return now;
}

/** Today on this player's calendar. It changes by itself at midnight. */
export function useToday(): string {
  const [day, setDay] = useState(() => localDay());
  useEffect(() => {
    const look = () => setDay(localDay());
    const timer = window.setInterval(look, 20_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return day;
}

/** Games this player opened from the room and has not marked yet, the last one first. */
export type OnOpen = (game: ListedId) => void;
