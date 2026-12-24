import { INK, iso, Pen, type Ring } from './pen';
import { figure, PIECES, winners, type Piece, type PieceName } from './pieces';

const TABLE = '#E2D3B6';
const SEAM = '#D3C2A1';
const THICK = 0.1;
/** Phones feel hot long before a drawing needs more than this. */
const FRAME_MS = 1000 / 30;

/**
 * One stretch of the table, `COLUMNS` tiles wide, which repeats for ever. A number is a large piece and covers four
 * tiles, its own and those marked `.` beside and below it. Every row down shifts the repeat, so copies never line up.
 */
const PLAN = [
  'g 1 . b t',
  'w . . f c',
  'k d p 2 .',
  'v s o . .',
  '3 . m a h',
  '. . n y e',
].map((row) => row.split(' '));
const COLUMNS = PLAN[0].length;
const SHIFT = 2;
const KEY: Record<string, PieceName> = {
  1: 'southAmericaPuzzle', 2: 'island', 3: 'africaPuzzle', g: 'globe', b: 'balloon', t: 'stamp', w: 'windmill', f: 'flags', c: 'compass', k: 'book',
  d: 'departures', p: 'podium', v: 'volcano', s: 'ship', o: 'coins', m: 'pyramids', a: 'abacus', h: 'potato', n: 'chart', y: 'signpost', e: 'gavel',
};

const wrap = (n: number, size: number) => ((n % size) + size) % size;

/** The tile that stands on column `x` and row `y` of the endless table. */
export function pieceAt(x: number, y: number): PieceName | null {
  const row = wrap(y, PLAN.length);
  return KEY[PLAN[row][wrap(x + Math.floor(y / PLAN.length) * SHIFT, COLUMNS)]] ?? null;
}

const CORNER = 0.13;
/** A square tile with round corners. */
function tileRing(half: number): Ring {
  const ring: [number, number][] = [];
  for (const [i, [sx, sy]] of ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).entries())
    for (let k = 0; k <= 5; k++) {
      const a = (i + k / 5) * (Math.PI / 2);
      ring.push([sx * (half - CORNER) + Math.cos(a) * CORNER, sy * (half - CORNER) + Math.sin(a) * CORNER]);
    }
  return ring;
}
const SMALL = tileRing(0.44);
const LARGE = tileRing(0.94);

interface Placed {
  piece: Piece;
  /** Middle of the tile in pixels of the screen. */
  x: number;
  y: number;
  /** So that two copies never move together. */
  start: number;
  /** What it can cover, in pixels of the screen. */
  box: { left: number; right: number; top: number; bottom: number };
}

/**
 * Calls `paint` with the age of the drawing in seconds until the returned function is called: some thirty times a second,
 * or less often on a slow device, so that at least three quarters of its time stay free for the page.
 */
function play(paint: (seconds: number) => void, still: boolean): () => void {
  let seconds = 20;
  let last = performance.now();
  let request = 0;
  let cost = 0;
  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    if (now - last < Math.max(FRAME_MS - 4, cost * 4)) return;
    seconds += Math.min(now - last, 200) / 1000; // another tab was in front: go on where it was
    last = now;
    const began = performance.now();
    paint(seconds);
    cost = performance.now() - began;
  };
  paint(seconds);
  if (still) void document.fonts.ready.then(() => paint(seconds)); // the letters on the pieces may arrive later
  else request = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(request);
}

/** Makes the canvas as sharp as the screen, but no sharper than anybody can see. */
function fit(canvas: HTMLCanvasElement): number {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * scale);
  canvas.height = Math.round(canvas.clientHeight * scale);
  return scale;
}

export interface Look {
  night: boolean;
  /** Drawn once instead of moving. */
  still: boolean;
}

/** One piece without its tile, as big as the canvas allows. */
export function showPiece(canvas: HTMLCanvasElement, name: PieceName, { night, still }: Look): () => void {
  const scale = fit(canvas);
  const unit = Math.min(canvas.width * 0.86, canvas.height * 0.83) / scale;
  const ground = name === 'gavel' ? 0.4 : 0.28; // the gavel lies flat, so it goes nearer to the middle
  const pen = new Pen(canvas.getContext('2d')!, night, 1.35 / unit);
  return play((seconds) => {
    pen.ctx.setTransform(1, 0, 0, 1, 0, 0);
    pen.ctx.clearRect(0, 0, canvas.width, canvas.height);
    pen.ctx.setTransform(unit * scale, 0, 0, unit * scale, canvas.width / 2, canvas.height - unit * scale * ground);
    PIECES[name].draw(pen, seconds);
  }, still);
}

/** Players as wooden figures: one of them alone, or the best three on their podium. */
export function showPlayers(canvas: HTMLCanvasElement, players: { place: number; color: string }[], night: boolean): void {
  const scale = fit(canvas);
  const [wide, tall, ground] = players.length === 1 ? [0.37, 0.38, 0.05] : [1.1, 1.05, 0.31]; // in tiles
  const unit = Math.min(canvas.width / wide, canvas.height / tall);
  const pen = new Pen(canvas.getContext('2d')!, night, (1.35 * scale) / unit);
  pen.ctx.setTransform(unit, 0, 0, unit, canvas.width / 2, canvas.height - unit * ground);
  if (players.length === 1) {
    pen.ctx.translate(-0.022, 0); // its thickness is on the right
    figure(pen, [0, 0, 0], players[0].color);
  } else winners(pen, players);
}

/** Side of a tile in pixels: smaller on a phone, so that a narrow strip still shows whole things. */
const tileSize = (width: number) => Math.max(92, Math.min(136, 74 + width * 0.045));

/**
 * Two canvases, like the layers of a cartoon. The table with its tiles is painted once on `back`; `front` holds what
 * moves and is repainted, leaving out whatever `cover` hides. Returns a function that ends it.
 */
export function layTable(back: HTMLCanvasElement, front: HTMLCanvasElement, cover: () => DOMRect | undefined, { night, still }: Look): () => void {
  let placed: Placed[] = [];
  let unit = 0;
  let scale = 1;
  let stop = () => {};

  const moveTo = (pen: Pen, x: number, y: number) => pen.ctx.setTransform(unit * scale, 0, 0, unit * scale, x * scale, y * scale);

  function lay(): void {
    stop();
    const width = back.clientWidth;
    const height = back.clientHeight;
    if (!width || !height) return;
    fit(back);
    scale = fit(front);
    unit = tileSize(width);
    const line = 1.35 / unit;
    placed = [];
    const reach = Math.ceil((width / unit + height / unit) / 1.2) + 2;
    for (let sum = -2 * reach; sum <= 2 * reach; sum++)
      for (let x = -reach; x <= reach; x++) {
        const y = sum - x;
        const name = pieceAt(x, y);
        if (!name) continue;
        const piece: Piece = PIECES[name];
        const size = piece.size ?? 1;
        const [u, v] = iso([x + (size - 1) / 2, y + (size - 1) / 2]);
        const px = width / 2 + u * unit;
        const py = height / 2 + v * unit;
        const box = { left: px - size * 0.87 * unit, right: px + size * 0.87 * unit, top: py - (size === 2 ? 1.15 : 1) * unit, bottom: py + size * 0.6 * unit };
        if (box.right < 0 || box.left > width || box.bottom < 0 || box.top > height) continue;
        placed.push({ piece, x: px, y: py, start: wrap(x * 7.3 + y * 3.1, 40), box });
      }
    placed.sort((a, b) => a.y - b.y);
    paintBack(new Pen(back.getContext('2d', { alpha: false })!, night, line), width, height);
    const pen = new Pen(front.getContext('2d')!, night, line);
    stop = play((seconds) => paintFront(pen, seconds), still);
  }

  function paintBack(pen: Pen, width: number, height: number): void {
    const { ctx } = pen;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = night ? '#0E141B' : TABLE;
    ctx.fillRect(0, 0, width, height);
    // Seams of the table between the tiles
    moveTo(pen, width / 2, height / 2);
    const reach = Math.ceil((width + height) / unit);
    ctx.beginPath();
    for (let i = -reach; i <= reach; i++) {
      ctx.moveTo(...iso([i + 0.5, -reach]));
      ctx.lineTo(...iso([i + 0.5, reach]));
      ctx.moveTo(...iso([-reach, i + 0.5]));
      ctx.lineTo(...iso([reach, i + 0.5]));
    }
    ctx.strokeStyle = night ? '#18222D' : SEAM;
    ctx.lineWidth = pen.line * 0.8;
    ctx.stroke();
    for (const { piece, x, y } of placed) {
      const ring = piece.size ? LARGE : SMALL;
      moveTo(pen, x, y);
      ctx.shadowColor = night ? 'rgb(0 0 0 / 0.6)' : 'rgb(74 52 28 / 0.42)';
      ctx.shadowBlur = unit * scale * 0.09;
      ctx.shadowOffsetX = unit * scale * 0.03;
      ctx.shadowOffsetY = unit * scale * 0.07;
      pen.solid(ring, -THICK, -THICK, INK, INK, INK, 0);
      ctx.shadowColor = 'transparent';
      pen.solid(ring, -THICK, 0, piece.tile, '#F1E7D2', '#D5BC94');
    }
    for (const { piece, x, y } of placed) {
      moveTo(pen, x, y);
      piece.floor?.(pen);
    }
  }

  function paintFront(pen: Pen, seconds: number): void {
    const { ctx } = pen;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, front.width, front.height);
    const hidden = still ? undefined : cover(); // a still table is not painted again when the page scrolls
    const top = front.getBoundingClientRect().top;
    for (const { piece, x, y, start, box } of placed) {
      if (hidden && box.left > hidden.left && box.right < hidden.right && box.top + top > hidden.top && box.bottom + top < hidden.bottom) continue;
      moveTo(pen, x, y);
      piece.draw(pen, seconds + start);
    }
  }

  const watcher = new ResizeObserver(lay); // also calls it at the start
  watcher.observe(back);
  return () => {
    stop();
    watcher.disconnect();
  };
}
