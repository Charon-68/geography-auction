import fs from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from 'playwright-core';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** What WCAG 2.1 AA finds wrong with the page as it is now. */
export async function violations(page: Page): Promise<string[]> {
  await page.waitForTimeout(600); // fades change contrast while they run
  await page.evaluate(async () => {
    // On a busy computer they take longer than that. What repeats for ever is not waited for.
    const fades = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
    await Promise.race([Promise.allSettled(fades.map((a) => a.finished)), new Promise((done) => setTimeout(done, 3000))]);
  });
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const { violations } = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return violations.flatMap((v: { id: string; nodes: { html: string; any: { message: string }[] }[] }) =>
      v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)} ${n.any[0]?.message ?? ''}`)
    );
  });
}

/** The same, plus a page that is wider than its window. */
export async function problems(page: Page, screen: string): Promise<string[]> {
  const found = await violations(page);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) found.push('scrolls sideways');
  return found.map((problem) => `${screen}: ${problem}`);
}
