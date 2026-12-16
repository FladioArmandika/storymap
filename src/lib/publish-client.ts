"use client";
// Publishing from the studio: send the spoiler-safe reader's story, keep the id and secret token that come back.
import { toViewerStory } from "./convert";
import { updateProject } from "./db";
import type { Project } from "./types";

export class PublishError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

/** a short fingerprint of what readers would get, to tell whether the published story is behind */
export function fingerprint(p: Project): string {
  const s = JSON.stringify(toViewerStory(p, { publishedOnly: true }));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + s.length.toString(36);
}

async function call(method: "POST" | "DELETE", body: unknown) {
  const r = await fetch("/api/publish/", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new PublishError(data.error || "http", data.message || `Publishing failed (${r.status}). Try again.`);
  return data;
}

export async function publish(p: Project): Promise<void> {
  const story = toViewerStory(p, { publishedOnly: true });
  const pub = p.publication;
  const r = await call("POST", { story, ...(pub ? { id: pub.id, token: pub.token } : {}) });
  const fp = fingerprint(p);
  await updateProject(p.id, (d) => {
    d.publication = { id: r.id, token: r.token, url: new URL(r.url, location.origin).href, publishedAt: pub?.publishedAt || r.updatedAt, updatedAt: r.updatedAt, fingerprint: fp };
  });
}

export async function unpublish(p: Project): Promise<void> {
  if (!p.publication) return;
  await call("DELETE", { id: p.publication.id, token: p.publication.token });
  await updateProject(p.id, (d) => { delete d.publication; });
}
