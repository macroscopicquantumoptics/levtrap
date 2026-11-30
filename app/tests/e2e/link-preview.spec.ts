/**
 * Link previews (#112): the exported page carries a full title, Open Graph
 * and Twitter tags with absolute addresses on the public site, and icons;
 * the files they name are in the export.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PREVIEW_IMAGE, SITE_TITLE, siteUrl } from "../../src/lib/site";
import { BASE } from "./ports";

const html = () => readFileSync("out/index.html", "utf8");

/** The content of <meta property|name="key">. */
function meta(page: string, key: string): string | null {
  const m = page.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));
  return m ? m[1] : null;
}

test("the exported page has link-preview tags with absolute addresses", () => {
  const page = html();
  const site = siteUrl(BASE, process.env.SITE_ORIGIN || undefined);
  expect(page).toContain(`<title>${SITE_TITLE}</title>`);
  expect(meta(page, "og:title")).toBe(SITE_TITLE);
  expect(meta(page, "og:description")).toBeTruthy();
  expect(meta(page, "description")).toBe(meta(page, "og:description"));
  expect(meta(page, "og:type")).toBe("website");
  expect(meta(page, "og:url")).toBe(site.href);
  const image = new URL(PREVIEW_IMAGE.path, site).href;
  expect(image).toMatch(/^https:\/\//);
  expect(meta(page, "og:image")).toBe(image);
  expect(meta(page, "og:image:width")).toBe("1200");
  expect(meta(page, "og:image:height")).toBe("630");
  expect(meta(page, "twitter:card")).toBe("summary_large_image");
  expect(meta(page, "twitter:image")).toBe(image);
});

test("the preview image and the icons are served", async ({ page, request }) => {
  await page.goto("./?preset=tweezer");
  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) =>
    links.map((l) => ({ rel: l.getAttribute("rel"), type: l.getAttribute("type"), href: (l as HTMLLinkElement).href })),
  );
  expect(icons.map((i) => i.type).sort()).toEqual(["image/png", "image/svg+xml", "image/x-icon"]);
  expect(icons.filter((i) => i.rel === "apple-touch-icon")).toHaveLength(1);
  for (const icon of icons) {
    expect(icon.href.startsWith(new URL(`${BASE}/`, page.url()).href), icon.href).toBe(true);
    const res = await request.get(icon.href);
    expect(res.status(), icon.href).toBe(200);
  }
  // og:image points at the public site; the same file is in this export
  const res = await request.get(PREVIEW_IMAGE.path);
  expect(res.status()).toBe(200);
  const png = await res.body();
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([PREVIEW_IMAGE.width, PREVIEW_IMAGE.height]);
});
