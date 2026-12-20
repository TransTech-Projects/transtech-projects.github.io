// Lighthouse (mobile emulation, simulated throttling) on representative pages; median of 3 runs each.
// Usage: node tools/lighthouse.mjs [baseUrl]   (default: local Pages-like server on :4321)
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import fs from 'node:fs';

const BASE = (process.argv[2] || 'http://localhost:4321/transtech-website').replace(/\/$/, '');
const PAGES = ['/', '/offshore/', '/showcase/', '/careers/', '/contact/', '/services/autoprofile/', '/services/'];
const MIN = { performance: 0.9, accessibility: 0.95, 'best-practices': 0.95 };
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = await chromeLauncher.launch({ chromePath, chromeFlags: ['--headless=new', '--no-sandbox'] });
const rows = [];
const fails = [];
try {
  for (const p of PAGES) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const r = await lighthouse(BASE + p, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] });
      runs.push(r.lhr);
    }
    const med = (k) => runs.map((l) => l.categories[k].score).sort((a, b) => a - b)[1];
    const mid = runs.sort((a, b) => a.categories.performance.score - b.categories.performance.score)[1];
    const row = { page: p, performance: med('performance'), accessibility: med('accessibility'), 'best-practices': med('best-practices'), seo: med('seo'),
      LCP: mid.audits['largest-contentful-paint'].displayValue, CLS: mid.audits['cumulative-layout-shift'].displayValue, TBT: mid.audits['total-blocking-time'].displayValue };
    rows.push(row);
    for (const [k, v] of Object.entries(MIN)) if (row[k] < v) {
      const failing = Object.values(mid.audits).filter((a) => a.score !== null && a.score < 0.9 && mid.categories[k].auditRefs.some((r) => r.id === a.id && r.weight > 0)).map((a) => a.id);
      fails.push(`${p}: ${k} ${Math.round(row[k] * 100)} < ${v * 100} (${failing.join(', ')})`);
    }
  }
} finally { await chrome.kill(); }
console.table(rows.map((r) => ({ ...r, performance: Math.round(r.performance * 100), accessibility: Math.round(r.accessibility * 100), 'best-practices': Math.round(r['best-practices'] * 100), seo: Math.round(r.seo * 100) })));
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/lighthouse.json', JSON.stringify(rows, null, 1));
console.log('SEO is lower on the preview by design: it carries noindex so search engines skip it.');
if (fails.length) { console.error('FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('PASS');
