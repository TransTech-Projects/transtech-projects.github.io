import fs from 'node:fs'; import * as cheerio from 'cheerio';
const [,, dir, ...routes] = process.argv;
for (const f of routes) {
  const $ = cheerio.load(fs.readFileSync(`${dir}/routes/desktop/${f}.html`));
  const page = $('#root > div > div').first();
  console.log('\n##### ' + f + '  page=' + page.attr('class') + '  banner="' + $('.Banner .left').text().trim() + '"');
  const walk = (el, d) => {
    $(el).children().each((_, c) => {
      const cls = ($(c).attr('class') || '').trim().replace(/\s+/g, '.');
      if (/^(Navbar|Banner|Footer)$/.test(cls)) return;
      const own = $(c).contents().filter((_, n) => n.type === 'text').text().trim().replace(/\s+/g, ' ').slice(0, 40);
      const box = ($(c).attr('data-cap-box')||'').split(',').slice(0,3).join(','); const hid = $(c).attr('data-cap-hidden') ? ' HIDDEN' : '';
      const extra = c.tagName === 'img' ? ' src=' + ($(c).attr('src')||'').split('/').pop().replace(/\.[0-9a-f]{20}\./,'.').slice(0, 40) : c.tagName === 'a' ? ' href=' + $(c).attr('href') : '';
      const n = ['ul','ol','table'].includes(c.tagName) ? ` (${$(c).find('li,tr').length} items)` : '';
      console.log('  '.repeat(d) + c.tagName + (cls ? '.' + cls : '') + extra + n + ' [' + box + ']' + hid + (own ? ' "' + own + '"' : ''));
      if (!['ul','ol','table','p','h1','h2','h3','h4','span'].includes(c.tagName) && !/Sidebar|contact-details/.test(cls)) walk(c, d + 1);
    });
  };
  walk(page, 0);
}
