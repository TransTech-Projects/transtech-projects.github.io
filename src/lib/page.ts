import { site, pageByRoute, media, type Page, type Link } from './content';
import { PROFILE_PARENT } from './nav';

const navLabel = (href: string) => site.nav.find((n) => n.href === href)?.label;
const SECTION_ROOT: Record<string, string> = {
  about: '/about', services: '/services', products: '/products', customers: '/customers',
  showcase: '/showcase', success: '/success',
};

export type Crumb = { label: string; href?: string; sentence?: boolean };

export function pageTitle(p: Page): { title: string; sub?: string } {
  if (p.route === '/contact') return { title: navLabel('/contact')! };
  const parent = PROFILE_PARENT[p.route];
  if (parent) return { title: p.heading!, sub: pageByRoute.get(parent)!.heading };
  return { title: p.heading ?? p.banner };
}

export function crumbsFor(p: Page): Crumb[] {
  const crumbs: Crumb[] = [{ label: navLabel('/')!, href: '/', sentence: true }];
  const { title } = pageTitle(p);
  if (p.route === '/testimonial') {
    const t = site.homeSidebar.links.find((l) => l.href === '/testimonial')!;
    crumbs.push({ label: navLabel('/customers')!, href: '/customers', sentence: true }); // matches the menu it lives in
    crumbs.push({ label: t.label });
    return crumbs;
  }
  if (p.sidebar?.links.length) {
    const root = SECTION_ROOT[p.section];
    crumbs.push({ label: p.sidebar.heading, href: root && root !== p.route ? root : undefined, sentence: true });
  }
  const parent = PROFILE_PARENT[p.route];
  if (parent) crumbs.push({ label: pageByRoute.get(parent)!.heading!, href: parent });
  if (!p.sidebar?.links.length && p.route !== '/contact') {
    crumbs.push({ label: title });
    return crumbs;
  }
  crumbs.push({ label: p.route === '/contact' ? title : title, sentence: p.route === '/contact' });
  return crumbs;
}

const strip = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
export function description(p: Page): string {
  let text = '';
  if (p.home) text = p.home.paragraphs[0];
  else if (p.contact) text = `${p.contact.intro}. ${p.contact.items.map((i) => i.label + ' ' + i.lines.join(' ')).join(' ')}`;
  else if (p.gallery.length) text = `${p.heading}: ${p.gallery.map((g) => g.caption).join(', ')}`;
  else text = strip(p.html);
  if (text.length <= 158) return text;
  const cut = text.slice(0, 155);
  return cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

const sentence = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);
export function documentTitle(p: Page): string {
  if (p.route === '/') return 'Trans Tech Projects Pvt. Ltd. | Automation, Engineering, Drafting';
  const { title, sub } = pageTitle(p);
  // Pages that share a heading (e.g. "Scrubbing System" under Products, Showcase and Success stories) get their section added.
  const clash = [...pageByRoute.values()].some((o) => o.route !== p.route && pageTitle(o).title === title && pageTitle(o).sub === sub);
  const section = clash && p.sidebar?.heading && !/^(products|services)$/.test(p.section) ? sentence(p.sidebar.heading) : '';
  return [sentence(title), sub, section].filter(Boolean).join(' – ') + ' | Trans Tech Projects Pvt. Ltd.';
}

export const idByFile = (file: string) => {
  const e = Object.values(media).find((m) => m.file === file);
  if (!e) throw new Error('No media file ' + file);
  return e.id;
};

/** Company-history list: set each year in its own column. Text is unchanged. */
export function timeline(html: string): string {
  return html
    .replace('<ul>', '<ul class="timeline">')
    .replace(/<li>(.*?)<\/li>/g, (_m, inner: string) => {
      const m = inner.match(/^(\d{4}(?: \/ \d{4})*)( - )([\s\S]*)$/);
      return m
        ? `<li><span class="yr">${m[1]}</span><span><span class="sep">${m[2]}</span>${m[3]}</span></li>`
        : `<li><span class="yr"></span><span>${inner}</span></li>`;
    });
}

/** Tables: two-column role tables stack on small screens; others scroll sideways. */
export function tables(html: string): string {
  return html.replace(/<table>([\s\S]*?)<\/table>/g, (_m, inner: string) => {
    const heads = [...inner.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((h) => h[1].replace(/<[^>]+>/g, ''));
    const hasSpans = /rowspan|colspan/.test(inner);
    if (hasSpans || !heads.length) return `<section class="table-scroll" aria-label="${heads.join(', ') || 'Table'}" tabindex="0"><table>${inner}</table></section>`;
    const body = inner.replace(/<tr>([\s\S]*?)<\/tr>/g, (row: string, cells: string) => {
      if (cells.includes('<th')) return row;
      let i = 0;
      return '<tr>' + cells.replace(/<td>/g, () => `<td data-label="${heads[i++] ?? ''}">`) + '</tr>';
    });
    return `<table class="stack-table">${body}</table>`;
  });
}

export type { Link };
