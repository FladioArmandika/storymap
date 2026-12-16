// A published story in the viewer's format, for /read/<id>/.
import { cacheTag, load, validId } from "@/lib/published";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]">) {
  const { id } = await ctx.params;
  if (!validId(id)) return Response.json({ error: "not-found" }, { status: 404 });
  const stored = await load(id).catch(() => null);
  const tag = { "Vercel-Cache-Tag": cacheTag(id) };
  if (!stored) return Response.json({ error: "not-found" }, { status: 404, headers: { "Cache-Control": "public, max-age=0, s-maxage=30", ...tag } });
  // cached at the CDN until the writer publishes again or unpublishes, which purges the tag
  return Response.json(stored.story, { headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff", ...tag } });
}
