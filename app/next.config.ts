import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import { gitBuild, pyprojectVersion, type BuildVersion } from "./scripts/version.ts";

/**
 * Static export, served from a sub-path on GitHub Pages.
 *
 *   BASE_PATH=/levtrap/next npm run build   ->  out/, served at /levtrap/next/
 *   npm run build                           ->  out/, served at /
 *
 * The base path is baked into the bundle at build time, and so is the build
 * of the staged wheel (`npm run wheel` writes public/wheels/manifest.json):
 * the screen compares it with the build the worker installed (#96,
 * src/engine/build.ts). No wheel staged: no build, no comparison.
 *
 * Baked in too: the build string of the code (#111, scripts/version.ts),
 * "0.1.0+c48e3c4", and its full commit, as NEXT_PUBLIC_LEVTRAP_VERSION and
 * NEXT_PUBLIC_LEVTRAP_COMMIT (read in src/lib/version.ts). They come from the
 * staged wheel's manifest, so the page names the same build as the wheel it
 * loads. With no wheel staged, they come from git and pyproject.toml.
 */
const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");

function stagedManifest(): { build?: unknown; version?: unknown; commit?: unknown } {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "public", "wheels", "manifest.json"), "utf8"));
  } catch {
    return {};
  }
}

const manifest = stagedManifest();

function levtrapVersion(): BuildVersion {
  if (typeof manifest.version === "string" && manifest.version) {
    return { version: manifest.version, commit: typeof manifest.commit === "string" ? manifest.commit : "" };
  }
  const repo = join(process.cwd(), "..");
  try {
    return gitBuild(pyprojectVersion(readFileSync(join(repo, "pyproject.toml"), "utf8")), repo);
  } catch {
    return { version: "", commit: "" };
  }
}

const levtrap = levtrapVersion();

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_ENGINE_BUILD: typeof manifest.build === "string" ? manifest.build : "",
    NEXT_PUBLIC_LEVTRAP_VERSION: levtrap.version,
    NEXT_PUBLIC_LEVTRAP_COMMIT: levtrap.commit,
  },
  images: { unoptimized: true },
  // The screen has controls in every corner; the dev badge would sit on one of them.
  devIndicators: false,
};

export default nextConfig;
