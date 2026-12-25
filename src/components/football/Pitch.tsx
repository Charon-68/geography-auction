import { useMemo } from 'react';
import { toPoints } from '../../engine/auction';
import { linkBetween, reportFor, squadReport, type LineUpSpot, type SquadReport } from '../../engine/football';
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

/** The looks a club can choose from: the ground, its lines, and whether it is dark enough for pale letters. */
const TURFS: Record<string, { ground: string; lines: string; shade: string; pattern: 'stripes' | 'checks' | 'rings' | 'none'; isDark?: boolean }> = {
  stripes: { ground: 'bg-[#C5D6B4] dark:bg-[#1B2C24]', lines: 'stroke-[#FAF4E6] dark:stroke-[#EAE3D2]/35', shade: 'fill-[#1F2922]/[0.045] dark:fill-white/[0.035]', pattern: 'stripes' },
  plain: { ground: 'bg-[#D3D9A9] dark:bg-[#2A3019]', lines: 'stroke-[#FAF4E6] dark:stroke-[#EAE3D2]/35', shade: '', pattern: 'none' },
  checks: { ground: 'bg-[#BFD3AE] dark:bg-[#19301F]', lines: 'stroke-[#FAF4E6] dark:stroke-[#EAE3D2]/35', shade: 'fill-[#1F2922]/[0.06] dark:fill-white/[0.045]', pattern: 'checks' },
  rings: { ground: 'bg-[#C2D9BE] dark:bg-[#183029]', lines: 'stroke-[#FAF4E6] dark:stroke-[#EAE3D2]/35', shade: 'stroke-[#1F2922]/[0.07] dark:stroke-white/[0.05]', pattern: 'rings' },
  street: { ground: 'bg-[#D9C7B4] dark:bg-[#2C2723]', lines: 'stroke-[#A84F3B]/70 dark:stroke-[#CF7A63]/60', shade: '', pattern: 'none' },
  snow: { ground: 'bg-[#EDF1F0] dark:bg-[#27313A]', lines: 'stroke-[#C0603F]/75 dark:stroke-[#D98A6E]/70', shade: 'fill-[#1E4D6B]/[0.04] dark:fill-white/[0.04]', pattern: 'stripes' },
  night: { ground: 'bg-[#1C3A2B] dark:bg-[#10241B]', lines: 'stroke-[#EAE3D2]/50', shade: 'fill-white/[0.05]', pattern: 'stripes', isDark: true },
  gold: { ground: 'bg-[#EBD48E] dark:bg-[#3A2F12]', lines: 'stroke-[#FFF9E6] dark:stroke-[#E5B85B]/55', shade: 'fill-[#8A5F14]/[0.1] dark:fill-[#E5B85B]/[0.08]', pattern: 'checks' },
};

interface PitchProps {
  player: Player;
  size: number;
  /** Lots whose rating is known. Leave out while the auction runs. */
  revealed?: ReadonlySet<string>;
  /** For a wide picture: larger tokens. */
  isLarge?: boolean;
  /** One of `TURFS`. */
  turf?: string;
  /** Holds the squad to this formation. Without it the best one is found. */
  shape?: Record<Position, number>;
  /** Only the ground, as a sample. */
  isBare?: boolean;
  className?: string;
}

/** A squad where the manager would put it: the best formation, gold lines between friends, and the places still open. */
export function Pitch({ player, size, revealed, isLarge = false, turf = 'stripes', shape, isBare = false, className = '' }: PitchProps) {
  const shapeKey = shape && POSITIONS.map((p) => shape[p]).join('-');
  const report = useMemo((): SquadReport | null => {
    const cards = player.cities.map((c) => c.city);
    const isOpen = (card: (typeof cards)[number]) => Boolean(revealed?.has(card.id));
    return shape ? squadReport(cards, 11, isOpen, shape) : reportFor(cards, size, isOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.cities, size, revealed, shapeKey]);
  const { ground, lines, shade, pattern, isDark = false } = TURFS[turf] ?? TURFS.stripes;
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
      {...(isBare ? { 'aria-hidden': true } : { role: 'group', 'aria-label': `${player.name}'s squad, ${report.formation}` })}
      className={`relative block overflow-hidden rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] ${ground} ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {pattern === 'stripes' && [0, 2, 4, 6].map((i) => <rect key={i} x={i * 25} width="25" height="100" className={shade} />)}
        {pattern === 'checks' && Array.from({ length: 32 }, (_, i) => (i + Math.floor(i / 8)) % 2 === 0 && <rect key={i} x={(i % 8) * 25} y={Math.floor(i / 8) * 25} width="25" height="25" className={shade} />)}
        {pattern === 'rings' && [30, 60, 90, 120].map((r) => <ellipse key={r} cx="100" cy="50" rx={r} ry={r * 0.62} fill="none" strokeWidth="14" className={shade} />)}
        <g fill="none" className={lines} strokeWidth="1.6" vectorEffect="non-scaling-stroke">
          <path vectorEffect="non-scaling-stroke" d="M100 0V100M0 20H26V80H0M200 20H174V80H200M0 36H10V64H0M200 36H190V64H200" />
          <ellipse vectorEffect="non-scaling-stroke" cx="100" cy="50" rx="17" ry="20" />
        </g>
        {links.map(({ a, b }) => (
          <path key={`${a.key}-${b.key}`} d={bow(a, b)} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2" className="stroke-[#B07A12] dark:stroke-[#E5B85B]" strokeOpacity={links.length > 14 ? 0.35 : 0.7} />
        ))}
      </svg>
      {!isBare && <ul>
        {places.map(({ key, x, y, position, spot }) => (
          <li key={key} className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${isLarge ? 'w-28' : 'w-[4.75rem]'}`} style={{ left: `${x}%`, top: `${y}%` }}>
            {spot ? <Shirt spot={spot} color={player.color} isLarge={isLarge} isOpen={Boolean(revealed?.has(spot.card.id))} /> : <OpenPlace position={position} isLarge={isLarge} isDark={isDark} />}
          </li>
        ))}
      </ul>}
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

function OpenPlace({ position, isLarge, isDark }: { position: Position; isLarge: boolean; isDark: boolean }) {
  return (
    <span className={`flex items-center justify-center rounded-full border-[1.5px] border-dashed font-mono-tabular font-bold dark:border-[#B8B09E] dark:text-[#D6CFBE] ${isDark ? 'border-[#B8B09E] text-[#E6DFCE]' : 'border-[#434B3E] text-[#343C30]'} ${isLarge ? 'h-11 w-11 text-base' : 'h-7 w-7 text-[0.5625rem]'}`}>
      {position}
      <span className="sr-only"> still open</span>
    </span>
  );
}
