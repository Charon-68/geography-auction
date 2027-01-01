import {
  Binary, BookOpenText, Brain, Calculator, Camera, ChessKnight, Clapperboard, Columns2, Crosshair, Drama, Film, Gamepad2, Goal, Grid2x2, Grid3x3, Hash, Highlighter, Infinity as Endless, ListOrdered, MapPin,
  MicVocal, Orbit, Palette, Spool, Squirrel, Swords, Timer, Utensils, Zap, type LucideIcon,
} from 'lucide-react';
import { isCrewGame, type ListedId } from '../engine/tierList';

/** Each game's own logo, by the address of its file. */
const LOGOS = import.meta.glob<string>('../assets/games/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

const RED = ['#B84A35', '#FCF8EE'] as const;
const BLUE = ['#1E4D6B', '#FCF8EE'] as const;
const GREEN = ['#2E5A3E', '#FCF8EE'] as const;
const GOLD = ['#E2B857', '#161F29'] as const;
const PLUM = ['#6E4C6A', '#FCF8EE'] as const;
const TEAL = ['#2F6863', '#FCF8EE'] as const;
/** Signs for the games we have no logo of, in the colours of the atlas. */
export const SIGNS: Partial<Record<ListedId, readonly [icon: LucideIcon, colors: readonly [ground: string, ink: string]]>> = {
  mapple: [MapPin, GOLD], factmap: [MapPin, GOLD], filmlink: [Clapperboard, RED], krillionunlimited: [Endless, BLUE], wordrush: [Timer, RED], spotle: [MicVocal, GREEN], dailyorbs: [Orbit, PLUM],
  chesspuzzle: [ChessKnight, GREEN], spellingbee: [BookOpenText, GOLD], semantle: [Brain, PLUM], mathler: [Calculator, BLUE], redactle: [Highlighter, TEAL], dordle: [Columns2, GREEN], actorle: [Drama, RED],
  moviedle: [Film, PLUM], wheretaken: [Camera, TEAL], foodle: [Utensils, RED], pokedle: [Zap, GOLD], loldle: [Swords, BLUE], squirdle: [Squirrel, TEAL], hurdle: [ListOrdered, GREEN], squadle: [Goal, GREEN],
  sedecordle: [Grid2x2, BLUE], duotrigordle: [Grid3x3, PLUM], primel: [Hash, TEAL], numberle: [Binary, RED], wordhurdle: [Columns2, BLUE], weaver: [Spool, PLUM], factle: [ListOrdered, GOLD], artle: [Palette, TEAL],
  gamedle: [Gamepad2, PLUM], mapgame: [Crosshair, BLUE],
};
export const logoOf = (game: ListedId): string | undefined => (game === 'meridian' ? '/icon-192.png' : isCrewGame(game) ? LOGOS[`../assets/games/${game}.webp`] : undefined);

/** The logo of a game, or a sign that stands for it. */
export function Logo({ game, className = 'h-12 w-12' }: { game: ListedId; className?: string }) {
  const src = logoOf(game);
  const [Sign, [ground, ink]] = SIGNS[game] ?? [MapPin, GOLD];
  return (
    <span
      aria-hidden="true"
      style={src ? undefined : { backgroundColor: ground, color: ink }}
      className={`${className} flex shrink-0 items-center justify-center overflow-hidden rounded-xl border-[1.5px] border-[#1F2922] transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110 dark:border-[#39485A] ${src ? 'bg-[#FCF8EE]' : ''}`}
    >
      {src ? <img src={src} alt="" width={96} height={96} loading="lazy" draggable={false} className="h-full w-full" /> : <Sign className="h-1/2 w-1/2" strokeWidth={2.1} />}
    </span>
  );
}
