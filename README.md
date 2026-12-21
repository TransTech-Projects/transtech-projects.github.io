# Trans Tech Projects — website redesign

A redesign of [transtechprojects.com](https://www.transtechprojects.com/) for Trans Tech Projects Pvt. Ltd. Every page, link, image
and word of the current site is kept; the presentation, navigation and engineering behind it are new.

**Preview:** https://transtech-projects.github.io/ (marked `noindex`, with a banner pointing to the official site)

Code: [sahiljoshi515/transtech-website-renew](https://github.com/sahiljoshi515/transtech-website-renew). The preview is published from the mirror
[TransTech-Projects/transtech-projects.github.io](https://github.com/TransTech-Projects/transtech-projects.github.io); the workflow
builds and tests in both and deploys only from the mirror.

![Home page, light theme](docs/home.png)

![Showcase gallery, blueprint (dark) theme](docs/showcase-dark.png)

## What changed

- **Design.** An "engineering drawing" identity: the home page is framed like a drawing sheet (zone markers, title block),
  inner pages open with a title block and breadcrumbs, and the footer is the drawing's title block. Logo indigo and
  safety orange on drafting paper; a blueprint dark mode (the original site's sun toggle, now remembered between visits).
  Typeface: Archivo (wide cuts for display lettering).
- **Navigation.** Every sub-page is one click away from the header (mega menus on desktop, an accordion menu on phones),
  each section has a sticky index, and every page has breadcrumbs. Previously sub-pages were reachable only from sidebars.
- **Showcase.** Galleries with captions and a full-screen viewer (keyboard, swipe); page images and the offshore
  infographic open full size too.
- **Speed and quality.** Static HTML, responsive WebP images (the 18.5 MB of originals ship as small, sharp renditions),
  self-hosted fonts, no layout shift. Lighthouse (mobile): performance 99–100, accessibility 100, best practices 100.
- **Accessibility.** Real headings and landmarks, labelled form fields with per-field error messages, keyboard-operable
  menus and viewer (the open mobile menu is modal), visible focus, no clipping at 400% zoom, reduced-motion support,
  alt text on content images; axe reports no serious or critical issues.

## Content fidelity

`tests/fixtures/original/expected.json` is extracted from a capture of the live site, independently of the importer.
The test suite fails if any original text, link (including `target="_blank"`) or image is missing from its page, or if
visible text appears that is not on the original site (apart from a short reviewed list such as the preview banner).
`tools/test-images.mjs` checks each served image against its original pixel data.

Original wording is kept exactly, including these spellings, which the client may want to correct:
"All fileds are required to send mail" (contact form message), "Should posses passport" (careers),
"Thanks you for quality work", "staying late to for programming support" (testimonials),
"We consistently thrive to deliver", "proven to be a cost effective for" (home), "We have a devised a specific way",
"keep update about", "both organizations gets familiar", "non availability" (offshore model),
"Chemical Manufacture Plant" (success story heading), "upto 12 resources" (engineering firm), "additions in to existing",
"Remote I/OSCADA" (experience profiles). The route `/showcase/showcoustomdesign` is kept as is so existing links work.

### Design decisions that differ from the original

- The original shipped a second, navy set of the six service icons for its dark mode. On the blueprint (dark) theme those
  tiles disappear into the background, so the orange icons are used in both themes. All other images, including the dark
  25-year emblem and the logo the original used on its orange banner, are shown.
- "Contact us" is the header's main button and "Showcase" (a button on every original page) is in the main menu;
  every original page still has its own Showcase button where it had one.
- On the preview the contact form validates but sends nothing: a valid submit only shows a notice with the company's
  e-mail address. Production mode sends to the endpoint the current site uses (see below).
- The contact form states that all fields are required and names any that are missing; the original message
  ("All fileds are required to send mail") is kept as its first sentence.

### Issues on the live site that were kept unchanged

- The certificate link `/TTPLISOCERTUPTO17-JUL-2020.pdf` (About › Quality) is broken on the live site: the file is not on
  the server. Upload the PDF to the site root and the link works.
- The careers e-mail address `hr@transtechprojects.com` links to `/careers` rather than to an e-mail address.
- `/services/profile3d` existed but nothing linked to it; it is now listed under Services › Experience Profile.

## Project layout

```
src/content/pages/*.json   one file per original route (imported text, links, image ids)
src/content/site.json      navigation, contact details, footer, brand images
src/assets/media/          the original images (BMPs converted losslessly to PNG)
src/components, layouts    Astro components; src/styles/global.css holds the design system
tools/                     capture, import, verification, Lighthouse and image-fidelity scripts
tests/                     Playwright: parity, smoke, interactions, accessibility
```

## Commands

Requires Node 24 (`.nvmrc`).

```sh
npm ci
npm run build          # static site in dist/
npm run serve          # serve dist/ like GitHub Pages at http://localhost:4321/
npm run check          # links/secret scan, HTML validation, Playwright (Chrome, Pixel 7, Firefox, WebKit, iPhone)
CAPTURE_DIR=<capture>/extracted npm run test:images   # served images vs. the captured originals
npm run lighthouse     # Lighthouse on representative pages
```

## Going live on transtechprojects.com

1. Build in production mode at the domain root:
   `SITE_URL=https://www.transtechprojects.com BASE_PATH=/ PUBLIC_SITE_MODE=production PUBLIC_CONTACT_ENDPOINT='<full endpoint URL including its code>' npm run build`
   Production mode removes the preview banner and `noindex`, adds canonical URLs, enables the existing StatCounter
   analytics (only on transtechprojects.com) and sends the contact form to the endpoint the current site uses.
   The endpoint URL is supplied at build time and is never committed. The current site already exposes this
   endpoint's access key in its public JavaScript, so rotate the key, and ideally route the form through a small
   server-side relay, before going live; any key placed in a web page can be read by visitors.
2. Upload the contents of `dist/` to the web root. Each route is a folder with an `index.html`, so `/about` and the
   other existing addresses keep working on any static host.

Content, logos and images © Trans Tech Projects Pvt. Ltd., used with permission. No licence is granted for them by
this repository.
