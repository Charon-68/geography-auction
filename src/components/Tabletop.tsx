import { useEffect, useRef, type RefObject } from 'react';
import type { PieceName } from '../tabletop/pieces';
import { layTable, showPiece, showPlayers, type Look } from '../tabletop/scene';

/** The table full of moving things behind the start screen. `cover` hides part of it, which then costs nothing. */
export function Tabletop({ look: { night, still }, cover }: { look: Look; cover: RefObject<HTMLElement | null> }) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  useEffect(
    () => layTable(back.current!, front.current!, () => cover.current?.getBoundingClientRect(), { night, still }),
    [night, still, cover]
  );
  // As tall as the screen gets, so that a phone's address bar sliding away does not lay the table again.
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-16 -z-10 h-[calc(100lvh-4rem)]">
      <canvas ref={back} className="absolute inset-0 h-full w-full" />
      <canvas ref={front} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

/** One thing from the table, on its own. */
export function PieceArt({ piece, look: { night, still }, className }: { piece: PieceName; look: Look; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => showPiece(ref.current!, piece, { night, still }), [piece, night, still]);
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}

/** One player as a wooden figure, or several as the podium of the best three. */
export function PlayerArt({ players, night, className }: { players: { place: number; color: string }[]; night: boolean; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const looks = JSON.stringify(players.map(({ place, color }) => ({ place, color })));
  useEffect(() => showPlayers(ref.current!, JSON.parse(looks), night), [looks, night]);
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
