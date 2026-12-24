import { geoGraticule10, geoOrthographic, geoPath } from 'd3-geo';
import { INK, Pen } from '../tabletop/pen';
import { meeple, PIECES, type PieceName } from '../tabletop/pieces';

/* The season of a crew as one picture to send around: a sheet from an atlas with the winners on their podium. */

export interface SeasonPicture {
  title: string;
  subtitle: string;
  /** Best first. */
  rows: { name: string; place: number; points: number; color: string }[];
  facts: { piece: PieceName; label: string; value: string; extra?: string }[];
  address: string;
}

const WIDTH = 1080;
const HEIGHT = 1350;
const FRAME = 36;
const BAR = 18;
const EDGE = 78;
const MAX_ROWS = 6;
const TITLE = "'Fraunces Variable', Georgia, serif";
const TEXT = "'DM Sans Variable', sans-serif";
const PAPER = '#FAF4E6';
const RULE = '#CBBBA0';
const SOFT = '#434B3E';
const MUTED = '#66614F';

/** A colour in the shade. */
const darker = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.74).toString(16).padStart(2, '0')).join('')}`;

export async function drawSeason(canvas: HTMLCanvasElement, { title, subtitle, rows, facts, address }: SeasonPicture): Promise<void> {
  // A canvas does not wait for fonts by itself, and a name may need letters no other text on the page has used.
  const letters = [title, subtitle, ...rows.map((r) => r.name), ...facts.flatMap((f) => [f.label, f.value])].join('');
  await Promise.allSettled([`800 40px ${TITLE}`, `500 40px ${TEXT}`, `700 40px ${TEXT}`].map((font) => document.fonts.load(font, letters)));

  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;

  /** Text that shrinks, and in the end gets narrower, to stay inside `room`. */
  const write = (text: string, x: number, y: number, size: number, room: number, { font = TEXT, weight = 500, color = INK, align = 'left' as CanvasTextAlign } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`;
    const scale = Math.max(0.62, Math.min(1, room / ctx.measureText(text).width));
    ctx.font = `${weight} ${size * scale}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y, room);
  };
  /** A thing from the table, standing at x, y. */
  const place = (x: number, y: number, unit: number, draw: (pen: Pen) => void) => {
    ctx.save();
    ctx.setTransform(unit, 0, 0, unit, x, y);
    draw(new Pen(ctx, false, 2.6 / unit));
    ctx.restore();
  };

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // A pale globe rises behind the title.
  ctx.save();
  ctx.beginPath();
  ctx.rect(FRAME + BAR, FRAME + BAR, WIDTH - 2 * (FRAME + BAR), HEIGHT);
  ctx.clip();
  ctx.beginPath();
  geoPath(geoOrthographic().precision(0.3).translate([WIDTH - 170, 150]).scale(255).rotate([20, -24, 12]), ctx)(geoGraticule10());
  ctx.strokeStyle = RULE;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // The edge of a map: a scale of dark and light bars between two lines.
  ctx.fillStyle = INK;
  for (const [length, across, isDown] of [[WIDTH, HEIGHT, false], [HEIGHT, WIDTH, true]] as const) {
    const step = (length - 2 * FRAME) / Math.round((length - 2 * FRAME) / 72);
    for (let at = FRAME; at < length - FRAME - 1; at += 2 * step) {
      for (const side of [FRAME, across - FRAME - BAR]) {
        if (isDown) ctx.fillRect(side, at, BAR, step);
        else ctx.fillRect(at, side, step, BAR);
      }
    }
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  for (const inset of [FRAME, FRAME + BAR]) ctx.strokeRect(inset, inset, WIDTH - 2 * inset, HEIGHT - 2 * inset);

  write(title, EDGE + 22, 200, 96, WIDTH - 2 * EDGE - 44, { font: TITLE, weight: 800 });
  write(subtitle, EDGE + 24, 262, 38, WIDTH - 2 * EDGE - 48, { color: SOFT });

  place(330, 670, 480, (pen) => {
    pen.shade([0.05, 0.08], 0.32, 0.12);
    // Second, first and third, as on any podium.
    [[1, -0.27, 0.24], [0, 0, 0.34], [2, 0.27, 0.16]].forEach(([i, x, h]) => {
      const row = rows[i];
      pen.box(x - 0.135, -0.13, 0, 0.27, 0.26, h, '#FCF8EE', '#EADFC8', '#D3C09B');
      if (!row) return;
      pen.onWall([x, 0.13, h], () => pen.text(String(row.place), 0, h / 2, 0.12, INK, `800 100px ${TITLE}`));
      pen.shade([x, 0, h], 0.08, 0.2);
      meeple(pen, [x, 0, h], row.color, darker(row.color), 0, 40);
    });
  });

  const shown = rows.slice(0, rows.length > MAX_ROWS ? MAX_ROWS - 1 : MAX_ROWS);
  const lines = shown.length + (rows.length > shown.length ? 1 : 0);
  const pitch = Math.min(84, 430 / lines);
  const top = 560 - (pitch * (lines - 1)) / 2;
  shown.forEach((row, i) => {
    const y = top + i * pitch;
    ctx.beginPath();
    ctx.arc(608, y, 25, 0, 2 * Math.PI);
    ctx.fillStyle = row.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    write(String(row.place), 608, y + 11, 30, 40, { font: TITLE, weight: 800, color: row.color === '#C6922C' ? INK : PAPER, align: 'center' });
    write(row.name, 650, y + 14, 42, 212, { weight: 700 });
    write(String(row.points), WIDTH - EDGE - 24, y + 14, 38, 96, { font: TITLE, weight: 800, align: 'right' });
  });
  if (rows.length > shown.length) write(`and ${rows.length - shown.length} more`, 650, top + shown.length * pitch + 14, 34, 200, { color: MUTED });

  ctx.strokeStyle = RULE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(EDGE + 24, 828);
  ctx.lineTo(WIDTH - EDGE - 24, 828);
  ctx.stroke();

  facts.forEach(({ piece, label, value, extra }, i) => {
    const x = EDGE + 24 + (i % 2) * 452;
    const y = 946 + Math.floor(i / 2) * 176;
    place(x + 62, y + 34, 138, (pen) => PIECES[piece].draw(pen, 2));
    write(label, x + 146, y - 34, 32, 290, { color: MUTED });
    write(value, x + 146, y + 14, 42, 290, { weight: 700 });
    if (extra) write(extra, x + 146, y + 54, 32, 290, { color: SOFT });
  });

  write(address, WIDTH / 2, HEIGHT - 86, 32, WIDTH - 2 * EDGE, { color: MUTED, align: 'center' });
}
