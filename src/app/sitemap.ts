import type { MetadataRoute } from "next";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://storymap-iota.vercel.app").replace(/\/$/, "");

// the front page; the classics list their own pages in /classics/sitemap.xml
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE}/`, changeFrequency: "monthly", priority: 1 }];
}
