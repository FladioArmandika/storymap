// Publish, update or unpublish a story. The studio sends the spoiler-safe viewer story (only the chapters the
// writer marked published, no private notes); a first publish returns a public id and a secret token, which the
// writer's browser keeps and sends to update or unpublish.
import { MAX_BYTES, checkStory, hashToken, load, newPublicId, newToken, purge, remove, save, storageReady, tokenMatches, validId } from "@/lib/published";
import type { ViewerStory } from "@/lib/types";

export const runtime = "nodejs";

const fail = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

// at most a few publishes a minute from one visitor, per server instance
const recent = new Map<string, number[]>();
function allowed(ip: string): boolean {
  const now = Date.now();
  const list = (recent.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  recent.set(ip, list);
  return list.length <= 6;
}

const ipOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

export async function POST(req: Request) {
  if (!storageReady()) return fail(503, "not-set-up", "Publishing isn’t set up on this server yet.");
  if (!allowed(ipOf(req))) return fail(429, "limit", "That’s a lot of publishing. Wait a minute and try again.");
  const raw = await req.text();
  if (raw.length > MAX_BYTES) return fail(413, "too-large", "This story is too large to publish. A smaller map picture will help.");
  let body: { story?: ViewerStory; id?: string; token?: string };
  try { body = JSON.parse(raw); } catch { return fail(400, "bad-request", "That request couldn’t be read."); }
  const problem = checkStory(body.story);
  if (problem) return fail(400, "bad-story", problem);
  const story = body.story!;
  const now = Date.now();

  if (body.id) {
    if (!validId(body.id) || typeof body.token !== "string") return fail(400, "bad-request", "That request couldn’t be read.");
    const old = await load(body.id);
    // published from this browser, then deleted from the server: publish again under the same address
    if (old && !tokenMatches(body.token, old.tokenHash)) return fail(403, "not-yours", "This browser can’t update that story.");
    await save(body.id, { story: { ...story, slug: body.id }, tokenHash: old?.tokenHash || hashToken(body.token), publishedAt: old?.publishedAt || now, updatedAt: now });
    await purge(body.id);
    return Response.json({ id: body.id, token: body.token, url: `/read/${body.id}/`, updatedAt: now });
  }

  let id = newPublicId();
  while (await load(id)) id = newPublicId();
  const token = newToken();
  await save(id, { story: { ...story, slug: id }, tokenHash: hashToken(token), publishedAt: now, updatedAt: now });
  await purge(id); // in case someone looked at the address before it existed
  return Response.json({ id, token, url: `/read/${id}/`, updatedAt: now });
}

export async function DELETE(req: Request) {
  let body: { id?: string; token?: string };
  try { body = await req.json(); } catch { return fail(400, "bad-request", "That request couldn’t be read."); }
  if (!body.id || !validId(body.id) || typeof body.token !== "string") return fail(400, "bad-request", "That request couldn’t be read.");
  const old = await load(body.id);
  if (!old) return Response.json({ ok: true });
  if (!tokenMatches(body.token, old.tokenHash)) return fail(403, "not-yours", "This browser can’t unpublish that story.");
  await remove(body.id);
  await purge(body.id);
  return Response.json({ ok: true });
}
