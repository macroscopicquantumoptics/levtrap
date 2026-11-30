/**
 * Redirect pages for the old site's URLs, written into the app's static
 * export (E2, issue #24). The app is served at the site's root:
 *
 *   next/index.html     -> the app   (the preview address of levtrap 2)
 *   classic/index.html  -> the app   (where the old site stayed until it was retired)
 *   lens.html           -> the app, opened on the tilted asphere (E1)
 *
 * The query and fragment are kept, so a link with ?backend=local still works.
 * Link unfurlers do not follow a meta refresh, so each page carries the
 * app's own preview tags and icons (#112): a shared link to next/ shows
 * the same card as one to the site.
 *   node scripts/redirects.ts out /levtrap
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SETUP } from "../src/engine/setup.ts";
import type { Setup } from "../src/engine/types.ts";
import { PREVIEW_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN, SITE_TITLE, siteUrl } from "../src/lib/site.ts";
import { linkFragment } from "../src/screen/files/setupText.ts";

/** The lens-tilt page's start: the tweezer focused by the 354330-C, tilted 1° about y. */
export const LENS_SETUP: Setup = {
  ...DEFAULT_SETUP,
  trap: {
    fields: DEFAULT_SETUP.trap.fields.map((f) =>
      f.kind === "beam" ? { ...f, wavelength: 1.55e-6, focus: { kind: "asphere", lens: "354330-C", beam_diameter: 5e-3, tilt_deg: [0, 1], decentre: [0, 0] } } : f,
    ),
  },
};

/** Text for an HTML attribute or element. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The link-preview tags and icons of the app (layout.tsx), for the site at `site` (absolute, with a trailing slash). */
export function previewTags(site: URL): string {
  const image = new URL(PREVIEW_IMAGE.path, site).href;
  const root = site.pathname;
  return [
    `<meta name="description" content="${esc(SITE_DESCRIPTION)}">`,
    `<meta property="og:title" content="${esc(SITE_TITLE)}">`,
    `<meta property="og:description" content="${esc(SITE_DESCRIPTION)}">`,
    `<meta property="og:url" content="${esc(site.href)}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:width" content="${PREVIEW_IMAGE.width}">`,
    `<meta property="og:image:height" content="${PREVIEW_IMAGE.height}">`,
    `<meta property="og:image:alt" content="${esc(PREVIEW_IMAGE.alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(SITE_TITLE)}">`,
    `<meta name="twitter:description" content="${esc(SITE_DESCRIPTION)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<link rel="icon" href="${esc(root)}favicon.ico" sizes="16x16 32x32 48x48">`,
    `<link rel="icon" href="${esc(root)}icon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${esc(root)}apple-icon.png">`,
  ].join("\n");
}

/**
 * A page that sends the browser on to `path` (absolute), keeping the query.
 * With `fragment` the page lands there; otherwise the request's own fragment is kept.
 * With `site`, the page carries the app's preview tags and icons.
 */
export function redirectPage(path: string, fragment: string | null, what: string, site?: URL): string {
  const target = esc(`${path}${fragment ?? ""}`);
  const go = `${JSON.stringify(path)} + location.search + ${fragment ? JSON.stringify(fragment) : "location.hash"}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${site ? esc(SITE_TITLE) : SITE_NAME}</title>
<meta http-equiv="refresh" content="0; url=${target}">
<link rel="canonical" href="${target}">
${site ? `${previewTags(site)}\n` : ""}<script>location.replace(${go});</script>
</head>
<body>
<p>${what} <a href="${target}">Open levtrap</a>.</p>
</body>
</html>
`;
}

export function writeRedirects(outDir: string, basePath: string, origin: string = SITE_ORIGIN): string[] {
  const root = `${basePath.replace(/\/+$/, "")}/`;
  const site = siteUrl(basePath, origin);
  const pages: [string, string | null, string][] = [
    ["next/index.html", null, "levtrap 2 has moved to the site's main address."],
    ["classic/index.html", null, "The classic site has been retired; everything it did is in levtrap now (docs/PARITY.md in the repository)."],
    ["lens.html", linkFragment(LENS_SETUP), "The lens-tilt page is now a lens of the main screen: Lens → Asphere 354330-C."],
  ];
  for (const [path, fragment, what] of pages) {
    mkdirSync(join(outDir, path, ".."), { recursive: true });
    writeFileSync(join(outDir, path), redirectPage(root, fragment, what, site));
  }
  return pages.map(([p]) => p);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) {
  const [outDir = "out", basePath = ""] = process.argv.slice(2);
  // the same origin as the app's own tags (layout.tsx)
  console.log(`wrote ${writeRedirects(outDir, basePath, process.env.SITE_ORIGIN || undefined).join(", ")} into ${outDir}`);
}
