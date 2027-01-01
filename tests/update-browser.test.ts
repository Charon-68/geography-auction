// How a browser that was here before gets a new build, while the server is slow as after a sleep. Needs a build and Chrome.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';

const ROOT = path.resolve('dist/client');
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
/** The worker and a page as they were before 2027-01-01: the worker waits for every tab to close, and the page cannot ask. */
const OLD_WORKER = `
const CACHE = 'meridian-old';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/']))));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  const kept = () => caches.match('/', { cacheName: CACHE });
  e.respondWith(Promise.race([fetch(e.request), new Promise((r) => setTimeout(r, 2500)).then(kept)]).catch(kept));
});`;
const OLD_PAGE = `<!doctype html><title>Old</title><h1>Old site</h1><script>navigator.serviceWorker.register('/sw.js')</script>`;

let browser: Browser;
before(async () => {
  const { CHROME_PATH } = process.env;
  browser = await chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' });
});
after(() => browser?.close());

type Build = 'old' | 'new' | 'newer';
async function site(build: Build) {
  const state = { build, isSlow: false };
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url!, 'http://x');
    if (state.isSlow) await new Promise((r) => setTimeout(r, pathname.startsWith('/assets/') ? 0 : 4000));
    if (pathname.startsWith('/api/')) return void res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
    const file = path.join(ROOT, pathname);
    const isFile = pathname !== '/' && fs.existsSync(file);
    let body: Buffer | string = fs.readFileSync(isFile ? file : path.join(ROOT, 'index.html'));
    if (state.build === 'old') body = pathname === '/sw.js' ? OLD_WORKER : OLD_PAGE;
    else if (state.build === 'newer') {
      if (pathname === '/sw.js') body = String(body).replace(/const VERSION = '\w+'/, "const VERSION = 'newer'");
      else if (!isFile) body = String(body).replace('<html', '<html data-build="newer"');
    }
    res.writeHead(200, { 'Content-Type': isFile ? TYPES[path.extname(file)] ?? 'application/octet-stream' : 'text/html', 'Cache-Control': 'no-cache' }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const context = await browser.newContext();
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  /** From now on there is another build, on a server that needs a while. */
  const deploy = (next: Build) => Object.assign(state, { build: next, isSlow: true });
  const close = async () => {
    await context.close();
    server.close();
    server.closeAllConnections();
  };
  return { page, context, base, deploy, close };
}
const isWaiting = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r?.waiting)));

test('somebody stuck on the old site gets the new one by themselves, and keeps it', async () => {
  for (const address of ['/', '/h/ABCDEF']) {
    const { page, base, deploy, close } = await site('old');
    deploy('new');
    await page.goto(base + address);
    assert.equal(await page.title(), 'Old', 'the kept copy opens first');
    await page.getByRole('heading', { name: address === '/' ? 'Daily games' : 'Hangout ABCDEF' }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Enter Huhdle' }).waitFor({ state: 'detached' });
    assert.notEqual(await page.title(), 'Old');
    await close();
  }
});

test('on the start screen a newer build takes over', async () => {
  const { page, base, deploy, close } = await site('new');
  let loads = 0;
  page.on('load', () => loads++);
  deploy('newer');
  await page.goto(base);
  assert.equal(await page.locator('html').getAttribute('data-build'), null, 'the kept copy opens first');
  await page.locator('html[data-build=newer]').waitFor({ state: 'attached' });
  await page.waitForTimeout(1500);
  assert.equal(loads, 2, 'with one reload, not one after another');
  await close();
});

test('a newer build never interrupts a game, and comes once the player is back at the start', async () => {
  const { page, base, deploy, close } = await site('new');
  deploy('newer');
  await page.goto(base);
  await page.getByRole('button', { name: 'Mapple', exact: true }).click();
  await isWaiting(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('html').getAttribute('data-build'), null);
  assert.equal(new URL(page.url()).pathname, '/mapple');
  await page.goBack();
  await page.locator('html[data-build=newer]').waitFor({ state: 'attached' });
  await close();
});

test('with a second tab open, a newer build waits', async () => {
  const { page, context, base, deploy, close } = await site('new');
  const other = await context.newPage();
  await other.goto(`${base}/mapple`);
  deploy('newer');
  await page.goto(base);
  await isWaiting(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('html').getAttribute('data-build'), null);
  await close();
});

test('somebody who started a game on the old site is left alone', async () => {
  const { page, base, deploy, close } = await site('old');
  deploy('new');
  await page.goto(base);
  await page.evaluate(() => history.pushState(null, '', '/mapple/play'));
  await isWaiting(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.title(), 'Old');
  await close();
});
