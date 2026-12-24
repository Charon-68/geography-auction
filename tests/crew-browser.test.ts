// Crew in a real browser with two real accounts, against the emulators. Run with `npm test`.
import assert from 'node:assert/strict';
import type { ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { problems } from './a11y';
import { newAccount, openApp, signIn, startSignedInApp, visitApp } from './signedInApp';
import { localDay } from '../src/utils/crewSave';

let server: ChildProcess;
let browser: Browser;

before(async () => {
  const { CHROME_PATH } = process.env;
  [server, browser] = await Promise.all([startSignedInApp(), chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' })]);
});

after(async () => {
  await browser?.close();
  server?.kill('SIGTERM');
});

const wordle = (guesses: number) =>
  `Wordle ${Math.round((Date.parse(localDay()) - Date.parse('2021-06-19')) / 86_400_000).toLocaleString('en-US')} ${guesses}/6\n\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩`;

const mapTap = (score: number) => `www.maptap.gg ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}\n98🔥 87🎉 90🏆 60😁 88🎓\nFinal score: ${score}`;
const pathOf = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const score = (page: Page, text: string) => page.locator('li').filter({ hasText: text });

async function giveUp(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Give up' }).click();
  await page.getByRole('button', { name: 'End now?' }).click();
}

async function paste(page: Page, text: string): Promise<void> {
  await page.bringToFront(); // only the page in front may read the clipboard
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.keyboard.press('p');
}

test('a crew from the first invitation to leaving it', async () => {
  const found: string[] = [];
  const check = async (page: Page, screen: string) => found.push(...(await problems(page, screen)));

  const { page: ada, errors: adaErrors, context: adaContext } = await openApp(browser, '/');
  await ada.getByRole('button', { name: /^Crew/ }).click();
  await ada.getByRole('button', { name: 'Sign in to start' }).click();
  const adaEmail = await newAccount('Ada');
  await ada.getByLabel('Email').fill(adaEmail);
  await ada.getByLabel('Password').fill('not the password');
  await ada.keyboard.press('Enter');
  const refusal = ada.getByRole('alert');
  await refusal.waitFor();
  await ada.waitForTimeout(400);
  assert.ok(await refusal.evaluate((el) => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight), 'a wrong password is said next to the button');
  await check(ada, 'wrong password');
  await signIn(ada, adaEmail);
  await ada.getByLabel('Name of the crew').fill('The Atlas Club');
  await check(ada, 'start a crew');
  await ada.getByRole('button', { name: 'Start', exact: true }).click();
  await ada.getByRole('heading', { name: 'The Atlas Club' }).waitFor();
  await ada.getByRole('button', { name: 'Invite' }).click();
  await check(ada, 'invite');
  await ada.getByRole('button', { name: 'Copy link' }).click();
  await ada.getByRole('button', { name: 'Copied' }).waitFor();
  const link = new URL(await ada.evaluate(() => navigator.clipboard.readText()));
  await ada.keyboard.press('Escape');

  const { page: ben, errors: benErrors } = await openApp(browser, link.pathname + link.search, undefined, { width: 1280, theme: 'dark' });
  await ben.getByRole('button', { name: 'Sign in to join' }).click();
  await signIn(ben, await newAccount('Ben'));
  await check(ben, 'invited');
  await ben.getByRole('button', { name: 'Join the crew' }).click();
  await ben.getByRole('heading', { name: 'The Atlas Club' }).waitFor();
  assert.equal(pathOf(ben), '/crew', 'the used code leaves the address');
  await paste(ben, wordle(4));
  await ben.getByText('Saved Wordle 4/6.').waitFor();

  // Ada sees that Ben has played, but not how, until she has posted her own.
  await visitApp(ada, link.pathname + link.search); // a member's own link leads straight to the board
  await ada.getByText('Post yours to break the seal').waitFor();
  assert.equal(await ada.getByText('4/6').count(), 0);
  await check(ada, 'sealed');
  await paste(ada, wordle(3));
  await score(ada, 'Ben').getByText('4/6').waitFor();
  await score(ada, 'You').getByText('3/6').click();
  await ada.getByRole('img', { name: 'The grid you shared' }).waitFor();
  await check(ada, 'scores');
  await ada.getByRole('button', { name: 'Undo Wordle' }).click();
  await ada.getByText('Post yours to break the seal').waitFor();

  // Something it cannot read leads to typing it.
  await paste(ada, 'Zorple 12: brilliant');
  await ada.getByRole('dialog', { name: /can.t read this one/ }).waitFor();
  await check(ada, 'typing');
  const field = ada.getByLabel('Guesses, 1 to 6, or X');
  assert.ok(await field.evaluate((el) => el === document.activeElement), 'ready to type');
  await field.fill('9');
  await field.press('Enter');
  await ada.getByText('That is not a Wordle score.').waitFor();
  await field.fill('x');
  await field.press('Enter');
  await score(ada, 'You').getByText('X/6').waitFor();

  // A result pasted without a connection is sent when it is back.
  await adaContext.setOffline(true);
  await paste(ada, mapTap(812));
  await ada.getByText(/^No connection/).waitFor();
  await adaContext.setOffline(false);
  await ada.getByText('Saved MapTap 812.').waitFor();

  await ada.getByRole('tab', { name: 'Table' }).click();
  await ada.getByRole('row', { name: /Ben/ }).waitFor();
  await check(ada, 'week');
  await ada.getByRole('tab', { name: 'Season' }).click();
  await check(ada, 'season');
  await ada.getByRole('tab', { name: 'Records' }).click();
  await ada.getByText('The first titles are given out when this week closes.').waitFor();
  await check(ada, 'records');
  await ada.getByRole('button', { name: 'Ben' }).click();
  const friend = ada.getByRole('dialog', { name: 'Ben' });
  await friend.getByRole('img', { name: 'Played on 1 of the last 14 days' }).waitFor();
  await friend.getByText('You beat Ben 0 times, Ben beat you once.').waitFor();
  await friend.getByRole('row', { name: 'Wordle 1 4 4/6' }).waitFor();
  await check(ada, 'friend');
  await ada.keyboard.press('Escape');
  await ben.getByRole('tab', { name: 'Yesterday' }).click();
  await check(ben, 'yesterday');

  // From another app's Share menu: asked first, then saved, and gone from the address.
  await visitApp(ben, `/crew?title=MapTap&text=${encodeURIComponent(mapTap(900))}`);
  await ben.getByRole('dialog', { name: 'Save this result?' }).waitFor();
  assert.equal(pathOf(ben), '/crew');
  assert.equal(await ben.getByText('Saved').count(), 0);
  await check(ben, 'shared');
  await ben.keyboard.press('Enter');
  await ben.getByText('Saved MapTap 900.').waitFor();
  await visitApp(ben, `/crew?text=${encodeURIComponent('look at my cat')}`);
  await ben.getByRole('dialog', { name: /can.t read this one/ }).waitFor();
  await ben.keyboard.press('Escape');

  // The second to join chooses the second wildcard.
  await ada.getByRole('tab', { name: 'Today' }).click();
  await ada.getByText('Ben can change the wildcard.', { exact: false }).waitFor();
  await ben.getByRole('button', { name: 'Choose the wildcard' }).click();
  await check(ben, 'wildcard');
  await ben.getByRole('button', { name: 'Choose Farflung' }).click();
  await ben.getByText('Farflung is the next wildcard.').waitFor();

  // A game night: a room for the crew, a race that both give up at once, and back to the board.
  await ada.getByRole('button', { name: 'Start one' }).click();
  await check(ada, 'choose a night');
  await ada.getByRole('button', { name: 'Open a room for Mapple race' }).click();
  await ada.getByText('Game night of The Atlas Club', { exact: false }).waitFor();
  await check(ada, 'night lobby');
  await visitApp(ben, pathOf(ada));
  await ben.getByRole('button', { name: /^Join/ }).last().click();
  await ben.getByText('Game night of The Atlas Club', { exact: false }).waitFor();
  await ada.getByRole('button', { name: 'Start Race' }).click();
  for (const page of [ada, ben]) await giveUp(page);
  for (const page of [ada, ben]) await page.getByText('Waiting for host…').or(page.getByRole('button', { name: 'Race again' })).waitFor();
  for (const page of [ada, ben]) {
    await page.goBack();
    await page.getByRole('dialog').getByRole('button', { name: 'Leave Room' }).click();
  }
  await ada.getByRole('heading', { name: 'The Atlas Club' }).waitFor();
  assert.equal(pathOf(ada), '/crew');
  await ada.getByRole('tab', { name: 'Table' }).click();
  await ada.getByText(/Mapple race: .+, and it counts double/).waitFor();
  await check(ada, 'week with a night');
  await visitApp(ben, '/crew');

  await ada.goBack();
  await ada.getByText('2 of 3 played today.').waitFor();
  assert.equal(pathOf(ada), '/');
  await ada.goForward();
  await ada.getByRole('heading', { name: 'The Atlas Club' }).waitFor();

  await ada.getByRole('button', { name: 'Crew settings' }).click();
  await ada.getByLabel('Word game').selectOption({ label: 'Strands' });
  await ada.getByText('Games changed for next week.').waitFor();
  assert.equal(await ada.getByLabel('Word game').inputValue(), 'strands');
  await check(ada, 'settings');
  await ada.getByRole('button', { name: 'Leave this crew' }).click();
  await ada.getByRole('button', { name: 'Leave', exact: true }).click();
  await ada.getByRole('heading', { name: 'Start your crew' }).waitFor();
  await ben.reload();
  await ben.getByText('You are the only one here so far.', { exact: false }).waitFor();
  assert.deepEqual(found, []);
  assert.deepEqual([...adaErrors, ...benErrors], []);
});

test('Android is offered the Share menu once', async () => {
  const { page, errors } = await openApp(browser, '/crew', await newAccount('Cleo'), { userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile' });
  await page.getByLabel('Name of the crew').fill('Solo');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('heading', { name: 'Solo' }).waitFor();
  const hint = page.getByRole('heading', { name: 'Share straight from a game' });
  assert.equal(await hint.count(), 0, 'nothing is promised before the browser can install');
  const offer = () => page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
  await offer();
  await hint.waitFor();
  assert.deepEqual(await problems(page, 'install'), []);
  await page.getByRole('button', { name: 'No thanks' }).click();
  await hint.waitFor({ state: 'detached' });
  await page.reload();
  await page.getByRole('heading', { name: 'Solo' }).waitFor();
  await offer();
  assert.equal(await hint.count(), 0);
  assert.deepEqual(errors, []);
});
