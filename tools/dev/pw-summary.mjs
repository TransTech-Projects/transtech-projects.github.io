import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync('reports/playwright.json', 'utf8'));
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const max = +(process.argv[2] || 14);
function walk(suite, trail = []) {
  for (const s of suite.suites || []) walk(s, [...trail, s.title]);
  for (const sp of suite.specs || []) for (const t of sp.tests) for (const res of t.results) {
    if (res.status === 'passed' || res.status === 'skipped') continue;
    const msg = strip(res.error?.message || '').split('\n').filter((l) => /^\s*[+-] |Error|Expected|Received|expect/.test(l) && !/^\s*- Array|^\s*\+ Array|^\s*[+-] \]/.test(l)).slice(0, max).join('\n');
    console.log(`\n### [${t.projectName}] ${sp.title}\n${msg}`);
  }
}
for (const s of r.suites) walk(s);
