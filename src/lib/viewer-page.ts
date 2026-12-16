// The classics' viewer (templates/viewer.html + /classics/app.js) as a page for one story that isn't a classic:
// a published story (data-story-src) or the studio's live preview (data-preview). The page starts empty and
// app.js fills it from the story, as it does on a classic's chapter page.
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = "/classics/";
const FONTS = ["spectral-400-latin", "cormorant-garamond-500-latin", "jetbrains-mono-400-latin"];
const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const e = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** a viewer page's security policy: the classics' own, plus whether another page of this site may frame it */
export function viewerCsp(frame: "self" | "none"): string {
  return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; "
    + `connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors '${frame}'`;
}

let template: string | undefined;

export function viewerPage(o: {
  title: string; description: string; url?: string; image?: string; noindex?: boolean;
  storySrc?: string; preview?: boolean; bookTitle?: string; bookMeta?: string; footer?: string;
}): string {
  template ??= readFileSync(path.join(process.cwd(), "templates", "viewer.html"), "utf8");
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${e(o.title)}</title>`,
    `<meta name="description" content="${e(o.description)}">`,
    '<meta name="theme-color" content="#0b0908">',
    '<meta name="color-scheme" content="dark">',
    ...(o.noindex ? ['<meta name="robots" content="noindex">'] : []),
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Storymap">',
    `<meta property="og:title" content="${e(o.title)}">`,
    `<meta property="og:description" content="${e(o.description)}">`,
    ...(o.url ? [`<link rel="canonical" href="${e(o.url)}">`, `<meta property="og:url" content="${e(o.url)}">`] : []),
    ...(o.image ? [`<meta property="og:image" content="${e(o.image)}">`, '<meta name="twitter:card" content="summary_large_image">'] : []),
    `<link rel="icon" href="${ROOT}favicon.svg" type="image/svg+xml">`,
    ...FONTS.map((f) => `<link rel="preload" href="${ROOT}vendor/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`),
    `<link rel="stylesheet" href="${ROOT}vendor/fonts.css">`,
    `<link rel="stylesheet" href="${ROOT}style.css">`,
  ].join("\n");
  const values: Record<string, string> = {
    head, root: ROOT, slug: "", chapter: "1", feedback_attr: "",
    book_title: e(o.bookTitle || ""), book_meta: e(o.bookMeta || ""),
    ch_num: "", ch_title: "", ch_meta: "", shield: "", summary: "",
    reveal_hidden: " hidden", reveal: "", events: "", report_hidden: " hidden", report_href: "#",
    recap_title: e(o.bookTitle || ""), so_far: "", whos_who: "",
    footer: o.footer ?? `<footer class="site-foot"><p>Made with <a href="/">Storymap</a> · maps of the story so far, without spoilers.</p></footer>`,
  };
  let html = template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    if (!(k in values)) throw new Error(`templates/viewer.html: no value for {{${k}}}`);
    return values[k];
  });
  const attrs = o.preview ? ' data-preview="1"' : o.storySrc ? ` data-story-src="${e(o.storySrc)}"` : "";
  html = html.replace("<body ", `<body${attrs} `);
  return html;
}

export function htmlResponse(html: string, frame: "self" | "none", cache: string): Response {
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": viewerCsp(frame),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": cache,
    },
  });
}
