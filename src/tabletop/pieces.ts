import { geoEquirectangular, geoOrthographic, geoPath } from 'd3-geo';
import { africa, COASTS, PLANK, southAmerica, type PuzzlePiece } from './land';
import { FLAG_WHITE, INK, iso, type Pen, type Point, type Ring } from './pen';

const PAPER = '#FBF6E9';
const CREAM = '#EFE4CD';
const TAN = '#DDBF95';
const WOOD = '#C0925F';
const BARK = '#8C6443';
const WALNUT = '#5F432F';
const MUSTARD = '#E0B450';
const GOLD = '#C18F2E';
const TEAL = '#62988F';
const DEEP = '#3F7169';
const PINK = '#E9C6BC';
const ROSE = '#CF7A63';
const BRICK = '#A84F3B';
const SKY = '#A9C5D4';
const SEA = '#7FA8BE';
const NAVY = '#3D5F7A';
const SAGE = '#C3D3B4';
const LEAF = '#7F9F6B';
const PINE = '#55774E';

const TAU = Math.PI * 2;
const { sin, cos, abs, floor, max, min, PI } = Math;

/** How far `t` has come between two moments, from 0 to 1. */
const part = (t: number, from: number, to: number) => max(0, min(1, (t - from) / (to - from)));
const ease = (k: number) => k * k * (3 - 2 * k);
/** Up and down again between two moments. */
const hop = (t: number, from: number, to: number) => sin(part(t, from, to) * PI);

export interface Piece {
  /** Colour of the tile it stands on. */
  tile: string;
  /** Tiles along each side. */
  size?: 2;
  /** The flat, still part. It is drawn once. */
  floor?: (pen: Pen) => void;
  /** Everything that moves or stands up, `t` seconds into its life. */
  draw: (pen: Pen, t: number) => void;
}

const globe: Piece = {
  tile: PINK,
  draw(pen, t) {
    const { ctx } = pen;
    const r = 0.31;
    pen.shade([0.12, 0.06], 0.26);
    pen.drum([0, 0], 0.21, 0.19, 0.06, WOOD, BARK, WALNUT);
    pen.rod([0, 0, 0.06], [0, 0, 0.18], 0.045, GOLD);
    const [x, y] = iso([0, 0, 0.55]);
    ctx.beginPath();
    ctx.arc(x, y, r + 0.055, -1.15, 1.95);
    pen.bar(0.03, MUSTARD);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    pen.finish(SKY, 0);
    const path = geoPath(geoOrthographic().precision(0).translate([x, y]).scale(r).rotate([t * 16, -18, 14]), ctx);
    ctx.beginPath();
    path(COASTS);
    pen.finish(LEAF, 0.55);
    pen.crescent(x, y, r, pen.dark(0.16));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    pen.finish(null);
  },
};

const gavel: Piece = {
  tile: SAGE,
  draw(pen, time) {
    const { ctx } = pen;
    const t = time % 3.4;
    const strike = (at: number) => ease(part(t, at - 0.5, at - 0.12)) * (1 - part(t, at - 0.1, at) ** 2);
    const lift = 0.62 * strike(1.2) + 0.42 * strike(1.75) + 0.05 * hop(t, 1.76, 1.95);
    const block: Point = [0.2, -0.14];
    pen.shade([0.24, -0.06], 0.27);
    pen.drum(block, 0.25, 0.25, 0.05, WOOD, BARK, WALNUT);
    pen.drum([block[0], block[1], 0.05], 0.18, 0.18, 0.04, TAN, WOOD, BARK);
    pen.shade([-0.16, 0.2], 0.07);
    const hit = max(hop(t, 1.2, 1.45), hop(t, 1.75, 1.95));
    pen.facing([-0.3, 0.3, 0.2], -lift, () => {
      ctx.beginPath();
      ctx.roundRect(-0.09, -0.032, 0.62, 0.064, 0.03);
      pen.finish(TAN);
      ctx.beginPath();
      ctx.roundRect(-0.09, -0.04, 0.13, 0.08, 0.035);
      pen.finish(WALNUT);
      ctx.beginPath();
      ctx.roundRect(0.5, -0.2, 0.2, 0.38, 0.035);
      pen.finish(WOOD);
      ctx.beginPath();
      ctx.roundRect(0.62, -0.19, 0.08, 0.36, 0.03);
      pen.finish(BARK, 0);
      for (const y of [-0.15, 0.09]) {
        ctx.beginPath();
        ctx.rect(0.485, y, 0.23, 0.045);
        pen.finish(MUSTARD);
      }
    });
    if (hit > 0.05) {
      const [x, y] = iso([...block, 0.08] as unknown as Point);
      ctx.beginPath();
      for (const a of [-0.35, 0.1, PI - 0.1, PI + 0.35]) {
        ctx.moveTo(x + cos(a) * 0.36, y + sin(a) * 0.3);
        ctx.lineTo(x + cos(a) * (0.36 + 0.12 * hit), y + sin(a) * (0.3 + 0.1 * hit));
      }
      pen.stroke(INK, 1.4);
    }
  },
};

const compass: Piece = {
  tile: SKY,
  draw(pen, t) {
    const { ctx } = pen;
    pen.shade([0.07, 0.07], 0.36);
    pen.drum([0, 0], 0.35, 0.35, 0.1, MUSTARD, GOLD, BARK);
    pen.disc([0, 0, 0.1], 0.29, PAPER);
    pen.onFloor([0, 0, 0.1], () => {
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i * TAU) / 24;
        const inner = i % 6 ? 0.25 : 0.22;
        ctx.moveTo(cos(a) * inner, sin(a) * inner);
        ctx.lineTo(cos(a) * 0.275, sin(a) * 0.275);
      }
      pen.stroke(INK, 0.6);
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const r = i % 2 ? 0.045 : i % 4 ? 0.12 : 0.2;
        ctx.lineTo(cos((i * TAU) / 16) * r, sin((i * TAU) / 16) * r);
      }
      ctx.closePath();
      pen.finish(SKY, 0.6);
    });
    const a = -2.2 + 0.55 * sin(t * 0.7) + 0.22 * sin(t * 2.6) + 0.08 * sin(t * 5.1);
    pen.onFloor([0, 0, 0.14], () => {
      ctx.rotate(a);
      for (const [end, color] of [[0.25, ROSE], [-0.25, NAVY]] as const) {
        ctx.beginPath();
        ctx.moveTo(end, 0);
        ctx.lineTo(0, 0.045);
        ctx.lineTo(0, -0.045);
        ctx.closePath();
        pen.finish(color, 0.8);
      }
    });
    pen.ball([0, 0, 0.15], 0.025, MUSTARD, GOLD);
  },
};

const CITIES = ['LIMA', 'TOKYO', 'CAIRO', 'QUITO', 'DELHI', 'OSLO', 'HANOI', 'PARIS', 'DAKAR', 'SEOUL', 'ACCRA', 'SOFIA'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const departures: Piece = {
  tile: CREAM,
  draw(pen, time) {
    const { ctx } = pen;
    pen.shade([0.05, 0.1], 0.3);
    for (const x of [-0.27, 0.27]) {
      pen.box(x - 0.06, -0.12, 0, 0.12, 0.24, 0.03, BARK, WALNUT, WALNUT);
      pen.rod([x, 0, 0.04], [x, 0, 0.3], 0.045, GOLD);
    }
    pen.box(-0.42, -0.07, 0.24, 0.84, 0.14, 0.5, TEAL, DEEP, '#2F5851');
    const turn = floor(time / 4.5);
    const t = time % 4.5;
    pen.onWall([-0.42, 0.07, 0.74], () => {
      ctx.beginPath();
      ctx.roundRect(0.04, 0.04, 0.76, 0.42, 0.03);
      pen.finish('#33302B');
      // A little plane over the name
      ctx.beginPath();
      for (const [u, v] of [[0.1, 0.11], [0.2, 0.11], [0.17, 0.065], [0.195, 0.065], [0.25, 0.11], [0.3, 0.12], [0.25, 0.13], [0.195, 0.165], [0.17, 0.165], [0.2, 0.13], [0.12, 0.13]]) ctx.lineTo(u, v);
      ctx.closePath();
      pen.finish(MUSTARD, 0);
      pen.text(`${String(6 + (turn * 5) % 17).padStart(2, '0')}:${10 + ((turn * 7) % 5) * 10}`, 0.62, 0.12, 0.1, MUSTARD);
      for (let i = 0; i < 5; i++) {
        const spin = part(t, i * 0.16, 0.7 + i * 0.16);
        const steps = spin * 6;
        const goal = CITIES[(turn + (spin < 1 ? 0 : 1)) % CITIES.length][i] ?? '';
        const letter = spin > 0 && spin < 1 ? LETTERS[(floor(steps) * 7 + i * 5 + turn) % 26] : goal;
        const u = 0.12 + i * 0.15;
        ctx.beginPath();
        ctx.roundRect(u - 0.066, 0.205, 0.132, 0.215, 0.015);
        pen.finish('#4A453D', 0.7);
        ctx.save();
        ctx.translate(u, 0.315);
        ctx.scale(1, spin < 1 ? 0.35 + 0.65 * abs(cos(steps * PI)) : 1);
        pen.text(letter, 0, 0.008, 0.17, PAPER);
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(u - 0.066, 0.3125);
        ctx.lineTo(u + 0.066, 0.3125);
        pen.stroke(INK, 0.7);
      }
    });
  },
};

/** Delhi, Nairobi, Paris, New York, Lima. */
const ROUTE: [number, number][] = [[77, 28], [37, -1], [2, 48], [-74, 40], [-77, -12]];
const CHART = geoEquirectangular().fitExtent([[-0.36, -0.23], [0.36, 0.23]], { type: 'MultiPoint', coordinates: [[-170, 80], [180, -58]] });
const STOPS = ROUTE.map((stop) => CHART(stop)!);

const chart: Piece = {
  tile: WOOD,
  floor(pen) {
    const { ctx } = pen;
    pen.onFloor([0, 0, 0.004], () => {
      ctx.beginPath();
      ctx.rect(-0.4, -0.27, 0.8, 0.54);
      pen.finish(PAPER);
      ctx.beginPath();
      ctx.rect(-0.37, -0.24, 0.74, 0.48);
      pen.finish('#D3E0E0', 0.5);
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      geoPath(CHART, ctx)(COASTS);
      pen.finish(SAGE, 0.5);
      ctx.restore();
      for (const u of [-0.2, 0, 0.2]) {
        ctx.beginPath();
        ctx.rect(u, -0.27, 0.1, 0.54);
        pen.finish(pen.dark(0.09), 0);
      }
    });
  },
  draw(pen, time) {
    const { ctx } = pen;
    const t = time % 9;
    const away = part(t, 8, 8.6);
    const legs = STOPS.slice(1).map((to, i) => ({ from: STOPS[i], to, k: ease(part(t, 0.7 + i * 1.5, 1.7 + i * 1.5)) }));
    ctx.save();
    ctx.globalAlpha = 1 - away;
    pen.onFloor([0, 0, 0.004], () => {
      ctx.setLineDash([0.026, 0.026]);
      for (const { from, to, k } of legs) {
        if (k === 0) continue;
        ctx.beginPath();
        ctx.moveTo(...from);
        for (let s = 1; s <= 12; s++) {
          const q = (s / 12) * k;
          ctx.lineTo(from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q - 0.32 * q * (1 - q) * abs(to[0] - from[0]));
        }
        pen.stroke(BRICK, 1.5);
      }
    });
    ctx.restore();
    STOPS.map(([x, y], i) => ({ x, y, drop: i ? part(t, 1.6 + (i - 1) * 1.5, 1.95 + (i - 1) * 1.5) : part(t, 0.2, 0.55), i }))
      .filter(({ drop }) => drop > 0 && away < 1)
      .sort((a, b) => a.x + a.y - b.x - b.y)
      .forEach(({ x, y, drop, i }) => {
        const z = 0.4 * (1 - drop ** 2) + 0.4 * away ** 2;
        pen.shade([x, y], 0.03);
        pen.rod([x, y, z], [x, y, z + 0.13], 0.012, INK);
        pen.ball([x, y, z + 0.16], 0.048, [ROSE, MUSTARD, TEAL, NAVY, ROSE][i], pen.dark(0.25));
      });
  },
};

/** Colours of a solid: its top, its left side and its right side. */
type Tones = readonly [string, string, string];

const WOODEN: readonly Tones[] = [
  [MUSTARD, GOLD, BARK],
  [TEAL, DEEP, '#2F5851'],
  [PINK, '#CB9A8D', '#A87567'],
  [LEAF, PINE, '#3E5A3A'],
  [CREAM, TAN, WOOD],
];

const TRAY: Ring = [[-0.84, -0.84], [0.84, -0.84], [0.84, 0.84], [-0.84, 0.84]];

/** A wooden puzzle of real countries. `lift` says how high piece `i` of `n` hangs over its place. */
function wooden(tile: string, load: () => PuzzlePiece[], lift: (i: number, n: number, t: number) => number): Piece {
  let pieces: PuzzlePiece[] | undefined;
  return {
    tile,
    size: 2,
    floor(pen) {
      pen.solid(TRAY, 0, 0.06, WOOD, BARK, WALNUT);
      pen.shape([[-0.78, -0.78, 0.06], [0.78, -0.78, 0.06], [0.78, 0.78, 0.06], [-0.78, 0.78, 0.06]], SEA);
      const { ctx } = pen;
      pen.onFloor([0, 0, 0.06], () => {
        ctx.beginPath();
        for (const [u, v] of [[-0.6, 0.5], [-0.62, 0.05], [0.6, 0.62], [0.66, -0.1], [-0.3, 0.68], [0.2, 0.7]]) {
          ctx.moveTo(u - 0.06, v);
          ctx.quadraticCurveTo(u - 0.03, v - 0.035, u, v);
          ctx.quadraticCurveTo(u + 0.03, v + 0.035, u + 0.06, v);
        }
        pen.stroke(PAPER, 1.1);
      });
    },
    draw(pen, t) {
      pieces ??= load();
      const n = pieces.length;
      const up: [PuzzlePiece, number][] = [];
      pieces.forEach((piece, i) => {
        const z = lift(i, n, t);
        if (z > 0.002) up.push([piece, z]);
        else place(pen, piece, 0);
      });
      for (const [piece, z] of up) place(pen, piece, z);
    },
  };
}

function place(pen: Pen, piece: PuzzlePiece, z: number): void {
  if (z > 0) for (const ring of piece.rings) pen.shape(ring.map(([x, y]): Point => [x + z * 0.25, y + z * 0.25, 0.1]), pen.dark(0.28), 0);
  pen.stamp(piece, [0, 0, 0.06 + z], piece.box, (own) => {
    for (const ring of piece.rings) own.solid(ring, 0, PLANK, ...WOODEN[piece.color], 0.8);
  });
}

/** One country after the other is taken out, looked at and put back. */
const southAmericaPuzzle = wooden(PINK, southAmerica, (i, n, t) => {
  const turn = floor(t / 1.9);
  return (turn * 5) % n === i ? 0.3 * ease(hop(t % 1.9, 0, 1.7)) : 0;
});

/** A wave runs through the continent. */
const africaPuzzle = wooden(SAGE, africa, (i, n, t) => 0.14 * ease(hop((t % 7) * 0.5 - (i / n) * 1.6, 0, 0.55)));

const HEXES = [
  [0, 0, 'peak'], [1, 0, 'wood'], [0, 1, 'field'], [-1, 1, 'desert'], [-1, 0, 'wood'], [0, -1, 'field'], [1, -1, 'town'],
  [2, 0, 'sea'], [1, 1, 'town'], [0, 2, 'sea'], [-1, 2, 'sea'], [-2, 2, 'sea'], [-2, 1, 'sea'], [-2, 0, 'sea'], [-1, -1, 'sea'], [0, -2, 'sea'], [1, -2, 'sea'], [2, -2, 'sea'], [2, -1, 'sea'],
] as const;
type HexKind = (typeof HEXES)[number][2];
const HEX_COLORS: Record<HexKind, Tones> = { peak: [CREAM, TAN, WOOD], wood: [LEAF, PINE, '#3E5A3A'], field: [MUSTARD, GOLD, BARK], desert: [TAN, WOOD, BARK], town: [SAGE, LEAF, PINE], sea: [SKY, SEA, NAVY] };
const HEX_AT = HEXES.map(([q, r, kind]) => ({ x: 0.33 * 1.5 * q * 0.66, y: 0.33 * Math.sqrt(3) * (r + q / 2) * 0.66, kind })).sort((a, b) => a.x + a.y - b.x - b.y);
const HEX_RING: Ring = Array.from({ length: 6 }, (_, i) => [cos((i * TAU) / 6) * 0.205, sin((i * TAU) / 6) * 0.205] as const);

function tree(pen: Pen, x: number, y: number, z: number, h: number): void {
  pen.rod([x, y, z], [x, y, z + h * 0.3], 0.018, BARK);
  pen.drum([x, y, z + h * 0.25], h * 0.3, 0, h * 0.75, LEAF, LEAF, PINE);
}

function house(pen: Pen, x: number, y: number, z: number, s: number, roof = ROSE): void {
  const [a, b, h] = [s * 0.5, s * 0.4, s * 0.55];
  pen.box(x - a, y - b, z, a * 2, b * 2, h, PAPER, PAPER, CREAM);
  pen.shape([[x + a, y - b, z + h], [x + a, y + b, z + h], [x + a, y, z + h + s * 0.45]], CREAM);
  pen.shape([[x - a, y + b, z + h], [x + a, y + b, z + h], [x + a, y, z + h + s * 0.45], [x - a, y, z + h + s * 0.45]], roof);
}

function hex(pen: Pen, kind: HexKind): void {
  const z = kind === 'sea' ? 0.07 : 0.17;
  pen.solid(HEX_RING, 0, z, ...HEX_COLORS[kind]);
  if (kind === 'sea') {
    const { ctx } = pen;
    pen.onFloor([0, 0, z], () => {
      ctx.beginPath();
      ctx.moveTo(-0.08, 0);
      ctx.quadraticCurveTo(-0.04, -0.04, 0, 0);
      ctx.quadraticCurveTo(0.04, 0.04, 0.08, 0);
      pen.stroke(PAPER);
    });
  } else if (kind === 'peak') {
    pen.drum([0, 0, z], 0.17, 0, 0.34, CREAM, TAN, BARK);
    pen.drum([0, 0, z + 0.2], 0.07, 0, 0.14, PAPER, PAPER, CREAM);
  } else if (kind === 'wood') {
    tree(pen, -0.05, -0.06, z, 0.2);
    tree(pen, 0.07, -0.02, z, 0.24);
    tree(pen, -0.03, 0.08, z, 0.18);
  } else if (kind === 'town') {
    house(pen, -0.03, -0.05, z, 0.12, ROSE);
    house(pen, 0.04, 0.07, z, 0.1, NAVY);
  } else if (kind === 'field') {
    for (const v of [-0.09, 0, 0.09]) pen.rod([-0.09, v, z], [0.09, v, z], 0.018, GOLD);
  } else {
    tree(pen, 0.02, 0, z, 0.1);
  }
}

const island: Piece = {
  tile: CREAM,
  size: 2,
  floor(pen) {
    pen.shade([0.06, 0.06], 0.84, 0.2);
  },
  draw(pen, t) {
    for (const { x, y, kind } of HEX_AT) {
      const z = 0.035 + 0.035 * sin(t * 1.5 - Math.hypot(x, y) * 5 + x);
      pen.stamp(kind, [x, y, z], [-0.3, -0.56, 0.3, 0.22], (own) => hex(own, kind));
    }
  },
};

const balloon: Piece = {
  tile: SAGE,
  draw(pen, t) {
    const { ctx } = pen;
    const x = 0.05 * sin(t * 0.6);
    const y = 0.05 * cos(t * 0.47);
    const z = 0.3 + 0.07 * sin(t * 0.9);
    tree(pen, -0.3, -0.1, 0, 0.2);
    tree(pen, -0.2, -0.28, 0, 0.16);
    pen.shade([x + 0.1, y + 0.1], 0.15 - z * 0.1);
    pen.box(x - 0.05, y - 0.05, z - 0.12, 0.1, 0.1, 0.09, WOOD, WOOD, BARK);
    const [cx, cy] = iso([x, y, z + 0.36]);
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(cx + s * 0.07, cy + 0.41);
      ctx.lineTo(cx + s * 0.1, cy + 0.26);
    }
    pen.stroke(INK, 0.8);
    const sail = (k: number) => {
      ctx.beginPath();
      ctx.moveTo(cx - 0.09 * k, cy + 0.3);
      ctx.bezierCurveTo(cx - 0.17 * k, cy + 0.2, cx - 0.29 * k, cy + 0.12, cx - 0.29 * k, cy - 0.03);
      ctx.bezierCurveTo(cx - 0.29 * k, cy - 0.42, cx + 0.29 * k, cy - 0.42, cx + 0.29 * k, cy - 0.03);
      ctx.bezierCurveTo(cx + 0.29 * k, cy + 0.12, cx + 0.17 * k, cy + 0.2, cx + 0.09 * k, cy + 0.3);
      ctx.closePath();
    };
    [ROSE, PAPER, ROSE].forEach((color, i) => {
      sail([1, 0.66, 0.28][i]);
      pen.finish(color, i ? 0.7 : 1);
    });
    pen.crescent(cx, cy - 0.04, 0.275, pen.dark(0.13));
    ctx.beginPath();
    ctx.roundRect(cx - 0.095, cy + 0.275, 0.19, 0.04, 0.02);
    pen.finish(MUSTARD);
    tree(pen, 0.3, 0.16, 0, 0.15);
  },
};

const HULL = [[0.17, 0], [0.09, 0.06], [-0.13, 0.05], [-0.13, -0.05], [0.09, -0.06]] as const;

const ship: Piece = {
  tile: SEA,
  floor(pen) {
    const { ctx } = pen;
    pen.onFloor([0, 0], () => {
      ctx.beginPath();
      for (const [u, v] of [[-0.3, -0.34], [0.32, -0.3], [-0.34, 0.33], [0.34, 0.34], [0.02, 0.4], [-0.4, 0]]) {
        ctx.moveTo(u - 0.05, v);
        ctx.quadraticCurveTo(u - 0.025, v - 0.03, u, v);
        ctx.quadraticCurveTo(u + 0.025, v + 0.03, u + 0.05, v);
      }
      pen.stroke(PAPER, 1.1);
    });
    pen.disc([0, 0], 0.17, '#93B8C9', 0);
  },
  draw(pen, t) {
    const a = t * 0.5;
    const isle = () => {
      pen.drum([0, 0], 0.14, 0.1, 0.05, TAN, TAN, WOOD);
      const sway = 0.02 * sin(t * 1.7);
      pen.rod([0, 0, 0.05], [0.02 + sway, -0.02, 0.27], 0.028, BARK);
      const { ctx } = pen;
      const [x, y] = iso([0.02 + sway, -0.02, 0.28]);
      for (const [u, v] of [[-0.17, 0.03], [0.17, 0.03], [-0.11, -0.1], [0.12, -0.1], [0.02, 0.09]]) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + u * 0.5, y + v - 0.07, x + u, y + v);
        ctx.quadraticCurveTo(x + u * 0.5, y + v, x, y);
        pen.finish(LEAF, 0.8);
      }
    };
    const [x, y] = [cos(a) * 0.3, sin(a) * 0.3];
    const h = a + PI / 2;
    const at = (along: number, side: number, z: number): Point => [x + cos(h) * along - sin(h) * side, y + sin(h) * along + cos(h) * side, z];
    const front = x + y > 0;
    if (front) isle();
    const { ctx } = pen;
    pen.onFloor([0, 0], () => {
      for (const [r, back] of [[0.33, 0.75], [0.27, 0.6]]) {
        ctx.beginPath();
        ctx.arc(0, 0, r, a - back, a - 0.4);
        pen.stroke(PAPER, 1.1);
      }
    });
    const z = 0.012 * sin(t * 2.2);
    pen.solid(HULL.map(([u, v]) => at(u, v, 0) as unknown as readonly [number, number]), 0, 0.08 + z, WOOD, BRICK, '#7C3A2B');
    const lean = 0.03 * sin(t * 1.1);
    pen.rod(at(0, 0, 0.08), at(0, lean, 0.42), 0.016, BARK);
    pen.shape([at(-0.02, lean * 0.3, 0.13), at(-0.02, lean, 0.41), at(-0.13, lean * 0.3, 0.14)], PAPER);
    pen.shape([at(0.02, lean * 0.3, 0.12), at(0.02, lean, 0.38), at(0.15, lean * 0.3, 0.13)], MUSTARD);
    if (!front) isle();
  },
};

const volcano: Piece = {
  tile: LEAF,
  draw(pen, t) {
    const { ctx } = pen;
    tree(pen, -0.33, -0.08, 0, 0.17);
    pen.shade([0.05, 0.05], 0.36);
    pen.drum([0, 0], 0.35, 0.11, 0.44, BRICK, WOOD, BARK);
    const glow = 0.5 + 0.5 * sin(t * 3);
    pen.disc([0, 0, 0.44], 0.075 + 0.01 * glow, glow > 0.5 ? MUSTARD : ROSE, 0.6);
    const [x, y] = iso([0, 0, 0.44]);
    ctx.beginPath();
    ctx.moveTo(x - 0.09, y + 0.055);
    ctx.quadraticCurveTo(x - 0.11, y + 0.2, x - 0.15, y + 0.24 + 0.02 * glow);
    ctx.quadraticCurveTo(x - 0.05, y + 0.2, x - 0.03, y + 0.15);
    ctx.quadraticCurveTo(x + 0.01, y + 0.36, x + 0.06, y + 0.33 + 0.03 * glow);
    ctx.quadraticCurveTo(x + 0.08, y + 0.2, x + 0.06, y + 0.068);
    ctx.quadraticCurveTo(x, y + 0.09, x - 0.09, y + 0.055);
    pen.finish(ROSE);
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.22 + i / 4) % 1;
      ctx.save();
      ctx.globalAlpha = min(1, (1 - k) * 2.2);
      pen.ball([0.05 * sin(k * 5 + i) + k * 0.1, -k * 0.1, 0.5 + k * 0.42], 0.045 + 0.075 * k, PAPER, CREAM, 0.8);
      ctx.restore();
    }
    tree(pen, 0.32, 0.14, 0, 0.17);
    tree(pen, 0.12, 0.35, 0, 0.14);
  },
};

const windmill: Piece = {
  tile: SAGE,
  draw(pen, t) {
    const { ctx } = pen;
    pen.shade([0.06, 0.02], 0.25);
    pen.drum([0, -0.06], 0.22, 0.22, 0.03, SAGE, LEAF, PINE);
    pen.drum([0, -0.06, 0.03], 0.16, 0.11, 0.42, CREAM, PAPER, TAN);
    pen.drum([0, -0.06, 0.45], 0.13, 0, 0.17, ROSE, ROSE, BRICK);
    pen.onWall([0, 0.09, 0.03], () => {
      ctx.beginPath();
      ctx.roundRect(-0.04, -0.13, 0.08, 0.13, [0.04, 0.04, 0, 0]);
      pen.finish(BARK);
    });
    pen.onWall([0, 0.1, 0.46], () => {
      ctx.rotate(t * 0.9);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(PI / 2);
        ctx.beginPath();
        ctx.rect(0.07, 0, 0.27, 0.085);
        pen.finish(PAPER, 0.8);
        ctx.beginPath();
        for (const u of [0.14, 0.205, 0.27]) {
          ctx.moveTo(u, 0);
          ctx.lineTo(u, 0.085);
        }
        pen.stroke(INK, 0.5);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0.34, 0);
        pen.stroke(INK, 1.8);
      }
    });
    pen.ball([0, 0.11, 0.46], 0.03, MUSTARD, GOLD);
    for (const [x, y, color] of [[-0.3, 0.2, ROSE], [-0.18, 0.3, MUSTARD], [-0.04, 0.34, ROSE], [0.12, 0.33, PAPER], [0.26, 0.24, MUSTARD], [0.33, 0.08, ROSE]] as const) {
      const sway = 0.012 * sin(t * 2 + x * 9);
      pen.rod([x, y, 0], [x + sway, y, 0.08], 0.01, PINE);
      pen.ball([x + sway, y, 0.1], 0.03, color, pen.dark(0.18), 0.8);
    }
  },
};

const PYRAMIDS = [[-0.16, -0.16, 0.25, 0.36], [0.2, 0.0, 0.17, 0.25], [0.02, 0.26, 0.11, 0.16]] as const;

const pyramids: Piece = {
  tile: TAN,
  floor(pen) {
    const { ctx } = pen;
    pen.onFloor([0, 0], () => {
      ctx.beginPath();
      for (const [u, v] of [[-0.36, 0.2], [-0.28, 0.36], [0.34, 0.28], [0.3, -0.34]]) {
        ctx.moveTo(u - 0.06, v);
        ctx.quadraticCurveTo(u, v - 0.04, u + 0.06, v);
      }
      pen.stroke(WOOD, 1.1);
    });
  },
  draw(pen, t) {
    const day = 0.5 - 0.5 * cos(t * 0.35);
    const side = day * 2 - 1;
    const { ctx } = pen;
    // A sun on a wire, as in a toy theatre
    const [mx, my] = iso([-0.2, -0.2]);
    ctx.beginPath();
    ctx.ellipse(mx, my, 0.5, 0.72, 0, PI, TAU);
    pen.bar(0.012, GOLD);
    const a = PI * (1.14 + 0.72 * day);
    ctx.beginPath();
    ctx.arc(mx + 0.5 * cos(a), my + 0.72 * sin(a), 0.075, 0, TAU);
    pen.finish(MUSTARD);
    // The shadows walk round as the sun crosses the sky.
    for (const [x, y, s, h] of PYRAMIDS) {
      const tip: Point = [x + s * 0.6 - side * h * 1.1, y + s * 0.6 + side * h * 1.1];
      pen.shape([[x - s, y + s], [x + s, y + s], [x + s, y - s], tip], pen.dark(0.2), 0);
      pen.shape([[x - s, y + s], tip, [x + s, y - s]], pen.dark(0.2), 0);
    }
    for (const [x, y, s, h] of PYRAMIDS) {
      const apex: Point = [x, y, h];
      const [left, right] = side < 0 ? [CREAM, WOOD] : [WOOD, CREAM];
      pen.shape([[x - s, y + s], [x + s, y + s], apex], left);
      pen.shape([[x + s, y + s], [x + s, y - s], apex], right);
      ctx.beginPath();
      for (const k of [0.3, 0.6]) {
        const r = s * (1 - k);
        ctx.moveTo(...iso([x - r, y + r, h * k]));
        ctx.lineTo(...iso([x + r, y + r, h * k]));
        ctx.lineTo(...iso([x + r, y - r, h * k]));
      }
      pen.stroke(INK, 0.45);
    }
  },
};

const potato: Piece = {
  tile: CREAM,
  draw(pen, time) {
    const { ctx } = pen;
    const t = (time % 1.15) / 1.15;
    const up = 4 * t * (1 - t);
    const squash = up < 0.18 ? 1 - (0.18 - up) * 1.3 : 1;
    pen.rod([0.22, -0.22, 0.05], [0.4, -0.4, 0.09], 0.055, WALNUT);
    pen.shade([0.04, 0.04], 0.32);
    pen.drum([0, 0], 0.26, 0.31, 0.07, '#5B5A55', '#4A4843', '#33302B');
    pen.disc([0, 0, 0.065], 0.25, '#77756E', 0.7);
    pen.shade([0, 0, 0.065], 0.16 - 0.06 * up, 0.35);
    const [x, y] = iso([0, 0, 0.21 + 0.3 * up]);
    ctx.save();
    ctx.translate(x, y + 0.14 * (1 - squash));
    ctx.rotate(0.35 * sin(floor(time / 1.15) * 2.1) * (0.4 + up));
    ctx.scale(2 - squash, squash);
    ctx.beginPath();
    ctx.moveTo(-0.22, 0.02);
    ctx.bezierCurveTo(-0.24, -0.16, -0.06, -0.17, 0.02, -0.14);
    ctx.bezierCurveTo(0.14, -0.17, 0.27, -0.08, 0.22, 0.05);
    ctx.bezierCurveTo(0.2, 0.17, -0.18, 0.19, -0.22, 0.02);
    ctx.closePath();
    pen.finish(WOOD);
    ctx.beginPath();
    ctx.moveTo(0.22, 0.05);
    ctx.bezierCurveTo(0.2, 0.17, -0.18, 0.19, -0.22, 0.02);
    ctx.bezierCurveTo(-0.1, 0.11, 0.12, 0.13, 0.22, 0.05);
    pen.finish(BARK, 0);
    for (const [u, v] of [[-0.12, -0.07], [0.13, -0.08], [0.16, 0.03]]) {
      ctx.beginPath();
      ctx.ellipse(u, v, 0.014, 0.009, 0.5, 0, TAU);
      pen.finish(WALNUT, 0);
    }
    for (const u of [-0.05, 0.06]) {
      ctx.beginPath();
      ctx.arc(u, -0.02, 0.016, 0, TAU);
      pen.finish(INK, 0);
    }
    ctx.beginPath();
    if (up > 0.35) ctx.ellipse(0.005, 0.035, 0.018, 0.024, 0, 0, TAU);
    else ctx.arc(0.005, 0.015, 0.03, 0.3, PI - 0.3);
    pen.finish(up > 0.35 ? BRICK : null);
    ctx.restore();
    ctx.beginPath();
    for (const [i, u] of [-0.12, 0.02, 0.15].entries()) {
      const rise = (time * 0.5 + i * 0.37) % 1;
      const base = y - 0.17 - rise * 0.07;
      const long = 0.09 * sin(rise * PI);
      ctx.moveTo(x + u, base);
      ctx.bezierCurveTo(x + u + 0.04, base - long * 0.4, x + u - 0.04, base - long * 0.6, x + u, base - long);
    }
    pen.stroke(INK, 0.9);
  },
};

/** A ball that bounces on the grass in front of a small goal. */
const football: Piece = {
  tile: LEAF,
  draw(pen, time) {
    const { ctx } = pen;
    const t = (time % 1.3) / 1.3;
    const up = 4 * t * (1 - t);
    const squash = up < 0.14 ? 1 - (0.14 - up) * 1.1 : 1;
    pen.solid([[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]], 0, 0.05, SAGE, LEAF, PINE);
    pen.onFloor([0, 0, 0.05], () => {
      ctx.beginPath();
      ctx.rect(-0.34, -0.34, 0.68, 0.68);
      ctx.rect(-0.25, -0.34, 0.5, 0.24);
      pen.stroke(PAPER, 1.3);
    });
    const post = (x: number, y: number, z: number): Point => [x, y, z + 0.05];
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const x = -0.24 + i * 0.08;
      ctx.moveTo(...iso(post(x, -0.34, 0)));
      ctx.lineTo(...iso(post(x, -0.34, 0.32)));
    }
    for (let i = 1; i <= 4; i++) {
      ctx.moveTo(...iso(post(-0.24, -0.34, i * 0.08)));
      ctx.lineTo(...iso(post(0.24, -0.34, i * 0.08)));
    }
    pen.stroke(PAPER, 0.7);
    pen.rod(post(-0.24, -0.34, 0), post(-0.24, -0.34, 0.34), 0.026, PAPER);
    pen.rod(post(0.24, -0.34, 0), post(0.24, -0.34, 0.34), 0.026, PAPER);
    pen.rod(post(-0.24, -0.34, 0.34), post(0.24, -0.34, 0.34), 0.026, PAPER);

    pen.shade([0.1, 0.12, 0.05], 0.15 - 0.05 * up, 0.3);
    const r = 0.17;
    const [x, y] = iso([0.1, 0.12, 0.05 + r + 0.26 * up]);
    ctx.save();
    ctx.translate(x, y + r * (1 - squash));
    ctx.scale(2 - squash, squash);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    pen.finish(PAPER, 0);
    ctx.save();
    ctx.clip();
    ctx.rotate(time * 1.4);
    const corner = (i: number, far: number): [number, number] => [cos((i * TAU) / 5 - PI / 2) * far, sin((i * TAU) / 5 - PI / 2) * far];
    ctx.beginPath();
    for (let i = 0; i < 5; i++) ctx.lineTo(...corner(i, r * 0.36));
    ctx.closePath();
    pen.finish(INK, 0);
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(...corner(i, r * 0.36));
      ctx.lineTo(...corner(i, r * 0.72));
      pen.stroke(INK, 0.9);
      ctx.beginPath();
      ctx.moveTo(...corner(i, r * 0.7));
      ctx.lineTo(...corner(i + 0.34, r * 0.86));
      ctx.lineTo(...corner(i + 0.26, r * 1.1));
      ctx.lineTo(...corner(i - 0.26, r * 1.1));
      ctx.lineTo(...corner(i - 0.34, r * 0.86));
      ctx.closePath();
      pen.finish(INK, 0);
    }
    ctx.restore();
    pen.crescent(0, 0, r, pen.dark(0.14));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    pen.finish(null);
    ctx.restore();
  },
};

const coins: Piece = {
  tile: SAGE,
  draw(pen, t) {
    const stacks = [[-0.2, -0.16, 1], [0.2, -0.2, 2.6], [-0.06, 0.2, 4.4], [0.24, 0.14, 0]] as const;
    for (const [x, y, shift] of stacks) {
      const tall = 4.2 - 3.4 * cos(t * 0.55 + shift);
      const whole = floor(tall);
      const falling = tall - whole;
      pen.shade([x + 0.04, y + 0.04], 0.14);
      for (let i = 0; i <= whole; i++) {
        const z = i * 0.052 + (i === whole ? (1 - falling) ** 2 * 0.24 : 0);
        const wobble = i === whole ? 0 : 0.008 * sin(i * 2.3 + shift);
        pen.ctx.globalAlpha = i === whole ? min(1, falling * 5) : 1;
        pen.stamp('coin', [x + wobble, y - wobble, z], [-0.16, -0.15, 0.16, 0.1], (own) => {
          own.drum([0, 0], 0.13, 0.13, 0.05, MUSTARD, GOLD, BARK);
          own.disc([0, 0, 0.05], 0.09, null, 0.7);
        });
      }
      pen.ctx.globalAlpha = 1;
    }
  },
};

const stamp: Piece = {
  tile: PINK,
  draw(pen, time) {
    const { ctx } = pen;
    const t = time % 4.2;
    const down = ease(part(t, 0.9, 1.15)) * (1 - ease(part(t, 1.4, 1.9)));
    pen.shade([0.05, 0.05], 0.4, 0.1);
    pen.onFloor([0, 0, 0.004], () => {
      ctx.rotate(0.08);
      for (const [turn, color] of [[0.1, CREAM], [0, PAPER]] as const) {
        ctx.save();
        ctx.rotate(turn);
        ctx.beginPath();
        ctx.rect(-0.36, -0.27, 0.72, 0.54);
        pen.finish(color);
        ctx.restore();
      }
      ctx.beginPath();
      for (const v of [-0.19, -0.13]) {
        ctx.moveTo(-0.3, v);
        ctx.lineTo(v === -0.19 ? 0.02 : 0.2, v);
      }
      pen.stroke(TAN, 1.6);
      if (t > 1.1) {
        ctx.globalAlpha = 1 - part(t, 3.5, 4);
        ctx.translate(0.01, 0.08);
        ctx.rotate(-0.12);
        ctx.beginPath();
        ctx.roundRect(-0.25, -0.115, 0.5, 0.23, 0.03);
        pen.stroke(BRICK, 2.2);
        pen.text('SOLD', 0, 0.01, 0.17, BRICK, "900 100px 'Fraunces Variable', Georgia, serif");
      }
    });
    const z = 0.02 + 0.36 * (1 - down);
    const [x, y] = [0.02 - 0.16 * (1 - down), 0.08 - 0.16 * (1 - down)];
    pen.shade([x + 0.03, y + 0.03], 0.1 + 0.09 * down, 0.12 + 0.1 * down);
    pen.box(x - 0.24, y - 0.12, z, 0.48, 0.24, 0.06, WOOD, WOOD, BARK);
    pen.drum([x, y, z + 0.06], 0.05, 0.035, 0.12, BARK, ROSE, BRICK);
    pen.ball([x, y, z + 0.23], 0.07, ROSE, BRICK);
  },
};

const ROWS = [0.13, 0.25, 0.37, 0.49];
const BEADS = [ROSE, MUSTARD, TEAL, NAVY];

const abacus: Piece = {
  tile: SKY,
  draw(pen, t) {
    pen.shade([0.03, 0.12], 0.32, 0.12);
    for (const x of [-0.38, 0.38]) pen.box(x - 0.035, -0.12, 0, 0.07, 0.24, 0.045, BARK, BARK, WALNUT);
    pen.box(0.35, -0.035, 0.045, 0.06, 0.07, 0.53, WOOD, WOOD, BARK);
    ROWS.forEach((z, row) => {
      pen.rod([-0.36, 0, z], [0.36, 0, z], 0.008, INK);
      const count = 3 + 2.6 * sin(t * (0.5 + row * 0.13) + row * 1.9);
      // From right to left, so that each bead covers the one behind it
      for (let i = 6; i >= 0; i--) {
        const k = ease(part(count, i - 0.5, i + 0.5));
        pen.stamp(BEADS[row], [-0.3 + i * 0.066 + (1 - k) * 0.205, 0, z], [-0.045, -0.045, 0.045, 0.045], (own) => own.ball([0, 0], 0.045, BEADS[row], own.dark(0.22), 0.9));
      }
    });
    pen.box(-0.41, -0.035, 0.045, 0.06, 0.07, 0.53, WOOD, WOOD, BARK);
    pen.box(-0.43, -0.045, 0.575, 0.86, 0.09, 0.05, TAN, WOOD, BARK);
  },
};

/** Large ones need more `slices`, or their side shows steps. */
function meeple(pen: Pen, at: Point, color: string, shade: string, lean: number, slices = 5): void {
  const { ctx } = pen;
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-0.1, 0);
    ctx.lineTo(-0.045, -0.12);
    ctx.lineTo(-0.125, -0.13);
    ctx.quadraticCurveTo(-0.14, -0.18, -0.05, -0.205);
    ctx.bezierCurveTo(-0.09, -0.32, 0.09, -0.32, 0.05, -0.205);
    ctx.quadraticCurveTo(0.14, -0.18, 0.125, -0.13);
    ctx.lineTo(0.045, -0.12);
    ctx.lineTo(0.1, 0);
    ctx.lineTo(0.03, 0);
    ctx.lineTo(0, -0.055);
    ctx.lineTo(-0.03, 0);
    ctx.closePath();
  };
  // Its thickness is the same figure drawn a few times, each a little further to the front.
  pen.facing(at, lean, () => {
    ctx.translate(0.05, -0.025);
    for (let i = 0; i <= slices; i++) {
      body();
      pen.finish(i === slices ? color : shade, i % slices ? 0 : 1);
      ctx.translate(-0.06 / slices, 0.03 / slices);
    }
  });
}

/** A colour in the shade. */
const darker = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.74).toString(16).padStart(2, '0')).join('')}`;

/** Somebody's own figure, large. */
export const figure = (pen: Pen, at: Point, color: string) => meeple(pen, at, color, darker(color), 0, 40);

/** The best three of `rows` on their podium, each in their own colour. */
export function winners(pen: Pen, rows: { place: number; color: string }[]): void {
  pen.shade([0.05, 0.08], 0.32, 0.12);
  // Second, first and third, as on any podium.
  [[1, -0.27, 0.24], [0, 0, 0.34], [2, 0.27, 0.16]].forEach(([i, x, h]) => {
    const row = rows[i];
    pen.box(x - 0.135, -0.13, 0, 0.27, 0.26, h, PAPER, CREAM, TAN);
    if (!row) return;
    pen.onWall([x, 0.13, h], () => pen.text(String(row.place), 0, h / 2, 0.12, INK, "800 100px 'Fraunces Variable', Georgia, serif"));
    pen.shade([x, 0, h], 0.08, 0.2);
    figure(pen, [x, 0, h], row.color);
  });
}

const STEPS = [[-0.27, 0.17, TEAL, DEEP], [0, 0.27, MUSTARD, GOLD], [0.27, 0.1, ROSE, BRICK]] as const;

const podium: Piece = {
  tile: PINK,
  draw(pen, time) {
    const { ctx } = pen;
    pen.shade([0.05, 0.1], 0.34, 0.12);
    STEPS.forEach(([x, h, color, shade], i) => {
      pen.box(x - 0.135, -0.13, 0, 0.27, 0.26, h, PAPER, CREAM, TAN);
      pen.onWall([x, 0.13, h], () => pen.text(String([2, 1, 3][i]), 0, h / 2, 0.12, INK, "800 100px 'Fraunces Variable', Georgia, serif"));
      const t = (time + i * 0.45) % 2.7;
      const up = hop(t, 0, 0.45) + 0.6 * hop(t, 0.5, 0.85);
      pen.shade([x, 0, h], 0.08 - 0.03 * up, 0.2);
      meeple(pen, [x, 0, h + 0.17 * up], color, shade, 0.12 * up * (i - 1 || 1));
    });
    const [x, y] = iso([0, 0, 0.78]);
    for (let i = 0; i < 9; i++) {
      const k = (time * 0.35 + i * 0.19) % 1;
      ctx.save();
      ctx.globalAlpha = min(1, (1 - k) * 3);
      ctx.translate(x + (((i * 7) % 9) / 9 - 0.45) * 0.95 + 0.03 * sin(time * 3 + i), y + k * 0.62 - 0.05);
      ctx.rotate(time * 2 + i);
      ctx.beginPath();
      ctx.rect(-0.018, -0.011, 0.036, 0.022);
      pen.finish([ROSE, MUSTARD, TEAL, NAVY][i % 4], 0.5);
      ctx.restore();
    }
  },
};

/** Flags that are nothing but stripes or a disc, all 2 to 3. `|` runs from left to right, `-` from top to bottom. */
const FLAGS = [
  '|#3B5A8C white #C4513F', '-white #C4513F', '|#4C7F5B white #C4513F', 'owhite #C4513F', '-#4E7FB0 #E5BC4C', '|#C4513F white #C4513F',
  '-#C4513F white #3B5A8C', '|#D98A45 white #4C7F5B', '-#C4513F white', '|#3B5A8C #E5BC4C #C4513F', '-#C4513F white #C4513F', '-#E5BC4C #4C7F5B #C4513F',
];

function flag(pen: Pen, design: string, w: number, h: number): void {
  const { ctx } = pen;
  const colors = design.slice(1).split(' ').map((color) => (color === 'white' ? FLAG_WHITE : color));
  if (design[0] === 'o') {
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    pen.finish(colors[0], 0);
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.3, 0, TAU);
    pen.finish(colors[1], 0);
    return;
  }
  const n = colors.length;
  colors.forEach((color, i) => {
    ctx.beginPath();
    if (design[0] === '|') ctx.rect(-w / 2 + (i * w) / n, -h / 2, w / n, h);
    else ctx.rect(-w / 2, -h / 2 + (i * h) / n, w, h / n);
    pen.finish(color, 0);
  });
}

const flags: Piece = {
  tile: CREAM,
  draw(pen, time) {
    const { ctx } = pen;
    for (let i = 0; i < 6; i++) {
      const x = i % 2 ? 0.2 : -0.2;
      const y = (floor(i / 2) - 1) * 0.27;
      const beat = time / 1.1 + ((i * 5) % 6);
      const turn = floor(beat / 6);
      const flip = part((beat % 6) * 1.1, 0, 0.7);
      const open = cos(flip * PI);
      const z = 0.03 + 0.13 * sin(flip * PI);
      pen.shade([x + z * 0.2, y + z * 0.2], 0.12, 0.13);
      const half = 0.105 * max(0.06, abs(open));
      pen.box(x - 0.165, y - half, z - 0.03, 0.33, half * 2, 0.03, PAPER, CREAM, TAN);
      const design = FLAGS[(i * 2 + (open < 0 ? turn + 1 : turn)) % FLAGS.length];
      pen.onFloor([x, y, z], () => {
        ctx.scale(1, max(0.06, abs(open)));
        flag(pen, design, 0.27, 0.18);
        ctx.beginPath();
        ctx.rect(-0.135, -0.09, 0.27, 0.18);
        pen.finish(null, 0.6);
      });
    }
  },
};

/** Cut-outs of the pop-up book, back to front: where they are hinged, their colour and their outline. */
const POPUPS: [y: number, color: string, outline: [number, number][]][] = [
  [-0.17, SKY, [[-0.36, 0], [-0.36, 0.2], [-0.24, 0.34], [-0.13, 0.22], [-0.02, 0.36], [0.12, 0.2], [0.22, 0.3], [0.36, 0.16], [0.36, 0]]],
  [-0.04, MUSTARD, [[-0.3, 0], [-0.3, 0.2], [-0.25, 0.2], [-0.25, 0.27], [-0.21, 0.34], [-0.17, 0.27], [-0.17, 0.2], [-0.12, 0.2], [-0.12, 0.1], [0.03, 0.1], [0.07, 0.16], [0.095, 0.3], [0.11, 0.42], [0.125, 0.3], [0.15, 0.16], [0.21, 0], [0.16, 0], [0.11, 0.08], [0.06, 0], [0.03, 0]]],
  [0.08, ROSE, [[-0.34, 0], [-0.34, 0.1], [-0.28, 0.17], [-0.22, 0.1], [-0.22, 0.13], [-0.14, 0.13], [-0.14, 0.08], [-0.02, 0.08], [0.04, 0.14], [0.1, 0.08], [0.1, 0], [-0.02, 0]]],
  [0.2, LEAF, [[-0.36, 0], [-0.33, 0.07], [-0.27, 0.09], [-0.2, 0.05], [-0.12, 0.08], [-0.02, 0.04], [0.1, 0.05], [0.18, 0.1], [0.26, 0.07], [0.32, 0.09], [0.36, 0]]],
];

const book: Piece = {
  tile: SAGE,
  draw(pen, time) {
    const t = time % 7;
    const open = ease(part(t, 0.4, 1.6)) * (1 - ease(part(t, 5.8, 6.8)));
    const a = open * PI * 0.5;
    pen.shade([0.05, 0.05], 0.42);
    pen.box(-0.43, -0.34, 0, 0.86, 0.68, 0.02, BRICK, BRICK, '#7C3A2B');
    pen.box(-0.4, -0.31, 0.02, 0.8, 0.62, 0.05, PAPER, CREAM, TAN);
    pen.trace([[-0.4, 0, 0.07], [0.4, 0, 0.07]], false);
    pen.stroke(TAN, 1.4);
    for (const [y, color, outline] of POPUPS) {
      // Lying flat it points to the back of the page, standing up it points to the ceiling.
      pen.shape(outline.map(([u, v]): Point => [u, y - v * cos(a) * 0.4, 0.07 + v * sin(a) * 1.15]), color, 0.9);
    }
  },
};

const ARMS = [['LIMA', MUSTARD, 0.62, 0.35], ['OSLO', TEAL, 0.49, 2.2], ['CAIRO', ROSE, 0.36, 4.1]] as const;

const signpost: Piece = {
  tile: TAN,
  draw(pen, t) {
    const { ctx } = pen;
    pen.shade([0.05, 0.05], 0.2);
    pen.drum([0, 0], 0.17, 0.13, 0.07, SAGE, LEAF, PINE);
    pen.rod([0, 0, 0.07], [0, 0, 0.3], 0.05, BARK);
    for (const [name, color, z, start] of [...ARMS].reverse()) {
      const a = start + 0.5 * t * (z > 0.45 && z < 0.55 ? -1 : 1);
      pen.rod([0, 0, z - 0.12], [0, 0, z + 0.03], 0.05, BARK);
      const across = cos(a) - sin(a);
      const flip = across < 0;
      const board = () =>
        pen.onBoard([0, 0, z], flip ? a + PI : a, () => {
          if (flip) ctx.scale(-1, 1);
          ctx.beginPath();
          for (const [u, v] of [[-0.06, -0.065], [0.33, -0.065], [0.41, 0], [0.33, 0.065], [-0.06, 0.065]]) ctx.lineTo(u, v);
          ctx.closePath();
          pen.finish(color);
          if (flip) ctx.scale(-1, 1);
          pen.text(name, flip ? -0.185 : 0.185, 0.006, 0.085, PAPER);
        });
      board();
    }
    pen.ball([0, 0, 0.72], 0.04, GOLD, BARK);
  },
};

export const PIECES = {
  globe, gavel, compass, departures, chart, balloon, ship, volcano, windmill, pyramids, potato, coins, stamp, abacus, podium, flags, book, signpost,
  southAmericaPuzzle, africaPuzzle, island, football,
} satisfies Record<string, Piece>;
export type PieceName = keyof typeof PIECES;
