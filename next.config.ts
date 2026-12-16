import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

// The classics were served from the site's root before the studio; their old addresses still work.
const classics: { slug: string }[] = JSON.parse(readFileSync(new URL("./web/stories/index.json", import.meta.url), "utf8"));

const dev = process.env.NODE_ENV === "development";
// The studio: its own scripts (Next inlines a few), images from the writer's own files, the preview frame from this site.
const APP_CSP = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "frame-src 'self'", "frame-ancestors 'none'",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
// The classics: a static site with no inline scripts at all, as before the studio.
const CLASSICS_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; "
  + "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const COMMON = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const config: NextConfig = {
  trailingSlash: true,
  // the viewer pages are filled from the classics' template at request time
  outputFileTracingIncludes: {
    "/read/*": ["./templates/viewer.html"],
    "/studio/preview": ["./templates/viewer.html"],
  },
  async headers() {
    return [
      // the viewer pages (/read/<id>/, /studio/preview/) set their own policy
      { source: "/:path((?!classics/|read/|studio/preview).*)", headers: [{ key: "Content-Security-Policy", value: APP_CSP }, ...COMMON] },
      { source: "/classics/:path*", headers: [{ key: "Content-Security-Policy", value: CLASSICS_CSP }, ...COMMON] },
      { source: "/classics/vendor/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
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
      // Each rule ends in a slash so the redirect lands on the final address in one hop.
      ...classics.flatMap((b) => [
        { source: `/${b.slug}/`, destination: `/classics/${b.slug}/`, permanent: true },
        { source: `/${b.slug}/:rest+/`, destination: `/classics/${b.slug}/:rest+/`, permanent: true },
        { source: `/${b.slug}/:file(.+\\.[a-z0-9]+)`, destination: `/classics/${b.slug}/:file`, permanent: true },
      ]),
      { source: "/about/", destination: "/classics/about/", permanent: false },
    ];
  },
};

export default config;
