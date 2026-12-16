import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromViewerStory, publishedChapters, toViewerStory } from "../../src/lib/convert";
import type { ViewerStory } from "../../src/lib/types";

const dir = new URL("../../web/stories/", import.meta.url);
const classics: ViewerStory[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json") && f !== "index.json")
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));

const knownThrough = (s: ViewerStory, n: number) => new Set(s.chapters.slice(0, n).flatMap((c) => c.characters.map((k) => k.id)));

describe.each(classics.map((s) => [s.slug, s] as const))("%s, through the studio and back", (_, story) => {
  const back = toViewerStory(fromViewerStory(story));

  it("keeps every chapter, event and movement", () => {
    expect(back.chapters.length).toBe(story.chapters.length);
    back.chapters.forEach((c, i) => {
      expect(c.events.map((e) => e.text)).toEqual(story.chapters[i].events.map((e) => e.text));
      expect(c.movements.map((m) => [m.character, m.place])).toEqual(story.chapters[i].movements.map((m) => [m.character, m.place]));
    });
  });

  it("never names a character earlier than the book does", () => {
    for (let n = 1; n <= story.chapters.length; n++) {
      for (const id of knownThrough(back, n)) expect(knownThrough(story, n), `${id} by chapter ${n}`).toContain(id);
    }
  });

  it("keeps the reveals and the cast colours", () => {
    expect(back.reveals).toEqual(story.reveals.map(({ chapter, from, into, text }) => ({ chapter, from, into, text })));
    for (const c of story.cast) expect(back.cast.find((k) => k.id === c.id)?.color).toBe(c.color);
  });
});

describe("publishing", () => {
  it("publishes the chapters from the first up to the first unpublished one", () => {
    const p = fromViewerStory(classics[0]);
    p.chapters[3].published = false;
    expect(publishedChapters(p).length).toBe(3);
    expect(toViewerStory(p, { publishedOnly: true }).chapters.length).toBe(3);
  });

  it("leaves out what a later chapter introduces, and the private notes", () => {
    const p = fromViewerStory(classics[0]);
    p.characters[0].notes = "SECRET-PLAN";
    p.chapters.forEach((c, i) => (c.published = i < 2));
    const out = JSON.stringify(toViewerStory(p, { publishedOnly: true }));
    expect(out).not.toContain("SECRET-PLAN");
    const later = classics[0].chapters.slice(2).flatMap((c) => c.events.map((e) => e.text)).filter((t) => !classics[0].chapters.slice(0, 2).some((c) => c.events.some((e) => e.text === t)));
    for (const t of later.slice(0, 20)) expect(out).not.toContain(JSON.stringify(t).slice(1, -1));
  });
});
