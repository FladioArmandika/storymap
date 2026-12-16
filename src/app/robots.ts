import type { MetadataRoute } from "next";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://storymap-iota.vercel.app").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    // the studio is each writer's own workspace; published stories and the classics are for everyone
    rules: { userAgent: "*", allow: "/", disallow: ["/studio/", "/api/"] },
    sitemap: [`${SITE}/sitemap.xml`, `${SITE}/classics/sitemap.xml`],
  };
}
