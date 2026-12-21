// Proves each image the site serves is the original picture: the largest rendition of every
// <img data-media> in dist/ is compared with the captured original using a 64-bit difference hash.
// Usage: node tools/test-images.mjs <extracted-capture-dir>
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as cheerio from 'cheerio';

const CAP = path.resolve(process.argv[2] || process.env.CAPTURE_DIR || '../ttpl-capture/extracted');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = (process.env.BASE_PATH ?? '/transtech-website').replace(/\/$/, '');
const expected = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/original/expected.json'), 'utf8'));
const media = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/content/media.json'), 'utf8'));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

// Both images are scaled to 256x256 on white (no shrink-on-load) and compared by PSNR.
// A re-encoded copy of the same picture scores well above 30 dB; different pictures score far below it.
async function thumb(input, trim = false) {
  const src = trim ? await sharp(input).trim({ threshold: 8 }).png().toBuffer() : input;
  return sharp(src).flatten({ background: '#ffffff' }).removeAlpha().resize(256, 256, { fit: 'fill', fastShrinkOnLoad: false, kernel: 'cubic' }).raw().toBuffer();
}
const psnr = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } const mse = s / a.length; return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse); };
const SAME_DB = 30;

const seen = new Map(); // id -> largest rendition url
for (const f of walk(DIST).filter((f) => f.endsWith('.html'))) {
  const $ = cheerio.load(fs.readFileSync(f, 'utf8'));
  $('img[data-media]').each((_, e) => {
    const id = $(e).attr('data-media');
    const cands = ($(e).attr('srcset') || '').split(',').map((c) => c.trim().split(/\s+/)).filter((c) => c[0]);
    const best = cands.sort((a, b) => parseInt(b[1]) - parseInt(a[1]))[0]?.[0] || $(e).attr('src');
    const trimmed = /logo|emblem/.test($(e).attr('class') || '');
    seen.set(id + (trimmed ? ':trim' : ''), best);
  });
}
const fails = [];
const results = [];
const origThumbs = new Map();
const origPathOf = (id) => {
  const orig = expected.images[id];
  // sharp cannot read BMP; use the converted PNG, which the importer verified pixel-identical
  return /\.bmp$/i.test(orig.file) ? path.join(ROOT, 'src/assets/media', media[id].file) : path.join(CAP, orig.path);
};
for (const id of Object.keys(expected.images)) origThumbs.set(id, await thumb(origPathOf(id)));
for (const [key, url] of seen) {
  const [id, trim] = key.split(':');
  const orig = expected.images[id];
  if (!orig) { fails.push(`unknown image id ${id}`); continue; }
  const served = path.join(DIST, decodeURIComponent(url.slice(BASE.length)));
  if (!fs.existsSync(served)) { fails.push(`${orig.file}: rendition missing ${url}`); continue; }
  const st = await thumb(served);
  const own = psnr(trim ? await thumb(origPathOf(id), true) : origThumbs.get(id), st);
  let nearest = -Infinity;
  for (const [other, t] of origThumbs) if (other !== id && media[other]?.file !== media[id]?.file) nearest = Math.max(nearest, psnr(t, st));
  results.push({ file: orig.file, own, nearest });
  if (own < SAME_DB) fails.push(`${orig.file}: differs from the original (PSNR ${own.toFixed(1)} dB)`);
  if (nearest >= own && nearest < 99) fails.push(`${orig.file}: closer to a different original (${nearest.toFixed(1)} dB)`);
}
const n = results.length;
const worst = results.reduce((a, b) => (b.own < a.own ? b : a), { own: 99 });
const closestOther = results.filter((r) => r.nearest < 99).reduce((a, b) => (b.nearest > a.nearest ? b : a), { nearest: -Infinity });
console.log(`lowest PSNR against its own original: ${worst.file} ${worst.own.toFixed(1)} dB; highest PSNR against a different original: ${closestOther.file} ${closestOther.nearest.toFixed(1)} dB`);
const usedIds = new Set([...seen.keys()].map((k) => k.split(':')[0]));
// Deliberate design decision (reported to the client): the original's six navy dark-mode service-icon tiles are not shown,
// because they disappear on the blueprint background; the orange icons are used in both themes.
const DARK_ICON_VARIANTS = new Set(['98c46a0b8f5b', 'e69a9cc9231c', 'e0b5b724e9a3', '28f8afe67dc6', 'b33e807969f9', '0c59a81fe98f']);
const unused = Object.keys(expected.images).filter((id) => !usedIds.has(id) && !DARK_ICON_VARIANTS.has(id));
console.log(`test-images: ${n} renditions compared with the originals; ${usedIds.size}/${Object.keys(expected.images).length} original images used on the site (the 6 dark-mode icon variants are intentionally not shown)`);
if (unused.length) fails.push('original images not used anywhere: ' + unused.map((id) => expected.images[id].file).join(', '));
if (fails.length) { console.error('FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('PASS');
