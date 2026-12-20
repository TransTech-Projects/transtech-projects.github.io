// Verifies the extracted capture of transtechprojects.com before anything is built from it.
// Usage: node tools/verify-capture.mjs <extracted-capture-dir>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

const dir = path.resolve(process.argv[2] || '../ttpl-capture/extracted');
const ROUTES = JSON.parse(fs.readFileSync(new URL('../src/lib/routes.json', import.meta.url)));
const fails = [];
const notes = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
const slug = (r) => (r === '/' ? 'index' : r.slice(1).replace(/\//g, '--'));
const read = (p) => fs.readFileSync(path.join(dir, p));

// 1. Manifest: every entry exists, hashes and sizes match, magic bytes are right.
const manifest = [...JSON.parse(read('meta/MANIFEST.json')), ...JSON.parse(read('meta/MANIFEST-extra.json'))];
const MAGIC = { jpg: 'ffd8ff', jpeg: 'ffd8ff', png: '89504e47', bmp: '424d', pdf: '25504446', gif: '47494638', ico: '00000100' };
for (const m of manifest) {
  const p = path.join(dir, m.path);
  if (!fs.existsSync(p)) { fails.push('missing file ' + m.path); continue; }
  const buf = fs.readFileSync(p);
  ok(buf.length === m.bytes, `size mismatch ${m.path}`);
  ok(crypto.createHash('sha256').update(buf).digest('hex') === m.sha256, `sha256 mismatch ${m.path}`);
  const ext = m.path.split('.').pop().toLowerCase();
  if (MAGIC[ext]) ok(buf.subarray(0, MAGIC[ext].length / 2).toString('hex') === MAGIC[ext], `magic bytes ${m.path}`);
}

// 2. Every media file the bundle references was captured (names with spaces were stored with "_").
const bundleMedia = JSON.parse(read('meta/bundle-media.json')).filter((u) => !/\/media\/Asset$/.test(u));
const extraMedia = JSON.parse(read('meta/MANIFEST-extra.json')).map((m) => m.url);
const allMedia = [...new Set([...bundleMedia, ...extraMedia])];
for (const u of allMedia) ok(fs.existsSync(path.join(dir, 'site' + u.replace(/ /g, '_'))), 'media not captured ' + u);
const mediaFiles = fs.readdirSync(path.join(dir, 'site/static/media'));
ok(mediaFiles.length === 101, `expected 101 media files, found ${mediaFiles.length}`);
const datauris = fs.readdirSync(path.join(dir, 'datauri'));
ok(datauris.length === 6, `expected 6 data-URI images, found ${datauris.length}`);

// 3. Routes: 37 x 3 variants, rendered app (not a challenge page), no broken images, no redirects.
const report = JSON.parse(read('meta/report.json'));
ok(report.errors.filter((e) => !/Asset: |TTPLISOCERT/.test(e)).length === 0, 'capture errors: ' + report.errors.join('; '));
for (const r of ROUTES) {
  for (const v of ['desktop', 'dark', 'mobile']) {
    const f = `routes/${v}/${slug(r)}.html`;
    if (!fs.existsSync(path.join(dir, f))) { fails.push('missing route capture ' + f); continue; }
    const $ = cheerio.load(read(f));
    ok($('#root').children().length > 0, 'empty app root ' + f);
    const rep = report.routes[r]?.[v];
    ok(rep && rep.path === r, `route ${r} ${v} ended at ${rep?.path}`);
    ok(rep && rep.broken === 0, `broken images on ${r} ${v}: ${rep?.broken}`);
    ok(rep && rep.text > 300, `too little text on ${r} ${v}`);
  }
}

// 4. Page-specific expectations.
const D = (r) => cheerio.load(read(`routes/desktop/${slug(r)}.html`));
for (const r of ROUTES.filter((x) => x.startsWith('/showcase'))) {
  const n = D(r)('#root img').length;
  ok(n >= 12 && n <= 30, `showcase ${r} has ${n} images`);
}
ok(D('/careers')('#root table').length === 1, 'careers table');
ok(D('/about/softwaretools')('#root table').length === 1, 'softwaretools table');
const contact = D('/contact');
ok(contact('form input, form textarea').length === 10, 'contact form fields: ' + contact('form input, form textarea').length);
for (const r of ['/services/software', '/customers/itfirms']) {
  const vasp = D(r)('a[href="https://www.vaspsolutions.com/"]');
  ok(vasp.length === 1 && vasp.attr('target') === '_blank', 'vaspsolutions link with _blank on ' + r);
}
ok(D('/about/quality')('a[href="/TTPLISOCERTUPTO17-JUL-2020.pdf"]').length === 1, 'ISO certificate PDF link');
notes.push('ISO PDF on the live server returns the app shell (link already broken on the live site).');

// 5. Every internal link found anywhere is one of the 37 routes (or the known PDF).
const internal = new Set();
for (const r of ROUTES) D(r)('#root a[href^="/"]').each((_, a) => internal.add(D(r)(a).attr('href')));
for (const h of internal) ok(ROUTES.includes(h) || h === '/TTPLISOCERTUPTO17-JUL-2020.pdf', 'unknown internal link ' + h);

// 6. No secrets: the contact-form function key must not appear in any captured text file.
for (const f of walk(dir)) {
  if (!/\.(html|css|json|txt)$/.test(f)) continue;
  const s = fs.readFileSync(f, 'utf8');
  ok(!/sendmailvasp[^"'\s]*code=/i.test(s) && !/code:"[A-Za-z0-9_\-=]{20,}"/.test(s), 'possible secret in ' + path.relative(dir, f));
}
function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]); }

const total = walk(dir).reduce((s, f) => s + fs.statSync(f).size, 0);
console.log(`capture: ${manifest.length} manifest entries, ${mediaFiles.length} media, ${datauris.length} data URIs, ${ROUTES.length} routes x 3, ${(total / 1048576).toFixed(1)} MB`);
for (const n of notes) console.log('note: ' + n);
if (fails.length) { console.error('FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('PASS');
