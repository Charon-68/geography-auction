import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { countryName, REGION_LABELS, regionCodes, type QuizRegion } from '../../engine/mapple';
import { MapCanvas, MARK_FILL, useWorldMap, zoomFor, type Mark, type View } from './WorldMap';

export type { Mark } from './WorldMap';

/** Fills what the screen has left below the question. The world is wide and low, the continents are not. */
export function mapSize(region: QuizRegion): string {
  return region === 'world' ? 'aspect-[2/1] min-h-[250px] max-h-[max(250px,calc(100svh-370px))]' : 'h-[calc(100svh-370px)] min-h-[260px]';
}

interface QuizMapProps {
  region: QuizRegion;
  marks: Record<string, Mark>;
  /** Names to print on the map right now, such as the last answer. */
  callouts?: { code: string; mark: Mark }[];
  /** Zooms to this country whenever it changes. */
  focus?: string;
  /** Goes near enough to tell the countries around it apart. */
  isClose?: boolean;
  /** Called when a country is tapped. Without it, tapping shows the name of a marked country. */
  onPick?: (code: string) => void;
  className?: string;
}

export function QuizMap({ region, marks, callouts = [], focus, isClose = false, onPick, className = '' }: QuizMapProps) {
  const map = useWorldMap(region);
  const { size, drawn, view, viewRef, moveTo } = map;
  const [named, setNamed] = useState<string | null>(null);
  /** Where the player was looking before the map moved to an answer. */
  const beforeFocus = useRef<View | null>(null);
  const inPlay = useMemo(() => new Set(regionCodes(region)), [region]);

  useEffect(() => {
    beforeFocus.current = null;
  }, [region, size]);

  useEffect(() => {
    if (!focus && beforeFocus.current) {
      moveTo(beforeFocus.current, 'fly');
      beforeFocus.current = null;
    }
    if (!focus || !drawn || !size) return;
    const spot = drawn.spots.get(focus)!;
    beforeFocus.current ??= viewRef.current;
    const k = zoomFor(focus, drawn, inPlay, Math.min(size.w, size.h), isClose ? { max: 14, shapePx: 120 } : undefined);
    moveTo({ k, x: size.w / 2 - spot.x * k, y: size.h / 2 - spot.y * k }, 'fly');
  }, [focus, isClose, drawn, size, inPlay, viewRef, moveTo]);

  /** Only what is already answered may show its name. */
  const showName = (code: string | null) => setNamed(code && (marks[code] === 'right' || marks[code] === 'missed') ? code : null);

  const labels = [...callouts, ...(named && !callouts.some((c) => c.code === named) ? [{ code: named, mark: marks[named] }] : [])];

  return (
    <MapCanvas
      map={map}
      label={`Map: ${REGION_LABELS[region]}`}
      inPlay={inPlay}
      marks={marks}
      onTap={(code) => {
        if (!onPick) showName(code);
        else if (code) onPick(code);
      }}
      onHover={showName}
      pointing={Boolean(onPick)}
      className={`rounded-lg border-[1.5px] border-[#383226] dark:border-[#2E3B4A] shadow-[4px_5px_0_rgba(31,41,34,0.12)] dark:shadow-[4px_5px_0_rgba(0,0,0,0.45)] ${className}`}
    >
      {drawn && size && labels.map(({ code, mark }) => {
        const spot = drawn.spots.get(code)!;
        return (
          <motion.div
            key={code}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-none absolute z-10 flex items-center gap-1.5 rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-2.5 py-1 font-display text-sm font-semibold whitespace-nowrap text-[#1F2922] shadow-[2px_3px_0_rgba(31,41,34,0.22)] dark:border-[#39485A] dark:bg-[#161F29] dark:text-[#EAE3D2]"
            style={{
              left: Math.max(70, Math.min(size.w - 70, spot.x * view.k + view.x)),
              top: Math.max(26, Math.min(size.h - 12, spot.y * view.k + view.y - 14)),
              x: '-50%',
              y: '-100%',
            }}
          >
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: MARK_FILL[mark] }} />
            {countryName(code)}
          </motion.div>
        );
      })}
    </MapCanvas>
  );
}
