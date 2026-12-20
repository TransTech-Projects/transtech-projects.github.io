// In-page capture for https://www.transtechprojects.com/ (runs in the user's own Chrome tab).
// Defines window.__ttpl:
//   run()      start the capture (returns immediately; poll status())
//   status()   counts only, safe to return through the browser tool
//   errors()   short error strings (names only)
//   download() pack everything into ONE ustar file and save transtech-capture.tar
// The site's JS bundle is read in memory to list assets but is never written to the archive.
// The contact-form function key found in it is kept only in this closure and used solely to
// assert that no captured file contains it.
(() => {
  const ROUTES = ['/', '/about', '/about/softwaretools', '/about/quality', '/services',
    '/services/detailengineering', '/services/modular', '/services/software', '/services/modeling',
    '/services/autoprofile', '/services/engprofile', '/services/profile3d', '/products',
    '/products/columninternals', '/products/controlpanels', '/products/scrubbingprofile',
    '/products/columnprofile', '/products/controlpanelprofile', '/customers',
    '/customers/systemintegrators', '/customers/consultingcompanies', '/customers/itfirms', '/showcase',
    '/showcase/showmodeling', '/showcase/showdetailengineering', '/showcase/showcoustomdesign',
    '/showcase/showscrubbingsystem', '/showcase/showcolumninternals', '/offshore', '/careers', '/contact',
    '/success', '/success/modularskid', '/success/engineeringfirm', '/success/manufacturingplant',
    '/success/scrubbingsystem', '/testimonial'];
  const VARIANTS = [
    { tag: 'desktop', w: 1440, h: 900, dark: false },
    { tag: 'dark', w: 1440, h: 900, dark: true },
    { tag: 'mobile', w: 390, h: 844, dark: false },
  ];
  const S = { phase: 'idle', files: new Map(), manifest: [], errors: [], report: {}, inapp: {},
    assetsDone: 0, assetsTotal: 0, routesDone: 0, bytes: 0, uriSha: new Map(), discovered: new Set() };
  let guardKey = null;
  const enc = new TextEncoder();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const sha256 = async (u8) => hex(await crypto.subtle.digest('SHA-256', u8));
  const SAFE = /^[A-Za-z0-9._\/-]+$/;
  const slug = (r) => (r === '/' ? 'index' : r.slice(1).replace(/\//g, '--'));
  const safeName = (s) => s.replace(/%20| /g, '_').replace(/[^A-Za-z0-9._\/-]/g, '_');

  function put(name, data) {
    if (!SAFE.test(name) || name.includes('..') || name.startsWith('/')) throw new Error('unsafe name ' + name);
    const u8 = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data);
    if (S.files.has(name)) S.bytes -= S.files.get(name).byteLength;
    S.files.set(name, u8);
    S.bytes += u8.byteLength;
    return u8;
  }

  const MAGIC = { jpg: [0xff, 0xd8, 0xff], jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47],
    bmp: [0x42, 0x4d], pdf: [0x25, 0x50, 0x44, 0x46], gif: [0x47, 0x49, 0x46, 0x38], webp: [0x52, 0x49, 0x46, 0x46],
    ico: [0x00, 0x00, 0x01, 0x00], woff2: [0x77, 0x4f, 0x46, 0x32], woff: [0x77, 0x4f, 0x46, 0x46] };
  function magicOk(name, u8) {
    const ext = name.split('.').pop().toLowerCase();
    if (ext === 'svg') { const h = new TextDecoder().decode(u8.slice(0, 300)).trim(); return /^(<\?xml|<svg)/.test(h); }
    const m = MAGIC[ext];
    return !m || m.every((b, i) => u8[i] === b);
  }

  async function fetchAsset(url, tarName, kind) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url);
        const ct = r.headers.get('content-type') || '';
        const buf = new Uint8Array(await r.arrayBuffer());
        if (!r.ok) throw new Error('HTTP ' + r.status);
        if (!['html', 'css', 'json'].includes(kind) && /text\/html/.test(ct)) throw new Error('html instead of asset');
        if (!magicOk(tarName, buf)) throw new Error('bad magic bytes');
        put(tarName, buf);
        S.manifest.push({ path: tarName, url: new URL(url, location.href).pathname, status: r.status,
          contentType: ct, bytes: buf.byteLength, sha256: await sha256(buf), kind });
        return buf;
      } catch (e) {
        if (attempt === 2) S.errors.push(tarName + ': ' + e.message); else await sleep(700);
      }
    }
    return null;
  }

  async function addDataUri(uri, where) {
    if (S.uriSha.has(uri)) return S.uriSha.get(uri);
    const m = uri.match(/^data:image\/([a-z+.-]+);base64,(.*)$/);
    if (!m) return null;
    const bin = atob(m[2]);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const sha = await sha256(u8);
    const ext = { 'svg+xml': 'svg', jpeg: 'jpg', 'x-icon': 'ico' }[m[1]] || m[1];
    const name = 'datauri/' + sha.slice(0, 12) + '.' + ext;
    put(name, u8);
    S.manifest.push({ path: name, url: 'data:image/' + m[1], status: 200, contentType: 'image/' + m[1],
      bytes: u8.byteLength, sha256: sha, kind: 'datauri', where });
    S.uriSha.set(uri, sha.slice(0, 12));
    return sha.slice(0, 12);
  }

  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const it = items[i++]; await fn(it); } }));
  }

  async function scanSite() {
    S.phase = 'index';
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    if (!/id="root"/.test(html)) throw new Error('index is not the app (challenge page?)');
    put('site/index.html', html);
    const jsUrls = [...html.matchAll(/<script[^>]+src="(\/[^"]+\.js)"/g)].map((m) => m[1]);
    const cssUrls = [...html.matchAll(/<link[^>]+href="(\/[^"]+\.css)"/g)].map((m) => m[1]);
    const linkUrls = [...html.matchAll(/<link[^>]+href="(\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !/\.css$/.test(u));
    const media = new Set();
    const strings = new Set();
    const routesInBundle = new Set();
    for (const u of jsUrls) {
      const js = await (await fetch(u)).text();
      const k = js.match(/SendMailForTTPL"[^}]*?code:"([^"]+)"/);
      if (k) guardKey = k[1];
      for (const m of js.matchAll(/static\/media\/[^"'\s)]+/g)) media.add('/' + m[0]);
      for (const m of js.matchAll(/data:image\/[a-z+.-]+;base64,[A-Za-z0-9+\/=]+/g)) await addDataUri(m[0], 'bundle');
      for (const m of js.matchAll(/(?:to|href|path):"(\/[^"]*)"/g)) routesInBundle.add(m[1]);
      for (const m of js.matchAll(/"((?:[^"\\]|\\.){3,600})"/g)) {
        const s = m[1];
        if (/\s/.test(s) && /[A-Za-z]{2}/.test(s) && !/[{};=<>|]|function|return |https?:|\\u|\.js|webpack|use strict/.test(s)) strings.add(s);
      }
      S.bundleInfo = { path: u, bytes: js.length };
    }
    put('meta/bundle-media.json', JSON.stringify([...media].sort(), null, 1));
    put('meta/bundle-routes.json', JSON.stringify([...routesInBundle].sort(), null, 1));
    put('meta/bundle-strings.json', JSON.stringify([...strings], null, 1));
    const assets = [];
    for (const u of cssUrls) assets.push({ url: u, name: 'site' + u, kind: 'css' });
    for (const u of linkUrls) assets.push({ url: u, name: 'site' + safeName(u), kind: 'link' });
    for (const u of media) assets.push({ url: u, name: 'site' + safeName(decodeURI(u)), kind: 'media' });
    assets.push({ url: '/TTPLISOCERTUPTO17-JUL-2020.pdf', name: 'site/TTPLISOCERTUPTO17-JUL-2020.pdf', kind: 'pdf' });
    assets.push({ url: '/favicon.ico', name: 'site/favicon.ico', kind: 'link' });
    S.assetsTotal = assets.length;
    S.phase = 'assets';
    await pool(assets, 4, async (a) => {
      const buf = await fetchAsset(a.url, a.name, a.kind);
      if (buf && a.kind === 'css') {
        const css = new TextDecoder().decode(buf);
        for (const m of css.matchAll(/url\((['"]?)(data:image\/[^'")]+)\1\)/g)) await addDataUri(m[2], 'css');
        for (const m of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
          const ref = m[2];
          if (ref.startsWith('data:')) continue;
          const abs = new URL(ref, location.origin + a.url);
          if (abs.origin !== location.origin) continue;
          if (!S.files.has('site' + safeName(decodeURI(abs.pathname)))) {
            S.assetsTotal++;
            await fetchAsset(abs.pathname, 'site' + safeName(decodeURI(abs.pathname)), 'css-ref');
            S.assetsDone++;
          }
        }
      }
      S.assetsDone++;
    });
  }

  function waitQuiet(doc, quietMs, maxMs) {
    return new Promise((resolve) => {
      let t = setTimeout(done, quietMs);
      const hard = setTimeout(done, maxMs);
      const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, quietMs); });
      mo.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      function done() { mo.disconnect(); clearTimeout(hard); clearTimeout(t); resolve(); }
    });
  }

  function annotate(d, w) {
    const root = d.getElementById('root');
    for (const el of root.querySelectorAll('*')) {
      const cs = w.getComputedStyle(el);
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) el.setAttribute('data-cap-hidden', '1');
      const bg = cs.backgroundImage;
      if (bg && bg !== 'none') el.setAttribute('data-cap-bg', bg);
      const r = el.getBoundingClientRect();
      el.setAttribute('data-cap-box', [r.x, r.y + w.scrollY, r.width, r.height].map(Math.round).join(','));
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
        el.setAttribute('data-cap-font', [cs.fontWeight, cs.fontStyle, cs.textTransform, cs.fontSize, cs.color].join('|'));
      }
      if (el.tagName === 'IMG') el.setAttribute('data-cap-nat', el.naturalWidth + 'x' + el.naturalHeight);
    }
  }

  async function serialize(d) {
    let html = '<!DOCTYPE html>\n' + d.documentElement.outerHTML;
    const uris = new Set(html.match(/data:image\/[a-z+.-]+;base64,[A-Za-z0-9+\/=]+/g) || []);
    for (const u of uris) { const sha = await addDataUri(u, 'dom'); if (sha) html = html.split(u).join('datauri:' + sha); }
    return html;
  }

  async function loadFrame(route, v) {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:-30000px;top:0;width:${v.w}px;height:${v.h}px;border:0;visibility:hidden`;
    const loaded = new Promise((res) => { f.onload = res; setTimeout(res, 25000); });
    f.src = route;
    document.body.appendChild(f);
    await loaded;
    const d = f.contentDocument, w = f.contentWindow;
    await waitQuiet(d, 600, 12000);
    await Promise.race([Promise.all([...d.images].map((img) => (img.complete ? 0 : new Promise((r) => { img.onload = img.onerror = r; })))), sleep(15000)]);
    await Promise.race([d.fonts.ready, sleep(8000)]);
    return { f, d, w };
  }

  async function captureRoute(route, v) {
    const { f, d, w } = await loadFrame(route, v);
    try {
      const root = d.getElementById('root');
      if (!root || !root.children.length) throw new Error('no app root (challenge page?)');
      if (v.dark) {
        const t = d.querySelector('.darkmodeimg');
        if (!t) throw new Error('no dark toggle');
        t.click();
        await waitQuiet(d, 500, 5000);
        await Promise.race([Promise.all([...d.images].map((img) => (img.complete ? 0 : new Promise((r) => { img.onload = img.onerror = r; })))), sleep(10000)]);
      }
      annotate(d, w);
      for (const a of root.querySelectorAll('a[href]')) { const h = a.getAttribute('href'); if (h.startsWith('/')) S.discovered.add(h.split(/[?#]/)[0]); }
      put(`routes/${v.tag}/${slug(route)}.html`, await serialize(d));
      const rep = (S.report[route] ||= {});
      rep[v.tag] = { path: w.location.pathname, title: d.title, text: root.innerText.length,
        imgs: root.querySelectorAll('img').length, links: root.querySelectorAll('a').length,
        tables: root.querySelectorAll('table').length, hidden: root.querySelectorAll('[data-cap-hidden]').length,
        broken: [...root.querySelectorAll('img')].filter((i) => !i.naturalWidth).length };
    } finally { f.remove(); }
  }

  async function inAppPass() {
    const { f, d, w } = await loadFrame('/', VARIANTS[0]);
    try {
      for (const route of ROUTES) {
        const a = [...d.querySelectorAll('#root a[href]')].find((x) => x.getAttribute('href') === route);
        if (a) a.click(); else { w.history.pushState({}, '', route); w.dispatchEvent(new w.PopStateEvent('popstate', { state: {} })); }
        await waitQuiet(d, 500, 6000);
        const banner = d.querySelector('.Banner');
        S.inapp[route] = { via: a ? 'click' : 'pushState', path: w.location.pathname,
          banner: banner ? banner.innerText.replace(/\s+/g, ' ').trim() : null,
          text: d.getElementById('root').innerText };
      }
    } finally { f.remove(); }
  }

  function guard() {
    const dec = new TextDecoder();
    for (const [name, u8] of S.files) {
      if (!/\.(html|css|json|txt|svg)$/.test(name)) continue;
      const s = dec.decode(u8);
      if ((guardKey && s.includes(guardKey)) || /sendmailvasp[^"'\s]*code=/i.test(s)) throw new Error('secret found in ' + name);
    }
  }

  function hdr(name, size, mtime) {
    const h = new Uint8Array(512);
    const p = (s, o, n) => { const b = enc.encode(s); if (b.length > n) throw new Error('tar field overflow ' + s); h.set(b, o); };
    let pre = '';
    if (enc.encode(name).length > 100) { const i = name.lastIndexOf('/', 155); pre = name.slice(0, i); name = name.slice(i + 1); }
    p(name, 0, 100); p('0000644\0', 100, 8); p('0000000\0', 108, 8); p('0000000\0', 116, 8);
    p(size.toString(8).padStart(11, '0') + '\0', 124, 12);
    p(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136, 12);
    h.fill(0x20, 148, 156); h[156] = 0x30; p('ustar\0', 257, 6); p('00', 263, 2); p('ttpl', 265, 32); p('ttpl', 297, 32);
    if (pre) p(pre, 345, 155);
    let sum = 0; for (const b of h) sum += b;
    p(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
    return h;
  }
  function tarBlob() {
    const now = Date.now();
    const parts = [];
    for (const [name, data] of S.files) {
      parts.push(hdr(name, data.byteLength, now), data);
      const pad = (512 - (data.byteLength % 512)) % 512;
      if (pad) parts.push(new Uint8Array(pad));
    }
    parts.push(new Uint8Array(1024));
    return new Blob(parts, { type: 'application/x-tar' });
  }

  async function run() {
    S.phase = 'starting';
    try {
      await scanSite();
      S.phase = 'routes';
      for (const route of ROUTES) {
        for (const v of VARIANTS) {
          try { await captureRoute(route, v); } catch (e) { S.errors.push(route + ' ' + v.tag + ': ' + e.message); }
          await sleep(250);
        }
        S.routesDone++;
      }
      S.phase = 'inapp';
      try { await inAppPass(); } catch (e) { S.errors.push('inapp: ' + e.message); }
      put('meta/inapp.json', JSON.stringify(S.inapp, null, 1));
      put('meta/report.json', JSON.stringify({ capturedAt: new Date().toISOString(), routes: S.report,
        discovered: [...S.discovered].sort(), errors: S.errors, bundle: S.bundleInfo }, null, 1));
      put('meta/MANIFEST.json', JSON.stringify(S.manifest, null, 1));
      guard();
      S.phase = 'done';
    } catch (e) { S.errors.push('fatal: ' + e.message); S.phase = 'failed'; }
  }

  window.__ttpl = {
    run() { if (S.phase === 'idle' || S.phase === 'failed') { run(); } return 'started'; },
    status() {
      return `phase ${S.phase} | routes ${S.routesDone}/${ROUTES.length} | assets ${S.assetsDone}/${S.assetsTotal} | files ${S.files.size} | MB ${(S.bytes / 1048576).toFixed(1)} | errors ${S.errors.length} | datauris ${S.uriSha.size} | key-guard ${guardKey ? 'armed' : 'none'}`;
    },
    errors() { return S.errors.slice(0, 40); },
    undiscovered() { return [...S.discovered].filter((r) => !ROUTES.includes(r)); },
    download() {
      if (S.phase !== 'done') return 'not done: ' + S.phase;
      guard();
      const blob = tarBlob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'transtech-capture.tar';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
      return 'download triggered, bytes ' + blob.size;
    },
  };
  return 'ttpl capture ready';
})();
