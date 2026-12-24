// The app with accounts switched on: the client is built for the demo project, and its calls to Google's sign-in service
// are answered by the local Auth emulator. The normal build, which the other browser tests use, has no accounts.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { PROJECT_ID } from './emulator';

const PORT = 3989;
export const APP = `http://127.0.0.1:${PORT}`;
const HOME = path.resolve('dist/signed-in');
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;
const PASSWORD = crypto.randomUUID();

export async function startSignedInApp(): Promise<ChildProcess> {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', path.join(HOME, 'client'), '--emptyOutDir', '--logLevel', 'error'], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production', VITE_FIREBASE_API_KEY: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'demo.localhost', VITE_FIREBASE_PROJECT_ID: PROJECT_ID, VITE_FIREBASE_APP_ID: 'demo' },
  });
  fs.copyFileSync('dist/server.mjs', path.join(HOME, 'server.mjs'));
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const server = spawn(process.execPath, [path.join(HOME, 'server.mjs')], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      RECEIPT_SECRET: 'x'.repeat(32),
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: PROJECT_ID, client_email: `test@${PROJECT_ID}.iam.gserviceaccount.com`, private_key: privateKey }),
    },
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${APP}/api/health`).then((r) => r.ok, () => false)) return server;
    await new Promise((r) => setTimeout(r, 100));
  }
  server.kill('SIGTERM');
  throw new Error('server did not start');
}

const post = async (url: string, body: object, headers = {}) =>
  (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();

/** A new account with a confirmed email. */
export async function newAccount(displayName: string): Promise<string> {
  const email = `${crypto.randomUUID()}@example.com`;
  const { localId } = (await post('accounts:signUp?key=demo', { email, password: PASSWORD, displayName, returnSecureToken: true })) as { localId: string };
  await post(`projects/${PROJECT_ID}/accounts:update`, { localId, emailVerified: true }, { Authorization: 'Bearer owner' });
  return email;
}

interface Options {
  width?: number;
  theme?: 'light' | 'dark';
  userAgent?: string;
}

/** A browser of its own on that page, signed in unless `email` is missing. */
export async function openApp(browser: Browser, at: string, email?: string, { width = 390, theme = 'light', userAgent }: Options = {}): Promise<{ page: Page; context: BrowserContext; errors: string[] }> {
  const context = await browser.newContext({ viewport: { width, height: 844 }, userAgent, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route(/^https:/, (route) => route.abort()); // tests stay on this machine
  await context.route(/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//, async (route) =>
    route.fulfill({ response: await route.fetch({ url: route.request().url().replace('https:/', AUTH) }) })
  );
  await context.addInitScript((t) => localStorage.setItem('meridian_theme', t), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await visitApp(page, at);
  if (email) await signIn(page, email);
  return { page, context, errors };
}

export async function visitApp(page: Page, at: string): Promise<void> {
  await page.goto(APP + at);
  await page.getByRole('button', { name: 'Enter Meridian' }).waitFor({ state: 'detached' });
}

export async function signIn(page: Page, email: string): Promise<void> {
  if (!(await page.getByRole('dialog').count())) await page.getByRole('button', { name: 'Open leaderboard and cloud ledger' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password').fill(PASSWORD);
  await dialog.locator('form button[type=submit]').click();
  await dialog.getByLabel('Password').waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
}
