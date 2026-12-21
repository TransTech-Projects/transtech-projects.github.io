import siteJson from '../content/site.json';
import mediaJson from '../content/media.json';
import altJson from '../content/alt.json';
import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

export type Link = { label: string; href: string };
export type Page = {
  route: string;
  slug: string;
  section: string;
  banner: string;
  bannerLines: string[];
  heading?: string;
  html: string;
  sidebar?: { heading: string; links: Link[]; profile: Link | null };
  showcase?: Link;
  aside: { id: string }[];
  gallery: { id: string; caption: string }[];
  inlineImages: string[];
  home?: { paragraphs: string[]; celebrate: string; celebrateText: string };
  contact?: {
    intro: string;
    fields: { tag: string; name: string; type: string | null; placeholder: string; required: boolean }[];
    submit: string;
    company: string;
    items: { label: string; lines: string[] }[];
  };
};
export type MediaEntry = { id: string; file: string; width: number; height: number; origUrl: string; seenOn: string[]; trimmed?: { file: string; width: number; height: number } };

export const site = siteJson;
export const media = mediaJson as Record<string, MediaEntry>;
const alts = altJson as Record<string, string>;

const pageModules = import.meta.glob<Page>('../content/pages/*.json', { eager: true, import: 'default' });
export const pages: Page[] = Object.values(pageModules);
export const pageByRoute = new Map(pages.map((p) => [p.route, p]));
export function getPage(route: string): Page {
  const p = pageByRoute.get(route);
  if (!p) throw new Error('No page for ' + route);
  return p;
}

export const MODE = (import.meta.env.PUBLIC_SITE_MODE ?? 'preview') as 'preview' | 'production';
export const IS_PREVIEW = MODE !== 'production';

/** Internal route or file path -> URL under the deployment base. Directory routes get a trailing slash. */
export function url(href: string): string {
  if (/^(https?:|mailto:|tel:|#)/.test(href)) return href;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  if (href === '/' || href === '') return base + '/';
  const [path, hash = ''] = href.split('#');
  const withSlash = /\.[a-z0-9]{2,5}$/i.test(path) || path.endsWith('/') ? path : path + '/';
  return base + withSlash + (hash ? '#' + hash : '');
}

/** True when `route` is the current page or one of its sub-pages (section match for nav). */
export const sectionOfRoute = (route: string) => (route === '/' ? 'home' : route.split('/')[1]);

// ---------------- images ----------------
const files = import.meta.glob<{ default: ImageMetadata }>('../assets/media/*', { eager: true });
const trimmedFiles = import.meta.glob<{ default: ImageMetadata }>('../assets/trimmed/*', { eager: true });
export function mediaSrc(id: string, trim = false): { entry: MediaEntry; src: ImageMetadata; width: number; height: number } {
  const entry = media[id];
  if (!entry) throw new Error('Unknown media id ' + id);
  if (trim && entry.trimmed) {
    const mod = trimmedFiles[`../assets/trimmed/${entry.trimmed.file}`];
    if (!mod) throw new Error('Missing trimmed file ' + entry.trimmed.file);
    return { entry, src: mod.default, width: entry.trimmed.width, height: entry.trimmed.height };
  }
  const mod = files[`../assets/media/${entry.file}`];
  if (!mod) throw new Error('Missing media file ' + entry.file);
  return { entry, src: mod.default, width: entry.width, height: entry.height };
}
// Showcase images reuse their visible caption as alt text wherever else they appear.
const captionById = new Map<string, string>();
for (const p of pages) for (const g of p.gallery) if (!captionById.has(g.id)) captionById.set(g.id, g.caption);
export const altFor = (id: string, fallback = '') => alts[id] ?? captionById.get(id) ?? fallback;

const WIDTHS = [160, 240, 360, 480, 640, 800, 1024, 1280, 1600, 2048];
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export type ImgOpts = {
  sizes: string;
  alt?: string;
  cls?: string;
  loading?: 'lazy' | 'eager';
  priority?: boolean;
  maxWidth?: number;
  trim?: boolean;
};

/** Responsive WebP <img> HTML for a media id. Every image carries data-media for the parity tests. */
export async function imgHtml(id: string, o: ImgOpts): Promise<string> {
  const { src, width, height } = mediaSrc(id, o.trim);
  const cap = Math.min(width, o.maxWidth ?? 2048);
  const widths = [...new Set([...WIDTHS.filter((w) => w < cap), cap])];
  // Small PNG graphics (button artwork, badges with text) stay lossless; everything else is WebP.
  const lossless = /\.png$/i.test(mediaSrc(id).entry.file) && width * height < 60_000;
  const r = await getImage({ src, widths, format: lossless ? 'png' : 'webp', quality: 86 });
  const alt = o.alt ?? altFor(id);
  const lazy = o.priority ? 'eager' : (o.loading ?? 'lazy');
  return `<img src="${r.src}" srcset="${r.srcSet.attribute}" sizes="${o.sizes}" width="${width}" height="${height}" alt="${escAttr(alt)}" loading="${lazy}" decoding="async"${o.priority ? ' fetchpriority="high"' : ''} data-media="${id}"${o.cls ? ` class="${o.cls}"` : ''}>`;
}

/** URL of a large WebP rendition (used as the lightbox target). */
export async function largeUrl(id: string, max = 2048): Promise<string> {
  const { entry, src } = mediaSrc(id);
  const r = await getImage({ src, width: Math.min(entry.width, max), format: 'webp', quality: 85 });
  return r.src;
}

/** Replace <ttpl-media> placeholders in imported HTML with responsive images. */
export async function renderBody(html: string): Promise<string> {
  const ids = [...html.matchAll(/<ttpl-media id="([0-9a-f]{12})"><\/ttpl-media>/g)].map((m) => m[1]);
  const rendered = new Map<string, string>();
  let first = true;
  for (const id of new Set(ids)) {
    const { entry } = mediaSrc(id);
    const img = await imgHtml(id, { sizes: `(min-width: 72rem) min(${Math.min(entry.width, 760)}px, 44rem), 92vw`, loading: first ? 'eager' : 'lazy' });
    first = false;
    // Large drawings and infographics open full size in the lightbox.
    const body = entry.width > 1200 ? `<a href="${await largeUrl(id, 3000)}" data-lightbox="inline-${id}" data-caption="${escAttr(altFor(id))}" aria-haspopup="dialog">${img}</a>` : img;
    rendered.set(id, `<figure class="inline-figure" style="--w:${entry.width}px">${body}</figure>`);
  }
  // Links that wrap a single image keep the image as a plain <img> (a <figure> may not sit inside <a> in phrasing contexts)
  let out = html.replace(/<a ([^>]+)><ttpl-media id="([0-9a-f]{12})"><\/ttpl-media><\/a>/g, (_m, attrs, id) =>
    `<a ${attrs} class="image-link">${rendered.get(id)!.replace(/^<figure[^>]*>|<\/figure>$/g, '')}</a>`);
  out = out.replace(/<ttpl-media id="([0-9a-f]{12})"><\/ttpl-media>/g, (_m, id) => rendered.get(id)!);
  // Links that open a new tab say so to screen readers
  // (via aria-label, so the visible text stays exactly the original)
  out = out.replace(/<a ([^>]*target="_blank"[^>]*)>([\s\S]*?)<\/a>/g, (_m, attrs: string, inner: string) => {
    const name = inner.replace(/<[^>]+>/g, '').trim() || (inner.match(/alt="([^"]*)"/)?.[1] ?? '');
    return `<a ${attrs} aria-label="${name} (opens in a new tab)">${inner}</a>`;
  });
  // Internal links from the original content get the deployment base (generated asset URLs already have it)
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  out = out.replace(/href="(\/[^"]*)"/g, (m, h: string) => (base && (h === base || h.startsWith(base + '/')) ? m : `href="${url(h)}"`));
  return out;
}

/** Wrap each h2 and the content that follows it in a <section class="block"> so long pages can be laid out in groups. */
export function groupBlocks(html: string): string {
  const parts = html.split(/(?=<h2>)/);
  return parts.map((p) => (p.startsWith('<h2>') ? `<section class="block">${p}</section>` : p ? `<div class="block-intro">${p}</div>` : '')).join('');
}

/** Turn imported testimonial markup (<p>quote</p><p class="cite">…</p>) into figures. */
export function testimonials(html: string): { quote: string; cite: string }[] {
  const out: { quote: string; cite: string }[] = [];
  const re = /<p>(.*?)<\/p><p class="cite">(.*?)<\/p>/g;
  for (const m of html.matchAll(re)) out.push({ quote: m[1], cite: m[2].replace(/<\/?em>/g, '') });
  return out;
}

export const nav = site.nav as Link[];
export const SECTION_OF_NAV: Record<string, string> = { '/about': 'about', '/services': 'services', '/products': 'products', '/customers': 'customers' };
