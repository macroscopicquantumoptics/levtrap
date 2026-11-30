import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readLinkFragment } from "../src/screen/files/setupText.ts";
import { SITE_TITLE } from "../src/lib/site.ts";
import { LENS_SETUP, writeRedirects } from "./redirects.ts";

test("the old site's addresses lead to the app", () => {
  const out = mkdtempSync(join(tmpdir(), "levtrap-redirects-"));
  assert.deepEqual(writeRedirects(out, "/levtrap"), ["next/index.html", "classic/index.html", "lens.html"]);
  const next = readFileSync(join(out, "next/index.html"), "utf8");
  assert.match(next, /location\.replace\("\/levtrap\/" \+ location\.search \+ location\.hash\)/);
  assert.match(next, /<meta http-equiv="refresh" content="0; url=\/levtrap\/">/);
  const lens = readFileSync(join(out, "lens.html"), "utf8");
  // the query (e.g. ?backend=local) goes before the setup's fragment
  const m = /location\.replace\("(\/levtrap\/)" \+ location\.search \+ "(#setup=[^"]+)"\)/.exec(lens)!;
  assert.ok(m, lens);
  const target = m[1] + m[2];
  // the link opens the lens-tilt page's start: the asphere, tilted
  const opened = readLinkFragment(target.slice(target.indexOf("#")));
  assert.ok(opened?.ok, JSON.stringify(opened));
  if (opened?.ok) assert.deepEqual(opened.setup, LENS_SETUP);
});

test("a shared link to an old address shows the app's preview card and icon (#112)", () => {
  const out = mkdtempSync(join(tmpdir(), "levtrap-redirects-"));
  writeRedirects(out, "/levtrap");
  for (const page of ["next/index.html", "classic/index.html", "lens.html"]) {
    const html = readFileSync(join(out, page), "utf8");
    const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(html)?.[1];
    assert.equal(meta("og:title"), SITE_TITLE, page);
    assert.equal(meta("og:url"), "https://macroscopicquantumoptics.github.io/levtrap/", page);
    assert.equal(meta("og:image"), "https://macroscopicquantumoptics.github.io/levtrap/og-image.png", page);
    assert.equal(meta("twitter:card"), "summary_large_image", page);
    assert.match(meta("og:description") ?? "", /Paul/, page);
    assert.match(html, /<link rel="icon" href="\/levtrap\/icon\.svg" type="image\/svg\+xml">/, page);
    assert.match(html, /<link rel="icon" href="\/levtrap\/favicon\.ico"/, page);
    assert.match(html, /<link rel="apple-touch-icon" href="\/levtrap\/apple-icon\.png">/, page);
  }
  // another origin for a build served elsewhere
  writeRedirects(out, "/x", "https://example.org");
  assert.match(readFileSync(join(out, "next/index.html"), "utf8"), /<meta property="og:image" content="https:\/\/example\.org\/x\/og-image\.png">/);
});
