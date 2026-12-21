// @ts-check
import { defineConfig } from 'astro/config';

// SITE_URL and BASE_PATH come from actions/configure-pages in CI.
// Preview (GitHub Pages, organization site): https://transtech-projects.github.io at the root
// Production (transtechprojects.com): SITE_URL=https://www.transtechprojects.com BASE_PATH=/
const site = process.env.SITE_URL || 'https://transtech-projects.github.io';
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  build: { format: 'directory', assets: '_assets' },
  compressHTML: true,
  devToolbar: { enabled: false },
  markdown: { smartypants: false },
});
