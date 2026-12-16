import type { Metadata, Viewport } from "next";
import { body, display, mono } from "./fonts";
import "./globals.css";

const url = process.env.NEXT_PUBLIC_SITE_URL || "https://storymap-iota.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { default: "Storymap: the story bible for writers", template: "%s · Storymap" },
  description:
    "Build the bible of your novel: characters, places, relationships and timeline, filled in and checked by Claude. Then publish a spoiler-free map your readers follow chapter by chapter.",
  openGraph: { siteName: "Storymap", type: "website", images: ["/classics/social.png"] },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0b0908", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
