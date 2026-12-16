import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDemoExtras, fromViewerStory, publishedChapters, toViewerStory } from "../../src/lib/convert";
import { DEMO_EXTRAS } from "../../src/lib/demo-extras";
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

  it("never calls a character by a name or alias before the book does", () => {
    // what the book has called each character by chapter n: its names and aliases so far
    const called = (s: ViewerStory, n: number) => {
      const m = new Map<string, Set<string>>();
      for (const c of s.chapters.slice(0, n)) for (const k of c.characters) {
        const set = m.get(k.id) || new Set<string>();
        [k.name, ...(k.aliases || [])].forEach((x) => set.add(x));
        m.set(k.id, set);
      }
      return m;
    };
    back.chapters.forEach((c, i) => {
      const book = called(story, i + 1);
      for (const k of c.characters) {
        for (const x of [k.name, ...(k.aliases || [])]) expect(book.get(k.id), `${k.id} as “${x}” in chapter ${i + 1}`).toContain(x);
      }
    });
  });

  it("never says what two people are to each other before the book does", () => {
    const told = new Set<string>();
    back.chapters.forEach((c, i) => {
      for (const r of story.chapters[i].relationships) told.add(`${[r.a, r.b].sort().join("|")}:${r.type}`);
      for (const r of c.relationships) expect(told, `${r.a} ${r.type} ${r.b} in chapter ${i + 1}`).toContain(`${[r.a, r.b].sort().join("|")}:${r.type}`);
    });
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

  it.each(classics.map((s) => [s.slug, s] as const))("%s: three chapters published say nothing of anyone met later", (_, story) => {
    const p = fromViewerStory(story);
    p.chapters.forEach((c, i) => (c.published = i < 3));
    const out = toViewerStory(p, { publishedOnly: true });
    const sent = JSON.stringify(out);
    const early = knownThrough(story, 3);
    const later = new Map(story.chapters.slice(3).flatMap((c) => c.characters).filter((k) => !early.has(k.id)).map((k) => [k.id, k]));
    for (const k of later.values()) {
      expect(sent, k.id).not.toContain(`"${k.id}"`);
      // a later character's name may be an ordinary word or another's name too: only check the distinctive ones
      if (k.name.length > 6 && !story.chapters.slice(0, 3).some((c) => JSON.stringify(c).includes(k.name))) expect(sent, k.name).not.toContain(k.name);
    }
    for (const c of out.cast) expect(early, c.id).toContain(c.id);
  });
});

describe("demo extras", () => {
  it("give a demo lore and plot threads that point at its own chapters and cast", () => {
    const story = classics.find((s) => s.slug === "hound-of-the-baskervilles")!;
    const p = fromViewerStory(story);
    const chapters = new Set(p.chapters.map((c) => c.id));
    const cast = new Set(p.characters.map((c) => c.id));
    expect(p.lore.length).toBeGreaterThan(3);
    expect(p.threads!.length).toBe(DEMO_EXTRAS[story.slug].threads.length);
    for (const t of p.threads!) {
      expect(chapters.has(t.opened), t.id).toBe(true);
      expect(t.resolved && chapters.has(t.resolved), t.id).toBe(true);
      expect(t.characters, t.id).toEqual(DEMO_EXTRAS[story.slug].threads.find((x) => x.id === t.id)!.characters);
      for (const b of t.beats) expect(chapters.has(b.chapter), b.id).toBe(true);
      for (const c of t.characters) expect(cast.has(c), c).toBe(true);
    }
  });

  it("only fill sections a demo has left empty", () => {
    const p = fromViewerStory(classics.find((s) => s.slug === "hound-of-the-baskervilles")!);
    p.lore = [{ id: "mine", title: "Mine", category: "Other", body: "", tags: [] }];
    p.threads = [];
    expect(addDemoExtras(p)).toBe(true);
    expect(p.lore.map((l) => l.id)).toEqual(["mine"]);
    expect(p.threads.length).toBeGreaterThan(0);
    expect(addDemoExtras(p)).toBe(false);
  });
});
