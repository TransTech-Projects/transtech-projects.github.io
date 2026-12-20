// Full-page screenshots of the local build. Usage: node tools/dev/shoot.mjs <outdir> <width> <theme> <route...>
import { chromium } from '@playwright/test';
const [,, out, width, theme, ...routes] = process.argv;
const base = process.env.BASE_URL || 'http://localhost:4321/transtech-website';
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: +width, height: 900 }, colorScheme: theme, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const page = await ctx.newPage();
for (const r of routes) {
  await page.goto(base + (r === '/' ? '/' : r + '/'), { waitUntil: 'networkidle' });
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
  await page.waitForTimeout(300);
  const name = (r === '/' ? 'home' : r.slice(1).replace(/\//g, '--')) + `-${width}-${theme}.png`;
  await page.screenshot({ path: `${out}/${name}`, fullPage: true });
  console.log(name);
}
await browser.close();
