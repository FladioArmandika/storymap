// Published stories: the spoiler-safe viewer story a writer chose to make public, stored as a private Vercel Blob
// and served only through this site (/api/stories/<id>/ and /read/<id>/). Each carries the hash of a secret token;
// the browser that published it keeps the token, and only it can update or unpublish the story.
// Without BLOB_READ_WRITE_TOKEN, outside production (or with STORYMAP_LOCAL_PUBLISH=1), stories are kept in
// .data/published/ so publishing works locally.
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import type { ViewerStory } from "./types";

export interface Stored { story: ViewerStory; tokenHash: string; publishedAt: number; updatedAt: number }

export const MAX_BYTES = 4_000_000;
const ID = /^[a-z0-9]{10}$/;
const LOCAL = path.join(process.cwd(), ".data", "published");

export const validId = (id: string) => ID.test(id);
export const newToken = () => randomBytes(24).toString("base64url");
export const newPublicId = () => {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return [...randomBytes(10)].map((b) => abc[b % abc.length]).join("");
};
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export function tokenMatches(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token), "hex"), b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function storageReady(): boolean {
  // STORYMAP_LOCAL_PUBLISH=1 lets a local production build (the end-to-end tests) use the folder too
  return !!process.env.BLOB_READ_WRITE_TOKEN || process.env.NODE_ENV !== "production" || process.env.STORYMAP_LOCAL_PUBLISH === "1";
}
const useBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const blobPath = (id: string) => `stories/${id}.json`;

/** the CDN cache tag on every response that shows a story, so publishing again or unpublishing takes effect at once */
export const cacheTag = (id: string) => `story-${id}`;

/** drop a story's cached pages from Vercel's CDN (a no-op off Vercel) */
export async function purge(id: string): Promise<void> {
  await dangerouslyDeleteByTag(cacheTag(id)).catch(() => {});
}

export async function load(id: string): Promise<Stored | null> {
  if (!validId(id)) return null;
  if (!useBlob()) {
    try { return JSON.parse(await readFile(path.join(LOCAL, `${id}.json`), "utf8")); } catch { return null; }
  }
  const r = await get(blobPath(id), { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}

export async function save(id: string, data: Stored): Promise<void> {
  const body = JSON.stringify(data);
  if (!useBlob()) {
    await mkdir(LOCAL, { recursive: true });
    await writeFile(path.join(LOCAL, `${id}.json`), body);
    return;
  }
  await put(blobPath(id), body, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });
}

export async function remove(id: string): Promise<void> {
  if (!useBlob()) { await rm(path.join(LOCAL, `${id}.json`), { force: true }); return; }
  await del(blobPath(id));
}

/** what a published story may hold: the viewer's format, with nothing that could become markup or a script */
export function checkStory(s: unknown): string | null {
  const story = s as ViewerStory;
  if (!story || typeof story !== "object") return "No story was sent.";
  if (typeof story.title !== "string" || !Array.isArray(story.chapters) || !Array.isArray(story.cast)) return "That isn’t a story the map can show.";
  if (!story.chapters.length) return "Publish at least one chapter.";
  const img = story.map?.image;
  if (img && !(typeof img.src === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(img.src) && img.width > 0 && img.height > 0)) return "The map picture couldn’t be read.";
  for (const c of story.cast) if (c.color && !/^#[0-9a-f]{3,8}$/i.test(c.color)) return "A character’s colour couldn’t be read.";
  return null;
}
