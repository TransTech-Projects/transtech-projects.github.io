import { test, expect } from '@playwright/test';
import { pageUrl } from './helpers';

test.describe('desktop navigation @all', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop only');
  test('mega menu opens from its button, lists sub-pages, closes on Escape', async ({ page }) => {
    await page.goto(pageUrl('/'));
    const btn = page.locator('.nav-item[data-menu="services"] .menu-toggle');
    const panel = page.locator('#mega-services');
    await expect(panel).toBeHidden();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('link', { name: 'MES & Software' })).toBeVisible();
    await expect(panel.locator('a[href$="/services/profile3d/"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(btn).toBeFocused();
  });
  test('keyboard: Tab reaches the menu button and Enter opens it', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari does not Tab to links by default');
    await page.goto(pageUrl('/about'));
    await page.locator('.nav-item[data-menu="about"] .nav-link').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('.nav-item[data-menu="about"] .menu-toggle')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#mega-about')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('#mega-about a').first()).toBeFocused();
  });
  test('current section is marked in the navigation', async ({ page }) => {
    await page.goto(pageUrl('/services/modular'));
    await expect(page.locator('.nav-list > .nav-item > a[href$="/services/"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.section-index a[aria-current="page"]')).toHaveText('Modular Skids Design');
  });
});

test.describe('mobile navigation @mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile only');
  test('menu button opens the full-screen menu with section accordions', async ({ page }) => {
    await page.goto(pageUrl('/'));
    const btn = page.locator('[data-menu-btn]');
    await expect(page.locator('.primary')).toBeHidden();
    await btn.click();
    await expect(page.locator('#mobile-nav')).toBeVisible();
    const acc = page.locator('#mobile-nav button[aria-controls="m-products"]');
    await acc.click();
    await expect(page.locator('#m-products')).toBeVisible();
    await page.locator('#m-products a[href$="/products/columninternals/"]').click();
    await expect(page).toHaveURL(/\/products\/columninternals\/$/);
    await expect(page.locator('#mobile-nav')).toBeHidden();
  });
});

test('theme toggle switches to blueprint mode and remembers it @all', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(pageUrl('/'));
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('[data-theme-toggle]').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('[data-theme-toggle]')).toHaveAttribute('aria-pressed', 'true');
  await page.goto(pageUrl('/careers'));
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.locator('[data-theme-toggle]').click();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('showcase lightbox: open, next, previous, Escape @all', async ({ page }) => {
  await page.goto(pageUrl('/showcase/showmodeling'));
  const items = page.locator('.gallery a');
  const n = await items.count();
  expect(n).toBeGreaterThan(5);
  await items.nth(1).click();
  const dlg = page.locator('dialog.lightbox');
  await expect(dlg).toBeVisible();
  await expect(page.locator('[data-lb-count]')).toHaveText(`2 / ${n}`);
  await expect(page.locator('[data-lb-cap]')).toHaveText(await items.nth(1).locator('.cap').innerText());
  await expect.poll(() => page.locator('[data-lb-img]').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 100)).toBe(true);
  await expect(page.locator('[data-lb-img]')).toBeVisible();
  const box = await page.locator('[data-lb-img]').boundingBox();
  expect(box!.width).toBeGreaterThan(200);
  await expect(page.locator('[data-lb-img]')).toHaveAttribute('alt', await items.nth(1).locator('.cap').innerText());
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-lb-count]')).toHaveText(`3 / ${n}`);
  await page.locator('[data-lb-prev]').click();
  await page.locator('[data-lb-prev]').click();
  await expect(page.locator('[data-lb-count]')).toHaveText(`1 / ${n}`);
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
});

test('the offshore infographic opens full size @all', async ({ page }) => {
  await page.goto(pageUrl('/offshore'));
  const link = page.locator('.inline-figure a[data-lightbox]');
  await expect(link).toHaveCount(1);
  const res = await page.request.get(new URL(await link.getAttribute('href'), page.url()).href);
  expect(res.status()).toBe(200);
  await link.click();
  await expect(page.locator('dialog.lightbox')).toBeVisible();
  await expect.poll(() => page.locator('[data-lb-img]').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(1500);
  await expect(page.locator('[data-lb-img]')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('page figures open in the lightbox @all', async ({ page }) => {
  await page.goto(pageUrl('/services'));
  await page.locator('.figures a').first().click();
  await expect(page.locator('dialog.lightbox')).toBeVisible();
  await expect(page.locator('[data-lb-img]')).toBeVisible();
  await page.locator('[data-lb-close]').click();
  await expect(page.locator('dialog.lightbox')).toBeHidden();
});

test('contact form: validation message, then a pre-filled email, never the old endpoint @all', async ({ page }) => {
  const endpointCalls: string[] = [];
  await page.route('**/*azurewebsites.net/**', (r) => { endpointCalls.push(r.request().url()); return r.abort(); });
  await page.goto(pageUrl('/contact'));
  await page.getByRole('button', { name: 'Submit' }).click();
  const status = page.locator('[data-status]');
  const alertBox = page.locator('[data-alert]');
  await expect(alertBox).toHaveText(/^All fileds are required to send mail\. Missing: Name, Company Name, .*Comment\.$/);
  await expect(page.locator('#f-name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#e-name')).toBeVisible();
  await expect(page.locator('#f-name')).toHaveAttribute('aria-describedby', /e-name/);
  await expect(page.locator('#f-name')).toBeFocused();
  const values: Record<string, string> = { name: 'Test Person', companyName: 'Example Co', emailAddress: 'test@example.com', phoneNo: '555 0100',
    address: '1 Main Street', city: 'Houston', pincode: '77001', state: 'Texas', country: 'USA', comment: 'Hello' };
  for (const [k, v] of Object.entries(values)) await page.locator(`#f-${k}`).fill(v);
  await page.locator('#f-emailAddress').fill('not-an-email');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(alertBox).toHaveText('Please enter a valid email address.');
  await expect(page.locator('#e-emailAddress')).toHaveText('Please enter a valid email address.');
  await page.locator('#f-emailAddress').fill('test@example.com');
  // capture the mailto navigation instead of opening an email app
  await page.evaluate(() => {
    const loc = window.location;
    (window as any).__mailto = null;
    Object.defineProperty(window, 'location', { configurable: true, value: new Proxy(loc, { set(_t, p, v) { if (p === 'href') { (window as any).__mailto = v; return true; } return Reflect.set(loc, p, v); }, get(t, p) { const v = Reflect.get(t, p); return typeof v === 'function' ? v.bind(t) : v; } }) });
  }).catch(() => {});
  const mailto = page.waitForEvent('request', { predicate: (r) => r.url().startsWith('mailto:'), timeout: 3000 }).then((r) => r.url()).catch(() => null);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(status).toContainText('Your email app should open');
  const href = (await page.evaluate(() => (window as any).__mailto)) || (await mailto);
  if (href) {
    expect(href).toContain('mailto:info@transtechprojects.com');
    expect(decodeURIComponent(href)).toContain('Company: Example Co');
  }
  expect(endpointCalls).toEqual([]);
});

test.describe('without JavaScript @all', () => {
  test.use({ javaScriptEnabled: false });
  test('content, section links and footer links still work', async ({ page }) => {
    await page.goto(pageUrl('/products/controlpanels'));
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('article.prose')).toContainText('Control');
    await expect(page.locator('.section-index a').first()).toBeVisible();
    await page.locator('.tb-nav a', { hasText: 'Quality' }).click();
    await expect(page).toHaveURL(/\/about\/quality\/$/);
  });
});

test.describe('small phones @mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile only');
  for (const width of [320, 360, 375]) {
    test(`hero title fits inside the sheet at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(pageUrl('/'));
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
      const r = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet-inner')!.getBoundingClientRect();
        const spans = [...document.querySelectorAll('.hero-title span')].map((s) => {
          const range = document.createRange(); range.selectNodeContents(s); return range.getBoundingClientRect().right;
        });
        return { sheetRight: sheet.right, maxRight: Math.max(...spans), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(r.maxRight).toBeLessThanOrEqual(r.sheetRight);
      expect(r.overflow).toBeLessThanOrEqual(0);
    });
  }
  test('menu opened at the top of the page leaves its close button usable', async ({ page }) => {
    await page.goto(pageUrl('/'));
    const btn = page.locator('[data-menu-btn]');
    await btn.click();
    await expect(page.locator('#mobile-nav')).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    const box = (await btn.boundingBox())!;
    const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-menu-btn]'), [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit).toBe(true);
    // the panel fills the screen below the header and its last entry is reachable (Safari containing-block regression)
    const nav = (await page.locator('#mobile-nav').boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(nav.height).toBeGreaterThan(vh * 0.6);
    const last = page.locator('#mobile-nav .m-actions a').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(page.locator('#mobile-nav .m-actions a[href^="tel:"]')).toHaveCount(1);
    await btn.click();
    await expect(page.locator('#mobile-nav')).toBeHidden();
  });
});
