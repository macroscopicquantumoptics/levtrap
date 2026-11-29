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

// Link previews (#112): absolute addresses from the site's public URL. The
// icons are file conventions next to this file (icon.svg, favicon.ico,
// apple-icon.png); Next adds the base path to them.
const site = siteUrl(process.env.NEXT_PUBLIC_BASE_PATH ?? "", process.env.SITE_ORIGIN || undefined);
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
      </head>
      <body>{children}</body>
    </html>
  );
}
