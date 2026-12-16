import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

// The classics were served from the site's root before the studio; their old addresses still work.
const classics: { slug: string }[] = JSON.parse(readFileSync(new URL("./web/stories/index.json", import.meta.url), "utf8"));

const config: NextConfig = {
  trailingSlash: true,
  async rewrites() {
    return {
      // public/classics/ is a static site of directories with an index.html each
      beforeFiles: [
        { source: "/classics/", destination: "/classics/index.html" },
        { source: "/classics/:path+/", destination: "/classics/:path+/index.html" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [
      ...classics.map((b) => ({ source: `/${b.slug}/:rest*`, destination: `/classics/${b.slug}/:rest*`, permanent: true })),
      { source: "/about/", destination: "/classics/about/", permanent: false },
    ];
  },
};

export default config;
