import { site, pageByRoute, type Link } from './content';

export type MenuCol = { heading: string; profile?: boolean; links: (Link & { icon?: string; iconDark?: string })[] };

const shortcutFor = (href: string) => site.shortcuts.find((s) => s.href === href);

/** Experience-profile pages and the page each belongs to (from the sidebar links and banner titles of the live site). */
export const PROFILE_PARENT: Record<string, string> = {
  '/services/autoprofile': '/services',
  '/services/engprofile': '/services/detailengineering',
  '/services/profile3d': '/services/modeling',
  '/products/scrubbingprofile': '/products',
  '/products/columnprofile': '/products/columninternals',
  '/products/controlpanelprofile': '/products/controlpanels',
};
const profileLinks = (prefix: string): Link[] =>
  Object.entries(PROFILE_PARENT)
    .filter(([p]) => p.startsWith(prefix))
    .map(([p, parent]) => ({ label: pageByRoute.get(parent)!.heading!, href: p }));
const experienceHeading = pageByRoute.get('/services/autoprofile')!.heading!; // "Experience Profile"

const sec = site.sections as Record<string, { heading: string; links: Link[] }>;
export const MENUS: Record<string, MenuCol[]> = {
  '/about': [{ heading: sec.about.heading, links: sec.about.links }],
  '/services': [
    { heading: sec.services.heading, links: sec.services.links.map((l) => ({ ...l, icon: shortcutFor(l.href)?.icon, iconDark: shortcutFor(l.href)?.iconDark })) },
    { heading: experienceHeading, profile: true, links: profileLinks('/services/') },
  ],
  '/products': [
    { heading: sec.products.heading, links: sec.products.links },
    { heading: experienceHeading, profile: true, links: profileLinks('/products/') },
  ],
  '/customers': [
    { heading: sec.customers.heading, links: sec.customers.links },
    { heading: site.homeSidebar.heading, links: site.homeSidebar.links },
  ],
};

/** The nav item a route belongs to. */
export function navOwner(route: string): string {
  if (route === '/') return '/';
  const first = '/' + route.split('/')[1];
  if (first === '/success' || first === '/testimonial') return '/customers';
  return first;
}
