// The built app in a real browser, as a guest. Needs Chrome; set CHROME_PATH if it is somewhere unusual.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { GAME_IDS } from '../src/engine/crew';
import { DEFAULT_TIERS, LISTED_IDS, listedGame, TIERS } from '../src/engine/tierList';
import { QUIZ_REGIONS, quizForBoard, REGION_LABELS } from '../src/engine/mapple';
import { problems, violations } from './a11y';

/** Another port lets parts of this file run side by side (--test-name-pattern). */
const PORT = process.env.BROWSER_TEST_PORT ?? '3988';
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

interface Options {
  theme?: 'light' | 'dark';
  width?: number;
  height?: number;
  serviceWorkers?: 'allow' | 'block';
}

async function open({ theme = 'light', width = 1280, height = 844, serviceWorkers = 'block' }: Options = {}): Promise<{ page: Page; context: BrowserContext; errors: string[] }> {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers });
  await context.route(/^https:/, (route) => route.abort()); // photos come from Wikipedia; tests stay on this machine
  await context.addInitScript((t) => localStorage.setItem('meridian_theme', t), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await visit(page);
  return { page, context, errors };
}

async function visit(page: Page, path = '/'): Promise<void> {
  await page.goto(BASE + path);
  await page.getByRole('button', { name: 'Enter Huhdle' }).waitFor({ state: 'detached' });
}

async function openAuction(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Auctionle', exact: true }).click();
  await page.getByRole('tab', { name: 'Pass & Play' }).waitFor();
}

/** A quick Pass & Play match, from the start screen or the auction page. */
async function startMatch(page: Page, { computer = false } = {}): Promise<void> {
  if (new URL(page.url()).pathname !== '/auction') await openAuction(page);
  await page.getByRole('button', { name: '2 players' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Decrease picks per player' }).click();
  if (computer) await page.getByRole('switch', { name: 'Computer plays seat 2' }).click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.getByText('Portfolios').waitFor();
}

const ourTurn = (page: Page) => page.getByRole('heading', { name: 'Your turn' });

test('one person plays a whole match against the computer, through a refresh', async () => {
  const { page, context, errors } = await open();
  await startMatch(page, { computer: true });
  await ourTurn(page).waitFor({ timeout: 15_000 });
  await page.keyboard.press('1');
  await page.getByText('Thinking').first().waitFor();

  await visit(page);
  await page.getByText('Carry on where you stopped?').waitFor();
  await page.getByRole('button', { name: 'Resume match' }).click();
  await page.getByText('Portfolios').waitFor();

  for (let i = 0; i < 300 && !(await page.getByText('Reveal Ceremony').count()); i++) {
    const skip = page.getByRole('button', { name: /^(Skip|Reveal Now)$/ });
    if (await skip.count()) await skip.click({ timeout: 1000 }).catch(() => {});
    else if (await ourTurn(page).count()) await page.keyboard.press(i % 3 ? '1' : 'p');
    await page.waitForTimeout(150);
  }
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await page.getByRole('region', { name: 'Final standings' }).waitFor();
  assert.deepEqual(await violations(page), []);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await page.waitForTimeout(300); // the page draws itself again first
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'the results fit a phone; their tables scroll by themselves');
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('meridian_pass_and_play_v1')), null, 'a finished match is not offered again');
  assert.deepEqual(errors, []);
  await context.close();
});

test('the keyboard presses the button it is on, and the clock stops behind a dialog', async () => {
  const { page, context } = await open();
  await startMatch(page);
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  await pass.waitFor();
  while (!(await pass.evaluate((el) => el === document.activeElement))) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByText(/: pass$/).waitFor(); // once, Enter here placed a bid

  const seconds = page.locator('span[aria-live=off]');
  await page.getByRole('button', { name: 'Rules' }).click();
  const dialog = page.getByRole('dialog', { name: /Rules/ });
  await dialog.waitFor();
  const before = await seconds.textContent();
  await page.keyboard.press('p');
  await page.waitForTimeout(2200);
  assert.equal(await seconds.textContent(), before);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement?.ariaLabel), 'Rules', 'focus returns to the button');
  await context.close();
});

test('the bids of a sold lot scroll with the keyboard', async () => {
  const { page, context } = await open();
  await startMatch(page);
  await page.getByRole('button', { name: 'Pass', exact: true }).waitFor();
  for (let bid = 10; bid <= 100; bid += 10) {
    await page.keyboard.press('1');
    await page.getByText(`$${bid}`, { exact: true }).first().waitFor();
  }
  await page.keyboard.press('p');
  const bids = page.getByRole('region', { name: 'Bids for this lot' });
  await bids.focus({ timeout: 3000 });
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.activeElement!.scrollTop > 0, null, { timeout: 1500 });
  await context.close();
});

test('on a phone, Bid and Pass are on the screen from the first second of a turn', async () => {
  const { page, context } = await open({ width: 390, height: 740 });
  await startMatch(page);
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  await pass.waitFor();
  const inView = () => pass.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight && el.getBoundingClientRect().top >= 0);
  assert.ok(await inView(), 'before scrolling');
  await pass.click({ trial: true }); // nothing lies over it
  const covered = await page.locator('button[aria-keyshortcuts="1"], button[aria-keyshortcuts="4"]').evaluateAll((all) =>
    all.map((el) => {
      const { left, bottom } = el.getBoundingClientRect();
      return !el.contains(document.elementFromPoint(left + 20, bottom - 3));
    })
  );
  assert.deepEqual(covered, [false, false], 'the quick bids are free too');
  await page.evaluate(() => window.scrollTo(0, 200));
  assert.ok(await inView(), 'after scrolling');
  assert.deepEqual(await violations(page), []);
  await page.locator('span[aria-live=off]').filter({ hasText: /^[345]s$/ }).waitFor();
  assert.deepEqual((await violations(page)).filter((v) => v.includes('aria-live="off"')), [], 'the clock while it runs low');
  await context.close();
});

test('the flag stays up until the whole photo is there', async () => {
  const { page, context, errors } = await open();
  const cors = { 'access-control-allow-origin': '*' };
  let deliver = () => {};
  const isOnItsWay = new Promise<void>((resolve) => (deliver = resolve));
  await context.route('https://en.wikipedia.org/**', (route) => route.fulfill({ headers: cors, json: { thumbnail: { source: 'https://upload.wikimedia.org/place.svgless' } } }));
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="teal"/></svg>');
  await context.route('https://upload.wikimedia.org/**', async (route) => {
    await isOnItsWay;
    await route.fulfill({ contentType: 'image/svg+xml', body: picture });
  });
  await startMatch(page);
  const photo = page.locator('figure img[src*="wikimedia"]').first();
  await photo.waitFor({ state: 'attached' });
  const opacity = () => photo.evaluate((el) => getComputedStyle(el.parentElement!).opacity);
  await page.waitForTimeout(500);
  assert.equal(await opacity(), '0', 'an unfinished photo is not on show');
  deliver();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('figure img[src*="wikimedia"]')!.parentElement!).opacity === '1');
  assert.deepEqual(errors, []);
  await context.close();
});

test('the theme changes in one step, not surface by surface', async () => {
  const { page, context } = await open();
  const colours = () => page.evaluate(() => [document.body, document.querySelector('.atlas-slab')!, document.querySelector('.atlas-btn')!].map((el) => getComputedStyle(el).backgroundColor));
  const atOnce = await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('button[aria-label*="dark" i]')!.click();
    while (!document.documentElement.classList.contains('dark')) await new Promise(requestAnimationFrame);
    return [document.body, document.querySelector('.atlas-slab')!, document.querySelector('.atlas-btn')!].map((el) => getComputedStyle(el).backgroundColor);
  });
  await page.waitForTimeout(600);
  assert.deepEqual(atOnce, await colours());
  await context.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`every screen is readable and fits a phone (${theme})`, async () => {
    const { page, context, errors } = await open({ theme, width: 360 });
    const found: string[] = [];
    const check = async (screen: string) => found.push(...(await problems(page, screen)));
    await check('start');
    await page.getByRole('button', { name: 'Open leaderboard' }).click();
    await check('ledger');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Music, voice and vibration' }).click();
    await check('sound');
    await page.keyboard.press('Escape');
    await openAuction(page);
    await check('auction page');
    for (const format of ['Online Room', 'Daily']) {
      await page.getByRole('tab', { name: format }).click();
      await check(format);
    }
    await page.getByRole('button', { name: 'Play Daily' }).click();
    await check('daily desk');
    await page.getByRole('button', { name: 'Back to Auction' }).click();
    await page.getByRole('tab', { name: 'Pass & Play' }).click();
    await page.getByRole('button', { name: 'Back to Huhdle' }).click();
    await page.getByRole('button', { name: 'Mapple', exact: true }).click();
    await page.getByRole('heading', { name: 'Mapple' }).waitFor();
    await check('Mapple');
    await page.getByRole('button', { name: /^Learn/ }).click();
    const search = page.getByRole('combobox', { name: 'Find a country' });
    await search.waitFor();
    await page.waitForTimeout(1500);
    await check('Learn');
    const zoom = await page.evaluate(() => Number(/scale\(([\d.]+)/.exec(document.querySelector<SVGGElement>('svg[role=img] g')!.style.transform)![1]));
    assert.ok(zoom > 1.5, `an upright phone starts close enough to read the map, not at ${zoom}`);
    await search.click();
    await check('Learn: the country list');
    await search.fill('Chad');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Chad' }).waitFor();
    await page.getByRole('tab', { name: 'Both' }).click();
    await page.waitForTimeout(1500);
    await check('Learn: a country');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Practise flags' }).click();
    await check('Learn: practice');
    await page.getByRole('button', { name: 'Stop practising' }).click();
    await page.getByRole('button', { name: 'Back to Mapple' }).click();
    await page.getByRole('heading', { name: 'Mapple' }).waitFor();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /^Crew/ }).click();
    await page.getByRole('heading', { name: 'Crew' }).waitFor();
    await check('Crew as a guest');
    await page.getByRole('button', { name: 'Back' }).click();
    await startMatch(page);
    await page.getByRole('button', { name: 'Pass', exact: true }).waitFor();
    await check('auction desk');
    assert.deepEqual(found, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('every daily game opens from the start screen in one tap', async () => {
  const { page, context, errors } = await open({ width: 360 });
  const list = page.getByRole('region', { name: 'Daily games' });
  assert.deepEqual(
    (await list.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).sort(),
    LISTED_IDS.filter((id) => !listedGame(id).isOwn).map((id) => listedGame(id).url).sort()
  );
  for (const tier of TIERS) {
    assert.deepEqual(await list.locator(`[data-tier=${tier}] li`).evaluateAll((all) => all.map((li) => li.textContent?.replace(/,.*/, ''))), DEFAULT_TIERS[tier].map((id) => listedGame(id).name), `tier ${tier}`);
  }
  // Every tile shows the game's logo, or a drawn sign for the ones we have no logo of, and the names fit under it.
  const logos = await list.locator('img').evaluateAll((all) => Promise.all((all as HTMLImageElement[]).map(async (img) => {
    img.loading = 'eager';
    await img.decode();
    return img.naturalWidth;
  })));
  assert.equal(logos.filter(Boolean).length, GAME_IDS.length - 2);
  assert.equal(await list.locator('li svg').count(), LISTED_IDS.length - GAME_IDS.length + 2);
  assert.deepEqual(await list.locator('li').evaluateAll((all) => all.filter((li) => [...li.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1)).map((li) => li.textContent)), []);
  await list.getByRole('button', { name: 'Mapple Daily' }).click();
  await page.getByRole('tab', { name: 'Daily', selected: true }).waitFor();
  await page.goBack();
  await list.getByRole('button', { name: 'Daily Auctionle' }).click();
  await page.getByText('Place 1 of 12').waitFor();
  await page.goBack();

  // A friend with a room link gets the join form, not the list.
  await visit(page, '/?room=ABCD');
  assert.equal(await page.getByLabel('Room code').inputValue(), 'ABCD');
  assert.equal(await list.count(), 0);
  await page.getByRole('button', { name: 'Back to Huhdle' }).click();
  await list.waitFor();
  assert.equal(new URL(page.url()).search, '', 'the room is out of the address');
  assert.deepEqual(errors, []);
  await context.close();
});

test('the table behind the start screen moves until somebody stops it', async () => {
  const { page, context, errors } = await open();
  /** Whether anything on the table changes within a second. */
  const moves = async () => {
    const picture = () => page.locator('canvas').evaluateAll((all) => (all as HTMLCanvasElement[]).map((canvas) => canvas.toDataURL()));
    const [table, ...others] = await picture();
    assert.ok(others.length > 1 && others.every((other) => other !== table), 'something is drawn');
    await page.waitForTimeout(1000);
    const [sameTable, ...later] = await picture();
    assert.equal(sameTable, table, 'the table itself is painted only once');
    return later.some((other, i) => other !== others[i]);
  };
  assert.equal(await moves(), true);
  await page.getByRole('button', { name: 'Stop the background' }).click();
  assert.equal(await moves(), false);
  await visit(page);
  await page.waitForTimeout(500); // the letters on the table come with the fonts
  assert.equal(await moves(), false, 'the choice is remembered');
  await page.getByRole('button', { name: 'Move the background' }).click();
  assert.equal(await moves(), true);

  // Somebody who asked their device for less motion gets a picture, and no button they have no use for.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page);
  await page.waitForTimeout(500);
  assert.equal(await moves(), false);
  assert.equal(await page.getByRole('button', { name: /the background$/ }).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('the auction page starts early on a phone, and one tap fills the other seats with computers', async () => {
  const { page, context, errors } = await open({ width: 390, height: 844 });
  await openAuction(page);
  const start = page.locator('#setup-form button[type=submit]');
  const bottom = await start.evaluate((el) => el.getBoundingClientRect().bottom);
  assert.ok(bottom <= 844, `Start ends at ${bottom} px`);
  await page.getByRole('button', { name: 'Play alone' }).click();
  assert.deepEqual(
    await page.getByRole('switch').evaluateAll((seats) => seats.map((seat) => seat.getAttribute('aria-checked'))),
    ['false', 'true', 'true', 'true']
  );
  await page.getByRole('button', { name: 'Increase buy-in' }).click();
  assert.equal(await page.getByLabel('Buy-in each').inputValue(), '1500');
  await page.getByRole('radio', { name: 'Hot Potato' }).click();
  await page.keyboard.press('h');
  const rules = page.getByRole('dialog', { name: 'Rules' });
  await rules.getByRole('heading', { name: 'Hot Potato' }).first().waitFor();
  await rules.getByRole('heading', { name: 'All the rules' }).waitFor();
  assert.deepEqual(await problems(page, 'rules'), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a big group is offered a shorter game, and nobody else', async () => {
  const { page, context } = await open({ width: 390, height: 844 });
  await openAuction(page);
  const shorter = page.getByRole('button', { name: /each$/ });
  await page.getByRole('button', { name: '5 players' }).click();
  assert.equal(await shorter.count(), 0, '30 lots are fine');
  await page.getByRole('button', { name: '8 players' }).click();
  await page.getByText('48 in all').waitFor();
  assert.deepEqual(await problems(page, 'a long match'), []);
  await page.getByRole('button', { name: '48 lots take long. Play 3 each' }).click();
  await page.getByText('24 in all').waitFor();
  assert.equal(await shorter.count(), 0);

  await page.getByRole('tab', { name: 'Online Room' }).click();
  await page.getByRole('button', { name: /Create/ }).last().click();
  await page.waitForURL(/room=/);
  const roomCode = new URL(page.url()).searchParams.get('room')!;
  await page.getByRole('button', { name: 'Increase picks per player' }).click();
  for (let i = 0; i < 7; i++) await fetch(`${BASE}/api/rooms/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode, playerName: `Guest ${i}` }) });
  await page.getByRole('button', { name: '32 lots take long. Play 3 each' }).click();
  await shorter.waitFor({ state: 'detached' });
  await context.close();
});

test('Mapple starts from the first phone screen, and its rules are in the menu bar', async () => {
  const { page, context, errors } = await open({ width: 360, height: 740 });
  await visit(page, '/mapple');
  const start = page.getByRole('button', { name: 'Start', exact: true });
  const bottom = await start.evaluate((el) => el.getBoundingClientRect().bottom);
  assert.ok(bottom <= 740, `Start ends at ${bottom} px`);
  assert.equal(await page.getByRole('button', { name: 'How to play' }).count(), 0);
  await page.getByRole('button', { name: 'Rules' }).click();
  await page.getByRole('dialog', { name: 'How to play: Mapple' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.keyboard.press('h');
  await page.getByRole('dialog', { name: 'How to play: Mapple' }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();

  // The menu bar holds one icon more than before. It must still fit the narrowest phones.
  for (const path of ['/mapple', '/auction']) {
    const narrow = await open({ width: 320, height: 640 });
    await visit(narrow.page, path);
    assert.deepEqual(await problems(narrow.page, path), []);
    await narrow.context.close();
  }
});

/** Opens Mapple at the size of an Android phone with its address bar showing, and starts a quick game. */
async function openQuickGame(game: string, theme: Options['theme'] = 'light') {
  const opened = await open({ width: 390, height: 740, theme });
  const { page } = opened;
  await visit(page, '/mapple');
  await page.getByRole('radio', { name: game }).click();
  const check = async (screen: string) => assert.deepEqual(await problems(page, `${game}: ${screen}`), []);
  await check('picker');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByText('1 of 10').waitFor();
  /** Nothing to answer with may lie below the edge of the screen. */
  const fits = (names: RegExp) =>
    page.getByRole('button', { name: names }).evaluateAll((all) => all.length > 0 && all.every((el) => el.getBoundingClientRect().bottom <= innerHeight));
  return { ...opened, check, fits };
}

for (const [game, reason] of [['Neighbours', / touches .+\./], ['Odd one out', / (touch|touches|coast|is in) ?.*\./]] as const) {
  test(`${game}: ten questions by key, each with its reason, on one phone screen`, async () => {
    const { page, context, errors, check } = await openQuickGame(game, game === 'Odd one out' ? 'dark' : 'light');
    const choices = page.locator('main button[aria-keyshortcuts="1"], main button[aria-keyshortcuts="2"], main button[aria-keyshortcuts="3"], main button[aria-keyshortcuts="4"]');
    assert.equal(await choices.count(), 4);
    assert.ok(await choices.evaluateAll((all) => all.every((el) => el.getBoundingClientRect().bottom <= innerHeight)), 'every choice is on the screen');
    await check('question');
    await page.keyboard.press('1');
    await page.getByRole('status').filter({ hasText: reason }).waitFor();
    await check('reason');
    for (let i = 2; i <= 10; i++) {
      await page.keyboard.press('Enter');
      await page.getByText(`${i} of 10`).waitFor();
      await page.keyboard.press(i % 2 ? '1' : '3');
      await page.getByRole('button', { name: 'Next' }).waitFor();
    }
    // The last reason closes by itself.
    await page.getByRole('heading', { name: /^\d+ of 10\.$/ }).waitFor();
    await check('result');
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('on a phone, the zoom buttons cover no country', async () => {
  const { page, context, errors } = await open({ width: 320, height: 568 });
  for (const region of QUIZ_REGIONS) {
    await visit(page, '/mapple');
    await page.getByRole('radio', { name: 'Find it' }).click();
    await page.getByRole('main').getByRole('tab', { name: REGION_LABELS[region], exact: true }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const covered = await page.getByRole('button', { name: 'Zoom in' }).evaluate(async (button) => {
      while (!document.querySelector('[data-code]')) await new Promise(requestAnimationFrame);
      const box = button.parentElement!.getBoundingClientRect();
      const parts = [...document.querySelectorAll('[data-code]')].map((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { code: el.getAttribute('data-code'), isUnder: left > box.left && right < box.right && top > box.top && bottom < box.bottom };
      });
      return parts.filter((p) => p.isUnder && parts.every((q) => q.code !== p.code || q.isUnder)).map((p) => p.code);
    });
    assert.deepEqual(covered, [], region);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('Order it: drag, tap and keys place a card, and a card let go outside the list costs nothing', async () => {
  const { page, context, errors, check, fits } = await openQuickGame('Order it');
  const grip = page.locator('main .cursor-grab');
  const drag = async (to: { x: number; y: number }) => {
    const box = (await grip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, (box.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
  };
  const next = page.getByRole('button', { name: 'Next' });
  const box = (await grip.boundingBox())!;
  await drag({ x: box.x + box.width / 2 + 5, y: box.y + box.height / 2 + 9 });
  await page.waitForTimeout(500);
  assert.equal(await next.count(), 0, 'a nudge is not an answer');
  await check('question');

  const bottom = (await page.getByRole('button', { name: 'Put it here, at the bottom' }).boundingBox())!;
  await drag({ x: bottom.x + bottom.width / 2, y: bottom.y + bottom.height / 2 });
  await next.waitFor();
  await page.getByRole('status').filter({ hasText: /: [\d,.]+ km²\.$/ }).waitFor();
  await check('reason');
  await page.keyboard.press('Enter');
  await page.getByText('2 of 10').waitFor();
  await page.getByRole('button', { name: 'Put it here, at the bottom' }).click();
  for (let i = 3; i <= 5; i++) {
    await next.click();
    await page.getByText(`${i} of 10`).waitFor();
    if (i < 5) await page.keyboard.press('1');
  }
  await page.waitForTimeout(600);
  assert.equal(await page.getByRole('button', { name: /^Put it here, / }).count(), 6);
  assert.ok(await fits(/^Put it here, /), 'the longest list fits the screen');
  await check('longest list');

  // The clock runs out while a reason is on show: the game ends once, with that answer in it.
  await page.clock.install();
  await page.keyboard.press('6');
  await next.waitFor();
  await page.clock.runFor(130_000);
  await page.getByRole('heading', { name: /^\d+ of 10\.$/ }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('every screen is a page: Back, Forward and a reload lead where they should', async () => {
  const { page, context, errors } = await open();
  const path = () => new URL(page.url()).pathname;
  const start = page.getByRole('heading', { name: 'Daily games' });
  await openAuction(page);
  assert.equal(path(), '/auction');
  await page.goBack();
  await start.waitFor();
  await page.goForward();
  await page.getByRole('tab', { name: 'Pass & Play' }).waitFor();
  await visit(page, '/auction');
  await page.getByRole('tab', { name: 'Daily' }).click();
  await page.getByRole('button', { name: 'Play Daily' }).click();
  await page.getByText('Place 1 of 12').waitFor();
  assert.equal(path(), '/daily');
  await page.goBack();
  await page.goForward();
  await page.getByText('Place 1 of 12').waitFor();
  await page.goBack();
  await page.getByRole('tab', { name: 'Pass & Play' }).click();
  await page.goBack();
  await start.waitFor();
  await page.getByRole('button', { name: 'Mapple', exact: true }).click();
  await page.getByRole('heading', { name: 'Mapple' }).waitFor();
  assert.equal(path(), '/mapple');
  await page.goBack();
  await start.waitFor();
  assert.equal(path(), '/');
  await page.goForward();
  await page.getByRole('heading', { name: 'Mapple' }).waitFor();
  await page.getByRole('button', { name: /^Learn/ }).click();
  await page.getByRole('combobox', { name: 'Find a country' }).waitFor();
  assert.equal(path(), '/mapple/learn');
  await page.goBack();
  await page.getByRole('heading', { name: 'Mapple' }).waitFor();
  await page.goForward();
  await page.getByRole('combobox', { name: 'Find a country' }).waitFor();
  await visit(page, '/mapple/learn');
  await page.getByRole('combobox', { name: 'Find a country' }).waitFor();
  assert.equal(path(), '/mapple/learn');
  await page.getByRole('button', { name: 'Back to Mapple' }).click();
  await page.getByRole('button', { name: 'Back to Huhdle' }).click();
  await startMatch(page);
  assert.equal(path(), '/play');
  await page.goBack();
  await page.getByRole('button', { name: 'Start Fresh' }).click();
  await page.getByRole('tab', { name: 'Pass & Play' }).waitFor();
  assert.equal(path(), '/auction');
  assert.deepEqual(errors, []);
  await context.close();
});

test('the Learn page is played with the keyboard, remembers what you know, and Esc closes one thing at a time', async () => {
  const { page, context, errors } = await open();
  await visit(page, '/mapple/learn');
  await page.getByRole('tab', { name: 'Oceania' }).click();
  await page.keyboard.press('p');
  await page.getByRole('heading', { name: 'Which country is this?' }).waitFor();
  assert.equal(await page.locator('.atlas-map-label').count(), 0, 'the map gives nothing away');
  const done = page.getByRole('heading', { name: 'You knew 7 of 8 at once' });
  for (let i = 0; i < 12 && !(await done.count()); i++) {
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'I knew it' }).waitFor();
    await page.keyboard.press(i === 0 ? '1' : '2');
    await page.waitForTimeout(100);
  }
  await done.waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('8 / 14 known').waitFor();
  await visit(page, '/mapple/learn');
  await page.getByText('8 / 197 known').waitFor();

  await page.keyboard.press('f');
  await page.keyboard.type('holland');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Netherlands' }).waitFor();
  await page.getByRole('button', { name: 'Luxembourg' }).click(); // their flags look alike
  await page.getByRole('heading', { name: 'Luxembourg' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'World' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'Mapple' }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('a broken page is reported once, and what gets played is counted', async () => {
  const { page, context } = await open({ width: 390 });
  const notes: string[] = [];
  page.on('request', (r) => r.url().includes('/api/notes/') && notes.push(`${r.url().split('/').at(-1)} ${r.postData()}`));
  await page.evaluate(() => {
    for (const message of ['no such lot', 'no such lot', 'ResizeObserver loop limit exceeded', 'Failed to fetch']) window.dispatchEvent(new ErrorEvent('error', { message, error: new Error(message) }));
    void Promise.reject(new TypeError('late trouble'));
  });
  await page.getByRole('button', { name: 'Mapple', exact: true }).click();
  await page.getByRole('tab', { name: 'Daily' }).click();
  await page.getByRole('button', { name: 'Play the daily' }).click();
  await page.getByText('1 of 10').waitFor();
  const crashes = notes.filter((n) => n.startsWith('crash')).map((n) => JSON.parse(n.slice(6)));
  assert.deepEqual(crashes.map((c) => [c.message, c.at]), [['Error: no such lot', '/'], ['TypeError: late trouble', '/']]);
  assert.deepEqual(notes.filter((n) => n.startsWith('count')), ['count {"game":"quizDaily","step":"start"}']);
  await context.close();
});

test('a finished quiz becomes a link, and a friend plays the same questions once', async () => {
  /** Plays the ten questions that `start` brings, with the first `right` answers correct. */
  const play = async (page: Page, right: number, start: () => Promise<void>) => {
    const opened = page.waitForResponse((r) => r.url().endsWith('/api/mapple/start'));
    await start();
    const { seed } = (await (await opened).json()) as { seed: string };
    const questions = quizForBoard('odd_world', seed)!.questions!;
    for (const [i, q] of questions.entries()) {
      await page.getByText(`${i + 1} of 10`).waitFor();
      const at = q.options!.indexOf(q.answer ?? q.code);
      await page.waitForTimeout(350); // the server refuses answers faster than anyone can read
      await page.keyboard.press(String((i < right ? at : (at + 1) % 4) + 1));
      await page.getByRole('button', { name: 'Next' }).waitFor();
      await page.keyboard.press('Enter');
    }
    return seed;
  };
  const ada = await open({ width: 390 });
  await ada.context.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined }); // Chrome on a Mac would open the real share sheet
    navigator.clipboard.writeText = async (text) => void ((window as unknown as { sent: string }).sent = text);
  });
  await visit(ada.page, '/mapple');
  await ada.page.getByRole('radio', { name: 'Odd one out' }).click();
  const seed = await play(ada.page, 6, () => ada.page.getByRole('button', { name: 'Start', exact: true }).click());
  await ada.page.getByRole('button', { name: 'Challenge a friend' }).click();
  await ada.page.getByRole('dialog').getByLabel('Your name').fill('Ada');
  assert.deepEqual(await problems(ada.page, 'who is asking'), []);
  await ada.page.keyboard.press('Enter');
  await ada.page.getByRole('button', { name: 'Link copied' }).waitFor();
  const sent = await ada.page.evaluate(() => (window as unknown as { sent: string }).sent);
  const link = /Beat me: https?:\/\/[^/]+(\/c\/\w{7})$/.exec(sent)?.[1];
  assert.ok(link, sent);

  const ben = await open({ width: 360, theme: 'dark' });
  await visit(ben.page, link);
  await ben.page.getByRole('heading', { name: 'Ada got 6 of 10.' }).waitFor();
  assert.deepEqual(await problems(ben.page, 'challenge'), []);
  await ben.page.getByLabel('Your name').fill('Ben');
  assert.equal(await play(ben.page, 8, () => ben.page.getByRole('button', { name: 'Beat that' }).click()), seed);
  await ben.page.getByRole('heading', { name: 'You beat Ada.' }).waitFor();
  assert.deepEqual(await problems(ben.page, 'challenge result'), []);
  // As if his score had never arrived: the next visit sends it.
  await ben.page.evaluate(() => {
    const key = 'meridian_mapple_challenges_v1';
    localStorage.setItem(key, localStorage.getItem(key)!.replace(/,"rowId":"\w+"/, ''));
  });
  await visit(ben.page, link);
  await ben.page.getByRole('heading', { name: 'You beat Ada.' }).waitFor(); // no second go
  await ben.page.getByRole('button', { name: 'All games' }).click();
  await ben.page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  assert.equal(new URL(ben.page.url()).pathname, '/mapple');

  // The sender knows the questions, so their own link shows them the table.
  await visit(ada.page, link);
  await ada.page.getByRole('heading', { name: 'Ben is still ahead.' }).waitFor();
  assert.deepEqual([...ada.errors, ...ben.errors], []);
  await Promise.all([ada.context.close(), ben.context.close()]);
});

test('the Daily ends with the perfect game and the bid that cost most', async () => {
  const { page, context, errors } = await open({ width: 390, theme: 'dark' });
  await visit(page, '/daily');
  const next = page.getByRole('button', { name: /^(Next place|Reveal the scores)$/ });
  for (let lot = 1; lot <= 12; lot++) {
    await page.getByRole('heading', { name: `Place ${lot} of 12` }).waitFor();
    await page.keyboard.press(lot % 2 ? '2' : 'p');
    if (lot % 2) await page.keyboard.press('Enter');
    await next.waitFor();
    const isOver = (await next.innerText()).startsWith('Reveal');
    await page.keyboard.press('Enter');
    if (isOver) break;
  }
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'View Full Standings' }).click();
  const perfect = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Your perfect game' }) });
  await perfect.getByText(/cost you|later\.|And you played it/).waitFor();
  assert.equal(await perfect.locator('li').count(), 3);
  assert.deepEqual(await problems(page, 'Daily result'), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('it opens and plays offline after one visit', async () => {
  const { page, context, errors } = await open({ serviceWorkers: 'allow' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await context.setOffline(true);
  await visit(page);
  await startMatch(page, { computer: true });
  await ourTurn(page).waitFor({ timeout: 15_000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test('a TV opens a room, two phones bid in front of it, and it finds its own way back', async () => {
  const tv = await open({ width: 1280, height: 720 });
  await visit(tv.page, '/tv');
  await tv.page.getByRole('button', { name: 'Auctionle', exact: true }).click();
  await tv.page.waitForURL(/\/tv\/\w{4}$/);
  const room = tv.page.url().slice(-4);
  await tv.page.getByRole('img', { name: `QR code to join room ${room}` }).waitFor();
  /** A TV has no scroll wheel, and is read from the sofa. */
  const fitsTheTv = async (screen: string) => {
    assert.deepEqual(await problems(tv.page, screen), []);
    assert.deepEqual(
      await tv.page.evaluate(() => {
        const small = [...document.querySelectorAll('main *')].filter(
          (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && el.getClientRects().length && !el.closest('.sr-only, svg') && parseFloat(getComputedStyle(el).fontSize) < 15
        );
        return { hidden: Math.max(0, document.documentElement.scrollHeight - innerHeight), small: small.map((el) => el.textContent) };
      }),
      { hidden: 0, small: [] },
      screen
    );
  };
  const phones = [];
  for (const name of ['Ana', 'Ben']) {
    const { page, context, errors } = await open({ width: 390, height: 740 });
    await visit(page, `/?room=${room}`);
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'Join Room' }).click();
    await tv.page.getByText(name, { exact: true }).waitFor();
    phones.push({ name, page, context, errors });
  }
  await fitsTheTv('TV lobby');

  await phones[0].page.getByRole('button', { name: 'Start Auction' }).click();
  await tv.page.getByRole('heading', { name: /^Lot 1/ }).waitFor();
  const turns = phones.map(({ page }) => page.getByRole('heading', { name: 'Your turn' }));
  await Promise.any(turns.map((turn) => turn.waitFor()));
  const [bidder, other] = (await turns[0].isVisible()) ? phones : [phones[1], phones[0]];
  assert.deepEqual(
    await bidder.page.evaluate(() => ({ postcards: document.querySelectorAll('figure').length, hidden: document.documentElement.scrollHeight - innerHeight > 200 })),
    { postcards: 0, hidden: false },
    'a phone in front of the TV is a paddle and nothing else'
  );
  await bidder.page.getByRole('button', { name: '$20', exact: true }).click();
  await tv.page.getByText('$20', { exact: true }).first().waitFor();
  await fitsTheTv('TV bidding');
  await other.page.getByRole('button', { name: 'Pass', exact: true }).click();
  await tv.page.getByText('Sold · $20').waitFor();
  await tv.page.getByText(`${bidder.name} wins!`).waitFor();

  // Nobody sits next to a TV to press reload.
  await tv.context.setOffline(true);
  await tv.page.getByText('Connection lost. Trying again…').waitFor();
  await tv.context.setOffline(false);
  await tv.page.getByText('Connection lost. Trying again…').waitFor({ state: 'detached' });

  // A friend who plays along from elsewhere needs the whole auction on their own screen.
  await other.page.getByRole('button', { name: 'Show everything here' }).click();
  await other.page.locator('figure').first().waitFor();

  await tv.page.keyboard.press('Escape');
  await tv.page.waitForURL('**/tv');
  await tv.page.getByLabel('Room code').fill('ZZZZ');
  await tv.page.getByRole('button', { name: 'Show it' }).click();
  await tv.page.getByText('Room ZZZZ is not open.').waitFor();
  for (const { errors, context } of [...phones, tv]) {
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('a closed tab can take its online seat back', async () => {
  const { page, context } = await open();
  await openAuction(page);
  await page.getByRole('tab', { name: 'Online Room' }).click();
  await page.getByRole('button', { name: /Create/ }).last().click();
  await page.waitForURL(/room=/);
  const room = new URL(page.url()).searchParams.get('room')!;

  await page.reload(); // a refresh restores the seat by itself
  assert.equal(await page.getByRole('button', { name: 'Enter Huhdle' }).count(), 0, 'and at once: the clock may be running');
  await page.getByRole('button', { name: 'Leave Room' }).first().waitFor();

  const lost = page.getByText('Connection lost. Trying again…');
  assert.equal(await lost.count(), 0);
  await context.setOffline(true);
  await lost.waitFor();
  await context.setOffline(false);
  await lost.waitFor({ state: 'detached' });

  await page.close();
  const next = await context.newPage();
  await visit(next);
  await next.getByText(`You still have a seat in room ${room}`).waitFor();
  const seat = await next.evaluate(() => ({ ...localStorage }));
  await next.route('**/api/rooms/rejoin', (route) => route.fulfill({ status: 404, json: {} }));
  await next.getByRole('button', { name: 'Rejoin' }).click();
  await next.getByRole('alert').getByText(`Room ${room} is no longer open.`).waitFor();
  await next.unroute('**/api/rooms/rejoin');
  await next.evaluate((kept) => Object.assign(localStorage, kept), seat);
  await visit(next);
  await next.getByRole('button', { name: 'Rejoin' }).click();
  await next.waitForURL(`**/?room=${room}`);
  await next.getByRole('button', { name: 'Leave Room' }).first().click();
  await visit(next);
  assert.equal(await next.getByText('You still have a seat').count(), 0, 'leaving gives the seat up');
  await context.close();
});
