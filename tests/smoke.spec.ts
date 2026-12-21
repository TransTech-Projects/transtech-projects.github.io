// Every route in every browser project: loads, has one <h1>, no console errors or failed requests, no sideways scroll.
import { test, expect } from '@playwright/test';
import { ROUTES, pageUrl, scrollThrough } from './helpers';

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme} @all`, () => {
    test.use({ colorScheme: theme });
    test(`all routes render cleanly (${theme}) @all`, async ({ page }) => {
      test.setTimeout(300_000);
      const problems: string[] = [];
      // Headless Firefox reports skipped view transitions in background tabs as console errors; not a site error.
      page.on('console', (m) => { if (m.type() === 'error' && !/Skipped ViewTransition due to document being hidden/.test(m.text())) problems.push(`console error on ${page.url()}: ${m.text()}`); });
      page.on('pageerror', (e) => problems.push(`page error on ${page.url()}: ${e.message}`));
      page.on('requestfailed', (r) => { if (!r.url().startsWith('mailto:') && !/ERR_ABORTED|NS_BINDING_ABORTED/.test(r.failure()?.errorText ?? '')) problems.push(`request failed ${r.url()} (${r.failure()?.errorText})`); });
      page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('TTPLISOCERT')) problems.push(`HTTP ${r.status()} ${r.url()}`); });
      for (const route of ROUTES) {
        const res = await page.goto(pageUrl(route));
        expect(res?.status(), route).toBe(200);
        await expect(page.locator('h1'), route).toHaveCount(1);
        expect(await page.evaluate(() => document.documentElement.dataset.theme), route).toBe(theme);
        await scrollThrough(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 1) problems.push(`${route}: horizontal overflow ${overflow}px`);
        const title = await page.title();
        if (!/Trans Tech Projects/.test(title)) problems.push(`${route}: title "${title}"`);
      }
      expect(problems).toEqual([]);
    });
  });
}

test('unknown address shows the 404 page @all', async ({ page }) => {
  const res = await page.goto(pageUrl('/no-such-page'));
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Page not found');
});

test('preview is marked noindex and links to the official site @all', async ({ page }) => {
  await page.goto(pageUrl('/'));
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('.preview-bar a')).toHaveAttribute('href', 'https://www.transtechprojects.com/');
});

test('every route fits a 320px screen without sideways scrolling (light and dark)', async ({ page }) => {
  test.setTimeout(240_000);
  const bad: string[] = [];
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 320, height: 640 });
    for (const route of ROUTES) {
      await page.goto(pageUrl(route));
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
      const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (o > 0) bad.push(`${theme} ${route}: +${o}px`);
    }
  }
  expect(bad).toEqual([]);
});
