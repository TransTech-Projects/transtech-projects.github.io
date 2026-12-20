import fs from 'node:fs'; import * as cheerio from 'cheerio';
const [,, dir, route, sel, max] = process.argv;
const $ = cheerio.load(fs.readFileSync(`${dir}/routes/desktop/${route}.html`));
$('*').each((_, e) => { for (const a of Object.keys(e.attribs || {})) if (a.startsWith('data-cap-') && a !== 'data-cap-font' || a === 'style') $(e).removeAttr(a); });
$('[data-cap-font]').each((_, e) => { const [w, s] = $(e).attr('data-cap-font').split('|'); $(e).removeAttr('data-cap-font'); if (+w >= 600 || s === 'italic') $(e).attr('F', w + s[0]); });
$(sel).each((_, e) => console.log($.html(e).slice(0, +max || 3000) + '\n---'));
