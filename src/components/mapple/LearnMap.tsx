import { memo, useEffect, useMemo } from 'react';
import { countryName, regionCodes, type QuizRegion } from '../../engine/mapple';
import { labelSpecs, placeLabels, type LabelLook } from '../../utils/mapLabels';
import { CountryFlag } from '../CountryFlag';
import { MapCanvas, useWorldMap, zoomFor, type Mark, type Size } from './WorldMap';
import { NAME_ANCHORS, type Inset } from './worldData';

const WORLD = regionCodes('world');
const IN_PLAY = new Set(WORLD);

/** The parts of the map that the search box, the panel and the buttons cover. LearnView lays them out to match. */
function insetOf({ w }: Size): Inset {
  return w >= 1024 ? { top: 72, right: 16, bottom: 24, left: 400 } : { top: 112, right: 0, bottom: 285, left: 0 };
}

/** Somewhere to fly to. A new object flies again, even to the same place. */
export type Aim = { code: string } | { region: QuizRegion };

const LabelFlag = memo(function LabelFlag({ code }: { code: string }) {
  return <CountryFlag country={countryName(code)} isoCode={code} label="" className="block h-full w-full rounded-[2px]" />;
});

interface LearnMapProps {
  look: LabelLook;
  marks: Record<string, Mark>;
  /** Labelled whatever the look, such as the country in the panel. */
  chosen: string | null;
  aim: Aim;
  /** Rings the marked country and puts tapping aside. */
  isGuided: boolean;
  onTap: (code: string | null) => void;
}

export function LearnMap({ look, marks, chosen, aim, isGuided, onTap }: LearnMapProps) {
  const map = useWorldMap('world', { maxZoom: 40, insetOf, anchors: NAME_ANCHORS });
  const { size, drawn, view, viewRef, moveTo } = map;

  /** The part of the map that nothing covers. */
  const clear = useMemo(() => {
    if (!size) return null;
    const { top, right, bottom, left } = insetOf(size);
    return { left, top, right: size.w - right, bottom: size.h - bottom, w: size.w - left - right, h: size.h - top - bottom };
  }, [size]);

  useEffect(() => {
    if (!drawn || !clear) return;
    let at: { x: number; y: number };
    let k: number;
    if ('code' in aim) {
      at = drawn.spots.get(aim.code)!;
      k = zoomFor(aim.code, drawn, IN_PLAY, Math.min(clear.w, clear.h), { max: 14, shapePx: 120 });
    } else {
      const box = drawn.boundsOf(aim.region);
      const [w, h] = [box.right - box.left, box.bottom - box.top];
      // An upright phone would show the whole world as a thin strip, so it starts closer.
      k = aim.region === 'world' ? Math.min(2.4, (clear.h * 0.95) / h) : Math.min(clear.w / w, clear.h / h) * 0.96;
      if (aim.region === 'world' && clear.w > clear.h) k = 1;
      at = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    }
    moveTo({ k, x: (clear.left + clear.right) / 2 - at.x * k, y: (clear.top + clear.bottom) / 2 - at.y * k }, 'fly');
  }, [aim, drawn, clear, moveTo]);

  const handleTap = (code: string | null) => {
    onTap(code);
    if (!code || !drawn || !clear) return;
    // Do not let the panel cover what was just tapped.
    const spot = drawn.spots.get(code)!;
    const { k, x, y } = viewRef.current;
    const [sx, sy] = [spot.x * k + x, spot.y * k + y];
    const nudge = (at: number, from: number, to: number) => (at < from + 40 ? from + 40 - at : at > to - 40 ? to - 40 - at : 0);
    const [dx, dy] = [nudge(sx, clear.left, clear.right), nudge(sy, clear.top, clear.bottom)];
    if (dx || dy) moveTo({ k, x: x + dx, y: y + dy }, 'glide');
  };

  const specs = useMemo(() => (drawn ? labelSpecs(WORLD.map((code) => ({ code, name: countryName(code), ...drawn.spots.get(code)! }))) : []), [drawn]);
  const labels = size ? placeLabels(specs, { look, view, size, chosen }) : [];

  return (
    <MapCanvas
      map={map}
      label="World map. Every country is also in the search list."
      inPlay={IN_PLAY}
      marks={marks}
      onTap={handleTap}
      pointing={!isGuided}
      pulse={isGuided}
      roams
      className="h-full"
      zoomClassName="right-3 bottom-3 max-lg:hidden lg:right-5 lg:bottom-5"
    >
      <div aria-hidden="true">
        {labels.map(({ spec: { code, lines, fontPx }, x, y, flagPx, hasName }) => (
          <div key={code} data-code={isGuided ? undefined : code} className="absolute top-0 left-0 will-change-transform" style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` }}>
            <div className={`atlas-map-label ${code === chosen ? 'is-chosen' : ''}`} style={{ fontSize: fontPx }}>
              {flagPx > 0 && (
                <span className="atlas-map-flag" style={{ width: flagPx, height: (flagPx * 2) / 3 }}>
                  <LabelFlag code={code} />
                </span>
              )}
              {hasName && lines.map((line) => <span key={line}>{line}</span>)}
            </div>
          </div>
        ))}
      </div>
    </MapCanvas>
  );
}
