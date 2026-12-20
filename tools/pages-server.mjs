// Serves dist/ the way GitHub Pages does: mounted under BASE_PATH, exact-case file lookup,
// 301 to a trailing slash for directories, dist/404.html with status 404 for anything missing.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist');
const base = (process.env.BASE_PATH ?? '/transtech-website').replace(/\/$/, '');
const port = Number(process.env.PORT || 4321);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.pdf': 'application/pdf', '.txt': 'text/plain', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };

// Exact-case existence check (macOS file systems are case-insensitive; GitHub Pages is not).
function existsExact(p) {
  const rel = path.relative(root, p);
  if (rel.startsWith('..')) return null;
  let cur = root;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    let entries;
    try { entries = fs.readdirSync(cur); } catch { return null; }
    if (!entries.includes(part)) return null;
    cur = path.join(cur, part);
  }
  return fs.statSync(cur);
}

function send(res, status, file, extraHeaders = {}) {
  res.writeHead(status, { 'content-type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', ...extraHeaders });
  fs.createReadStream(file).pipe(res);
}

function notFound(res) {
  const f = path.join(root, '404.html');
  if (fs.existsSync(f)) return send(res, 404, f);
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('404');
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return notFound(res); }
  if (base) {
    if (p === base) { res.writeHead(301, { location: base + '/' + url.search }); return res.end(); }
    if (!p.startsWith(base + '/')) return notFound(res);
    p = p.slice(base.length);
  }
  const fsPath = path.join(root, p);
  const st = existsExact(fsPath);
  if (st && st.isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(301, { location: base + p + '/' + url.search }); return res.end(); }
    const idx = path.join(fsPath, 'index.html');
    return existsExact(idx) ? send(res, 200, idx) : notFound(res);
  }
  if (st && st.isFile()) return send(res, 200, fsPath);
  const html = fsPath + '.html';
  if (existsExact(html)) return send(res, 200, html);
  return notFound(res);
}).listen(port, () => console.log(`pages-server: http://localhost:${port}${base}/  (root ${root})`));
