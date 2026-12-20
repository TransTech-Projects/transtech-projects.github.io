import fs from 'node:fs';
import path from 'node:path';

export const BASE = (process.env.BASE_URL || 'http://localhost:4321/transtech-website').replace(/\/$/, '');
export const BASE_PATH = new URL(BASE).pathname.replace(/\/$/, '');

type Unit = string;
export type Expected = {
  routes: Record<string, {
    content: Unit[];
    chrome: { nav: Unit[]; banner: Unit[]; sidebar: Unit[]; footer: Unit[] };
    placeholders: string[];
    banner: string;
    links: { href: string; target: string; region: string; text: string }[];
    images: { light: { id: string; region: string }[]; dark: { id: string; region: string }[] };
  }>;
  images: Record<string, { file: string; width: number; height: number; path: string }>;
  corpus: string[];
};
const HERE = path.dirname(new URL(import.meta.url).pathname);
export const expected: Expected = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures/original/expected.json'), 'utf8'));
export const ROUTES = Object.keys(expected.routes);
export const pageUrl = (route: string) => BASE + (route === '/' ? '/' : route + '/');

/** Strict normaliser: Unicode compatibility forms, quotes, dashes, invisible characters, whitespace runs. */
export const N = (s: string) =>
  s.normalize('NFKC')
    .replace(/[­​-‍⁠﻿]/g, '')
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“-‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
/** Loose normaliser: as N, without any whitespace (block boundaries do not always carry spaces). */
export const L = (s: string) => N(s).replace(/\s/g, '');
export const count = (hay: string, needle: string) => {
  if (!needle) return 0;
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
};

/** Links compared as `int:/path` (no base, no trailing slash) or the full external URL. */
export function normOld(h: string): string {
  if (/^(https?:|mailto:|tel:)/.test(h)) return h;
  const p = h.split('#')[0].replace(/\/+$/, '') || '/';
  return 'int:' + p;
}
export function normNew(h: string): string {
  if (/^(https?:|mailto:|tel:)/.test(h)) return h;
  if (h.startsWith('#')) return h;
  let p = h.split('#')[0];
  if (BASE_PATH && (p === BASE_PATH || p.startsWith(BASE_PATH + '/'))) p = p.slice(BASE_PATH.length);
  else if (BASE_PATH && p.startsWith('/')) return 'ESCAPES_BASE:' + p;
  return 'int:' + (p.replace(/\/+$/, '') || '/');
}

export async function scrollThrough(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    const h = document.documentElement.scrollHeight;
    for (let y = 0; y < h; y += Math.max(400, innerHeight * 0.8)) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
    window.scrollTo(0, 0);
  });
}
