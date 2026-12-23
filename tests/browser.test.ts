// The built app in a real browser, as a guest. Needs Chrome; set CHROME_PATH if it is somewhere unusual.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

const BASE = 'http://127.0.0.1:3988';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

let server: ChildProcess;
let browser: Browser;

before(async () => {
  server = spawn(process.execPath, ['dist/server.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NODE_ENV: 'production', PORT: '3988', FIREBASE_SERVICE_ACCOUNT_JSON: '', RECEIPT_SECRET: 'x'.repeat(32) },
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
  serviceWorkers?: 'allow' | 'block';
}

async function open({ theme = 'light', width = 1280, serviceWorkers = 'block' }: Options = {}): Promise<{ page: Page; context: BrowserContext; errors: string[] }> {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers });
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
  await page.getByRole('button', { name: 'Enter Meridian' }).waitFor({ state: 'detached' });
}

/** A quick Pass & Play match. */
async function startMatch(page: Page, { computer = false } = {}): Promise<void> {
  await page.getByRole('button', { name: '2 players' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Decrease picks per player' }).click();
  if (computer) await page.getByRole('switch', { name: 'Computer plays seat 2' }).click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.getByText('Portfolios').waitFor();
}

const ourTurn = (page: Page) => page.getByRole('heading', { name: 'Your turn' });

async function violations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600); // fades change contrast while they run
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const { violations } = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return violations.flatMap((v: { id: string; nodes: { html: string; any: { message: string }[] }[] }) =>
      v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)} ${n.any[0]?.message ?? ''}`)
    );
  });
}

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
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Rules', 'focus returns to the button');
  await context.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`every screen is readable and fits a phone (${theme})`, async () => {
    const { page, context, errors } = await open({ theme, width: 390 });
    const problems: string[] = [];
    const check = async (screen: string) => {
      problems.push(...(await violations(page)).map((v) => `${screen}: ${v}`));
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${screen} scrolls sideways`);
    };
    await check('start');
    await page.getByRole('button', { name: 'Open leaderboard' }).click();
    await check('ledger');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Music, voice and vibration' }).click();
    await check('sound');
    await page.keyboard.press('Escape');
    for (const format of ['Online Room', 'Daily']) {
      await page.getByRole('tab', { name: format }).click();
      await check(format);
    }
    await page.getByRole('button', { name: 'Play Daily' }).click();
    await check('daily desk');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /^Mapple/ }).click();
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
    await page.getByRole('tab', { name: 'Pass & Play' }).click();
    await startMatch(page);
    await page.getByRole('button', { name: 'Pass', exact: true }).waitFor();
    await check('auction desk');
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('every screen is a page: Back, Forward and a reload lead where they should', async () => {
  const { page, context, errors } = await open();
  const path = () => new URL(page.url()).pathname;
  await page.getByRole('button', { name: /^Mapple/ }).click();
  await page.getByRole('heading', { name: 'Mapple' }).waitFor();
  assert.equal(path(), '/mapple');
  await page.goBack();
  await page.getByRole('tab', { name: 'Pass & Play' }).waitFor();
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
  await page.getByRole('button', { name: 'Back to Meridian' }).click();
  await startMatch(page);
  assert.equal(path(), '/play');
  await page.goBack();
  await page.getByRole('button', { name: 'Start Fresh' }).click();
  await page.getByRole('tab', { name: 'Pass & Play' }).waitFor();
  assert.equal(path(), '/');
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

test('a closed tab can take its online seat back', async () => {
  const { page, context } = await open();
  await page.getByRole('tab', { name: 'Online Room' }).click();
  await page.getByRole('button', { name: /Create/ }).last().click();
  await page.waitForURL(/room=/);
  const room = new URL(page.url()).searchParams.get('room')!;

  await page.reload(); // a refresh restores the seat by itself
  await page.getByRole('button', { name: 'Leave Room' }).first().waitFor();

  await page.close();
  const next = await context.newPage();
  await visit(next);
  await next.getByText(`You still have a seat in room ${room}`).waitFor();
  await next.getByRole('button', { name: 'Rejoin' }).click();
  await next.waitForURL(`**/?room=${room}`);
  await next.getByRole('button', { name: 'Leave Room' }).first().click();
  await visit(next);
  assert.equal(await next.getByText('You still have a seat').count(), 0, 'leaving gives the seat up');
  await context.close();
});
