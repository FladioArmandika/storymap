import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countWords, findInChapters, parseNumber, readingMinutes, splitManuscript, tidyParagraphs, titleCase } from "../../src/lib/manuscript";

const para = (n: number, word = "word") => Array.from({ length: n }, () => word).join(" ") + ".";
const titles = (text: string) => splitManuscript(text).chapters.map((c) => c.title);

describe("numbers as books write them", () => {
  it.each([
    ["12", 12], ["XII", 12], ["iv", 4], ["Twelve", 12], ["twenty-one", 21], ["Twenty One", 21],
    ["ninety-nine", 99], ["one hundred", 100], ["a lot", undefined], ["IIII", undefined],
  ])("%s", (s, n) => expect(parseNumber(s)).toBe(n));
});

describe("splitManuscript", () => {
  it("splits on numbered chapters in digits, roman numerals and words", () => {
    const text = `Chapter 1\n\n${para(5)}\n\nCHAPTER II\n\n${para(6)}\n\nChapter Three\n\n${para(7)}\n`;
    const r = splitManuscript(text);
    expect(r.chapters.map((c) => c.words)).toEqual([5, 6, 7]);
    expect(r.chapters.every((c) => c.label === undefined)).toBe(true);
    expect(r.headings).toBe(3);
  });

  it("takes the title from the heading line, after a colon, dash or full stop", () => {
    const text = `Chapter 1: The Stick\n\n${para(3)}\n\nChapter 2 — The Curse\n\n${para(3)}\n\nChapter 3. The Problem\n\n${para(3)}`;
    expect(titles(text)).toEqual(["The Stick", "The Curse", "The Problem"]);
  });

  it("takes the title from the line under the heading, as Gutenberg books have it", () => {
    const text = "Chapter 1.\nMr. Sherlock Holmes\n\n\n      Mr. Sherlock Holmes, who was usually very late in the mornings,\n      save upon those not infrequent occasions.\n\nChapter 2.\nThe Curse of the Baskervilles\n\n“I have in my pocket a manuscript,” said Dr. James Mortimer.\n";
    const r = splitManuscript(text);
    expect(r.chapters.map((c) => c.title)).toEqual(["Mr. Sherlock Holmes", "The Curse of the Baskervilles"]);
    // hard-wrapped lines become one paragraph
    expect(r.chapters[0].text).toBe("Mr. Sherlock Holmes, who was usually very late in the mornings, save upon those not infrequent occasions.");
  });

  it("puts shouted titles in title case, and leaves the first paragraph alone", () => {
    const text = `CHAPTER I\n\nJONATHAN HARKER’S JOURNAL\n\n(_Kept in shorthand._)\n\n${para(8)}\n\nCHAPTER II\n\n${para(4)}`;
    const r = splitManuscript(text);
    expect(r.chapters[0].title).toBe("Jonathan Harker’s Journal");
    expect(r.chapters[0].text.startsWith("(_Kept in shorthand._)")).toBe(true);
    expect(r.chapters[1].title).toBe("");
  });

  it("does not take the first sentence of the chapter as its title", () => {
    const text = `Chapter 1\n\nIt was a dark night.\n\n${para(4)}\n\nChapter 2\n\nShe said nothing,\nand left.`;
    expect(titles(text)).toEqual(["", ""]);
  });

  it("splits on markdown headings", () => {
    const text = `# The Long Night\n\n${para(4)}\n\n## Morning\n\n${para(4)}\n\n### **Chapter 3: Noon**\n\n${para(4)}`;
    const r = splitManuscript(text);
    expect(r.chapters.map((c) => c.title)).toEqual(["The Long Night", "Morning", "Noon"]);
  });

  it("labels prologues, epilogues and parts, and numbers the chapters as the book does", () => {
    const text = `Prologue\n\n${para(3)}\n\nChapter 1\n\n${para(3)}\n\nChapter 2: Away\n\n${para(3)}\n\nPart Two: The Return\n\n${para(3)}\n\nEpilogue\n\n${para(3)}`;
    const r = splitManuscript(text);
    expect(r.chapters.map((c) => [c.label, c.title])).toEqual([
      ["Prologue", ""], ["1", ""], ["2", "Away"], ["Part Two", "The Return"], ["Epilogue", ""],
    ]);
  });

  it("drops a part heading with nothing under it, and contents lines", () => {
    const text = `Contents\n\nChapter 1. One\nChapter 2. Two\n\nPART I\n\nChapter 1. One\n\n${para(5)}\n\nChapter 2. Two\n\n${para(5)}`;
    const r = splitManuscript(text);
    expect(r.chapters.map((c) => c.title)).toEqual(["One", "Two"]);
    expect(r.skippedWords).toBe(1);
  });

  it("keeps a long opening without a heading as the first chapter", () => {
    const text = `${para(250)}\n\nChapter 2\n\n${para(5)}`;
    const r = splitManuscript(text);
    expect(r.chapters.length).toBe(2);
    expect(r.chapters[0].words).toBe(250);
    expect(r.skippedWords).toBe(0);
  });

  it("does not split on sentences that start with “Chapter”", () => {
    const text = `Chapter one was hard to write.\n\nChapter 12 of the act says otherwise, and so on.\n\n${para(5)}`;
    const r = splitManuscript(text);
    expect(r.headings).toBe(0);
    expect(r.chapters.length).toBe(1);
  });

  it("falls back to bare numerals, only when they count up from one", () => {
    expect(splitManuscript(`I\n\n${para(3)}\n\nII\n\n${para(3)}\n\nIII\n\n${para(3)}`).chapters.length).toBe(3);
    expect(splitManuscript(`1999\n\n${para(3)}\n\n7\n\n${para(3)}`).chapters.length).toBe(1);
  });

  it("returns nothing for empty text, and one chapter for text without headings", () => {
    expect(splitManuscript("  \n\n ").chapters).toEqual([]);
    const r = splitManuscript("One line.\nAnother line.");
    expect(r.chapters).toEqual([{ title: "", text: "One line.\n\nAnother line.", words: 4 }]);
  });

  it("splits a real classic chapter file", () => {
    const raw = ["01", "02", "03"].map((n) => readFileSync(new URL(`../../public/classics/texts/hound-of-the-baskervilles/${n}.txt`, import.meta.url), "utf8")).join("\n\n");
    const r = splitManuscript(raw);
    expect(r.chapters.map((c) => c.title)).toEqual(["Mr. Sherlock Holmes", "The Curse of the Baskervilles", "The Problem"]);
    expect(r.chapters.every((c) => c.words > 2000)).toBe(true);
  });
});

describe("paragraphs and words", () => {
  it("treats each line as a paragraph when there are no blank lines", () => {
    expect(tidyParagraphs("First.\nSecond.\n")).toBe("First.\n\nSecond.");
  });
  it("keeps deliberate line breaks in verse", () => {
    const poem = "The woods are lovely, dark and deep, and I have promises to keep, and many miles to go before I sleep, to go before\nAnd miles to go before I sleep, the poet said again and again until the night came and went and came again\n\nNext.";
    expect(tidyParagraphs(poem).split("\n").length).toBe(4);
  });
  it("counts words as a writer would", () => {
    expect(countWords("“Half-hearted,” she said — and left.")).toBe(5);
    expect(countWords("")).toBe(0);
    expect(readingMinutes(0)).toBe(0);
    expect(readingMinutes(100)).toBe(1);
    expect(readingMinutes(2600)).toBe(10);
  });
  it("puts shouted titles in title case but keeps roman numerals", () => {
    expect(titleCase("THE RETURN OF THE KING")).toBe("The Return of the King");
    expect(titleCase("PART II")).toBe("Part II");
    expect(titleCase("Already Fine")).toBe("Already Fine");
  });
});

describe("findInChapters", () => {
  const chapters = [
    { id: "a", text: "The hound bayed on the moor. Nobody saw the Hound again." },
    { id: "b", text: "Nothing here." },
    { id: "c", text: "A hound,\nlater." },
  ];
  it("finds every match, ignoring case, with context and offsets", () => {
    const r = findInChapters(chapters, "hound", { context: 12 });
    expect(r.total).toBe(3);
    expect(r.groups.map((g) => g.chapterId)).toEqual(["a", "c"]);
    const [first, second] = r.groups[0].matches;
    expect(first).toMatchObject({ at: 4, match: "hound" });
    expect(chapters[0].text.slice(second.at, second.at + 5)).toBe("Hound");
    expect(second.before.startsWith("…")).toBe(true);
    expect(r.groups[1].matches[0].after).toBe(", later.");
  });
  it("treats the query as text, not a pattern, and ignores one-letter queries", () => {
    expect(findInChapters([{ id: "x", text: "a.b a+b" }], "a.b").total).toBe(1);
    expect(findInChapters(chapters, "h").total).toBe(0);
  });
  it("stops listing at the limit but keeps counting", () => {
    const r = findInChapters([{ id: "x", text: "ab ".repeat(50) }], "ab", { limit: 10 });
    expect(r.total).toBe(50);
    expect(r.groups[0].matches.length).toBe(10);
    expect(r.truncated).toBe(true);
  });
});
