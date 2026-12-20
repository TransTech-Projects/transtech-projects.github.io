import fs from 'node:fs'; import * as cheerio from 'cheerio';
const dir = process.argv[2];
const routes = JSON.parse(fs.readFileSync('src/lib/routes.json'));
const slug = (r) => (r === '/' ? 'index' : r.slice(1).replace(/\//g, '--'));
for (const r of routes) {
  const $ = cheerio.load(fs.readFileSync(`${dir}/routes/desktop/${slug(r)}.html`));
  const banner = $('.Banner .left').text().replace(/\s+/g, ' ').trim();
  const side = $('.Sidebar h2').first().text().trim();
  const h = $('#root h2').filter((_, e) => !$(e).closest('.Sidebar').length).map((_, e) => $(e).text().trim()).get();
  const active = $('.Sidebar .links a').map((_, a) => $(a).attr('class') ? $(a).text().trim() + '{' + $(a).attr('class') + '}' : null).get().filter(Boolean);
  const profile = $('.Sidebar .profile a').map((_, a) => $(a).attr('href')).get();
  console.log(`${r.padEnd(34)} | banner: ${banner.padEnd(30)} | side: ${side.padEnd(16)} | h2: ${h.slice(0,3).join(' / ')} | prof: ${profile.join(',')} | active: ${active.join(',')}`);
}
