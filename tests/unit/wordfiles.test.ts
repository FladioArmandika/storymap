import { describe, expect, it } from "vitest";
import { bibleDocument, BIBLE_SECTIONS, manuscriptDocument, manuscriptText, toMarkdown, runText } from "@/lib/bible-doc";
import { escapeXml, toDocx } from "@/lib/docx";
import { splitManuscript } from "@/lib/manuscript";
import { DEFAULT_STATES, type Project } from "@/lib/types";
import { chapterLevel, odtParagraphs, readWordFile, wordParagraphs } from "@/lib/wordfile";
import { readText, unzip, zip } from "@/lib/zip";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const p = (text: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`;
const styles = `<w:styles ${W}>
  <w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="ChapterHead"><w:name w:val="Chapter Head"/><w:basedOn w:val="Heading2"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
</w:styles>`;

async function docxOf(body: string, st = styles): Promise<Uint8Array> {
  return zip([
    { name: "[Content_Types].xml", data: "<Types/>" },
    { name: "word/document.xml", data: doc(body) },
    { name: "word/styles.xml", data: st },
  ]);
}

function book(): Project {
  return {
    id: "p", title: "The Hound", author: "A. Conan Doyle", logline: "A curse, a moor, a hound.", genre: "Mystery", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: [
      { id: "c1", title: "Mr. Sherlock Holmes", text: "Mr. Sherlock Holmes, who was usually very late.\n\nI stood upon the hearth-rug.", summary: "A stick is left behind.", pov: ["watson"], dateStart: "1889-10-01", published: true },
      { id: "c2", title: "The Curse", text: "Dr. Mortimer read the manuscript & the legend.", summary: "", pov: [], published: false },
      { id: "c3", label: "Epilogue", title: "", text: "", summary: "", pov: [], published: false },
    ],
    characters: [
      { id: "holmes", name: "Sherlock Holmes", aliases: ["Holmes"], role: "protagonist", description: "A consulting detective.", notes: "Keep him offstage in the middle.", tags: [] },
      { id: "watson", name: "Dr. Watson", aliases: [], role: "main", description: "The narrator.", notes: "", tags: [] },
    ],
    places: [{ id: "baker", name: "221B Baker Street", kind: "building", description: "Rooms in London.", notes: "Secret: the cellar.", }],
    relationships: [{ id: "r1", a: "holmes", b: "watson", type: "mentor", note: "", since: "c1" }],
    events: [
      { id: "e1", chapter: "c1", order: 0, text: "The stick is examined", characters: ["holmes", "watson"], weight: 1, place: "baker" },
      { id: "e2", chapter: "c2", order: 0, text: "The legend is read", characters: ["holmes"], weight: 3, date: "1889-10-02" },
    ],
    presence: [{ id: "pr", character: "watson", chapter: "c1", place: "baker", order: 0 }],
    stateChanges: [], reveals: [],
    lore: [{ id: "l1", title: "The curse", category: "History", body: "Hugo Baskerville.\n\nThe hound.", tags: [] }],
    threads: [{ id: "t1", title: "Who sent the warning?", kind: "mystery", description: "", notes: "Laura.", characters: [], opened: "c1", beats: [{ id: "b", chapter: "c2", text: "A second clue" }] }],
  };
}

describe("zip", () => {
  it("reads back what it writes, compressed or stored", async () => {
    const big = "the moor ".repeat(500);
    const files = await unzip(await zip([{ name: "a.txt", data: big }, { name: "mimetype", data: "application/x" }], ["mimetype"]));
    expect(await readText(files, "a.txt")).toBe(big);
    expect(await readText(files, "mimetype")).toBe("application/x");
  });
  it("refuses something that isn't a zip", async () => {
    await expect(unzip(new TextEncoder().encode("{ not a zip }"))).rejects.toThrow();
  });
});

describe("reading Word files", () => {
  it("finds heading styles by name, whatever the style id, and through basedOn", () => {
    const paras = wordParagraphs(doc(p("Le livre", "Title") + p("Un", "Titre1") + p("Body") + p("Two", "ChapterHead")), styles);
    expect(paras.map((x) => x.level)).toEqual([0, 1, undefined, 2]);
  });

  it("leaves out deleted tracked changes, text boxes and drawing fallbacks, and keeps insertions", () => {
    const body = `<w:p><w:r><w:t>Kept</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r><w:r><w:t>also gone</w:t></w:r></w:del><w:ins><w:r><w:t xml:space="preserve"> and added</w:t></w:r></w:ins></w:p>
      <w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><w:txbxContent><w:p><w:r><w:t>Box</w:t></w:r></w:p></w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:p><w:r><w:t>Box</w:t></w:r></w:p></w:pict></mc:Fallback></mc:AlternateContent></w:r><w:r><w:t>After</w:t></w:r></w:p>`;
    expect(wordParagraphs(doc(body)).map((x) => x.text)).toEqual(["Kept and added", "After"]);
  });

  it("keeps line breaks, drops page breaks, and decodes entities", () => {
    const body = `<w:p><w:r><w:t>Dear sir,</w:t><w:br/><w:t>Yours &amp; truly &#8212; H.</w:t><w:br w:type="page"/></w:r></w:p>`;
    expect(wordParagraphs(doc(body))[0].text).toBe("Dear sir,\nYours & truly — H.");
  });

  it("splits on the heading level with the most headings, so parts above chapters don't become chapters", () => {
    const paras = [{ text: "Part One", level: 1 }, { text: "A", level: 2 }, { text: "x" }, { text: "B", level: 2 }, { text: "y" }, { text: "Part Two", level: 1 }, { text: "C", level: 2 }];
    expect(chapterLevel(paras)).toBe(2);
    expect(chapterLevel([{ text: "The Book", level: 1 }, { text: "x" }])).toBeUndefined();
  });

  it("turns a styled Word manuscript into chapters, title page left out", async () => {
    const body = p("The Hound", "Title") + p("by A. Conan Doyle")
      + p("Mr. Sherlock Holmes", "Titre1") + p("Mr. Sherlock Holmes, who was usually very late in the mornings.") + p("") + p("I stood upon the hearth-rug.")
      + p("The Curse of the Baskervilles", "Titre1") + p("“I have in my pocket a manuscript,” said Dr. James Mortimer.");
    const file = await readWordFile(await docxOf(body));
    expect(file.format).toBe("docx");
    expect(file.chapterHeadings).toBe(2);
    const split = splitManuscript(file.text);
    expect(split.chapters.map((c) => c.title)).toEqual(["Mr. Sherlock Holmes", "The Curse of the Baskervilles"]);
    expect(split.chapters[0].text).toBe("Mr. Sherlock Holmes, who was usually very late in the mornings.\n\nI stood upon the hearth-rug.");
  });

  it("still finds “Chapter 1” headings typed as ordinary paragraphs", async () => {
    const body = p("Chapter 1") + p("The Stick") + p("") + p("Mr. Holmes was late.") + p("Chapter 2") + p("Mortimer read.");
    const split = splitManuscript((await readWordFile(await docxOf(body, `<w:styles ${W}/>`))).text);
    expect(split.chapters.length).toBe(2);
  });

  it("says what to do with an old .doc file", async () => {
    await expect(readWordFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]))).rejects.toThrow(/\.docx/);
  });
});

describe("reading OpenDocument files", () => {
  it("reads headings, spaces and line breaks, and leaves out footnotes and tracked deletions", async () => {
    const content = `<office:document-content><office:body><office:text>
      <text:tracked-changes><text:changed-region><text:deletion><text:p>deleted</text:p></text:deletion></text:changed-region></text:tracked-changes>
      <text:h text:outline-level="1">One</text:h>
      <text:p>A<text:s text:c="2"/>b<text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>a footnote</text:p></text:note-body></text:note><text:line-break/>c</text:p>
      <text:h text:outline-level="1">Two</text:h><text:p>d</text:p>
    </office:text></office:body></office:document-content>`;
    expect(odtParagraphs(content)).toEqual([{ text: "One", level: 1 }, { text: "A  b\nc" }, { text: "Two", level: 1 }, { text: "d" }]);
    const file = await readWordFile(await zip([{ name: "mimetype", data: "application/vnd.oasis.opendocument.text" }, { name: "content.xml", data: content }], ["mimetype"]));
    expect(file.format).toBe("odt");
    expect(splitManuscript(file.text).chapters.map((c) => c.title)).toEqual(["One", "Two"]);
  });
});

describe("the bible as a document", () => {
  const all = { sections: BIBLE_SECTIONS.map((s) => s.key), notes: true, date: "17 December 2026" };
  const text = (blocks: ReturnType<typeof bibleDocument>) => blocks.map((b) => ("text" in b ? b.text : b.runs.map(runText).join(""))).join("\n");

  it("has every section asked for, and only those", () => {
    const blocks = bibleDocument(book(), all);
    expect(blocks.filter((b) => b.t === "h1").map((b) => "text" in b && b.text)).toEqual(["Chapters", "Characters", "Places", "Relationships", "Timeline", "Plot threads", "Lore"]);
    const some = bibleDocument(book(), { ...all, sections: ["characters", "lore"] });
    expect(some.filter((b) => b.t === "h1").map((b) => "text" in b && b.text)).toEqual(["Characters", "Lore"]);
  });

  it("names chapters, people and places as the studio does, and turns relationships round", () => {
    const t = text(bibleDocument(book(), all));
    expect(t).toContain("Chapter 1: Mr. Sherlock Holmes");
    expect(t).toContain("Epilogue");
    expect(t).toContain("Told by Dr. Watson · 1 Oct 1889");
    expect(t).toContain("Mentor to Dr. Watson, from chapter 1");
    expect(t).toContain("Mentored by Sherlock Holmes, from chapter 1");
    expect(t).toContain("Sherlock Holmes mentor to Dr. Watson, from chapter 1.");
    expect(t).toContain("Building · first in chapter 1 · visited by Dr. Watson");
    expect(t).toContain("Chapter 2: A second clue");
  });

  it("leaves private notes out when asked", () => {
    expect(text(bibleDocument(book(), all))).toContain("Keep him offstage");
    const t = text(bibleDocument(book(), { ...all, notes: false }));
    expect(t).not.toContain("Keep him offstage");
    expect(t).not.toContain("Secret: the cellar");
    expect(t).not.toContain("Laura.");
  });

  it("writes Markdown with headings, bold turning points and escaped asterisks", () => {
    const p0 = book();
    p0.events[1].text = "The *legend* is read";
    const md = toMarkdown(bibleDocument(p0, all));
    expect(md.startsWith("# The Hound\n")).toBe(true);
    expect(md).toContain("## Characters");
    expect(md).toContain("- **The \\*legend\\* is read**");
    expect(md).toContain("> **Notes:** Keep him offstage in the middle.");
  });

  it("writes a Word file Word can read: styles, bullets, escaped text, and it reads back as the same book", async () => {
    const p0 = book();
    const blob = await toDocx(manuscriptDocument(p0), { title: p0.title, author: p0.author });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const files = await unzip(bytes);
    for (const name of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels", "docProps/core.xml"]) expect(files.has(name)).toBe(true);
    expect(await readText(files, "word/document.xml")).toContain("manuscript &amp; the legend");
    // the round trip: export the manuscript, import it, and get the same chapters back
    const back = splitManuscript((await readWordFile(bytes)).text);
    expect(back.chapters.map((c) => c.text)).toEqual(p0.chapters.filter((c) => c.text).map((c) => c.text));
    expect(back.chapters[0].title).toBe("Mr. Sherlock Holmes");

    const bible = await toDocx(bibleDocument(p0, all), { title: p0.title });
    const xml = (await readText(await unzip(new Uint8Array(await bible.arrayBuffer())), "word/document.xml"))!;
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(xml).toContain('<w:numId w:val="1"/>');
  });

  it("escapes what XML can't hold", () => {
    expect(escapeXml("a < b & \u0001c")).toBe("a &lt; b &amp; c");
  });

  it("exports the manuscript as text that imports back chapter for chapter", () => {
    const p0 = book();
    const split = splitManuscript(manuscriptText(p0));
    expect(split.chapters.map((c) => c.title)).toEqual(["Mr. Sherlock Holmes", "The Curse"]);
  });
});
