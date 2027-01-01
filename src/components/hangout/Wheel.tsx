import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { SPIN_MS, type Spin } from '../../engine/hangout';
import { listedGame, type ListedId } from '../../engine/tierList';
import { audio } from '../../utils/sound';
import { inkOn } from '../crew/CrewParts';
import { colorOfFriend, type RoomProps } from './parts';

const SLICES = ['#B84A35', '#C6922C', '#2E5A3E', '#1E4D6B', '#6E4C6A', '#2F6863'];
const TURNS = 6;
const point = (angle: number, r: number) => `${(100 + r * Math.sin(angle)).toFixed(2)} ${(100 - r * Math.cos(angle)).toFixed(2)}`;
const slow = (k: number) => 1 - (1 - k) ** 3.2;

interface WheelProps {
  spin: Spin;
  view: RoomProps['view'];
  offset: number;
  onStop: () => void;
}

/** Turns the same way on every screen: the server chose where it stops, and the time it started. */
export function Wheel({ spin, view, offset, onStop }: WheelProps) {
  const isStill = useReducedMotion() ?? false;
  const disc = useRef<SVGGElement>(null);
  const stopped = useRef(onStop);
  stopped.current = onStop;
  const n = spin.options.length;
  const slice = 360 / n;
  const end = 360 * TURNS - (spin.pick + 0.5) * slice;
  const [names] = useState(() => spin.options.map((id) => (spin.kind === 'game' ? listedGame(id as ListedId).name : view.friends.find((f) => f.id === id)?.name ?? '')));
  const [colors] = useState(() => spin.options.map((id, i) => {
    const friend = view.friends.find((f) => f.id === id);
    // The last slice must not match the first one next to it.
    return friend ? colorOfFriend(friend) : SLICES[i === n - 1 && i % SLICES.length === 0 ? 2 : i % SLICES.length];
  }));

  useEffect(() => {
    let frame = 0;
    let last = -1;
    const turn = () => {
      const k = isStill ? 1 : Math.max(0, Math.min(1, (Date.now() + offset - spin.at) / SPIN_MS));
      const angle = end * slow(k);
      disc.current?.setAttribute('transform', `rotate(${angle} 100 100)`);
      const passed = Math.floor(angle / slice);
      if (last >= 0 && passed !== last) audio.playRouletteTick();
      last = passed;
      if (k < 1) frame = requestAnimationFrame(turn);
      else stopped.current();
    };
    turn();
    return () => cancelAnimationFrame(frame);
  }, [spin, end, slice, offset, isStill]);

  return (
    <svg viewBox="-4 -12 208 216" role="img" aria-label={`A wheel with ${names.join(', ')}`} className="mx-auto w-full max-w-[19rem]">
      <circle cx="100" cy="100" r="99" fill="var(--atlas-ink-line)" />
      <g ref={disc}>
        {names.map((name, i) => {
          const [from, to] = [i * slice, (i + 1) * slice].map((deg) => (deg * Math.PI) / 180);
          const middle = (i + 0.5) * slice;
          return (
            <g key={i}>
              <path d={`M100 100L${point(from, 95)}A95 95 0 ${slice > 180 ? 1 : 0} 1 ${point(to, 95)}Z`} fill={colors[i]} stroke="var(--atlas-ink-line)" strokeWidth="1.2" />
              <text x="180" y="100" textAnchor="end" dominantBaseline="central" transform={`rotate(${middle - 90} 100 100)`} fill={inkOn(colors[i])} fontSize={n > 8 ? 8.6 : 10} fontWeight="700" textLength={name.length > 13 ? 66 : undefined} lengthAdjust="spacingAndGlyphs">
                {name}
              </text>
            </g>
          );
        })}
      </g>
      <circle cx="100" cy="100" r="13" fill="var(--atlas-plate)" stroke="var(--atlas-ink-line)" strokeWidth="2" />
      <path d="M100 16L91 -8H109Z" fill="#E2B857" stroke="var(--atlas-ink-line)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
