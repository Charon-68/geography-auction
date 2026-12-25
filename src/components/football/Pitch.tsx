import { useMemo } from 'react';
import { toPoints } from '../../engine/auction';
import { linkBetween, reportFor, type LineUpSpot } from '../../engine/football';
import type { Player, Position } from '../../types/game';
import { POSITION_NAMES, POSITIONS } from '../../data/footballers';
import { CountryFlag } from '../CountryFlag';

/** How far up the pitch each line stands, in percent. */
const DEPTH: Record<Position, number> = { GK: 8, DEF: 31, MID: 58, FWD: 85 };
/** Where the players of a line stand across the pitch, by how many there are. */
const ACROSS: Record<number, number[]> = { 1: [50], 2: [29, 71], 3: [19, 50, 81], 4: [13, 38, 62, 87], 5: [10, 30, 50, 70, 90] };

/** Whose shirt does not carry the last word of the name, or carries one that others in the game have too. */
const SHIRTS: Record<string, string> = {
  'Bernardo Silva': 'Bernardo', 'Bobby Charlton': 'Charlton', 'Carlos Alberto': 'C. Alberto', 'Cristiano Ronaldo': 'Cristiano', 'David Silva': 'D. Silva',
  'Kim Min-jae': 'Kim', 'Park Ji-sung': 'Park', 'Roberto Carlos': 'R. Carlos', 'Ronaldo Nazário': 'Ronaldo', 'Son Heung-min': 'Son', 'Thiago Alcântara': 'Thiago',
  'Thiago Silva': 'T. Silva', 'Vinícius Júnior': 'Vinícius', 'Yaya Touré': 'Yaya Touré',
};

/** The name on the back of the shirt. */
export function shirtName(name: string): string {
  if (SHIRTS[name]) return SHIRTS[name];
  const parts = name.split(' ');
  const from = parts.findIndex((part, i) => i > 0 && /^(van|der|de|di|del|ter|dalla)$/i.test(part));
  return from > 0 ? parts.slice(from).join(' ') : parts.at(-1)!;
}

interface Placed {
  key: string;
  x: number;
  y: number;
  position: Position;
  spot?: LineUpSpot;
}

/** A slightly bent line, so that it goes past whoever stands between the two. */
function bow(a: Placed, b: Placed): string {
  const [dx, dy] = [(b.x - a.x) * 2, b.y - a.y];
  const bend = 0.16;
  return `M${a.x * 2} ${a.y}Q${a.x + b.x + dy * bend} ${(a.y + b.y) / 2 - dx * bend} ${b.x * 2} ${b.y}`;
}

interface PitchProps {
  player: Player;
  size: number;
  /** Lots whose rating is known. Leave out while the auction runs. */
  revealed?: ReadonlySet<string>;
  /** For a wide picture: larger tokens. */
  isLarge?: boolean;
  className?: string;
}

/** A squad where the manager would put it: the best formation, gold lines between friends, and the places still open. */
export function Pitch({ player, size, revealed, isLarge = false, className = '' }: PitchProps) {
  const report = useMemo(() => reportFor(player.cities.map((c) => c.city), size, (card) => Boolean(revealed?.has(card.id))), [player.cities, size, revealed]);
  if (!report) return null;

  const places: Placed[] = POSITIONS.flatMap((position) => {
    const spots = report.spots.filter((s) => s.position === position);
    const count = spots.length + report.open[position];
    return Array.from({ length: count }, (_, i): Placed => ({ key: spots[i]?.card.id ?? `${position}-${i}`, x: DEPTH[position], y: ACROSS[count][i], position, spot: spots[i] }));
  });
  const taken = places.filter((p): p is Placed & { spot: LineUpSpot } => Boolean(p.spot));
  const links = taken.flatMap((a, i) => taken.slice(i + 1).flatMap((b) => (linkBetween(a.spot.card, b.spot.card) ? [{ a, b }] : [])));

  return (
    <div
      role="group"
      aria-label={`${player.name}'s squad, ${report.formation}`}
      className={`relative overflow-hidden rounded-lg border-[1.5px] border-[#1F2922] bg-[#C5D6B4] dark:border-[#39485A] dark:bg-[#1B2C24] ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {[0, 2, 4, 6].map((i) => (
          <rect key={i} x={i * 25} width="25" height="100" className="fill-[#1F2922]/[0.045] dark:fill-white/[0.035]" />
        ))}
        <g fill="none" className="stroke-[#FAF4E6] dark:stroke-[#EAE3D2]/35" strokeWidth="1.6" vectorEffect="non-scaling-stroke">
          <path vectorEffect="non-scaling-stroke" d="M100 0V100M0 20H26V80H0M200 20H174V80H200M0 36H10V64H0M200 36H190V64H200" />
          <ellipse vectorEffect="non-scaling-stroke" cx="100" cy="50" rx="17" ry="20" />
        </g>
        {links.map(({ a, b }) => (
          <path key={`${a.key}-${b.key}`} d={bow(a, b)} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2" className="stroke-[#B07A12] dark:stroke-[#E5B85B]" strokeOpacity={links.length > 14 ? 0.35 : 0.7} />
        ))}
      </svg>
      <ul>
        {places.map(({ key, x, y, position, spot }) => (
          <li key={key} className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${isLarge ? 'w-28' : 'w-[4.75rem]'}`} style={{ left: `${x}%`, top: `${y}%` }}>
            {spot ? <Shirt spot={spot} color={player.color} isLarge={isLarge} isOpen={Boolean(revealed?.has(spot.card.id))} /> : <OpenPlace position={position} isLarge={isLarge} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Shirt({ spot: { card, position, fit }, color, isLarge, isOpen }: { spot: LineUpSpot; color: string; isLarge: boolean; isOpen: boolean }) {
  const isMisplaced = fit < 1;
  return (
    <>
      <span
        className={`flex items-center justify-center rounded-full border-[1.5px] font-mono-tabular font-bold text-[#FFFFFF] ${isMisplaced ? 'border-dashed border-[#FAF4E6]' : 'border-[#1F2922] dark:border-[#0E141B]'} ${isLarge ? 'h-9 w-9 text-base' : 'h-[1.375rem] w-[1.375rem] text-[0.625rem]'}`}
        style={{ backgroundColor: `color-mix(in srgb, ${color} 72%, #161D18)` }}
      >
        {isOpen ? Math.round(toPoints(card.total * fit)) : <CountryFlag country={card.country} isoCode={card.isoCode} label="" className={isLarge ? 'h-3.5 w-5' : 'h-2 w-3'} />}
      </span>
      <span className={`mt-px max-w-full truncate rounded-sm bg-[#FAF4E6]/85 px-1 font-semibold text-[#1F2922] dark:bg-[#0E141B]/80 dark:text-[#EAE3D2] ${isLarge ? 'text-base leading-5' : 'text-[0.625rem] leading-3.5'}`}>
        {shirtName(card.name)}
        <span className="sr-only">
          , {POSITION_NAMES[position]}
          {isMisplaced && ', out of position'}
        </span>
      </span>
    </>
  );
}

function OpenPlace({ position, isLarge }: { position: Position; isLarge: boolean }) {
  return (
    <span className={`flex items-center justify-center rounded-full border-[1.5px] border-dashed border-[#434B3E] font-mono-tabular font-bold text-[#3A4236] dark:border-[#B8B09E] dark:text-[#C9C1AE] ${isLarge ? 'h-11 w-11 text-base' : 'h-7 w-7 text-[0.5625rem]'}`}>
      {position}
      <span className="sr-only"> still open</span>
    </span>
  );
}
