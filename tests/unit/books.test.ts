import { describe, expect, it } from "vitest";
import { bibleText, rosterBefore } from "@/lib/ai/client";
import { addBook, appendProject, bookParts, bookStarts, chapterLabelAt, insertChapter, isSeries, moveBook, placeChapter, removeBook, startSeries, stepChapter, tidyBooks } from "@/lib/books";
import { bibleDocument, manuscriptText, runText } from "@/lib/bible-doc";
import { issuesOf } from "@/lib/continuity";
import { toViewerStory } from "@/lib/convert";
import { DEFAULT_STATES, type Chapter, type Project } from "@/lib/types";

const ch = (id: string, extra: Partial<Chapter> = {}): Chapter => ({ id, title: id.toUpperCase(), text: `${id} has words.`, summary: "", pov: [], published: false, ...extra });
function story(chapters: Chapter[] = ["a", "b", "c"].map((id) => ch(id))): Project {
  return {
    id: "p", title: "The Map", author: "", logline: "", genre: "", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters,
    characters: [
      { id: "mara", name: "Mara Vell", aliases: ["the cartographer"], role: "protagonist", description: "", notes: "" },
      { id: "oren", name: "Oren", aliases: [], role: "main", description: "", notes: "" },
    ],
    places: [{ id: "harbour", name: "The Harbour", kind: "town", description: "", notes: "", x: 0.5, y: 0.5 }],
    relationships: [{ id: "r1", a: "mara", b: "oren", type: "friend", note: "", since: "a" }],
    events: [], presence: [], stateChanges: [], reveals: [], lore: [{ id: "l1", title: "The Guild", category: "", body: "", tags: [] }], facts: [],
  };
}
const labels = (p: Project) => p.chapters.map((_, i) => chapterLabelAt(p, i));
const order = (p: Project) => p.chapters.map((c) => c.id).join("");

describe("a series", () => {
  it("numbers chapters within their book, and a single book as it always did", () => {
    const p = story();
    expect(isSeries(p)).toBe(false);
    expect(labels(p)).toEqual(["1", "2", "3"]);
    const first = startSeries(p, "", "The Return");
    expect(isSeries(p)).toBe(true);
    expect(p.books!.map((b) => b.title)).toEqual(["The Map", "The Return"]);
    expect(p.chapters.at(-1)!.id).toBe(first);
    expect(labels(p)).toEqual(["1.1", "1.2", "1.3", "2.1"]);
    p.chapters[1].label = "Interlude";
    expect(labels(p)).toEqual(["1.1", "Interlude", "1.3", "2.1"]);
    expect(bookParts(p).map((b) => b.chapters.length)).toEqual([3, 1]);
    expect([...bookStarts(p).keys()]).toEqual([3]);
  });

  it("keeps each book's chapters together, and stops being a series at one book", () => {
    const p = story([ch("a"), ch("b"), ch("c"), ch("d")]);
    p.books = [{ id: "B1", title: "One" }, { id: "B2", title: "Two" }];
    p.chapters[0].book = "B2"; p.chapters[1].book = "B1"; // c and d have none: they follow b
    tidyBooks(p);
    expect(order(p)).toBe("bcda");
    expect(p.chapters.map((c) => c.book)).toEqual(["B1", "B1", "B1", "B2"]);
    moveBook(p, "B2", -1);
    expect(order(p)).toBe("abcd");
    expect(labels(p)).toEqual(["1.1", "2.1", "2.2", "2.3"]);
    removeBook(p, "B2");
    expect(isSeries(p)).toBe(false);
    expect(p.books).toBeUndefined();
    expect(p.chapters.every((c) => !("book" in c))).toBe(true);
    expect(labels(p)).toEqual(["1", "2", "3", "4"]);
  });

  it("moves a chapter across a book's break without trading places", () => {
    const p = story([ch("a"), ch("b"), ch("c"), ch("d")]);
    p.books = [{ id: "B1", title: "One" }, { id: "B2", title: "Two" }];
    p.chapters.forEach((c, i) => { c.book = i < 2 ? "B1" : "B2"; });
    stepChapter(p, "c", -1); // the first of book 2 becomes the last of book 1
    expect(order(p)).toBe("abcd");
    expect(labels(p)).toEqual(["1.1", "1.2", "1.3", "2.1"]);
    stepChapter(p, "c", 1); // and back
    expect(labels(p)).toEqual(["1.1", "1.2", "2.1", "2.2"]);
    stepChapter(p, "d", -1); // within a book they trade places
    expect(order(p)).toBe("abdc");
    stepChapter(p, "a", -1); // nowhere to go
    stepChapter(p, "c", 1);
    expect(order(p)).toBe("abdc");
    placeChapter(p, "c", "a", false); // dropped before a: into book 1
    expect(order(p)).toBe("cabd");
    expect(p.chapters[0].book).toBe("B1");
    const made = insertChapter(p, undefined, "B1");
    expect(order(p)).toBe(`cab${made.id}d`);
    expect(made.book).toBe("B1");
    expect(insertChapter(p, "d").book).toBe("B2");
  });

  it("adds a book with its chapters, as an import does", () => {
    const p = story();
    const first = addBook(p, "Two", [ch("x"), ch("y")]);
    expect(first).toBe("x");
    expect(labels(p)).toEqual(["1.1", "1.2", "1.3", "2.1", "2.2"]);
  });

  it("brings another project in as the next book, one cast and one map", () => {
    const p = story();
    const other = story([ch("a", { pov: ["m2"] }), ch("z", { published: true })]);
    other.title = "The Return";
    other.characters = [
      { id: "m2", name: "The Cartographer", aliases: ["Mara"], role: "protagonist", description: "", notes: "" },
      { id: "oren", name: "Oren", aliases: ["Orrie"], role: "main", description: "", notes: "" },
      // the same id as someone else entirely
      { id: "mara", name: "Mara the Younger", aliases: [], role: "minor", description: "", notes: "" },
    ];
    other.places = [{ id: "dock", name: "the harbour", kind: "town", description: "", notes: "", x: 0, y: 0 }, { id: "harbour", name: "The Lighthouse", kind: "building", description: "", notes: "", x: 0, y: 0 }];
    other.relationships = [{ id: "r1", a: "oren", b: "m2", type: "friend", note: "", since: "a" }, { id: "r2", a: "m2", b: "oren", type: "rival", note: "", since: "z" }];
    other.events = [{ id: "e1", chapter: "a", order: 1, text: "They sail", characters: ["m2", "mara"], place: "dock", weight: 2 }];
    other.lore = [{ id: "l9", title: "the guild", category: "", body: "", tags: [] }, { id: "l1", title: "The Tides", category: "", body: "", tags: [] }];
    other.states = { ...DEFAULT_STATES, cursed: "marked" };

    const r = appendProject(p, other);
    expect(p.books!.map((b) => b.title)).toEqual(["The Map", "The Return"]);
    expect(r).toMatchObject({ chapters: 2, sameCharacters: 2, newCharacters: 1, samePlaces: 1, newPlaces: 1, lore: 1 });
    // the colliding chapter id was replaced; the other kept
    const [a2, z] = p.chapters.slice(3);
    expect(a2.id).not.toBe("a");
    expect(z.id).toBe("z");
    expect(z.published).toBe(false);
    expect(a2.pov).toEqual(["mara"]);
    expect(labels(p)).toEqual(["1.1", "1.2", "1.3", "2.1", "2.2"]);
    // "the Cartographer" is Mara by her alias; she gains the name; "Mara the Younger" is someone new with a new id
    expect(p.characters.find((c) => c.id === "mara")!.aliases).toEqual(["the cartographer", "Mara"]);
    expect(p.characters.find((c) => c.id === "oren")!.aliases).toEqual(["Orrie"]);
    const younger = p.characters.find((c) => c.name === "Mara the Younger")!;
    expect(younger.id).not.toBe("mara");
    expect(p.places.map((x) => x.name)).toEqual(["The Harbour", "The Lighthouse"]);
    expect(p.events[0]).toMatchObject({ chapter: a2.id, characters: ["mara", younger.id], place: "harbour" });
    // book 2 saying they're friends isn't a second friendship; their rivalry is new
    expect(p.relationships.map((x) => `${x.type}:${x.since}`)).toEqual(["friend:a", "rival:z"]);
    expect(p.lore.map((l) => l.title)).toEqual(["The Guild", "The Tides"]);
    expect(p.states.cursed).toBe("marked");
    expect(issuesOf(p).filter((i) => i.level === "error")).toEqual([]);

    // a series brought into a series keeps its books
    const third = story([ch("q", { book: "X" }), ch("w", { book: "Y" })]);
    third.books = [{ id: "X", title: "Three" }, { id: "Y", title: "Four" }];
    appendProject(p, third);
    expect(p.books!.map((b) => b.title)).toEqual(["The Map", "The Return", "Three", "Four"]);
    expect(labels(p).slice(-2)).toEqual(["3.1", "4.1"]);
  });

  it("shows the books to readers, Claude and the exported bible, and exports a book on its own", () => {
    const p = story();
    addBook(p, "The Return", [ch("x", { text: "Oren returns." }), ch("y")]);
    p.chapters.forEach((c, i) => { c.published = i < 3; });
    p.characters.push({ id: "late", name: "Ilse", aliases: [], role: "main", description: "", notes: "" });
    p.events.push({ id: "e", chapter: "x", order: 1, text: "Ilse arrives", characters: ["late"], weight: 2 });
    p.events.push({ id: "e0", chapter: "a", order: 1, text: "Mara and Oren", characters: ["mara", "oren"], weight: 2 });
    // a reader of book 1 gets nothing from book 2
    const pub = toViewerStory(p, { publishedOnly: true });
    expect(pub.chapters.map((c) => c.label)).toEqual(["1.1", "1.2", "1.3"]);
    expect(JSON.stringify(pub)).not.toMatch(/Ilse|late/);
    p.chapters.forEach((c) => { c.published = true; });
    expect(toViewerStory(p, { publishedOnly: true }).chapters.map((c) => c.label)).toEqual(["1.1", "1.2", "1.3", "2.1", "2.2"]);

    expect(bibleText(p)).toMatch(/### Book 2: The Return\n2\.1\. X/);
    expect(rosterBefore(p, 4).summaries).toEqual([]);
    p.chapters[3].summary = "Oren comes back.";
    expect(rosterBefore(p, 4).summaries).toEqual([{ number: 4, label: "2.1", summary: "Oren comes back." }]);
    const doc = bibleDocument(p, { sections: ["chapters"], notes: false, date: "" }).map((b) => ("runs" in b ? b.runs.map(runText).join("") : b.text));
    expect(doc).toContain("Book 2: The Return");
    expect(doc).toContain("Chapter 2.1: X");
    // book 2 alone is numbered from 1, under its own title
    const two = manuscriptText(p, p.books![1].id);
    expect(two).toMatch(/^The Return\n\n\nChapter 1: X\n\nOren returns\.\n\n\nChapter 2: Y/);
    expect(manuscriptText(p)).toMatch(/Chapter 2\.2: Y/);
  });
});
