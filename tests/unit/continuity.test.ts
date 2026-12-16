import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromViewerStory } from "@/lib/convert";
import { firstMentions, issuesOf } from "@/lib/continuity";
import { DEFAULT_STATES, type Project } from "@/lib/types";

function story(): Project {
  const ch = (n: number) => ({ id: `c${n}`, title: "", text: "", summary: "s", pov: [], published: false });
  return {
    id: "p", title: "T", author: "", logline: "", genre: "", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: [1, 2, 3, 4, 5].map(ch),
    characters: [
      { id: "ann", name: "Ann", aliases: [], role: "main", description: "", notes: "", tags: [] },
      { id: "bo", name: "Bo", aliases: ["the stranger"], role: "main", description: "", notes: "", tags: [] },
      { id: "stranger", name: "The stranger", aliases: [], role: "minor", description: "", notes: "", tags: [] },
    ],
    places: [
      { id: "inn", name: "The inn", kind: "building", description: "", notes: "", x: 0.2, y: 0.2 },
      { id: "mill", name: "The mill", kind: "building", description: "", notes: "", x: 0.6, y: 0.6 },
    ],
    relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [],
  };
}
const kinds = (p: Project) => issuesOf(p).map((i) => i.kind);

describe("continuity", () => {
  it("finds someone on the map after they are gone from it, until they come back", () => {
    const p = story();
    p.stateChanges.push({ id: "s1", chapter: "c2", character: "ann", state: "dead", note: "" });
    p.presence.push({ id: "x1", chapter: "c3", character: "ann", place: "inn", order: 1 });
    expect(kinds(p)).toContain("Moves after death");
    p.stateChanges.push({ id: "s2", chapter: "c3", character: "ann", state: "alive", note: "" });
    expect(kinds(p)).not.toContain("Moves after death");
  });

  it("doesn't call a mention of the dead a continuity error", () => {
    const p = story();
    p.stateChanges.push({ id: "s1", chapter: "c1", character: "ann", state: "dead", note: "" });
    p.events.push({ id: "e1", chapter: "c4", characters: ["ann", "bo"], text: "Bo visits Ann's grave", weight: 1, order: 1 });
    expect(kinds(p)).not.toContain("Moves after death");
  });

  it("flags the same day told chapters apart in different places, not a day's journey", () => {
    const p = story();
    p.presence.push({ id: "x1", chapter: "c1", character: "bo", place: "inn", date: "1890-05-01", order: 1 });
    p.presence.push({ id: "x2", chapter: "c2", character: "bo", place: "mill", date: "1890-05-01", order: 1 });
    expect(kinds(p)).not.toContain("Same day, somewhere else");
    p.presence.push({ id: "x3", chapter: "c4", character: "ann", place: "inn", date: "1890-05-02", order: 1 });
    p.presence.push({ id: "x4", chapter: "c1", character: "ann", place: "mill", date: "1890-05-02", order: 1 });
    expect(kinds(p)).toContain("Same day, somewhere else");
  });

  it("flags a name that is someone else's alias, until a reveal joins them", () => {
    const p = story();
    expect(kinds(p)).toContain("Possible duplicate");
    p.reveals.push({ id: "r1", chapter: "c3", from: "stranger", to: "bo", text: "The stranger was Bo all along" });
    expect(kinds(p)).not.toContain("Possible duplicate");
  });

  it("knows a relationship that ends before it begins", () => {
    const p = story();
    p.relationships.push({ id: "r", a: "ann", b: "bo", type: "love", note: "", since: "c3", until: "c2" });
    expect(kinds(p)).toContain("Ends before it begins");
  });

  it("counts being named in a relationship as being mentioned", () => {
    const p = story();
    p.relationships.push({ id: "r", a: "ann", b: "bo", type: "family", note: "", since: "c2" });
    expect(firstMentions(p).get("bo")).toBe(1);
  });

  it("keeps a dismissed issue quiet", () => {
    const p = story();
    const dup = issuesOf(p).find((i) => i.kind === "Possible duplicate")!;
    expect(issuesOf(p, [dup.key]).some((i) => i.key === dup.key)).toBe(false);
  });

  it("raises few warnings on the finished classics", () => {
    for (const slug of ["hound-of-the-baskervilles", "dracula", "great-gatsby", "call-of-the-wild"]) {
      const p = fromViewerStory(JSON.parse(readFileSync(`web/stories/${slug}.json`, "utf8")));
      expect(issuesOf(p).filter((i) => i.level !== "info").length, slug).toBeLessThanOrEqual(3);
    }
  });
});
