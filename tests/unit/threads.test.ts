import { describe, expect, it } from "vitest";
import { applyReading, applySuggestions, bibleText, chaptersToRead, rosterBefore, toSuggestions } from "@/lib/ai/client";
import type { Analysis } from "@/lib/ai/schema";
import { issuesOf } from "@/lib/continuity";
import { DEFAULT_STATES, type Project, type Thread } from "@/lib/types";

function book(chapters = 10): Project {
  return {
    id: "p", title: "T", author: "", logline: "", genre: "", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: Array.from({ length: chapters }, (_, i) => ({ id: `c${i + 1}`, title: "", text: `Chapter ${i + 1} text. Ann found the letter.`, summary: "", pov: [], published: false })),
    characters: [{ id: "ann", name: "Ann", aliases: [], role: "main", description: "", notes: "", tags: [] }],
    places: [], relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [], threads: [],
  };
}
const thread = (t: Partial<Thread> = {}): Thread => ({ id: "letter", title: "Who wrote the letter", kind: "mystery", description: "", notes: "", characters: ["ann"], opened: "c1", beats: [], ...t });
const kinds = (p: Project) => issuesOf(p).map((i) => i.kind);
const reading = (a: Partial<Analysis> = {}): Analysis => ({
  title: null, summary: "", pov: [], dateStart: null, dateEnd: null, characters: [], places: [], presence: [], relationships: [],
  events: [], states: [], reveals: [], threads: [], ...a,
});

describe("thread continuity", () => {
  it("flags a thread that has gone quiet for a quarter of the book, and not one that moves, pays off or is kept open", () => {
    const p = book(10);
    p.threads = [thread()];
    expect(kinds(p)).toContain("Thread gone quiet");
    p.threads = [thread({ beats: [{ id: "b", chapter: "c8", text: "A second letter" }] })];
    expect(kinds(p)).not.toContain("Thread gone quiet");
    p.threads = [thread({ resolved: "c9", resolution: "Her brother" })];
    expect(kinds(p)).not.toContain("Thread gone quiet");
    p.threads = [thread({ leaveOpen: true })];
    expect(kinds(p)).not.toContain("Thread gone quiet");
  });

  it("counts only written chapters, so a half-drafted book isn't flagged for chapters it hasn't got", () => {
    const p = book(20);
    p.chapters.slice(4).forEach((c) => { c.text = ""; });
    p.threads = [thread()];
    expect(kinds(p)).not.toContain("Thread gone quiet");
  });

  it("finds a thread paid off before it opens, and a step outside its span", () => {
    const p = book(6);
    p.threads = [thread({ opened: "c4", resolved: "c2" })];
    expect(kinds(p)).toContain("Paid off before it opens");
    p.threads = [thread({ opened: "c2", resolved: "c4", beats: [{ id: "b", chapter: "c5", text: "late" }] })];
    expect(kinds(p)).toContain("Thread out of order");
    p.threads = [thread({ opened: "gone" })];
    expect(kinds(p)).toContain("Thread in a deleted chapter");
  });
});

describe("threads from Claude", () => {
  it("opens new threads, moves on and pays off known ones, and drops a question answered where it's asked", () => {
    const p = book(4);
    p.threads = [thread({ id: "letter" })];
    const s = toSuggestions(p, "c3", reading({
      threads: [
        { id: "letter", title: "x", kind: "mystery", move: "develops", text: "A second letter comes", characters: ["ann"], quote: "Ann found the letter." },
        { id: "heir", title: "Who inherits", kind: "subplot", move: "develops", text: "The will is read", characters: ["ann", "nobody"], quote: "not in the text" },
        { id: "knock", title: "Who knocked", kind: "mystery", move: "resolves", text: "The wind", characters: [], quote: "" },
      ],
    }));
    const moves = s.filter((x) => x.kind === "thread").map((x) => [x.data.id, x.data.move]);
    expect(moves).toEqual([["letter", "develops"], ["heir", "opens"]]);
    expect(s.find((x) => x.data.id === "letter")!.data.quote).toBe("Ann found the letter.");
    expect(s.find((x) => x.data.id === "heir")!.data.quote).toBeUndefined();

    applySuggestions(p, s);
    expect(p.threads!.find((t) => t.id === "letter")!.beats).toMatchObject([{ chapter: "c3", text: "A second letter comes" }]);
    // characters the bible hasn't got are dropped
    expect(p.threads!.find((t) => t.id === "heir")).toMatchObject({ opened: "c3", kind: "subplot", characters: ["ann"] });

    applySuggestions(p, toSuggestions(p, "c4", reading({ threads: [{ id: "letter", title: "", kind: "mystery", move: "resolves", text: "Her brother wrote it", characters: [], quote: "" }] })));
    expect(p.threads!.find((t) => t.id === "letter")).toMatchObject({ resolved: "c4", resolution: "Her brother wrote it" });
  });

  it("tells Claude about the threads open before a chapter, and the bible text lists them", () => {
    const p = book(6);
    p.threads = [thread({ id: "a", opened: "c1", beats: [{ id: "b", chapter: "c2", text: "A clue" }] }), thread({ id: "b", opened: "c1", resolved: "c3" }), thread({ id: "c", opened: "c5" })];
    expect(rosterBefore(p, 4).threads!.map((t) => [t.id, t.last])).toEqual([["a", "A clue"]]);
    expect(rosterBefore(p, 2).threads!.map((t) => t.id)).toEqual(["a", "b"]);
    expect(bibleText(p)).toMatch(/## Plot threads[\s\S]*Who wrote the letter \(mystery\), opened in ch 1[\s\S]*paid off in ch 3/);
  });
});

describe("reading the whole book", () => {
  it("reads only chapters with text whose bible is empty and that Claude hasn't read", () => {
    const p = book(4);
    p.chapters[1].text = " ";
    p.events.push({ id: "e", chapter: "c3", order: 1, text: "x", characters: [], weight: 1 });
    expect(chaptersToRead(p)).toEqual(["c1", "c4"]);
    p.aiReads = [{ chapter: "c1", at: 0, textLength: 10 }];
    expect(chaptersToRead(p)).toEqual(["c4"]);
  });

  it("puts a reading straight into the bible, keeps the writer's summary, and lets the next chapter build on it", () => {
    const p = book(3);
    p.chapters[1].summary = "Mine";
    applyReading(p, "c1", reading({
      summary: "Ann finds a letter.",
      characters: [{ id: "tom", name: "Tom", aliases: [], description: "Ann's brother", role: "main", isNew: true }],
      events: [{ text: "Ann finds a letter", characters: ["ann", "tom"], place: null, date: null, weight: 3, quote: "" }],
      threads: [{ id: "letter", title: "Who wrote the letter", kind: "mystery", move: "opens", text: "An unsigned letter", characters: ["ann"], quote: "" }],
    }));
    expect(p.chapters[0].summary).toBe("Ann finds a letter.");
    expect(p.characters.map((c) => c.id)).toEqual(["ann", "tom"]);
    expect(p.events).toHaveLength(1);
    expect(p.threads!.map((t) => t.id)).toEqual(["letter"]);
    expect(chaptersToRead(p)).toEqual(["c2", "c3"]);
    // chapter 2 is read knowing Tom and the open thread
    expect(rosterBefore(p, 1).characters.map((c) => c.id)).toContain("tom");
    expect(rosterBefore(p, 1).threads!.map((t) => t.id)).toEqual(["letter"]);

    applyReading(p, "c2", reading({
      summary: "Claude's summary", title: "The Brother",
      characters: [{ id: "tom", name: "Tom", aliases: ["the brother"], description: "", role: "main", isNew: false }],
      threads: [{ id: "letter", title: "", kind: "mystery", move: "resolves", text: "Tom wrote it", characters: [], quote: "" }],
    }));
    expect(p.chapters[1]).toMatchObject({ summary: "Mine", title: "The Brother" });
    expect(p.characters.find((c) => c.id === "tom")).toMatchObject({ aliases: ["the brother"], aliasFrom: { "the brother": "c2" } });
    expect(p.threads![0]).toMatchObject({ resolved: "c2" });
    expect(p.suggestions).toEqual([]);
  });
});
