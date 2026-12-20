// Turns the verified capture of transtechprojects.com into the site's content and media.
// Usage: node tools/import-capture.mjs <extracted-capture-dir>
// Writes: src/content/pages/<slug>.json, src/content/site.json, src/content/media.json, src/assets/media/*
// Text is copied verbatim from the rendered pages; only markup is simplified.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as cheerio from 'cheerio';

const CAP = path.resolve(process.argv[2] || '../ttpl-capture/extracted');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'src/content');
const PAGES = path.join(OUT, 'pages');
const MEDIA_DIR = path.join(ROOT, 'src/assets/media');
const ROUTES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/routes.json')));
const slugOf = (r) => (r === '/' ? 'index' : r.slice(1).replace(/\//g, '--'));
const sectionOf = (r) => (r === '/' ? 'home' : r.split('/')[1]);
const problems = [];

// ---------- media ----------
const manifest = [...JSON.parse(fs.readFileSync(path.join(CAP, 'meta/MANIFEST.json'))),
  ...JSON.parse(fs.readFileSync(path.join(CAP, 'meta/MANIFEST-extra.json')))];
const DATAURI_NAMES = { // named after where they appear on the live site (checked by eye)
  '82f9ee113f32': 'icon-dark-mode-sun', '8f03e4aa72cc': 'view-iso-certificate', '92a7f44d7009': 'icon-menu',
  'a21f3b60a947': 'ignition-gold-certified-integrator', 'c1bb4b653ca1': 'icon-menu-dark', 'c3e19fe4fb11': 'control-panel-photo',
};
const media = {}; // id -> entry
const byUrl = new Map(); // '/static/media/x.png' or 'datauri:sha12' -> id
fs.rmSync(MEDIA_DIR, { recursive: true, force: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });
const usedNames = new Map();
for (const m of manifest) {
  if (!['media', 'datauri'].includes(m.kind)) continue;
  const id = m.sha256.slice(0, 12);
  let base, ext;
  if (m.kind === 'datauri') {
    base = DATAURI_NAMES[id] || 'datauri-' + id;
    ext = m.path.split('.').pop();
  } else {
    const file = decodeURI(m.url).split('/').pop();
    const mm = file.match(/^(.*)\.([0-9a-f]{20})\.([A-Za-z0-9]+)$/);
    if (!mm) throw new Error('unexpected media name ' + file);
    base = mm[1].toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '');
    ext = mm[3].toLowerCase();
  }
  if (ext === 'jpeg') ext = 'jpg';
  const outExt = ext === 'bmp' ? 'png' : ext;
  const name = `${base}.${outExt}`;
  if (usedNames.has(name)) throw new Error(`name collision: ${name} (${usedNames.get(name)} vs ${m.url})`);
  usedNames.set(name, m.url);
  const src = path.join(CAP, m.path);
  const dst = path.join(MEDIA_DIR, name);
  if (ext === 'bmp') {
    execFileSync('sips', ['-s', 'format', 'png', src, '--out', dst], { stdio: 'ignore' });
    const same = execFileSync('python3', ['-c',
      'import sys;from PIL import Image;a=Image.open(sys.argv[1]).convert("RGB");b=Image.open(sys.argv[2]).convert("RGB");print(a.size==b.size and a.tobytes()==b.tobytes())', src, dst]).toString().trim();
    if (same !== 'True') throw new Error('BMP conversion not pixel-identical: ' + name);
  } else {
    fs.copyFileSync(src, dst);
  }
  const dims = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', dst]).toString();
  const width = +dims.match(/pixelWidth: (\d+)/)[1];
  const height = +dims.match(/pixelHeight: (\d+)/)[1];
  media[id] = { id, file: name, origUrl: m.kind === 'datauri' ? 'data:' + m.contentType : m.url, sha256: m.sha256,
    bytes: m.bytes, width, height, ...(ext === 'bmp' ? { convertedFrom: 'bmp' } : {}), seenOn: [], darkOnly: true };
  byUrl.set(m.kind === 'datauri' ? 'datauri:' + id : decodeURI(m.url), id);
}
const mediaId = (src, where) => {
  if (!src) return null;
  const key = src.startsWith('datauri:') ? src : decodeURI(new URL(src, 'https://www.transtechprojects.com').pathname);
  const id = byUrl.get(key);
  if (!id) problems.push(`unknown image ${src} on ${where}`);
  return id;
};

// ---------- helpers ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const fontOf = ($e) => {
  const f = ($e.attr('data-cap-font') || '').split('|');
  return { weight: +f[0] || 400, italic: f[1] === 'italic' };
};
const loadFile = (variant, route) => cheerio.load(fs.readFileSync(path.join(CAP, `routes/${variant}/${slugOf(route)}.html`)));
// The live site persists its theme, so the toggle carried over between captures: pick each capture by its actual theme.
const isDark = ($) => /\btheme-dark\b/.test($('.App').attr('class') || '');
const load = (theme, route) => {
  const a = loadFile('desktop', route), b = loadFile('dark', route);
  const want = theme === 'dark';
  if (isDark(a) === want) return a;
  if (isDark(b) === want) return b;
  throw new Error(`no ${theme} capture for ${route}`);
};

// Converts a rendered DOM subtree to the allowed markup. Images become <ttpl-media> placeholders
// unless ctx.imageHandler claims them.
function san($, node, ctx) {
  let out = '';
  $(node).contents().each((_, c) => { out += sanOne($, c, ctx); });
  return out;
}
function sanOne($, c, ctx) {
  let out = '';
  (() => {
    if (c.type === 'text') { out += esc(c.data.replace(/\s+/g, ' ')); return; }
    if (c.type !== 'tag') return;
    const $c = $(c);
    if ($c.attr('data-cap-hidden')) { if (norm($c.text())) ctx.hidden.push(norm($c.text()).slice(0, 60)); return; }
    if (ctx.skip && ctx.skip.has(c)) return;
    const tag = c.tagName;
    const inner = () => san($, c, ctx);
    switch (tag) {
      case 'img': {
        const handled = ctx.imageHandler && ctx.imageHandler(c);
        if (handled === 'skip') return;
        const id = mediaId($c.attr('src'), ctx.route);
        if (id) { ctx.images.push(id); out += `<ttpl-media id="${id}"></ttpl-media>`; }
        return;
      }
      case 'br': out += '<br>'; return;
      case 'h1': case 'h2': out += `<h2>${inner()}</h2>`; return;
      case 'h3': out += `<h2>${inner()}</h2>`; return;
      case 'h4': case 'h5': out += `<h3>${inner()}</h3>`; return;
      case 'p': out += `<p>${inner()}</p>`; return;
      case 'ul': case 'ol': {
        // The live site sometimes nests <div>/<span> directly in lists (invalid HTML). Each such child becomes one <li>;
        // a project wrapper (<div> holding an <li> plus <span> spec lines) becomes <li><p>description</p><p class="spec">…</p></li>.
        let items = '';
        $c.contents().each((_, k) => {
          if (k.type === 'text') { if (k.data.trim()) items += `<li>${esc(k.data.replace(/\s+/g, ' '))}</li>`; return; }
          if (k.type !== 'tag') return;
          if (k.tagName === 'li') { items += `<li>${san($, k, ctx)}</li>`; return; }
          const kids = $(k).children().toArray();
          if (kids.some((x) => x.tagName === 'li')) {
            let li = '';
            for (const x of kids) {
              const body = san($, x, ctx);
              if (!body.trim()) continue;
              li += x.tagName === 'li' ? `<p>${body}</p>` : `<p class="spec">${body.replace(/^<p>|<\/p>$/g, '')}</p>`;
            }
            items += `<li class="project">${li}</li>`;
          } else {
            items += `<li>${sanOne($, k, ctx).replace(/^<p>([\s\S]*)<\/p>$/, '$1')}</li>`;
          }
        });
        out += `<${tag}>${items}</${tag}>`; return;
      }
      case 'li': case 'thead': case 'tbody': case 'tr': out += `<${tag}>${inner()}</${tag}>`; return;
      case 'table': out += `<table>${inner()}</table>`; return;
      case 'th': case 'td': {
        const span = ['rowspan', 'colspan'].map((a) => ($c.attr(a) ? ` ${a}="${+$c.attr(a)}"` : '')).join('');
        const scope = tag === 'th' ? ($c.closest('thead').length ? ' scope="col"' : ' scope="row"') : '';
        out += `<${tag}${scope}${span}>${inner()}</${tag}>`; return;
      }
      case 'a': {
        const href = $c.attr('href');
        const tgt = $c.attr('target') === '_blank' ? ' target="_blank" rel="noopener noreferrer"' : '';
        out += `<a href="${escAttr(href)}"${tgt}>${inner()}</a>`; return;
      }
      case 'strong': case 'b': out += `<strong>${inner()}</strong>`; return;
      case 'em': case 'i': out += `<em>${inner()}</em>`; return;
      case 'span': {
        const parentTag = c.parent && c.parent.tagName;
        const { weight, italic } = fontOf($c);
        const cls = ($c.attr('class') || '').split(/\s+/).filter((x) => ['blue', 'orange', 'latin', 'normal'].includes(x));
        let body = inner();
        if (weight >= 600 && !['h1', 'h2', 'h3', 'h4', 'th'].includes(parentTag) && !(c.parent && fontOf($(c.parent)).weight >= 600 && parentTag === 'p' && !cls.length)) body = `<strong>${body}</strong>`;
        if (italic) body = `<em>${body}</em>`;
        if (cls.length && ['blue', 'orange'].some((k) => cls.includes(k))) body = `<span class="${cls.join(' ')}">${body}</span>`;
        if (['div', 'form', 'section'].includes(parentTag)) {
          out += `<p${cls.includes('latin') ? ' class="cite"' : ''}>${body}</p>`;
        } else out += body;
        return;
      }
      default: { // div and other containers
        const hasText = $c.contents().toArray().some((n) => n.type === 'text' && n.data.trim());
        out += hasText ? `<p>${inner()}</p>` : inner();
      }
    }
  })();
  return out;
}

// ---------- site-wide chrome (from the home page and one section page) ----------
const $home = load('light', '/');
const $homeDark = load('dark', '/');
const nav = $home('.navbar-ul a').map((_, a) => ({ label: norm($home(a).text()), href: $home(a).attr('href') })).get();
const shortcuts = $home('.Banner .mid a').map((i, a) => {
  const $a = $home(a);
  const darkA = $homeDark('.Banner .mid a').eq(i);
  if (darkA.attr('href') !== $a.attr('href')) problems.push('shortcut order differs in dark mode');
  return { href: $a.attr('href'), label: norm($a.text()), lines: $a.text().split('\n').map(norm).filter(Boolean),
    icon: mediaId($a.find('img').attr('src'), 'banner'), iconDark: mediaId(darkA.find('img').attr('src'), 'banner dark') };
}).get();
const $svc = load('light', '/services');
const contactDetails = [];
$svc('.Sidebar .contact-details').children().each((_, c) => {
  const $c = $svc(c);
  if (c.tagName === 'h3') contactDetails.push({ heading: norm($c.text()), lines: [] });
  else contactDetails[contactDetails.length - 1].lines.push(norm($c.text()));
});
const footer = { text: norm($home('.Footer span').text()), company: norm($home('.Footer a').text()), companyHref: $home('.Footer a').attr('href') };
const brand = {
  logoLight: mediaId($home('.Navbar img.logo').attr('src'), 'navbar logo'),
  logoBanner: mediaId($home('.Banner .right img').attr('src'), 'banner logo'),
  logoBannerDark: mediaId($homeDark('.Banner .right img').attr('src'), 'banner logo dark'),
  emblemLight: mediaId($home('.year-25-img').attr('src'), 'emblem'),
  emblemDark: mediaId($homeDark('.year-25-img').attr('src'), 'emblem dark'),
  ignition: mediaId($home('.ignition-img').attr('src'), 'ignition'),
  sun: mediaId($home('.darkmodeimg').attr('src'), 'sun'),
  menu: mediaId($home('img.menu').attr('src'), 'menu'),
  menuDark: mediaId($homeDark('img.menu').attr('src'), 'menu dark'),
  navLogoDark: mediaId($homeDark('.Navbar img.logo').attr('src'), 'navbar logo dark'),
};
const homeSidebar = {
  heading: norm($home('.Sidebar h2').first().text()),
  links: $home('.Sidebar .links a').map((_, a) => ({ label: norm($home(a).text()), href: $home(a).attr('href') })).get(),
};

// ---------- pages ----------
fs.rmSync(PAGES, { recursive: true, force: true });
fs.mkdirSync(PAGES, { recursive: true });
const sections = {};
const pages = [];
for (const route of ROUTES) {
  const $ = load('light', route);
  const $dark = load('dark', route);
  const page = { route, slug: slugOf(route), section: sectionOf(route) };
  page.bannerLines = $('.Banner .left').text().split('\n').map(norm).filter(Boolean);
  page.banner = page.bannerLines.join(' ');
  const app = $('#root > div > div').first();
  page.originalPageClass = app.attr('class');
  const container = app.children().filter((_, c) => !/^(Navbar|Banner|Footer)$/.test($(c).attr('class') || '')).first();
  const sidebar = container.find('.Sidebar').first();
  if (sidebar.length) {
    page.sidebar = {
      heading: norm(sidebar.children('h2').first().text()),
      links: sidebar.find('.links a').map((_, a) => ({ label: norm($(a).text()), href: $(a).attr('href') })).get(),
      profile: sidebar.find('.profile a').map((_, a) => ({ label: norm($(a).text()), href: $(a).attr('href') })).get()[0] || null,
      extras: {
        emblem: sidebar.find('.year-25-img').length > 0,
        ignition: sidebar.find('.ignition-img').length > 0,
        contactDetails: sidebar.find('.contact-details').length > 0,
      },
    };
    sections[page.section] ||= { heading: page.sidebar.heading, links: page.sidebar.links };
  }
  const roots = container.children().filter((_, c) => !$(c).find('.Sidebar').length && !$(c).hasClass('Sidebar'));
  const skip = new Set();
  const showcaseA = roots.find('a').filter((_, a) => norm($(a).text()) === 'SHOWCASE');
  if (showcaseA.length) { page.showcase = { label: 'SHOWCASE', href: showcaseA.first().attr('href') }; showcaseA.each((_, a) => skip.add(a)); }
  const h2 = roots.find('h2').first();
  if (h2.length) { page.heading = norm(h2.text()); skip.add(h2[0]); }
  const headParent = h2.length ? h2.parent()[0] : null;
  const within = (node, anc) => { for (let n = node; n; n = n.parent) if (n === anc) return true; return false; };
  const ctx = { route, images: [], hidden: [], skip, aside: [], gallery: [] };
  ctx.imageHandler = (img) => {
    const $img = $(img);
    const box = $img.closest('.box, .item');
    if (box.length && box.find('span').length) {
      const cap = norm(box.find('span').first().text());
      const id = mediaId($img.attr('src'), route);
      if (id) ctx.gallery.push({ id, caption: cap });
      box.find('span').each((_, s) => skip.add(s));
      return 'skip';
    }
    if (headParent && !within(img, headParent) && !$img.closest('a').length) {
      const id = mediaId($img.attr('src'), route);
      if (id) ctx.aside.push({ id });
      return 'skip';
    }
    return null;
  };

  if (route === '/contact') {
    const form = $('form.contact-form');
    page.heading = norm($('.contact-right h3').first().text());
    page.contact = {
      intro: norm(form.children('span').first().text()),
      fields: form.find('input, textarea').map((_, f) => ({ tag: f.tagName, name: $(f).attr('name'), type: $(f).attr('type') || null,
        placeholder: $(f).attr('placeholder') || '', required: $(f).attr('required') !== undefined })).get(),
      submit: norm(form.find('button').text()),
      company: norm($('.contact-right h3').first().text()),
      items: $('.contact-right .item').map((_, it) => ({ label: norm($(it).find('.span-bold').text()),
        lines: $(it).find('span').not('.span-bold').map((_, s) => norm($(s).text())).get() })).get(),
    };
    page.html = '';
  } else if (route === '/') {
    const right = $('.right-home-container');
    page.home = {
      paragraphs: right.children('span').map((_, s) => norm($(s).text())).get(),
      celebrate: san($, right.children('p').first()[0], ctx),
      celebrateText: norm(right.children('p').first().text()),
    };
    page.html = '';
  } else {
    page.html = roots.map((_, r) => san($, r, ctx)).get().join('');
  }
  page.gallery = ctx.gallery;
  page.aside = ctx.aside;
  page.inlineImages = ctx.images;
  if (ctx.hidden.length) problems.push(`${route}: hidden content skipped: ${ctx.hidden.join(' | ')}`);
  // record where images are seen (light mode), and dark-only brand images
  for (const img of $('#root img').toArray()) { const id = mediaId($(img).attr('src'), route); if (id) { media[id].darkOnly = false; if (!media[id].seenOn.includes(route)) media[id].seenOn.push(route); } }
  for (const img of $dark('#root img').toArray()) { mediaId($dark(img).attr('src'), route + ' dark'); }
  pages.push(page);
  fs.writeFileSync(path.join(PAGES, page.slug + '.json'), JSON.stringify(page, null, 1) + '\n');
}

// media never seen in light mode: dark variants (expected) or unused (reported)
const darkIds = new Set();
for (const route of ROUTES) { const $d = load('dark', route); $d('#root img').each((_, i) => { const id = mediaId($d(i).attr('src'), route); if (id) darkIds.add(id); }); }
const unused = Object.values(media).filter((m) => m.darkOnly && !darkIds.has(m.id));
for (const m of Object.values(media)) if (!m.darkOnly) delete m.darkOnly; else m.darkOnly = darkIds.has(m.id);

const site = { nav, shortcuts, contactDetails, footer, brand, homeSidebar, sections,
  strings: { showcase: 'SHOWCASE', tagline: $home('.Banner .left').text().split('\n').map(norm).filter(Boolean) } };
fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(site, null, 1) + '\n');
fs.writeFileSync(path.join(OUT, 'media.json'), JSON.stringify(media, null, 1) + '\n');

console.log(`pages ${pages.length}, media ${Object.keys(media).length}, unused-in-live-site ${unused.length}: ${unused.map((m) => m.file).join(', ')}`);
if (problems.length) { console.log('NOTES/PROBLEMS:\n- ' + problems.join('\n- ')); }

// ---------- trimmed brand derivatives (transparent padding removed; pixels otherwise untouched) ----------
{
  const sharp = (await import('sharp')).default;
  const TRIM_DIR = path.join(ROOT, 'src/assets/trimmed');
  fs.rmSync(TRIM_DIR, { recursive: true, force: true });
  fs.mkdirSync(TRIM_DIR, { recursive: true });
  const ids = [brand.logoLight, brand.logoBanner, brand.emblemLight, brand.emblemDark];
  for (const id of new Set(ids)) {
    const m = media[id];
    const out = path.join(TRIM_DIR, m.file);
    const info = await sharp(path.join(MEDIA_DIR, m.file)).trim({ threshold: 8 }).png().toFile(out);
    m.trimmed = { file: m.file, width: info.width, height: info.height };
  }
  fs.writeFileSync(path.join(OUT, 'media.json'), JSON.stringify(media, null, 1) + '\n');
  console.log('trimmed brand images: ' + ids.map((i) => media[i].file).join(', '));
}
