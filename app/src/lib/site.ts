/**
 * Where the site lives and how a shared link to it looks (#112): og:image
 * and og:url must be absolute. The Pages workflow builds with
 * BASE_PATH=/<repository>, so the public address is the GitHub Pages origin
 * plus the base path. SITE_ORIGIN overrides the origin for a build served
 * elsewhere.
 */
export const SITE_ORIGIN = "https://macroscopicquantumoptics.github.io";

/** The site's address with a trailing slash, e.g. https://macroscopicquantumoptics.github.io/levtrap/ */
export function siteUrl(basePath: string, origin: string = SITE_ORIGIN): URL {
  const base = basePath.replace(/\/+$/, "");
  return new URL(`${base}/`, origin.replace(/\/+$/, ""));
}

export const SITE_NAME = "levtrap";
export const SITE_TITLE = "levtrap: optical and Paul traps for levitated particles, in your browser";
export const SITE_DESCRIPTION =
  "Trap frequencies, depth, recoil heating and detection efficiency for a levitated sphere in optical, Paul and hybrid traps, from the numbers in your lab (nm, mW, mbar, NA). Mie theory from the Optical Tweezers Toolbox, run in your browser.";

/** The link-preview picture in public/: the tweezer preset as the scene draws it (scripts/preview-image.mjs). */
export const PREVIEW_IMAGE = {
  path: "og-image.png",
  width: 1200,
  height: 630,
  alt: "A particle held at the focus of a laser beam, as levtrap draws it",
};

/** The source, and the README's "How to cite" section on the main branch (Help → About links to it). */
export const REPO_URL = "https://github.com/macroscopicquantumoptics/levtrap";
/** The Python package's docs (mkdocs.yml, served beside the app by pages.yml, #166). */
export const DOCS_URL = `${SITE_ORIGIN}/levtrap/docs/`;
export const CITE_URL = `${REPO_URL}/blob/main/README.md#how-to-cite`;
