// Tier lists and hangouts in real browsers, as guests. Needs a build and Chrome; set CHROME_PATH if it is somewhere unusual.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { DEFAULT_TIERS, LISTED_IDS, listedGame } from '../src/engine/tierList';
import { problems } from './a11y';

const PORT = process.env.HANGOUT_BROWSER_TEST_PORT ?? '3977';
const BASE = `http://127.0.0.1:${PORT}`;
let server: ChildProcess;
let browser: Browser;

before(async () => {
  server = spawn(process.execPath, ['dist/server.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NODE_ENV: 'production', PORT, FIREBASE_SERVICE_ACCOUNT_JSON: '', RECEIPT_SECRET: 'x'.repeat(32) },
  });
  const { CHROME_PATH } = process.env;
  browser = await chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
after(async () => {
  await browser?.close();
  server.kill('SIGTERM');
});

let visitors = 0;
async function open(path: string, { width = 1280, height = 844, theme = 'light', isPhone = false } = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, serviceWorkers: 'block', hasTouch: isPhone, isMobile: isPhone, permissions: ['clipboard-read', 'clipboard-write'],
    // Everybody has an address of their own, as on the internet.
    extraHTTPHeaders: { 'X-Forwarded-For': `10.0.0.${++visitors}, 1.1.1.1, 1.1.1.2` },
  });
  await context.route(/^https:/, (route) => route.abort());
  await context.addInitScript((t) => localStorage.setItem('meridian_theme', t), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + path);
  await page.getByRole('button', { name: 'Enter Huhdle' }).waitFor({ state: 'detached' });
  return { page, context, errors };
}
const rowOf = (page: Page, tier: string) => page.locator(`[data-tier=${tier}] [data-game]`).evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.game));

/** The middle of the left half of a tile, which means "in front of it". */
async function inFrontOf(page: Page, game: string) {
  const box = (await page.locator(`[data-game=${game}]`).boundingBox())!;
  return [box.x + box.width / 4, box.y + box.height / 2] as const;
}

test('a player puts the tier list in their own order', async () => {
  const { page, context, errors } = await open('/');
  await page.getByRole('button', { name: 'Rearrange' }).click();
  await page.getByRole('heading', { name: 'My tier list' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/tiers');
  assert.deepEqual(await rowOf(page, 'S'), DEFAULT_TIERS.S);

  // With the mouse: Travle from A to the front of S.
  await page.mouse.move(...(await inFrontOf(page, 'travle')));
  await page.mouse.down();
  await page.mouse.move(...(await inFrontOf(page, 'filmlink')), { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await rowOf(page, 'S'), ['travle', ...DEFAULT_TIERS.S]);
  assert.equal(await page.getByRole('group', { name: 'Move Travle' }).count(), 0, 'a drag is no click');

  // Escape while dragging puts it back.
  await page.mouse.move(...(await inFrontOf(page, 'wordle')));
  await page.mouse.down();
  await page.mouse.move(...(await inFrontOf(page, 'flagle')), { steps: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await rowOf(page, 'S'), ['travle', ...DEFAULT_TIERS.S]);
  assert.equal(new URL(page.url()).pathname, '/tiers');

  // With the bar at the bottom, and with the keyboard.
  await page.locator('[data-game=wordle]').click();
  await page.getByRole('button', { name: 'Move to tier D' }).click();
  assert.equal((await rowOf(page, 'D')).at(-1), 'wordle');
  await page.locator('[data-game=wordle]').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal((await rowOf(page, 'D')).at(-2), 'wordle');
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.activeElement?.closest('[data-tier]')?.getAttribute('data-tier') === 'C');
  assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.game), 'wordle', 'the focus goes along');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('group', { name: 'Move Wordle' }).count(), 0);

  // It is a picture for the chat, too.
  await page.getByRole('button', { name: 'Copy as picture' }).click();
  await page.getByText('Picture copied').waitFor();
  assert.deepEqual(await page.evaluate(async () => (await navigator.clipboard.read())[0].types), ['image/png']);

  // The start screen follows, also after a reload.
  await page.goBack();
  await page.reload();
  assert.match((await page.locator('[data-tier=S] li').first().textContent())!, /^Travle/);
  await page.getByRole('button', { name: 'Rearrange' }).click();
  await page.getByRole('button', { name: 'Start over' }).click();
  assert.deepEqual(await rowOf(page, 'S'), DEFAULT_TIERS.S);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal((await rowOf(page, 'S'))[0], 'travle');
  assert.deepEqual(errors, []);
  await context.close();
});

test('a finger drags after a short hold, and scrolls before it', async () => {
  const { page, context, errors } = await open('/tiers', { width: 390, height: 780, isPhone: true });
  const client = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: readonly [number, number]) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  const from = await inFrontOf(page, 'songless');
  const to = await inFrontOf(page, 'filmlink');
  await touch('touchStart', from);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6]);
  await touch('touchEnd');
  assert.equal((await rowOf(page, 'S'))[0], 'songless');
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'the page stood still');

  await touch('touchStart', [200, 600]);
  for (let y = 580; y >= 300; y -= 40) await touch('touchMove', [200, y]);
  await touch('touchEnd');
  await page.waitForFunction(() => window.scrollY > 50);
  assert.equal((await rowOf(page, 'S'))[0], 'songless');
  assert.deepEqual(errors, []);
  await context.close();
});

test('two friends on a call see what the other has played, race and spin', async () => {
  const maya = await open('/', {});
  await maya.page.getByRole('button', { name: 'Hangout' }).click();
  await maya.page.getByLabel('Your name').fill('Maya');
  await maya.page.getByLabel('Name of the hangout').fill('Friday call');
  await maya.page.getByRole('button', { name: 'Open the hangout' }).click();
  await maya.page.getByRole('heading', { name: 'Friday call' }).waitFor();
  const { pathname } = new URL(maya.page.url());
  assert.match(pathname, /^\/h\/[A-Z0-9]{6}$/);

  const jonas = await open(pathname, { width: 390, height: 780, theme: 'dark', isPhone: true });
  await jonas.page.getByText('Maya is in here.').waitFor();
  await jonas.page.getByLabel('Your name').fill('Jonas');
  await jonas.page.getByRole('button', { name: 'Join' }).tap();
  await jonas.page.getByRole('heading', { name: 'Friday call' }).waitFor();
  await maya.page.getByText('Jonas joined').waitFor();

  // Played, and not played yet.
  const mark = (page: Page, game: string) => page.getByRole('button', { name: new RegExp(`^${game}: (Not played yet|Played)$`) });
  const row = (page: Page, game: string) => page.getByRole('listitem').filter({ has: mark(page, game) });
  assert.match((await mark(maya.page, 'Wordle').textContent())!, /Not played yet/);
  await mark(maya.page, 'Wordle').click();
  assert.match((await mark(maya.page, 'Wordle').textContent())!, /: Played$/);
  await row(jonas.page, 'Wordle').getByText('Maya: played').waitFor({ state: 'attached' });
  await row(jonas.page, 'Wordle').getByText('You: not played yet').waitFor({ state: 'attached' });
  await mark(maya.page, 'Wordle').click();
  await row(jonas.page, 'Wordle').getByText('Maya: not played yet').waitFor({ state: 'attached' });

  // A result from the clipboard counts as played.
  const copied = (number: number) => maya.page.evaluate((n) => navigator.clipboard.writeText(`Framed #${n}\n\u{1F3A5} \u{1F7E5} \u{1F7E5} \u{1F7E9} \u2B1B \u2B1B \u2B1B\n\nhttps://framed.wtf`), number);
  await copied(1029);
  await maya.page.getByRole('button', { name: 'Paste my result' }).click();
  await maya.page.getByText('That result is from another day.').waitFor();
  await copied(1749 + Math.floor((Date.now() - Date.UTC(2026, 11, 24)) / 86_400_000));
  await maya.page.getByRole('button', { name: 'Paste my result' }).click();
  await row(jonas.page, 'Framed').getByText('3/6').waitFor();

  // A game opened from here asks about itself on the way back.
  const [tab] = await Promise.all([maya.context.waitForEvent('page'), row(maya.page, 'Waffle').getByRole('link').click()]);
  await tab.close();
  await maya.page.getByText('Done with Waffle?').waitFor();
  await maya.page.getByRole('button', { name: 'Played', exact: true }).click();
  await row(jonas.page, 'Waffle').getByText('Maya: played').waitFor({ state: 'attached' });

  // Jonas is far down the page when Maya starts a race.
  await jonas.page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
  await maya.page.getByRole('button', { name: 'Race: start Contexto together' }).click();
  await jonas.page.getByRole('button', { name: /^(Contexto starts in|Playing Contexto)/ }).tap();
  const stage = (page: Page) => page.getByRole('region', { name: 'Play together' });
  await stage(jonas.page).getByRole('button', { name: 'Maya' }).tap();
  await stage(maya.page).getByRole('button', { name: 'I\u2019m done' }).click(); // waits for the countdown
  await stage(jonas.page).getByText('Maya is done.').waitFor();
  await stage(jonas.page).getByRole('button', { name: 'I\u2019m done' }).tap();
  for (const { page } of [maya, jonas]) await stage(page).getByText(/called it/).waitFor();

  // The wheel stops at the same place for both.
  await stage(maya.page).getByRole('button', { name: 'Spin for a game' }).click();
  const picked = await Promise.all([maya, jonas].map(({ page }) => stage(page).locator('p', { hasText: 'We are playing' }).locator('+ p').textContent()));
  assert.ok(picked[0] && picked[0] === picked[1], picked.join());

  await maya.page.getByRole('button', { name: 'React with \u{1F525}' }).click();
  await jonas.page.locator('.hangout-fly').waitFor({ state: 'attached' });
  await maya.page.getByRole('button', { name: 'Copy today for Discord' }).click();
  await maya.page.getByText('Copied. Paste it into Discord').waitFor();
  assert.match(await maya.page.evaluate(() => navigator.clipboard.readText()), /Friday call[\s\S]*Maya: \d+ points/);

  // Everything is still there after a reload, and the start screen ticks what was played.
  await maya.page.reload();
  await row(maya.page, 'Framed').getByText('3/6').waitFor();
  await maya.page.goto(BASE);
  await maya.page.getByRole('link', { name: /^Framed\s*, played today/ }).waitFor();
  assert.deepEqual([...maya.errors, ...jonas.errors], []);
  await maya.context.close();
  await jonas.context.close();
});

for (const [width, theme] of [[1280, 'light'], [360, 'dark']] as const) {
  test(`tier list and hangout can be used by everybody, ${width} px wide, ${theme}`, async () => {
    const { page, context, errors } = await open('/tiers', { width, theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const found: string[] = [];
    const check = async (screen: string) => {
      await page.waitForTimeout(500);
      found.push(...(await problems(page, screen)));
    };
    await page.locator('[data-game=wordle]').click();
    await check('tier list');
    await page.goto(`${BASE}/hangout`);
    await page.getByLabel('Your name').fill('Maya');
    await check('before a hangout');
    await page.getByRole('button', { name: 'Open the hangout' }).click();
    await page.getByRole('button', { name: 'Invite' }).waitFor();
    const other = await open(new URL(page.url()).pathname, { width, theme });
    await other.page.getByLabel('Your name').fill('Jonas');
    await other.page.getByRole('button', { name: 'Join' }).click();
    await page.getByText('Jonas joined').waitFor();
    for (const tier of ['B', 'C', 'D']) await page.getByRole('region', { name: `Tier ${tier}` }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Wordle: Not played yet' }).click();
    assert.equal(await page.getByRole('button', { name: /: (Not played yet|Played)$/ }).count(), LISTED_IDS.length, 'every game is on the board');
    await check('hangout');
    await page.getByRole('button', { name: 'Spin for a friend' }).click();
    await page.getByText('It is up to').waitFor();
    await check('wheel');
    await page.getByRole('button', { name: `Race: start ${listedGame('filmlink').name} together` }).click();
    await page.getByRole('heading', { name: 'Who will be done first?' }).waitFor();
    await check('race');
    for (const [button, title] of [['Invite', 'Invite your friends'], ['Settings of the hangout', 'This hangout'], ['Compare tier lists', 'Who put it where']]) {
      await page.getByRole('button', { name: button }).click();
      await page.getByRole('dialog', { name: title }).waitFor();
      await check(title);
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    assert.deepEqual(found, []);
    assert.deepEqual([...errors, ...other.errors], []);
    await other.context.close();
    await context.close();
  });
}
