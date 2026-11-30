import type { Metadata } from "next";
import localFont from "next/font/local";
import { PREVIEW_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, siteUrl } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Self-hosted (SIL OFL 1.1, licences in src/fonts/)
const plex = localFont({
  src: "../fonts/ibm-plex-sans-latin-wght-normal.woff2",
  variable: "--font-plex",
  weight: "100 700",
  display: "swap",
});
const mono = localFont({
  src: "../fonts/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jbmono",
  weight: "100 800",
  display: "swap",
});

// Link previews (#112): absolute addresses from the site's public URL. icon.svg
// and apple-icon.png are file conventions next to this file; Next adds the base
// path to them. favicon.ico is in public/ with its own link below: with a base
// path, Next under Turbopack does not recognise app/favicon.ico as the favicon
// and leaves its link out.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const site = siteUrl(basePath, process.env.SITE_ORIGIN || undefined);
const image = { url: PREVIEW_IMAGE.path, width: PREVIEW_IMAGE.width, height: PREVIEW_IMAGE.height, alt: PREVIEW_IMAGE.alt, type: "image/png" };

export const metadata: Metadata = {
  metadataBase: site,
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: site.href,
    images: [image],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [image] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" className={`${plex.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="icon" href={`${basePath}/favicon.ico`} sizes="16x16 32x32 48x48" type="image/x-icon" />
      </head>
      <body>{children}</body>
    </html>
  );
}
