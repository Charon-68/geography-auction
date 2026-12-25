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

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open leaderboard and cloud ledger' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByLabel('Email').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
}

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
  await ada.getByRole('heading', { name: 'Invite your friends' }).waitFor(); // on the page itself while she is alone
  await check(ada, 'alone');
  await ada.getByRole('button', { name: 'Copy link' }).click();
  await ada.getByRole('button', { name: 'Copied' }).waitFor();
  const link = new URL(await ada.evaluate(() => navigator.clipboard.readText()));

  const { page: ben, errors: benErrors } = await openApp(browser, link.pathname + link.search, undefined, { width: 1280, theme: 'dark' });
  await ben.getByRole('button', { name: 'Sign in to join' }).click();
  await signIn(ben, await newAccount('Ben'));
  await check(ben, 'invited');
  await ben.getByRole('button', { name: 'Join the crew' }).click();
  await ben.getByRole('heading', { name: 'The Atlas Club' }).waitFor();
  assert.equal(pathOf(ben), '/crew', 'the used code leaves the address');
  await paste(ben, wordle(4));
  await ben.getByText('Saved Wordle 4/6.').waitFor();

  // Ada sees how Ben played before she has.
  await visitApp(ada, link.pathname + link.search); // a member's own link leads straight to the board
  await score(ada, 'Ben').getByText('4/6').waitFor();
  await ada.getByRole('img', { name: 'The grid Ben shared' }).waitFor();
  await ada.getByRole('button', { name: 'Stamp Ben\u2019s result' }).click();
  await check(ada, 'stamps');
  await ada.getByRole('group', { name: 'Stamps for Ben' }).getByRole('button', { name: 'Steal' }).click();
  await score(ada, 'Ben').getByRole('img', { name: 'Steal, from You' }).waitFor();
  await paste(ada, wordle(3));
  await score(ada, 'You').getByText('3/6').waitFor();
  await check(ada, 'board');
  await ada.getByRole('button', { name: 'Undo Wordle' }).click();
  await score(ada, 'You').getByText('3/6').waitFor({ state: 'detached' });
  await ada.getByRole('button', { name: 'Invite' }).click();
  await check(ada, 'invite');
  await ada.keyboard.press('Escape');
  await ada.getByRole('button', { name: 'Rules' }).click();
  await ada.getByRole('dialog', { name: 'How to play: Crew' }).waitFor();
  await check(ada, 'rules');
  await ada.keyboard.press('Escape');
  await ada.getByRole('dialog').waitFor({ state: 'detached' });

  // A score is typed on the game's own row, and something it cannot read leads to typing it too.
  const typed = ada.getByLabel('Your Wordle score', { exact: true });
  await typed.fill('9');
  await typed.press('Enter');
  await ada.getByText('That is not a Wordle score.', { exact: false }).waitFor();
  await typed.fill('');
  await typed.blur(); // P types a letter while the field has the focus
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

  // Two places, one tap: saved a moment later, and counted for the whole crew.
  const places = ada.getByRole('group', { name: 'Two places' }).getByRole('button');
  const asked = await places.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')).join());
  await places.first().click();
  await ada.getByText('1 of 30').waitFor();
  await ada.waitForFunction((old) => [...document.querySelectorAll('[aria-label="Two places"] button')].map((b) => b.getAttribute('aria-label')).join() !== old, asked);
  await Promise.all([ada.waitForResponse((r) => r.url().endsWith('/api/crew/taste') && r.ok()), places.last().click()]);
  await ada.getByText('2 of 30').waitFor();
  // A save that fails is tried again without another tap.
  await ada.route('**/api/crew/taste', (route) => route.fulfill({ status: 503, json: { ok: false, message: 'Busy.' } }), { times: 1 });
  await Promise.all([ada.waitForResponse((r) => r.url().endsWith('/api/crew/taste') && r.ok(), { timeout: 8000 }), places.first().click()]);
  await ada.getByText('3 of 30').waitFor();
  // A tap just before leaving the page is kept too.
  await places.first().click();
  await ada.getByText('4 of 30').waitFor();
  await Promise.all([ada.waitForResponse((r) => r.url().endsWith('/api/crew/taste') && r.ok(), { timeout: 5000 }), ada.goBack()]);
  await ada.goForward();
  await ada.getByText('4 of 30').waitFor();

  await ada.getByRole('button', { name: /^Place \d: Ben/ }).waitFor();
  await check(ada, 'race');
  await ada.getByRole('button', { name: /^Place \d: Ben/ }).click();
  const friend = ada.getByRole('dialog', { name: 'Ben' });
  await friend.getByRole('img', { name: 'Played on 1 of the last 14 days' }).waitFor();
  await friend.getByText('You beat Ben 0 times, Ben beat you once.').waitFor();
  await friend.getByRole('row', { name: 'Wordle 1 4 4/6' }).waitFor();
  await check(ada, 'friend');
  await ada.keyboard.press('Escape');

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

  // The season as a picture. This browser cannot share files, so it saves one.
  await ben.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await ben.getByRole('heading', { name: 'Trophies' }).scrollIntoViewIfNeeded();
  await ben.getByRole('img', { name: /^The Atlas Club\. Season 1, so far\. 1\. Ben, \d+ points\. .*Best day: Ben, / }).waitFor();
  const [picture] = await Promise.all([ben.waitForEvent('download'), ben.getByRole('button', { name: 'Share the picture' }).click()]);
  assert.equal(picture.suggestedFilename(), 'The Atlas Club season 1.png');
  await ben.getByText('Saved with your downloads.').waitFor();
  await check(ben, 'season');

  // The second to join chooses the second wildcard.
  await ada.getByText('Ben picks the wildcard').waitFor();
  await check(ben, 'wildcard');
  await ben.getByRole('button', { name: 'Choose Farflung' }).click();
  await ben.getByText('Farflung is the next wildcard.').waitFor();

  // A game night: a room for the crew, a race that both give up at once, and back to the board.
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
  await ada.getByText(/Mapple race: .+, and it counts double/).waitFor();
  await check(ada, 'after a night');
  await visitApp(ben, '/crew');

  await ada.goBack();
  await ada.getByText('2/3').waitFor();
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
  await ada.getByText('Your name and results are still in The Atlas Club.').waitFor();
  await check(ada, 'after leaving');
  await ada.getByRole('button', { name: 'Erase them' }).click();
  await ada.getByRole('button', { name: 'Yes, erase for good' }).click();
  await ada.getByText('Nothing of yours is left in The Atlas Club.').waitFor();
  assert.equal(await ada.getByText('are still in').count(), 0);
  await ben.reload();
  await ben.getByRole('heading', { name: 'Invite your friends' }).waitFor();
  assert.deepEqual(found, []);
  assert.deepEqual([...adaErrors, ...benErrors], []);
});

test('what you learn on one device is known on the next', async () => {
  const email = await newAccount('Lena');
  const phone = await openApp(browser, '/mapple/learn', undefined, { width: 390 });
  // Learned as a guest, before signing in.
  await phone.page.getByRole('button', { name: 'Practise places' }).click();
  for (let i = 0; i < 8; i++) {
    await phone.page.getByRole('button', { name: 'Show the answer' }).click();
    await phone.page.getByRole('button', { name: 'I knew it' }).click();
  }
  await phone.page.getByText('You knew all 8').waitFor();
  const saved = phone.page.waitForResponse((r) => r.url().endsWith('/api/mapple/learn') && r.ok());
  await signIn(phone.page, email);
  await saved;

  const laptop = await openApp(browser, '/mapple/learn', email, { width: 1280 });
  await laptop.page.getByText('8 / 197 known').waitFor();
  // Somebody else on that laptop starts with an empty map.
  await signOut(laptop.page);
  await laptop.page.getByText('8 / 197 known').waitFor({ state: 'detached' });
  assert.deepEqual([...phone.errors, ...laptop.errors], []);
  await Promise.all([phone.context.close(), laptop.context.close()]);
});

test('two people share one browser: each account keeps its own Daily, and a guest can play', async () => {
  const [ann, ben] = [await newAccount('Ann'), await newAccount('Ben')];
  const { page, context, errors } = await openApp(browser, '/daily', ben, { width: 390 });
  const place = (n: number) => page.getByRole('heading', { name: `Place ${n} of 12` });
  const next = page.getByRole('button', { name: /^(Next place|Reveal the scores)$/ });
  const finish = async () => {
    for (let lot = 1; lot <= 12; lot++) {
      await place(lot).waitFor();
      await page.keyboard.press('p');
      await next.waitFor();
      const isOver = (await next.innerText()).startsWith('Reveal');
      await next.click();
      if (isOver) break;
    }
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'View Full Standings' }).click();
  };
  let sent = 0;
  page.on('request', (r) => void (sent += Number(r.url().endsWith('/api/daily/submit'))));
  await finish();
  await page.getByText('Your score is in.').waitFor();

  await signOut(page);
  await place(1).waitFor(); // a guest has not played yet
  await signIn(page, ann);
  await place(1).waitFor();
  await page.keyboard.press('p');
  await next.waitFor();

  await signOut(page);
  await signIn(page, ben);
  await page.getByText('Your score is in.').waitFor();
  await visitApp(page, '/daily'); // and the same after a fresh start
  await page.getByText('Your score is in.').waitFor();
  await signOut(page);
  await finish(); // as a guest
  await page.getByText('Sign in to add this score').waitFor();
  await signIn(page, ann);
  await place(2).waitFor();
  assert.equal(sent, 1, 'the match of the guest is not sent as the one Ann is still playing');
  assert.deepEqual(errors, []);
  await context.close();
});

test('two people share one browser: each account keeps its own Mapple daily, and a guest can play', async () => {
  const [ann, ben] = [await newAccount('Ann'), await newAccount('Ben')];
  const { page, context, errors } = await openApp(browser, '/mapple', ben, { width: 390 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const isIn = page.getByText('Your score is in.');
  let sent = 0;
  page.on('request', (r) => void (sent += Number(r.url().endsWith('/api/mapple/finish') && 'authorization' in r.headers())));
  await page.getByRole('tab', { name: 'Daily' }).click();
  await button('Play the daily').click();
  await giveUp(page);
  await isIn.waitFor();

  await signOut(page);
  await button('Play the daily').waitFor(); // a guest has not played yet
  await signIn(page, ann);
  await button('Play the daily').click();
  await page.getByText('1 of 10').first().waitFor();

  await signOut(page);
  await signIn(page, ben);
  await button('See your result').click();
  await isIn.waitFor();

  await signOut(page);
  await button('Play the daily').click(); // as a guest
  await giveUp(page);
  await page.getByText('Sign in to put this score on the leaderboard.').waitFor();
  await signIn(page, ann);
  await button('Give up').waitFor(); // Ann goes on with her own
  await signOut(page);
  await button('All games').click();
  await signIn(page, ann);
  await button('Continue the daily').waitFor(); // signing in on the start page starts nothing
  assert.equal(sent, 1, 'the game of the guest is not sent as the one Ann is still playing');
  await signOut(page);
  await button('See your result').click();
  await signIn(page, await newAccount('Cleo')); // has not played: the game of the guest becomes theirs
  await isIn.waitFor();
  assert.equal(sent, 2);
  assert.deepEqual(errors, []);
  await context.close();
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
