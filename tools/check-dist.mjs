// Static checks on the built site and the repository.
//  - every internal href/src/srcset carries the deployment base and resolves to a file with exact case
//  - all 37 original routes exist, plus 404.html
//  - no secrets (contact-form function keys) in the working tree, dist/, or git history
// Usage: BASE_PATH=/transtech-website node tools/check-dist.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as cheerio from 'cheerio';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = (process.env.BASE_PATH ?? '/transtech-website').replace(/\/$/, '');
const ROUTES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/routes.json')));
// Links that are broken on the live site too; kept unchanged on purpose and reported, not failed.
const KNOWN_MISSING = new Set(['/TTPLISOCERTUPTO17-JUL-2020.pdf']);
const fails = [];
const warns = [];

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
function existsExact(rel) {
  let cur = DIST;
  for (const part of rel.split('/').filter(Boolean)) {
    let entries;
    try { entries = fs.readdirSync(cur); } catch { return false; }
    if (!entries.includes(part)) return false;
    cur = path.join(cur, part);
  }
  return fs.existsSync(cur) && (fs.statSync(cur).isFile() || fs.existsSync(path.join(cur, 'index.html')));
}

// 1. routes
for (const r of ROUTES) {
  const f = r === '/' ? 'index.html' : r.slice(1) + '/index.html';
  if (!existsExact(f)) fails.push('missing route ' + r);
}
if (!fs.existsSync(path.join(DIST, '404.html'))) fails.push('missing 404.html');

// 2. links and assets
const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
let checked = 0;
for (const file of htmlFiles) {
  const rel = path.relative(DIST, file);
  const $ = cheerio.load(fs.readFileSync(file, 'utf8'));
  const urls = [];
  $('[href]').each((_, e) => urls.push(['href', $(e).attr('href')]));
  $('[src]').each((_, e) => urls.push(['src', $(e).attr('src')]));
  $('[srcset]').each((_, e) => $(e).attr('srcset').split(',').forEach((c) => urls.push(['srcset', c.trim().split(/\s+/)[0]])));
  for (const [attr, u] of urls) {
    if (!u || /^(https?:|mailto:|tel:|#|data:)/.test(u)) continue;
    if (!u.startsWith('/')) { fails.push(`${rel}: relative ${attr} "${u}"`); continue; }
    if (BASE && !(u === BASE + '/' || u.startsWith(BASE + '/'))) { fails.push(`${rel}: ${attr} without base "${u}"`); continue; }
    const p = decodeURIComponent(u.slice(BASE.length).split(/[?#]/)[0]);
    checked++;
    if (KNOWN_MISSING.has(p)) { warns.push(`${rel}: ${p} (missing on the live site as well)`); continue; }
    if (!existsExact(p === '/' ? 'index.html' : p.replace(/^\//, ''))) fails.push(`${rel}: ${attr} target not found (exact case) "${u}"`);
  }
  if ($('[data-media]').length === 0 && rel !== '404.html') warns.push(`${rel}: no tracked images`);
}

// 3. secrets
const SECRET = [
  /azurewebsites\.net\/api\/[A-Za-z0-9_]+\?code=[A-Za-z0-9_\-%=+\/]{20,}/,
  /\bcode\s*[:=]\s*["']?[A-Za-z0-9_\-+\/]{40,}={0,2}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
];
const inRepo = fs.existsSync(path.join(ROOT, '.git'));
const git = (args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 30 }).toString();
// In a git checkout the scan must be able to list files and read history; failing silently would hide secrets.
const tracked = inRepo ? git(['ls-files', '-co', '--exclude-standard']).split('\n').filter(Boolean) : [];
for (const f of [...tracked.map((t) => path.join(ROOT, t)), ...walk(DIST)]) {
  if (/\.(tar|zip)$/i.test(f)) { fails.push('archive in repo/dist: ' + path.relative(ROOT, f)); continue; }
  if (!/\.(html|js|mjs|ts|astro|css|json|md|txt|yml|yaml)$/i.test(f) || !fs.existsSync(f)) continue;
  const s = fs.readFileSync(f, 'utf8');
  for (const re of SECRET) if (re.test(s)) fails.push('possible secret in ' + path.relative(ROOT, f));
}
if (inRepo && git(['rev-list', '--all', '--count']).trim() !== '0') {
  const log = git(['log', '-p', '--all']);
  for (const re of SECRET) if (re.test(log)) fails.push('possible secret in git history');
}

console.log(`check-dist: ${htmlFiles.length} pages, ${checked} internal URLs checked, base "${BASE || '/'}"`);
for (const w of [...new Set(warns)]) console.log('warn: ' + w);
if (fails.length) { console.error('FAIL\n- ' + [...new Set(fails)].slice(0, 80).join('\n- ')); process.exit(1); }
console.log('PASS');
