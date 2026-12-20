// axe-core on every route (light), plus dark theme and a phone viewport on representative pages.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ROUTES, pageUrl, scrollThrough } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SAMPLE = ['/', '/services', '/services/autoprofile', '/about/softwaretools', '/showcase', '/careers', '/contact', '/testimonial', '/offshore'];

async function audit(page: import('@playwright/test').Page, route: string) {
  await page.goto(pageUrl(route));
  await scrollThrough(page);
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${route}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('axe: all routes, light theme', async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ colorScheme: 'light' });
  const all: string[] = [];
  for (const r of ROUTES) all.push(...(await audit(page, r)));
  expect(all).toEqual([]);
});

test('axe: representative routes, dark theme', async ({ page }) => {
  test.setTimeout(200_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  const all: string[] = [];
  for (const r of SAMPLE) all.push(...(await audit(page, r)));
  expect(all).toEqual([]);
});

test('axe: representative routes, phone @mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile project only');
  test.setTimeout(200_000);
  const all: string[] = [];
  for (const r of SAMPLE) all.push(...(await audit(page, r)));
  expect(all).toEqual([]);
});
