/**
 * Which names and flags fit on the map right now. As on any good map, a country is only labelled once there is room:
 * big countries first, small ones as you zoom in, and never two on top of each other.
 */

/** Countries that cover less than this many square pixels get a dot. */
export const DOT_BELOW_PX = 28;

export const LABEL_LOOKS = ['names', 'flags', 'both', 'none'] as const;
export type LabelLook = (typeof LABEL_LOOKS)[number];

export interface LabelSpec {
  code: string;
  x: number;
  y: number;
  /** Square pixels before zooming. */
  area: number;
  /** Pixels before zooming to the next country's label. */
  room: number;
  lines: string[];
  fontPx: number;
}

export interface PlacedLabel {
  spec: LabelSpec;
  /** Centre of the label on the screen. */
  x: number;
  y: number;
  /** 0 when only the name shows. */
  flagPx: number;
  hasName: boolean;
}

const LINE_CHARS = 12;
const LINE_HEIGHT = 1.12;
const GAP_PX = 4;

/** "Central African Republic" -> three short lines, which fit a country better than one long one. */
export function wrapName(name: string): string[] {
  const lines: string[] = [];
  for (const word of name.split(' ')) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + word.length < LINE_CHARS) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
}

export function labelSpecs(spots: { code: string; name: string; x: number; y: number; area: number }[]): LabelSpec[] {
  return [...spots]
    .sort((a, b) => b.area - a.area)
    .map(({ code, name, x, y, area }, rank) => ({
      code,
      x,
      y,
      area,
      room: Math.min(...spots.filter((o) => o.code !== code).map((o) => Math.hypot(o.x - x, o.y - y))),
      lines: wrapName(name),
      fontPx: rank < 10 ? 15 : rank < 70 ? 13 : 12,
    }));
}

interface Options {
  look: LabelLook;
  view: { k: number; x: number; y: number };
  size: { w: number; h: number };
  /** Always labelled, whatever the look and the room. */
  chosen?: string | null;
}

export function placeLabels(specs: LabelSpec[], { look, view: { k, x: dx, y: dy }, size, chosen }: Options): PlacedLabel[] {
  const taken: [left: number, top: number, right: number, bottom: number][] = [];
  const placed: PlacedLabel[] = [];
  const order = chosen ? [...specs].sort((a, b) => Number(b.code === chosen) - Number(a.code === chosen)) : specs;
  for (const spec of order) {
    const isChosen = spec.code === chosen;
    if (look === 'none' && !isChosen) continue;
    const span = Math.sqrt(spec.area) * k;
    const hasName = look !== 'flags' || isChosen;
    const flagPx = look === 'names' || (look === 'none' && !isChosen) ? 0 : hasName ? 22 : Math.max(20, Math.min(46, span * 0.4));
    // shortcut: widths are guessed at 0.56 of the letter height per letter, measure them if labels start to touch
    const w = Math.max(flagPx, hasName ? Math.max(...spec.lines.map((l) => l.length)) * spec.fontPx * 0.56 : 0);
    const h = (flagPx * 2) / 3 + (hasName ? spec.lines.length * spec.fontPx * LINE_HEIGHT : 0) + (flagPx && hasName ? 3 : 0);
    if (!isChosen && w > span * 2 && w * 0.6 > spec.room * k) continue;
    const isDot = spec.area * k * k < DOT_BELOW_PX;
    const x = spec.x * k + dx;
    const y = spec.y * k + dy + (isDot ? h / 2 + 6 : 0);
    const box = [x - w / 2 - GAP_PX, y - h / 2 - GAP_PX / 2, x + w / 2 + GAP_PX, y + h / 2 + GAP_PX / 2] as const;
    if (box[2] < 0 || box[3] < 0 || box[0] > size.w || box[1] > size.h) continue;
    if (!isChosen && taken.some(([l, t, r, b]) => box[0] < r && box[2] > l && box[1] < b && box[3] > t)) continue;
    taken.push([...box]);
    placed.push({ spec, x, y, flagPx, hasName });
  }
  return placed;
}
