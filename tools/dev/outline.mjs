import fs from 'node:fs'; import * as cheerio from 'cheerio';
const [,, dir, ...routes] = process.argv;
for (const f of routes) {
  const $ = cheerio.load(fs.readFileSync(`${dir}/routes/desktop/${f}.html`));
  console.log('\n##### ' + f);
  const walk = (el, d) => {
    $(el).children().each((_, c) => {
      const cls = ($(c).attr('class') || '').trim().replace(/\s+/g, '.');
      const own = $(c).contents().filter((_, n) => n.type === 'text').text().trim().replace(/\s+/g, ' ').slice(0, 50);
      const box = $(c).attr('data-cap-box'); const hid = $(c).attr('data-cap-hidden') ? ' HIDDEN' : '';
      const extra = c.tagName === 'img' ? ' src=' + ($(c).attr('src')||'').split('/').pop().slice(0, 40) : c.tagName === 'a' ? ' href=' + $(c).attr('href') : '';
      if (d < 7) console.log('  '.repeat(d) + c.tagName + (cls ? '.' + cls : '') + extra + ' [' + box + ']' + hid + (own ? ' "' + own + '"' : ''));
      if (!['ul','table','p'].includes(c.tagName)) walk(c, d + 1);
    });
  };
  walk($('#root > div > div').first(), 0);
}
