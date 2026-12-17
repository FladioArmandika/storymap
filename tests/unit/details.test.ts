import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applySuggestions, bibleText, rosterBefore, toSuggestions } from "@/lib/ai/client";
import type { Analysis } from "@/lib/ai/schema";
import { appearances, povShare } from "@/lib/appearances";
import { bibleDocument, runText } from "@/lib/bible-doc";
import { issuesOf } from "@/lib/continuity";
import { fromViewerStory } from "@/lib/convert";
import { clashes, factsAt, labelKey, valueKey } from "@/lib/facts";
import { DEFAULT_STATES, type Fact, type Project, type ViewerStory } from "@/lib/types";

function story(chapters = 5): Project {
  const ch = (n: number) => ({ id: `c${n}`, title: "", text: `Chapter ${n} has words in it.`, summary: "s", pov: [], published: false });
  return {
    id: "p", title: "T", author: "", logline: "", genre: "", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: Array.from({ length: chapters }, (_, i) => ch(i + 1)),
    characters: [
      { id: "ann", name: "Ann", aliases: [], role: "main", description: "", notes: "", tags: [] },
      { id: "bo", name: "Bo", aliases: [], role: "minor", description: "", notes: "", tags: [] },
    ],
    places: [{ id: "inn", name: "The inn", kind: "building", description: "", notes: "", x: 0.2, y: 0.2 }],
    relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [], facts: [],
  };
}
const fact = (id: string, chapter: string, label: string, value: string, extra: Partial<Fact> = {}): Fact => ({ id, character: "ann", chapter, label, value, ...extra });
const kinds = (p: Project) => issuesOf(p).map((i) => i.kind);
const reading = (facts: Analysis["facts"]): Analysis => ({
  title: null, summary: "", pov: [], dateStart: null, dateEnd: null, characters: [], places: [], presence: [], relationships: [],
  events: [], states: [], reveals: [], threads: [], facts,
});

describe("character details", () => {
  it("compare labels and values the way a reader would", () => {
    expect(labelKey("Eye colour")).toBe(labelKey("eyes"));
    expect(labelKey("Hair color")).toBe("hair");
    expect(valueKey("Gray.")).toBe(valueKey("grey"));
    expect(valueKey("a scar on the left cheek")).toBe(valueKey("Scar on left cheek"));
    expect(valueKey("grey")).not.toBe(valueKey("blue"));
  });

  it("flag a detail that changes, unless the story changes it", () => {
    const p = story();
    p.facts = [fact("f1", "c1", "Eyes", "grey"), fact("f2", "c4", "Eye colour", "Blue")];
    expect(clashes(p).map((c) => [c.earlier.id, c.later.id])).toEqual([["f1", "f2"]]);
    const issue = issuesOf(p).find((i) => i.kind === "Detail changes")!;
    expect(issue.message).toMatch(/Ann’s eye colour is “grey” in chapter 1, and “Blue” in chapter 4/);
    expect(issue.chapter).toBe("c4");
    p.facts[1].change = true;
    expect(kinds(p)).not.toContain("Detail changes");
  });

  it("don't flag the same detail said again, or a blank one", () => {
    const p = story();
    p.facts = [fact("f1", "c1", "Eyes", "grey"), fact("f2", "c3", "eyes", "Grey"), fact("f3", "c4", "Eyes", "")];
    expect(kinds(p)).not.toContain("Detail changes");
  });

  it("compare each value with the one just before it", () => {
    const p = story();
    p.facts = [fact("f1", "c1", "Age", "30"), fact("f2", "c3", "Age", "31", { change: true }), fact("f3", "c5", "Age", "31")];
    expect(clashes(p)).toEqual([]);
    expect(factsAt(p, "ann", 1).map((f) => f.value)).toEqual(["30"]);
    expect(factsAt(p, "ann", 4).map((f) => f.value)).toEqual(["31"]);
  });

  it("point out details left in a deleted chapter or on a deleted character", () => {
    const p = story();
    p.facts = [fact("f1", "gone", "Eyes", "grey"), { ...fact("f2", "c1", "Eyes", "grey"), character: "nobody" }];
    expect(kinds(p)).toEqual(expect.arrayContaining(["Detail in a deleted chapter", "Missing character"]));
  });

  it("go to Claude with the roster, as known by then", () => {
    const p = story();
    p.facts = [fact("f1", "c1", "Eyes", "grey"), fact("f2", "c4", "Scar", "left cheek")];
    expect(rosterBefore(p, 2).characters.find((c) => c.id === "ann")!.details).toEqual(["Eyes: grey (chapter 1)"]);
    expect(rosterBefore(p, 0).characters.find((c) => c.id === "ann")!.details).toBeUndefined();
    expect(bibleText(p)).toMatch(/Details: Eyes: grey \(ch 1\); Scar: left cheek \(ch 4\)/);
  });

  it("come back from Claude as suggestions: only what's new, and what differs says so", () => {
    const p = story();
    p.chapters[2].text = "Her grey eyes narrowed. A scar ran down her left cheek.";
    p.facts = [fact("f1", "c1", "Eyes", "grey"), fact("f2", "c1", "Age", "30")];
    const s = toSuggestions(p, "c3", reading([
      { character: "ann", label: "Eye colour", value: "Grey", change: false, quote: "Her grey eyes narrowed." },
      { character: "ann", label: "Scar", value: "left cheek", change: false, quote: "A scar ran down her left cheek." },
      { character: "ann", label: "Age", value: "31", change: false, quote: "not in the chapter" },
      { character: "ann", label: "Scar", value: "Left cheek.", change: false, quote: "" },
    ]));
    expect(s.map((x) => [x.data.label, x.data.value])).toEqual([["Scar", "left cheek"], ["Age", "31"]]);
    expect(s[0].data.quote).toBe("A scar ran down her left cheek.");
    expect(s[1].data.quote).toBeUndefined();
    expect(s[1].data.was).toBe("30");
    p.suggestions = s;
    applySuggestions(p, s);
    expect(p.facts!.map((f) => `${f.chapter} ${f.label}: ${f.value}`)).toEqual(["c1 Eyes: grey", "c1 Age: 30", "c3 Scar: left cheek", "c3 Age: 31"]);
    expect(kinds(p)).toContain("Detail changes");
  });

  it("bring a new character along when a detail about them is accepted", () => {
    const p = story();
    const a = reading([{ character: "cy", label: "Hair", value: "red", change: false, quote: "" }]);
    a.characters = [{ id: "cy", name: "Cy", aliases: [], description: "a newcomer", role: "minor", isNew: true }];
    p.suggestions = toSuggestions(p, "c2", a);
    applySuggestions(p, p.suggestions.filter((x) => x.kind === "fact"));
    expect(p.characters.map((c) => c.id)).toContain("cy");
    expect(p.facts![0]).toMatchObject({ character: "cy", label: "Hair", value: "red", chapter: "c2" });
  });

  it("go into the exported bible, one line a detail", () => {
    const p = story();
    p.facts = [fact("f1", "c1", "Eyes", "grey"), fact("f2", "c4", "eyes", "blue", { change: true })];
    const text = bibleDocument(p, { sections: ["characters"], notes: false, date: "" }).map((b) => ("runs" in b ? b.runs.map(runText).join("") : "")).join("\n");
    expect(text).toMatch(/Eyes: grey, chapter 1; blue from chapter 4/);
  });
});

describe("appearances", () => {
  it("mark who tells, who is on the page, and who is only named", () => {
    const p = story();
    p.chapters[0].pov = ["ann"];
    p.events.push({ id: "e1", chapter: "c2", order: 1, text: "x", characters: ["ann", "bo"], weight: 1 });
    p.relationships.push({ id: "r1", a: "ann", b: "bo", type: "friend", note: "", since: "c3" });
    const rows = new Map(appearances(p).map((r) => [r.id, r]));
    expect(rows.get("ann")!.marks).toEqual([3, 2, 1, 0, 0]);
    expect(rows.get("bo")!.marks).toEqual([0, 2, 1, 0, 0]);
    expect(rows.get("ann")!.onPage).toBe(2);
  });

  it("measure the longest stretch off the page in written chapters", () => {
    const p = story(12);
    p.chapters[5].text = "";
    for (const c of ["c1", "c2", "c9"]) p.presence.push({ id: `x${c}`, character: "ann", chapter: c, place: "inn", order: 1 });
    const ann = appearances(p).find((r) => r.id === "ann")!;
    // chapters 3 to 8 are between, and chapter 6 has no text yet
    expect(ann.gap).toEqual({ from: 1, to: 8, length: 5 });
  });

  it("count the end of the book as a gap, unless the character has left the story", () => {
    const p = story(10);
    p.presence.push({ id: "x1", character: "ann", chapter: "c2", place: "inn", order: 1 });
    expect(appearances(p).find((r) => r.id === "ann")!.gap).toEqual({ from: 1, to: null, length: 8 });
    p.stateChanges.push({ id: "s1", character: "ann", chapter: "c2", state: "dead", note: "" });
    expect(appearances(p).find((r) => r.id === "ann")!.gap).toBeNull();
  });

  it("let continuity mention a principal character off the page for long, and no one else", () => {
    const p = story(12);
    for (const who of ["ann", "bo"]) for (const c of ["c1", "c9"]) p.presence.push({ id: `${who}${c}`, character: who, chapter: c, place: "inn", order: 1 });
    const off = issuesOf(p).filter((i) => i.kind === "Off the page");
    expect(off.map((i) => i.characters)).toEqual([["ann"]]);
    expect(off[0].level).toBe("info");
    expect(off[0].message).toMatch(/Ann is off the page for 7 chapters, between chapter 1 and chapter 9/);
  });

  it("mention someone still missing at the end only when they're the protagonist or antagonist", () => {
    const p = story(12);
    p.presence.push({ id: "x1", character: "ann", chapter: "c2", place: "inn", order: 1 });
    expect(kinds(p)).not.toContain("Off the page");
    p.characters[0].role = "protagonist";
    expect(issuesOf(p).find((i) => i.kind === "Off the page")!.message).toMatch(/Ann hasn’t been on the page since chapter 2, 10 chapters ago/);
  });

  it("share out the telling by words", () => {
    const p = story(3);
    p.chapters[0].pov = ["ann"]; p.chapters[1].pov = ["ann"]; p.chapters[2].pov = ["bo"];
    p.chapters[2].text = "one two three four five six seven eight nine ten eleven twelve thirteen";
    expect(povShare(p).map((x) => [x.id, x.chapters])).toEqual([["bo", 1], ["ann", 2]]);
  });
});

describe("the Hound demo's details", () => {
  const story = JSON.parse(readFileSync(new URL("../../web/stories/hound-of-the-baskervilles.json", import.meta.url), "utf8")) as ViewerStory;
  const p = fromViewerStory(story);
  const text = (n: number) => readFileSync(new URL(`../../books/hound-of-the-baskervilles/chapters/${String(n).padStart(2, "0")}.txt`, import.meta.url), "utf8").replace(/\s+/g, " ");

  it("quote the book exactly, in the chapter they belong to", () => {
    expect(p.facts!.length).toBeGreaterThan(15);
    for (const f of p.facts!) expect(text(Number(f.chapter.slice(3))), f.id).toContain(f.quote);
  });

  it("don't trouble continuity", () => {
    expect(issuesOf(p).filter((i) => i.kind === "Detail changes")).toEqual([]);
  });
});
