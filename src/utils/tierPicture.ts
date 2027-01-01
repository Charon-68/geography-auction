import { logoOf, SIGNS } from '../components/GameLogo';
import { TIER_COLORS } from '../components/tiers/TierRows';
import { listedGame, TIERS, type ListedId, type Tiers } from '../engine/tierList';

/* A tier list as one picture for a chat, drawn while its page is open. */

const WIDTH = 1200;
const EDGE = 40;
const LETTER = 110;
const COLUMNS = 10;
const CELL = (WIDTH - 2 * EDGE - LETTER - 16) / COLUMNS;
const CELL_TALL = 118;
const LOGO = 64;
const TITLE = "'Fraunces Variable', Georgia, serif";
const TEXT = "'DM Sans Variable', sans-serif";
const INK = '#1F2922';

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => done(null); // the name is still there
    image.src = src;
  });
/** A sign is an icon that stands on the page already. */
function signOf(game: ListedId): string {
  const svg = document.querySelector(`[data-game="${game}"] svg`)?.outerHTML ?? '';
  return `data:image/svg+xml,${encodeURIComponent(svg.replaceAll('currentColor', (SIGNS[game] ?? SIGNS.mapple!)[1][1]))}`;
}

export async function drawTiers(canvas: HTMLCanvasElement, tiers: Tiers, { title, address }: { title: string; address: string }): Promise<void> {
  const games = TIERS.flatMap((tier) => tiers[tier]);
  const [images] = await Promise.all([
    Promise.all(games.map(async (game) => [game, await load(logoOf(game) ?? signOf(game))] as const)).then((all) => new Map(all)),
    Promise.allSettled([`800 40px ${TITLE}`, `600 20px ${TEXT}`].map((font) => document.fonts.load(font, title))),
  ]);
  const tall = TIERS.map((tier) => Math.max(1, Math.ceil(tiers[tier].length / COLUMNS)) * CELL_TALL + 14);
  const top = 128;
  canvas.width = WIDTH;
  canvas.height = top + tall.reduce((a, b) => a + b, 0) + 76;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F2E9D5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 58px ${TITLE}`;
  ctx.fillText(title, EDGE, 88, WIDTH - 2 * EDGE);

  let y = top;
  ctx.textAlign = 'center';
  TIERS.forEach((tier, row) => {
    const [ground, ink] = TIER_COLORS[tier];
    ctx.fillStyle = '#FCF8EE';
    ctx.fillRect(EDGE, y, WIDTH - 2 * EDGE, tall[row]);
    ctx.fillStyle = ground;
    ctx.fillRect(EDGE, y, LETTER, tall[row]);
    ctx.fillStyle = ink;
    ctx.font = `800 64px ${TITLE}`;
    ctx.fillText(tier, EDGE + LETTER / 2, y + tall[row] / 2 + 22);
    tiers[tier].forEach((game, i) => {
      const x = EDGE + LETTER + 8 + (i % COLUMNS) * CELL + CELL / 2;
      const at = y + 14 + Math.floor(i / COLUMNS) * CELL_TALL;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x - LOGO / 2, at, LOGO, LOGO, 14);
      ctx.fillStyle = logoOf(game) ? '#FCF8EE' : (SIGNS[game] ?? SIGNS.mapple!)[1][0];
      ctx.fill();
      ctx.clip();
      const image = images.get(game);
      const inset = logoOf(game) ? 0 : LOGO / 4;
      if (image) ctx.drawImage(image, x - LOGO / 2 + inset, at + inset, LOGO - 2 * inset, LOGO - 2 * inset);
      ctx.restore();
      ctx.beginPath();
      ctx.roundRect(x - LOGO / 2, at, LOGO, LOGO, 14);
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `600 16px ${TEXT}`;
      ctx.fillText(listedGame(game).name, x, at + LOGO + 23, CELL - 8);
    });
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.strokeRect(EDGE, y, WIDTH - 2 * EDGE, tall[row]);
    y += tall[row];
  });
  ctx.fillStyle = '#66614F';
  ctx.font = `600 22px ${TEXT}`;
  ctx.fillText(address, WIDTH / 2, canvas.height - 28);
}
