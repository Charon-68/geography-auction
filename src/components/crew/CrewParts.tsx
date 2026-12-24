import { Crown } from 'lucide-react';
import type { CrewView, NightView } from '../../engine/crew';
import { PLAYER_COLORS } from '../../types/game';
import { listOf, type Note } from './useCrew';

export const STRONG = 'font-semibold text-[#1F2922] dark:text-[#EAE3D2]';

export function NoteLine({ note, className = '' }: { note: Note | null; className?: string }) {
  return (
    <p role="status" className={`text-sm font-semibold ${note?.isGood ? 'text-[#2E5A3E] dark:text-[#6EC292]' : 'text-[#A03D2A] dark:text-[#E5836B]'} ${className}`}>
      {note?.text}
    </p>
  );
}

/** Members in the crew now. */
export const friendsOf = (crew: CrewView) => crew.members.filter((m) => !m.left);
export const nameOf = (crew: CrewView, uid: string, me: string) => (uid === me ? 'You' : crew.members.find((m) => m.uid === uid)?.name ?? 'Someone');

/** Every friend keeps one colour, in joining order. */
export const colorOf = (crew: CrewView, uid: string) => PLAYER_COLORS[Math.max(0, crew.members.findIndex((m) => m.uid === uid)) % PLAYER_COLORS.length];
/** Text on such a colour: only the mustard is too light for paper white. */
export const inkOn = (color: string) => (color === '#C6922C' ? '#161F29' : '#FCF8EE');

/** The edge of a wax seal: nearly round, as if pressed by hand. */
const WAX = `M${Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * 2 * Math.PI;
  const r = 15.7 + 1.1 * Math.sin(5 * a) + 0.7 * Math.cos(3 * a + 1);
  return `${(18 + r * Math.cos(a)).toFixed(1)} ${(18 + r * Math.sin(a)).toFixed(1)}`;
}).join('L')}Z`;

interface TokenProps {
  crew: CrewView;
  uid: string;
  className?: string;
  /** Only an outline: this friend has not played. */
  isEmpty?: boolean;
  /** Last week's winner. */
  hasCrown?: boolean;
}

/** A friend, as a wax seal with their initial. The name stands next to it, or in its place for a screen reader. */
export function Token({ crew, uid, className = 'h-9 w-9 text-sm', isEmpty = false, hasCrown = false }: TokenProps) {
  const color = colorOf(crew, uid);
  const initial = [...(crew.members.find((m) => m.uid === uid)?.name ?? '?')][0]?.toUpperCase();
  return (
    <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full">
        <path d={WAX} fill={isEmpty ? 'var(--atlas-plate)' : color} stroke={isEmpty ? 'var(--atlas-ink-muted)' : 'var(--atlas-ink-line)'} strokeWidth="1.3" strokeDasharray={isEmpty ? '3 2.4' : undefined} />
        {!isEmpty && <circle cx="18" cy="18" r="11.5" fill="none" stroke={inkOn(color)} strokeOpacity="0.45" />}
      </svg>
      <span className="relative font-display-soft leading-none font-bold" style={{ color: isEmpty ? 'var(--atlas-ink-muted)' : inkOn(color) }}>
        {initial}
      </span>
      {hasCrown && <Crown className="absolute -top-3 left-1/2 h-4 w-4 -translate-x-1/2 -rotate-6 fill-[#E2B857] text-[#1F2922] dark:text-[#0B1117]" />}
    </span>
  );
}

/** "Tuesday, Auctionle: Ada won" */
export function nightLine(crew: CrewView, { at, name, winners }: NightView, me: string): string {
  const names = winners.map((uid) => nameOf(crew, uid, me));
  return `${new Date(at).toLocaleDateString('en-GB', { weekday: 'long' })}, ${name}: ${names.length > 1 ? `${listOf(names)} tied` : `${names[0] ?? 'Someone'} won`}`;
}
