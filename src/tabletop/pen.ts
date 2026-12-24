/** x runs to the lower right, y to the lower left, z up. One unit is the side of a tile. */
export type Point = readonly [x: number, y: number, z?: number];
export type Ring = readonly (readonly [number, number])[];
/** Part of the screen around a point, in tiles. */
export type Box = readonly [left: number, top: number, right: number, bottom: number];

const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;
/** How a flat circle of radius 1 looks from the camera. */
const WIDE = COS * Math.SQRT2;
const FLAT = SIN * Math.SQRT2;
const TAU = Math.PI * 2;

export const iso = ([x, y, z = 0]: Point): [number, number] => [(x - y) * COS, (x + y) * SIN - z];

export const INK = '#2B2620';

const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k);

/** The white of flags. It keeps its own tone at night, or a tricolour would look like another one. */
export const FLAG_WHITE = '#F7F2E6';

/** The same colour by night: pale things sink into the dark table, strong colours keep some of their glow. */
export function atNight(hex: string): string {
  if (hex === INK) return '#070B10';
  if (hex === FLAG_WHITE) return '#A7A69D';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  const k = 0.24 + 0.62 * light * light;
  return `rgb(${mix(r, 24, k)} ${mix(g, 34, k)} ${mix(b, 46, k)})`;
}

/** Draws solid things in isometric view with an ink outline and two tones of shade, like an old printed plate. */
export class Pen {
  private readonly colors = new Map<string, string>();
  private readonly stamps = new Map<unknown, { canvas: HTMLCanvasElement; left: number; top: number }>();

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly night: boolean,
    /** Width of the ink line, in tiles. */
    readonly line: number
  ) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }

  paint(hex: string): string {
    if (!this.night || hex[0] !== '#') return hex;
    let color = this.colors.get(hex);
    if (!color) this.colors.set(hex, (color = atNight(hex)));
    return color;
  }

  /** Fills the current path, then goes round it in ink. */
  finish(fill: string | null, ink = 1): void {
    const { ctx } = this;
    if (fill) {
      ctx.fillStyle = this.paint(fill);
      ctx.fill();
    }
    if (ink > 0) this.stroke(INK, ink);
  }

  stroke(color: string, width = 1): void {
    this.ctx.strokeStyle = this.paint(color);
    this.ctx.lineWidth = this.line * width;
    this.ctx.stroke();
  }

  trace(points: readonly Point[], close = true): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...iso(p));
    if (close) ctx.closePath();
  }

  shape(points: readonly Point[], fill: string | null, ink = 1): void {
    this.trace(points);
    this.finish(fill, ink);
  }

  /** A stick between two points. */
  rod(from: Point, to: Point, width: number, fill: string): void {
    this.trace([from, to], false);
    this.bar(width, fill);
  }

  /** Turns the current path into a stick. */
  bar(width: number, fill: string): void {
    this.stroke(INK, width / this.line + 2);
    this.stroke(fill, width / this.line);
  }

  /** Any flat outline pulled up into a solid. */
  solid(ring: Ring, z0: number, z1: number, top: string, left: string, right: string, ink = 1): void {
    const n = ring.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % n];
      area += ax * by - bx * ay;
    }
    const turn = Math.sign(area);
    /** 0 looks away from the camera, 1 is the left tone, 2 the right one. */
    const sides = ring.map(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % n];
      const nx = (by - ay) * turn;
      const ny = (ax - bx) * turn;
      return nx + ny <= 1e-9 ? 0 : nx > ny ? 2 : 1;
    });
    const first = sides.findIndex((side, i) => side !== sides[(i + n - 1) % n]);
    const runs: { from: number; length: number; side: number; depth: number }[] = [];
    for (let i = Math.max(first, 0), seen = 0; seen < n; ) {
      const side = sides[i];
      let length = 0;
      let depth = -Infinity;
      while (seen < n && sides[(i + length) % n] === side) {
        const [x, y] = ring[(i + length) % n];
        depth = Math.max(depth, x + y);
        length++;
        seen++;
      }
      if (side) runs.push({ from: i, length, side, depth });
      i = (i + length) % n;
    }
    runs.sort((a, b) => a.depth - b.depth);
    for (const { from, length, side } of runs) {
      const edge = Array.from({ length: length + 1 }, (_, k) => ring[(from + k) % n]);
      this.shape([...edge.map(([x, y]): Point => [x, y, z0]), ...edge.reverse().map(([x, y]): Point => [x, y, z1])], side === 1 ? left : right, ink);
    }
    this.shape(ring.map(([x, y]): Point => [x, y, z1]), top, ink);
  }

  /**
   * Puts down a thing whose look never changes. It is drawn once, inside `box`, and copied from then on, which is
   * many times quicker. Only for use straight on the table, not inside `onFloor` and the like.
   */
  stamp(key: unknown, at: Point, box: Box, draw: (pen: Pen) => void): void {
    const { a: scale, e, f } = this.ctx.getTransform();
    let stamp = this.stamps.get(key);
    if (!stamp) {
      const [left, top, right, bottom] = box.map((side, i) => (i < 2 ? Math.floor(side * scale) - 3 : Math.ceil(side * scale) + 3));
      const canvas = document.createElement('canvas');
      canvas.width = right - left;
      canvas.height = bottom - top;
      const pen = new Pen(canvas.getContext('2d')!, this.night, this.line);
      pen.ctx.setTransform(scale, 0, 0, scale, -left, -top);
      draw(pen);
      this.stamps.set(key, (stamp = { canvas, left, top }));
    }
    const [x, y] = iso(at);
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, Math.round(e + x * scale), Math.round(f + y * scale)); // whole pixels stay sharp
    this.ctx.drawImage(stamp.canvas, stamp.left, stamp.top);
    this.ctx.restore();
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, top: string, left: string, right: string): void {
    this.solid([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, z + h, top, left, right);
  }

  /** A drum, a disc or a cone: radius `r0` below and `r1` on top. */
  drum([x, y, z = 0]: Point, r0: number, r1: number, h: number, top: string, left: string, right: string): void {
    const { ctx } = this;
    const [cx, low] = iso([x, y, z]);
    const high = low - h;
    const body = (start: number) => {
      ctx.beginPath();
      ctx.ellipse(cx, low, r0 * WIDE, r0 * FLAT, 0, start, 0, true);
      ctx.ellipse(cx, high, r1 * WIDE, r1 * FLAT, 0, 0, start);
      ctx.closePath();
    };
    body(Math.PI);
    this.finish(left, 0);
    body(Math.PI * 0.4);
    this.finish(right, 0);
    body(Math.PI);
    this.finish(null);
    if (r1 > 0) this.disc([x, y, z + h], r1, top);
  }

  disc(at: Point, r: number, fill: string | null, ink = 1): void {
    this.ctx.beginPath();
    this.ctx.ellipse(...iso(at), r * WIDE, r * FLAT, 0, 0, TAU);
    this.finish(fill, ink);
  }

  ball(at: Point, r: number, fill: string, shade: string, ink = 1): void {
    const { ctx } = this;
    const [x, y] = iso(at);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    this.finish(fill, 0);
    this.crescent(x, y, r, shade);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    this.finish(null, ink);
  }

  /** The shaded side of a ball. */
  crescent(x: number, y: number, r: number, shade: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, -0.6, 2.2);
    ctx.quadraticCurveTo(x + r * 0.42, y + r * 0.46, x + r * Math.cos(-0.6), y + r * Math.sin(-0.6));
    this.finish(shade, 0);
  }

  /** What a thing standing or floating over `at` darkens on the tile. */
  shade(at: Point, r: number, strength = 0.16): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.ellipse(...iso(at), r * WIDE, r * FLAT, 0, 0, TAU);
    this.finish(this.dark(strength), 0);
  }

  /** A shadow on whatever lies below. */
  dark(strength: number): string {
    return this.night ? `rgb(0 0 0 / ${strength * 1.9})` : `rgb(43 30 16 / ${strength})`;
  }

  /** Flat drawing on the tile: u follows x, v follows y. */
  onFloor(at: Point, draw: () => void): void {
    this.within(COS, SIN, -COS, SIN, at, draw);
  }

  /** Flat drawing on a wall that looks to the lower left: u follows x, v goes down. */
  onWall(at: Point, draw: () => void): void {
    this.within(COS, SIN, 0, 1, at, draw);
  }

  /** Flat drawing on an upright board that points along `angle` on the tile. It always reads from left to right. */
  onBoard(at: Point, angle: number, draw: () => void): void {
    const [x, y] = iso([Math.cos(angle), Math.sin(angle)]);
    this.within(x, y, 0, 1, at, draw);
  }

  /** Flat drawing that faces the camera. */
  facing(at: Point, turn: number, draw: () => void): void {
    this.within(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), at, draw);
  }

  private within(a: number, b: number, c: number, d: number, at: Point, draw: () => void): void {
    this.ctx.save();
    this.ctx.transform(a, b, c, d, ...iso(at));
    draw();
    this.ctx.restore();
  }

  text(text: string, x: number, y: number, size: number, color: string, font = "700 100px 'IBM Plex Mono', monospace"): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100); // browsers round very small font sizes
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color === INK ? this.paint(color) : color; // letters stay readable at night
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
