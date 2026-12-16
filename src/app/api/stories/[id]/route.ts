// A published story in the viewer's format, for /read/<id>/.
import { load, validId } from "@/lib/published";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]">) {
  const { id } = await ctx.params;
  const stored = validId(id) ? await load(id).catch(() => null) : null;
  if (!stored) return Response.json({ error: "not-found" }, { status: 404, headers: { "Cache-Control": "public, max-age=30" } });
  return Response.json(stored.story, { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff" } });
}
