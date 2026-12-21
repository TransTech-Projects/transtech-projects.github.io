// Fidelity: every word, link and image of each original page is on the matching new page.
// Runs on the desktop Chrome project only (DOM content does not depend on the browser).
import { test, expect } from '@playwright/test';
import { ROUTES, expected, pageUrl, L, N, count, normOld, normNew, scrollThrough } from './helpers';

const BANNER_ICON_ROUTE = '/'; // the six banner shortcut icons are shown in the home hero (and mega menu)
const ALLOWED_NEW = [
  /^Designpreviewofthe/, /^Visittheofficialsite/, /^Skiptocontent$/, /^\d+\/\d+$/, /^Menu$/, /^Allfieldsarerequired\.$/, /^Required$/,
];
// Deliberate design decision (reported to the client): the original's six navy dark-mode service-icon tiles are not
// shown, because they disappear on the blueprint background; the orange icons are used in both themes.
const DARK_ICON_VARIANTS = new Set(['98c46a0b8f5b', 'e69a9cc9231c', 'e0b5b724e9a3', '28f8afe67dc6', 'b33e807969f9', '0c59a81fe98f']);

for (const route of ROUTES) {
  test(`parity ${route}`, async ({ page }) => {
    const exp = expected.routes[route];
    await page.goto(pageUrl(route));
    const d = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const vis = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
      const links = (root: ParentNode) => [...root.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute('href')!, target: a.getAttribute('target') || '', rel: a.getAttribute('rel') || '' }));
      const media = (root: ParentNode) => [...root.querySelectorAll('[data-media]')].map((i) => i.getAttribute('data-media')!);
      // visible text blocks for the reverse check
      const BLOCK = 'p,li,h1,h2,h3,h4,td,th,dt,dd,figcaption,blockquote,label,button,a,span.cap,address,.lb-cap,.lb-count';
      const blocks: { text: string; parts: string[] }[] = [];
      for (const el of document.body.querySelectorAll(BLOCK)) {
        if (!vis(el) || el.closest('.visually-hidden') || el.matches('.visually-hidden')) continue;
        if (el.querySelector(BLOCK)) continue; // only innermost blocks
        const c = el.cloneNode(true) as HTMLElement;
        c.querySelectorAll('.visually-hidden').forEach((x) => x.remove()); // screen-reader-only labels are checked by axe, not here
        const t = c.textContent!.trim();
        const parts = [...c.childNodes].map((n) => n.textContent!.trim()).filter(Boolean);
        if (t) blocks.push({ text: t, parts });
      }
      return {
        main: main.textContent!, body: document.body.textContent!,
        mainLinks: links(main), allLinks: links(document),
        mainMedia: media(main), allMedia: media(document),
        labels: [...document.querySelectorAll('label')].map((l) => l.textContent!.trim()),
        blocks,
      };
    });

    // 1. content text: every unit, as many times as on the original page, inside <main>
    const mainL = L(d.main);
    const want = new Map<string, number>();
    for (const u of exp.content) want.set(u, (want.get(u) || 0) + 1);
    const missing: string[] = [];
    for (const [u, n] of want) {
      const found = count(mainL, L(u));
      if (found < n) missing.push(`"${N(u).slice(0, 90)}" x${n}, found ${found}`);
    }
    expect(missing, 'original content text missing from <main>').toEqual([]);

    // 2. chrome text (navigation, sidebar, footer) somewhere on the page; banner title case-insensitively
    const bodyL = L(d.body).replace(/(Copyright)\d{4}/g, '$1YEAR');
    const chromeMissing: string[] = [];
    for (const u of [...exp.chrome.nav, ...exp.chrome.sidebar, ...exp.chrome.footer]) {
      const lu = L(u).replace(/(Copyright)\d{4}/g, '$1YEAR');
      if (!bodyL.includes(lu)) chromeMissing.push(u);
    }
    if (exp.banner && !bodyL.toLowerCase().includes(L(exp.banner).toLowerCase())) chromeMissing.push('banner: ' + exp.banner);
    for (const u of exp.chrome.banner) if (!bodyL.toLowerCase().includes(L(u).toLowerCase())) chromeMissing.push('banner: ' + u);
    expect(chromeMissing, 'navigation/sidebar/footer text missing').toEqual([]);

    // 3. form placeholders are kept as visible labels
    for (const ph of exp.placeholders) expect(d.labels, `label for "${ph}"`).toContain(ph);

    // 4. links: content links inside <main> (same target), chrome links anywhere on the page
    const mainSet = new Map(d.mainLinks.map((l) => [normNew(l.href), l]));
    const allSet = new Set(d.allLinks.map((l) => normNew(l.href)));
    const linkProblems: string[] = [];
    for (const l of exp.links) {
      const key = normOld(l.href);
      if (l.region === 'content') {
        const m = mainSet.get(key);
        if (!m) linkProblems.push(`content link ${l.href} ("${l.text}") not in <main>`);
        else if (l.target === '_blank' && m.target !== '_blank') linkProblems.push(`${l.href} lost target=_blank`);
        else if (m.target === '_blank' && !/noopener/.test(m.rel)) linkProblems.push(`${l.href} target=_blank without rel=noopener`);
      } else if (!allSet.has(key)) linkProblems.push(`${l.region} link ${l.href} ("${l.text}") missing`);
    }
    for (const l of d.allLinks) if (normNew(l.href).startsWith('ESCAPES_BASE')) linkProblems.push('link outside base: ' + l.href);
    expect(linkProblems, 'link parity').toEqual([]);

    // 5. images: content images inside <main>; sidebar/nav images anywhere; banner icons on the home page
    const imgProblems: string[] = [];
    const mainMedia = new Set(d.mainMedia), allMedia = new Set(d.allMedia);
    for (const theme of ['light', 'dark'] as const) {
      for (const i of exp.images[theme]) {
        if (i.region === 'content' && theme === 'light' && !mainMedia.has(i.id)) imgProblems.push(`content image ${expected.images[i.id].file} not in <main>`);
        if ((i.region === 'nav' || i.region === 'sidebar') && !allMedia.has(i.id)) imgProblems.push(`${theme} ${i.region} image ${expected.images[i.id].file} missing`);
        if (i.region === 'banner' && route === BANNER_ICON_ROUTE && !DARK_ICON_VARIANTS.has(i.id) && !allMedia.has(i.id)) imgProblems.push(`${theme} banner image ${expected.images[i.id].file} missing`);
      }
    }
    expect(imgProblems, 'image parity').toEqual([]);

    // 6. reverse check: visible text must come from the original site (or a short reviewed allowlist)
    const corpusL = expected.corpus.map(L).join('|').replace(/(Copyright)\d{4}/g, '$1');
    const known = (t: string) => {
      const lt = L(t).replace(/(Copyright)\d{4}/g, '$1');
      return !lt || /^[–\-|:,.]+$/.test(lt) || corpusL.includes(lt) || ALLOWED_NEW.some((re) => re.test(lt));
    };
    // a block may join two original strings (e.g. a title and its parent page); then each part must be original
    const extra = [...new Set(d.blocks.map((b) => JSON.stringify(b)))].map((b) => JSON.parse(b) as { text: string; parts: string[] })
      .filter((b) => !known(b.text) && !b.parts.every(known)).map((b) => b.text);
    expect(extra, 'visible text that is not on the original site').toEqual([]);
  });
}

test('every image on every page loads and keeps its proportions', async ({ page }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  for (const route of ROUTES) {
    await page.goto(pageUrl(route));
    await scrollThrough(page);
    await page.waitForLoadState('networkidle');
    const imgs = await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('img[data-media]')]
      .filter((i) => i.checkVisibility())
      .map((i) => ({ id: i.dataset.media!, ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, h: i.naturalHeight, trimmed: /trimmed|logo|emblem/i.test(i.className + i.src) })));
    for (const i of imgs) {
      if (!i.ok) { problems.push(`${route}: ${expected.images[i.id]?.file} did not load`); continue; }
      const o = expected.images[i.id];
      if (!o) { problems.push(`${route}: unknown image id ${i.id}`); continue; }
      if (i.trimmed) continue; // transparent padding removed on purpose (logo, emblem)
      const expectedH = (i.w * o.height) / o.width; // allow one pixel of rounding in small renditions
      if (Math.abs(i.h - expectedH) > 1.5 && Math.abs(i.h / expectedH - 1) > 0.005) problems.push(`${route}: ${o.file} rendered ${i.w}x${i.h}, expected height ${expectedH.toFixed(1)}`);
    }
  }
  expect(problems).toEqual([]);
});
