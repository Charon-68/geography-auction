// Squadle in a real browser and in online rooms, as guests. Needs a build and Chrome, but no emulator.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createNewGameState, revealOrder } from '../src/engine/auction';
import { botMove, seatBots } from '../src/engine/bots';
import { grantFreePicks, nextLot, passTurn, placeBid } from '../src/engine/turns';
import type { AuctionGameState } from '../src/types/game';
import type { RoomSnapshot } from '../src/types/multiplayer';
import { problems } from './a11y';

const PORT = process.env.FOOTBALL_TEST_PORT ?? '3986';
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

async function open({ theme = 'light', width = 1280, height = 844, match }: { theme?: 'light' | 'dark'; width?: number; height?: number; match?: AuctionGameState } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await context.route(/^https:/, (route) => route.abort());
  await context.addInitScript(
    ([t, save]) => {
      localStorage.setItem('meridian_theme', t);
      if (save && !localStorage.getItem('test_seen')) localStorage.setItem('meridian_pass_and_play_v1', save);
      localStorage.setItem('test_seen', '1');
    },
    [theme, match ? JSON.stringify({ savedAt: Date.now(), state: match }) : '']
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

/** An auction the computer has played as far as `phase`. */
function played(size: number, phase: AuctionGameState['phase'], potato = false): AuctionGameState {
  let s = createNewGameState(['Ana', 'Ben', 'Cleo'], 'footballers', false, false, 1000, size, 'classic', potato);
  s = { ...s, players: seatBots(s.players, [true, true, true]), botSeed: 'test' };
  while (s.phase !== phase) {
    if (s.phase === 'REVEALING') s = { ...s, phase: 'BIDDING' };
    else if (s.phase === 'BIDDING') {
      const amount = botMove(s);
      s = amount === null ? passTurn(s) : placeBid(s, amount);
    } else s = nextLot(s.phase === 'AUTO_AWARD' ? grantFreePicks(s) : s);
  }
  return { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, bot: undefined } : p)) };
}

test('from the start screen to a squad: the pitch fills, a refresh keeps the match, and Back leads home', async () => {
  const { page, context, errors } = await open();
  await visit(page);
  await page.getByRole('button', { name: 'Squadle', exact: true }).click();
  await page.waitForURL('**/football');
  await page.getByRole('button', { name: /^Auction Friends/ }).click();
  await page.waitForURL('**/football/auction');
  await page.getByRole('radio', { name: 'Legends' }).click();
  await page.getByRole('radio', { name: '7 a side' }).click();
  await page.getByRole('group', { name: /squad, 2-3-1/ }).waitFor();
  await page.getByRole('button', { name: 'Play alone' }).click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.getByRole('heading', { name: 'Squads' }).waitFor();
  const report = page.getByRole('region', { name: 'Scouting report' });
  await report.getByText(/Known from/).waitFor();
  await page.getByRole('heading', { name: 'Your turn' }).waitFor();
  await page.getByRole('button', { name: /^All-in/ }).click();
  await page.getByRole('button', { name: /^(Open|Bid) \$1000$/ }).click();
  await page.getByRole('heading', { name: 'Aarav wins!' }).waitFor();
  await page.getByRole('button', { name: 'Skip' }).click();
  const pitch = page.getByRole('group', { name: "Aarav's squad" });
  await pitch.waitFor(); // it comes with the next lot's first bid
  assert.equal(await pitch.getByRole('listitem').filter({ hasNotText: 'still open' }).count(), 1, 'the first signing stands on the pitch');

  await visit(page, '/football');
  await page.getByText(/Footballers · 1 of 28/).waitFor();
  await page.getByRole('button', { name: 'Resume match' }).click();
  await page.getByRole('heading', { name: 'Squads' }).waitFor();
  await page.goBack();
  await page.getByRole('button', { name: 'Start Fresh' }).click();
  await page.waitForURL('**/football/auction');
  assert.equal(await page.getByRole('radio', { name: 'Legends' }).getAttribute('aria-checked'), 'true', 'the choices are remembered');
  await page.goBack();
  await page.waitForURL('**/football');
  await page.goBack();
  await page.getByRole('button', { name: 'Auctionle', exact: true }).click();
  await page.waitForURL('**/auction');
  assert.equal(await page.getByRole('radio', { name: 'Cities' }).getAttribute('aria-checked'), 'true', 'Auctionle still sells places');
  assert.equal(await page.getByRole('radio', { name: 'Footballers' }).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`every Squadle screen is readable and fits a phone (${theme})`, async () => {
    const { page, context, errors } = await open({ theme, width: 360, height: 740, match: played(theme === 'light' ? 5 : 11, 'REVEAL_CEREMONY') });
    const found: string[] = [];
    const check = async (screen: string) => found.push(...(await problems(page, screen)));
    await visit(page, '/football');
    await page.getByRole('button', { name: 'Resume match' }).click();
    await page.getByRole('heading', { name: 'Reveal Ceremony' }).waitFor();
    await page.getByRole('button', { name: /^Reveal / }).click();
    await page.waitForTimeout(1700);
    await check('reveal');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'View Full Standings' }).click();
    await page.getByRole('heading', { name: 'Team sheets' }).waitFor();
    await page.getByRole('button', { name: 'Kick off' }).click();
    await page.getByRole('button', { name: 'Final whistle' }).click();
    await page.getByText(/wins the cup\./).waitFor();
    await check('results');
    await page.getByRole('button', { name: 'Edit Setup' }).click();
    await page.getByRole('heading', { name: 'Squadle.' }).waitFor();
    await check('setup');
    await page.getByRole('button', { name: 'Rules' }).click();
    await page.getByRole('dialog').getByText('The Squadle Cup').waitFor();
    await check('rules');
    await page.keyboard.press('Escape');
    for (const format of ['Online Room', 'Daily']) {
      await page.getByRole('tab', { name: format }).click();
      await check(format);
    }
    await page.getByRole('button', { name: 'Play Daily' }).click();
    await page.getByText('Footballer 1 of 12').waitFor();
    await check('daily');
    await page.goBack();
    await page.getByRole('tab', { name: 'Pass & Play' }).click();
    await page.locator('#setup-form button[type=submit]').click();
    const pass = page.getByRole('button', { name: 'Pass', exact: true });
    await pass.waitFor();
    const fits = await page.locator('button[aria-keyshortcuts="1"], button[aria-keyshortcuts="P"]').evaluateAll((all) => all.every((el) => el.getBoundingClientRect().bottom <= innerHeight));
    assert.ok(fits, 'quick bids and Pass are on the first phone screen');
    await check('desk');
    assert.deepEqual(found, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('the Daily Squadle is kept in the browser, with its streak, and needs no account', async () => {
  const { page, context, errors } = await open();
  await visit(page, '/football/daily');
  await page.getByText('Footballer 1 of 12').waitFor();
  await page.getByRole('button', { name: 'Pass' }).click();
  await page.keyboard.press('Enter');
  await visit(page, '/football/daily');
  await page.getByText('Footballer 2 of 12').waitFor();
  for (let i = 0; i < 24 && !(await page.getByRole('heading', { name: 'Reveal Ceremony' }).count()); i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
  }
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'View Full Standings' }).click();
  await page.getByRole('heading', { name: /^You came/ }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Leaderboard' }).count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('huhdle_football_daily_v1')!).streak), 1);
  assert.equal(await page.evaluate(() => localStorage.getItem('meridian_daily_v1')), null, 'the Daily Auctionle is untouched');
  assert.deepEqual(errors, []);
  await context.close();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(path: string, body: unknown, token = ''): Promise<{ status: number; data: any }> {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}

test('an online room plays Squadle to the end, and no rating leaves the server early', async () => {
  const created = await call('/api/rooms/create', { playerName: 'Ann', settings: { mode: 'footballers', era: 'legends', citiesPerPlayer: 6, startingBudget: 500, commission: 'silverware' } });
  assert.equal(created.status, 200);
  const { roomCode } = created.data;
  const joined = await call('/api/rooms/join', { roomCode, playerName: 'Bob' });
  const seats = [created.data, joined.data] as { playerId: string; sessionToken: string }[];
  const act = async (seat: (typeof seats)[0], message: object): Promise<RoomSnapshot> => {
    const res = await call('/api/rooms/action', { roomCode, playerId: seat.playerId, message }, seat.sessionToken);
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return res.data.snapshot;
  };
  const [host] = seats;
  let snap = await act(host, { type: 'room:updateSettings', settings: { commission: 'heritage', era: 'stone' as never } });
  assert.deepEqual([snap.settings.citiesPerPlayer, snap.settings.commission, snap.settings.era], [7, 'classic', 'legends'], 'a squad size, and no commission for places');
  snap = await act(host, { type: 'room:updateSettings', settings: { mode: 'cities' } });
  assert.deepEqual([snap.settings.mode, snap.settings.era], ['cities', undefined], 'the host can go over to places');
  snap = await act(host, { type: 'room:updateSettings', settings: { mode: 'footballers', citiesPerPlayer: 5, era: 'modern', fieldNotes: true } });

  snap = await act(host, { type: 'room:start' });
  for (let step = 0; snap.gameState?.phase !== 'RESULTS'; step++) {
    assert.ok(step < 120, 'match did not finish');
    await new Promise((r) => setTimeout(r, 30)); // stay under the limit for one address
    const gs = snap.gameState!;
    if (gs.phase === 'REVEALING') snap = await act(host, { type: 'auction:revealComplete' });
    else if (gs.phase === 'BIDDING') {
      const lot = gs.currentCity!;
      assert.deepEqual([lot.total, lot.scores.some(Boolean), lot.era], [0, false, 'modern']);
      assert.ok(lot.position && lot.clubs!.length > 0, 'what everybody may know is there');
      snap = await act(seats.find((s) => s.playerId === gs.activePlayerId)!, gs.currentBid === 0 ? { type: 'auction:bid', amount: 10 } : { type: 'auction:pass' });
    } else if (gs.phase === 'AUTO_AWARD') {
      for (const c of gs.autoAwardQueue!.cities) if (c.name === 'Sealed') assert.deepEqual([c.position, c.clubs, c.country], [undefined, undefined, '']);
      snap = await act(host, { type: 'auction:confirmAutoAward' });
    } else if (gs.phase === 'REVEAL_CEREMONY') {
      assert.ok(gs.players.every((p) => p.cities.every((c) => c.city.total === 0)));
      const first = snap.revealSync!.nextRevealId;
      snap = await act(host, { type: 'reveal:finish' });
      assert.equal(first, revealOrder(snap.gameState!.players, 5)[0]);
    } else snap = await act(host, { type: 'auction:nextLot' });
  }
  const receipt = snap.matchReceipt!;
  assert.equal(receipt.mode, 'footballers');
  const checked = await call('/api/receipts/verify', { receipt });
  assert.equal(checked.data.valid, true, JSON.stringify(checked.data));
});

test('a TV shows the squads grow, big enough for the sofa', async () => {
  const tv = await open({ width: 1280, height: 720 });
  await visit(tv.page, '/tv');
  await tv.page.getByRole('button', { name: 'Squadle', exact: true }).click();
  await tv.page.waitForURL(/\/tv\/\w{4}$/);
  const room = tv.page.url().slice(-4);
  await tv.page.getByText('Squadle · 5 footballers each', { exact: false }).waitFor();
  const phones = [];
  for (const name of ['Ana', 'Ben']) {
    const phone = await open({ width: 390, height: 740 });
    await visit(phone.page, `/?room=${room}`);
    await phone.page.getByLabel('Your name').fill(name);
    await phone.page.getByRole('button', { name: 'Join Room' }).click();
    await tv.page.getByText(name, { exact: true }).waitFor();
    phones.push(phone);
  }
  await phones[0].page.getByRole('radio', { name: '11 a side' }).click();
  await tv.page.getByText('11 footballers each', { exact: false }).waitFor();
  await phones[0].page.getByRole('button', { name: 'Start Auction' }).click();
  await tv.page.getByRole('heading', { name: /^Lot 1/ }).waitFor();
  await tv.page.getByRole('group', { name: /squad, 4-3-3/ }).waitFor();
  const small = await tv.page.evaluate(() => ({
    hidden: Math.max(0, document.documentElement.scrollHeight - innerHeight),
    small: [...document.querySelectorAll('main *')]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && el.getClientRects().length && !el.closest('.sr-only, svg') && parseFloat(getComputedStyle(el).fontSize) < 15)
      .map((el) => el.textContent),
  }));
  assert.deepEqual(small, { hidden: 0, small: [] });
  assert.deepEqual(await problems(tv.page, 'TV'), []);
  for (const { errors, context } of [...phones, tv]) {
    assert.deepEqual(errors, []);
    await context.close();
  }
});
