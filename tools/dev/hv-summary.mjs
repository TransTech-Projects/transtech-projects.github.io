import { HtmlValidate, FileSystemConfigLoader } from 'html-validate';
import fs from 'node:fs'; import path from 'node:path';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const hv = new HtmlValidate(new FileSystemConfigLoader());
const skip = new Set(process.argv.slice(2));
const m = new Map();
for (const f of walk('dist').filter((f) => f.endsWith('.html'))) {
  const rep = await hv.validateFile(f);
  for (const r of rep.results) for (const e of r.messages) {
    if (skip.has(e.ruleId)) continue;
    const k = `${e.ruleId}: ${e.message} | ${(e.selector || '').replace(/:nth-child\(\d+\)/g, '')}`;
    m.set(k, (m.get(k) || []).concat(path.relative('dist', f)));
  }
}
for (const [k, v] of [...m].sort((a, b) => b[1].length - a[1].length)) console.log(`${v.length}x ${k}\n     e.g. ${v[0]}`);
console.log('distinct problems:', m.size);
