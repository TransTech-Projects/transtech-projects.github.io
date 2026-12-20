// Builds the parity-test fixtures straight from the raw capture of the live site.
// Deliberately independent of tools/import-capture.mjs (different text-unit algorithm, its own image hashing),
// so the tests do not just check the importer against itself.
// Usage: node tools/extract-expected.mjs <extracted-capture-dir>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as cheerio from 'cheerio';

const CAP = path.resolve(process.argv[2] || '../ttpl-capture/extracted');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'tests/fixtures/original');
const ROUTES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/routes.json')));
const slug = (r) => (r === '/' ? 'index' : r.slice(1).replace(/\//g, '--'));

// --- image identity: sha256 of the captured bytes (12-hex prefix) ---
const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const imgId = new Map(); // key: url path or 'datauri:<sha12>'
const imgInfo = {};
for (const f of fs.readdirSync(path.join(CAP, 'site/static/media'))) {
  const buf = fs.readFileSync(path.join(CAP, 'site/static/media', f));
  const id = sha12(buf);
  const urlName = f.replace(/_/g, ' ').match(/^Asset \d+\./) ? f.replace(/_/g, ' ') : f; // names with spaces were stored with "_"
  imgId.set('/static/media/' + urlName, id);
  imgId.set('/static/media/' + f, id);
  const dims = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path.join(CAP, 'site/static/media', f)]).toString();
  imgInfo[id] = { file: f, width: +dims.match(/pixelWidth: (\d+)/)[1], height: +dims.match(/pixelHeight: (\d+)/)[1], path: 'site/static/media/' + f };
}
for (const f of fs.readdirSync(path.join(CAP, 'datauri'))) {
  const buf = fs.readFileSync(path.join(CAP, 'datauri', f));
  const id = sha12(buf);
  if (id !== f.slice(0, 12)) throw new Error('data-URI name/hash mismatch ' + f);
  imgId.set('datauri:' + id, id);
  const dims = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path.join(CAP, 'datauri', f)]).toString();
  imgInfo[id] = { file: f, width: +dims.match(/pixelWidth: (\d+)/)[1], height: +dims.match(/pixelHeight: (\d+)/)[1], path: 'datauri/' + f };
}
const idOf = (src) => {
  if (!src) return null;
  if (src.startsWith('datauri:')) return imgId.get(src) || null;
  const p = decodeURI(new URL(src, 'https://www.transtechprojects.com').pathname);
  return imgId.get(p) || null;
};

// --- text units: text nodes grouped by their nearest block-level ancestor ---
const BLOCK = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'div', 'button', 'label', 'section', 'ul', 'ol', 'form', 'table', 'tr']);
const norm = (s) => s.replace(/\s+/g, ' ').trim();
function units($, root) {
  const groups = new Map();
  const order = [];
  (function walk(node) {
    for (const c of node.children || []) {
      if (c.type === 'text') {
        if (!c.data.trim()) continue;
        let b = c.parent;
        while (b && b !== root && !(BLOCK.has(b.tagName) || (b.tagName === 'span' && ['div', 'form', 'ul'].includes(b.parent?.tagName)))) b = b.parent;
        if (!groups.has(b)) { groups.set(b, []); order.push(b); }
        groups.get(b).push(c.data);
      } else if (c.type === 'tag') {
        if ($(c).attr('data-cap-hidden')) continue;
        walk(c);
      }
    }
  })(root);
  return order.map((b) => norm(groups.get(b).join(''))).filter(Boolean);
}

const isDark = ($) => /\btheme-dark\b/.test($('.App').attr('class') || '');
const loadTheme = (route, theme) => {
  for (const v of ['desktop', 'dark']) {
    const $ = cheerio.load(fs.readFileSync(path.join(CAP, `routes/${v}/${slug(route)}.html`)));
    if (isDark($) === (theme === 'dark')) return $;
  }
  throw new Error('no ' + theme + ' capture for ' + route);
};

const out = { routes: {}, images: imgInfo, corpus: [] };
const corpus = new Set();
for (const route of ROUTES) {
  const $ = loadTheme(route, 'light');
  const $d = loadTheme(route, 'dark');
  const rootEl = $('#root')[0];
  const region = (el) => {
    const $e = $(el);
    if ($e.closest('.Navbar').length) return 'nav';
    if ($e.closest('.Banner').length) return 'banner';
    if ($e.closest('.Footer').length) return 'footer';
    if ($e.closest('.Sidebar').length) return 'sidebar';
    return 'content';
  };
  // text
  const content = [];
  const chrome = { nav: [], banner: [], sidebar: [], footer: [] };
  for (const sel of ['.Navbar', '.Banner', '.Footer', '.Sidebar']) $(sel).each((_, e) => chrome[region(e)].push(...units($, e)));
  // content = everything else under the page container
  const contentRoots = $('#root > div > div').first().children().toArray()
    .filter((c) => !/^(Navbar|Banner|Footer)$/.test($(c).attr('class') || ''));
  for (const c of contentRoots) {
    const clone = $(c).clone();
    clone.find('.Sidebar').remove();
    content.push(...units($, clone[0]));
  }
  const placeholders = $('#root [placeholder]').map((_, e) => $(e).attr('placeholder')).get();
  // links
  const links = $('#root a[href]').map((_, a) => ({ href: $(a).attr('href'), target: $(a).attr('target') || '', region: region(a), text: norm($(a).text()) })).get();
  // images
  const imgs = (doc) => doc('#root img').map((_, i) => ({ id: idOf(doc(i).attr('src')), region: doc(i).closest('.Navbar').length ? 'nav' : doc(i).closest('.Banner').length ? 'banner' : doc(i).closest('.Sidebar').length ? 'sidebar' : 'content' })).get();
  const light = imgs($);
  const dark = imgs($d);
  for (const i of [...light, ...dark]) if (!i.id) throw new Error('unidentified image on ' + route);
  out.routes[route] = {
    content, chrome, placeholders,
    banner: norm($('.Banner .left').text()),
    links,
    images: { light, dark },
  };
  for (const u of [...content, ...Object.values(chrome).flat(), ...placeholders]) corpus.add(u);
}
out.corpus = [...corpus];
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'expected.json'), JSON.stringify(out, null, 1) + '\n');
const n = Object.values(out.routes);
console.log(`expected: ${n.length} routes, ${n.reduce((s, r) => s + r.content.length, 0)} content units, ${n.reduce((s, r) => s + r.links.length, 0)} links, ${Object.keys(imgInfo).length} images, corpus ${out.corpus.length}`);
