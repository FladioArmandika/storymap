// A published story: the viewer, which loads the story from /api/stories/<id>/.
import { cacheTag, load, validId } from "@/lib/published";
import { htmlResponse, viewerPage } from "@/lib/viewer-page";

export const runtime = "nodejs";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://storymap-iota.vercel.app").replace(/\/$/, "");

function missing(id?: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found · Storymap</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/classics/vendor/fonts.css"><link rel="stylesheet" href="/classics/style.css"></head>
<body><main class="page-main" style="max-width:640px;margin:18vh auto;padding:0 24px"><h1 class="display">This story isn’t here</h1><p>It may have been unpublished, or the address is mistyped.</p><p><a href="/">Storymap</a> · <a href="/classics/">Read the classics</a></p></main></body></html>`;
  const r = htmlResponse(html, "none", "public, max-age=0, s-maxage=30");
  if (id) r.headers.set("Vercel-Cache-Tag", cacheTag(id));
  return new Response(r.body, { status: 404, headers: r.headers });
}

export async function GET(_req: Request, ctx: RouteContext<"/read/[id]">) {
  const { id } = await ctx.params;
  if (!validId(id)) return missing();
  const stored = await load(id).catch(() => null);
  if (!stored) return missing(id);
  const s = stored.story;
  const n = s.chapters.length;
  // cached at the CDN until the writer publishes again or unpublishes, which purges the tag
  const page = htmlResponse(viewerPage({
    title: `${s.title} · a story map`,
    description: `${s.blurb ? `${s.blurb} ` : ""}A spoiler-free map, recap and cast list of ${s.title}${s.author ? ` by ${s.author}` : ""}, chapter by chapter${n > 1 ? `: ${n} chapters so far` : ""}.`,
    url: `${SITE}/read/${id}/`,
    storySrc: `/api/stories/${id}/`,
    bookTitle: s.title,
    bookMeta: s.author || "",
  }), "none", "public, max-age=0, s-maxage=3600, stale-while-revalidate=600");
  page.headers.set("Vercel-Cache-Tag", cacheTag(id));
  return page;
}
