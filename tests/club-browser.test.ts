// The Squadle club in a real browser, as a guest. Needs a build and Chrome, but no emulator.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { FOOTBALLERS } from '../src/data/footballers';
import { credit, newClub, type Club } from '../src/engine/club';
import { addDays } from '../src/engine/crew';
import { getUtcDayKey } from '../src/engine/daily';
import { mysteryOf } from '../src/engine/mystery';
import { dailyRun, type SeasonRun } from '../src/engine/season';
import { problems } from './a11y';

const PORT = process.env.CLUB_TEST_PORT ?? '3985';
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
  /** What the browser remembers before the first page opens. */
  stored?: Record<string, unknown>;
}

async function open({ theme = 'light', width = 1280, height = 844, stored = {} }: Options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route(/^https:/, (route) => route.abort());
  await context.addInitScript(
    ([t, items]) => {
      if (localStorage.getItem('test_seen')) return;
      localStorage.setItem('test_seen', '1');
      localStorage.setItem('meridian_theme', t as string);
      for (const [key, value] of Object.entries(items as Record<string, unknown>)) localStorage.setItem(key, JSON.stringify(value));
    },
    [theme, stored] as const
  );
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { page, context, errors };
}

async function visit(page: Page, path = '/'): Promise<void> {
  await page.goto(BASE + path);
  await page.getByRole('button', { name: 'Enter Huhdle' }).waitFor({ state: 'detached' });
}

const clubIn = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('huhdle_club_v1')!)[0] as Club);

/** From the first list to the final table, by the keys. */
async function playSeason(page: Page): Promise<void> {
  for (let round = 1; round <= 11; round++) {
    await page.getByText(`Round ${round} of 11`).waitFor({ state: 'attached' });
    await page.keyboard.press('1');
  }
  await page.getByRole('heading', { name: 'Who is your captain?' }).waitFor();
  await page.locator('main ul button').first().click();
  for (let step = 0; step < 4; step++) {
    const plan = page.getByText('What is your plan?');
    const keep = page.getByRole('button', { name: 'Keep my squad' });
    await plan.or(keep).waitFor();
    if (await keep.count()) await keep.click();
    else await page.keyboard.press('1');
    await page.waitForTimeout(400);
  }
  await page.getByRole('heading', { name: 'Your scorers' }).waitFor();
}

/** A club that has seen something. */
function oldClub(): Club {
  let club: Club = { ...newClub(), look: { ...newClub().look, name: 'Test Rovers' }, lookAt: 1 };
  const today = getUtcDayKey();
  for (let i = 12; i > 0; i--)
    ({ club } = credit(club, { type: 'auction', won: i % 3 === 0, signed: FOOTBALLERS.slice(i * 9, i * 9 + 7).map((f) => f.id), size: 7, isOnline: false, hotPotato: false, misfit: 0, chemistry: 60, noKeeper: false, bargain: 0 }, addDays(today, -i)));
  return club;
}

test('a season is drafted and played by the keys, survives a refresh, and pays the club once', async () => {
  const { page, context, errors } = await open();
  await visit(page);
  await page.getByRole('button', { name: 'Squadle', exact: true }).click();
  await page.getByRole('button', { name: /^Season Park League/ }).click();
  await page.waitForURL('**/football/season');
  await page.getByRole('button', { name: '4-4-2' }).click();
  await page.getByRole('button', { name: 'Start the draft' }).click();
  await page.getByText('Round 1 of 11').waitFor({ state: 'attached' });
  await page.keyboard.press('2');
  await page.getByText('Round 2 of 11').waitFor({ state: 'attached' });
  const before = await page.locator('main ul li figure h2').allTextContents();
  await page.getByRole('button', { name: /Send this list back/ }).click();
  assert.notDeepEqual(await page.locator('main ul li figure h2').allTextContents(), before);
  await visit(page, '/football/season');
  await page.getByText('Round 2 of 11').waitFor({ state: 'attached' });
  assert.ok(await page.getByRole('button', { name: /already/ }).isDisabled(), 'once is once');
  await page.keyboard.press('1');
  for (let round = 3; round <= 11; round++) {
    await page.getByText(`Round ${round} of 11`).waitFor({ state: 'attached' });
    await page.keyboard.press('1');
  }
  await page.locator('main ul button').first().click();
  for (let step = 0; step < 4; step++) {
    const plan = page.getByText('What is your plan?');
    const somebody = page.getByRole('heading', { name: /One of these could be yours/ });
    await plan.or(somebody).waitFor();
    if (await somebody.count()) {
      await page.keyboard.press('2');
      await page.locator('main section ul button').first().click();
    } else await page.keyboard.press('2');
    await page.waitForTimeout(400);
  }
  await page.getByRole('heading', { name: 'Your scorers' }).waitFor();
  const club = await clubIn(page);
  assert.equal(club.counts.seasons, 1);
  assert.equal(club.career.season, 2);
  assert.ok(Object.keys(club.cards).length > 0, 'somebody joined the album');
  await page.goBack();
  await page.waitForURL('**/football');
  await page.getByText('1 day', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^Season/ }).last().click();
  await page.getByRole('heading', { name: 'Season 2' }).waitFor();
  assert.equal((await clubIn(page)).counts.seasons, 1, 'looking at it again pays nothing');
  assert.deepEqual(errors, []);
  await context.close();
});

test('all three dailies make a hat-trick, and the start screen counts them', async () => {
  const today = getUtcDayKey();
  const run: SeasonRun = { ...dailyRun(today), picks: Array(11).fill(0), captain: 3, deal: false, plans: ['attack', 'control'] };
  const { page, context, errors } = await open({ stored: { huhdle_season_v1: { daily: run }, huhdle_football_daily_v1: { dayKey: today, limits: Array(12).fill(330) } } });
  await visit(page, '/football/season/daily');
  await page.getByText('What is your plan?').waitFor();
  await page.keyboard.press('3');
  await page.getByRole('heading', { name: 'Your scorers' }).waitFor();

  await visit(page, '/football/mystery');
  const answer = mysteryOf(today);
  const wrong = FOOTBALLERS.find((f) => f.id !== answer.id && f.name === 'Tony Hibbert')!;
  const box = page.getByRole('combobox');
  await box.fill('hibbert');
  await page.getByRole('option', { name: wrong.name }).click();
  await page.getByRole('list', { name: 'Your guesses' }).getByText(wrong.name).waitFor();
  await visit(page, '/football/mystery');
  await page.getByText('7 guesses left').waitFor();
  await box.fill(answer.name);
  await box.press('Enter');
  await page.getByText('Found in 2.').waitFor();
  await page.getByRole('region', { name: 'For your club' }).getByText(answer.name).waitFor();

  await visit(page, '/football/daily');
  await page.getByText('Hat-trick! All three dailies').waitFor();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('heading', { name: 'Hat-trick! See you tomorrow.' }).waitFor();
  await page.goBack();
  await page.getByText('3/3').waitFor();
  assert.equal((await clubIn(page)).counts.hatTricks, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Higher or Lower goes on until the first mistake, and starts again with one key', async () => {
  const { page, context, errors } = await open();
  await visit(page, '/football/duel');
  const rating = (name: string) => FOOTBALLERS.find((f) => f.name === name)!.total;
  const names = page.locator('main figure h2');
  for (let streak = 0; streak < 4; streak++) {
    await page.getByRole('status').filter({ hasText: `${streak} in a row` }).waitFor();
    await page.getByRole('button', { name: 'Higher' }).and(page.locator(':not([aria-disabled=true])')).waitFor();
    const [known, rival] = await names.allTextContents();
    await page.keyboard.press(rating(rival) > rating(known) ? 'ArrowUp' : 'ArrowDown');
  }
  await page.getByRole('status').filter({ hasText: '4 in a row' }).waitFor();
  await page.getByRole('button', { name: 'Higher' }).and(page.locator(':not([aria-disabled=true])')).waitFor();
  const [known, rival] = await names.allTextContents();
  await page.keyboard.press(rating(rival) > rating(known) ? 'ArrowDown' : 'ArrowUp');
  await page.getByText('A new best: 4!').waitFor();
  assert.equal((await clubIn(page)).counts.duelBest, 4);
  await page.keyboard.press('Enter');
  await page.getByRole('status').filter({ hasText: '0 in a row' }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('a finished auction pays the club, and a club can be dressed as far as its level allows', async () => {
  const { page, context, errors } = await open({ stored: { huhdle_club_v1: [oldClub()] } });
  await visit(page, '/football');
  await page.getByRole('heading', { name: 'Test Rovers' }).waitFor();
  await page.getByText('12 days').waitFor();
  await page.getByRole('button', { name: 'Change name, crest and pitch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Your club' });
  assert.ok(await dialog.getByRole('button', { name: 'Golden, from level 25' }).isDisabled());
  await dialog.getByLabel('Name of your club').fill('Seaside FC');
  await dialog.getByRole('button', { name: 'Star' }).click();
  await dialog.getByRole('button', { name: 'Blue' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('heading', { name: 'Seaside FC' }).waitFor();
  await visit(page, '/football');
  await page.getByRole('heading', { name: 'Seaside FC' }).waitFor();
  assert.deepEqual((await clubIn(page)).look, { name: 'Seaside FC', badge: 'star', color: '#1E4D6B', turf: 'stripes' });
  assert.deepEqual(errors, []);
  await context.close();
});

test('a friend gets the same lists and the points to beat, and it moves no career', async () => {
  const preview = await (await fetch(`${BASE}/football/vs/k3x9qa-4-1-17`)).text();
  assert.match(preview, /og:title"\s+content="Beat 17 points in Squadle"/);
  const { page, context, errors } = await open();
  await visit(page, '/football/vs/k3x9qa-4-1-17');
  await page.getByText('17 points to beat', { exact: false }).waitFor();
  await playSeason(page);
  await page.getByRole('heading', { name: /to 17\.|Level on 17\.|points short\./ }).waitFor();
  const club = await clubIn(page);
  assert.deepEqual(club.career, { division: 5, season: 1 });
  assert.deepEqual(club.days[getUtcDayKey()].done, [], 'nor is it the daily one');
  await visit(page, '/football/vs/nonsense');
  await page.getByRole('heading', { name: 'That link is broken' }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`every page of the club is readable and fits a phone (${theme})`, async () => {
    const { page, context, errors } = await open({ theme, width: 360, height: 740, stored: { huhdle_club_v1: [oldClub()] } });
    const found: string[] = [];
    const check = async (screen: string) => found.push(...(await problems(page, screen)));
    await visit(page, '/football');
    await page.getByRole('heading', { name: 'Test Rovers' }).waitFor();
    await check('club');
    await page.getByRole('button', { name: 'Change name, crest and pitch' }).click();
    await check('look');
    await page.keyboard.press('Escape');
    await visit(page, '/football/album');
    await page.getByRole('heading', { name: 'Album' }).waitFor();
    await page.locator('main button[aria-expanded]').first().click();
    await check('sets');
    await page.getByRole('tab', { name: 'Attack' }).click();
    await check('album');
    await page.locator('main ul button').first().click();
    await check('a card');
    await page.keyboard.press('Escape');
    await visit(page, '/football/trophies');
    await page.getByRole('heading', { name: 'Trophies' }).waitFor();
    await check('trophies');
    await visit(page, '/football/mystery');
    for (const name of ['mertesacker', 'xavi']) {
      await page.getByRole('combobox').fill(name);
      if (name === 'xavi') await check('mystery, typing');
      await page.getByRole('combobox').press('Enter');
    }
    await check('mystery');
    await visit(page, '/football/duel');
    await page.getByRole('button', { name: 'Higher' }).waitFor();
    await check('duel');
    await visit(page, '/football/season');
    await page.getByRole('button', { name: 'Start the draft' }).waitFor();
    await check('season');
    await page.getByRole('button', { name: 'Start the draft' }).click();
    await page.getByText('Round 1 of 11').waitFor({ state: 'attached' });
    await check('draft');
    await playSeason(page);
    await check('final');
    assert.deepEqual(found, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}
