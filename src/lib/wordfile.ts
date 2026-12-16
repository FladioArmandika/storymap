// Reading a manuscript out of a word-processor file: Word (.docx, which Google Docs and Pages also save) and
// OpenDocument (.odt, from LibreOffice). Everything happens in the browser; the book never leaves it.
// The result is plain text in the shape splitManuscript reads: paragraphs between blank lines, and the headings
// the writer styled as chapter headings written as "# Title", so the book splits where they meant it to.

import { readText, unzip } from "./zip";

export interface WordParagraph {
  text: string;
  /** 1 for "Heading 1", 2 for "Heading 2"...; 0 for the document's Title; undefined for body text */
  level?: number;
}

export interface WordFile {
  text: string;
  paragraphs: number;
  /** how many paragraphs were styled as the headings chosen to start chapters */
  chapterHeadings: number;
  format: "docx" | "odt";
}

// ---------- a small XML reader: tags and text in order, which is all these files need ----------

interface Tag { name: string; attrs: Record<string, string>; close: boolean; empty: boolean }

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITY[e] ?? m;
  });
}

function* tokens(xml: string): Generator<Tag | string> {
  const re = /<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|([^<]+)/g;
  for (let m; (m = re.exec(xml)); ) {
    if (m[6] !== undefined) { yield unescapeXml(m[6]); continue; }
    if (m[5] !== undefined) { yield m[5]; continue; }
    if (!m[2]) continue;
    const attrs: Record<string, string> = {};
    for (const a of (m[3] || "").matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescapeXml(a[2] ?? a[3] ?? "");
    yield { name: m[2], attrs, close: m[1] === "/", empty: m[4] === "/" };
  }
}

// ---------- Word ----------

/** heading levels by style id, from styles.xml: "Heading1" -> 1, "Title" -> 0, a style based on a heading counts too */
function wordStyles(xml: string | undefined): Map<string, number> {
  const levels = new Map<string, number>();
  if (!xml) return levels;
  const based = new Map<string, string>();
  let id: string | undefined;
  for (const t of tokens(xml)) {
    if (typeof t === "string") continue;
    if (t.name === "w:style" && !t.close) id = t.attrs["w:styleId"];
    else if (t.name === "w:style" && t.close) id = undefined;
    else if (id && t.name === "w:name") {
      const name = t.attrs["w:val"] || "";
      const h = name.match(/^heading\s*(\d)$/i);
      if (h) levels.set(id, Number(h[1]));
      else if (/^title$/i.test(name)) levels.set(id, 0);
    } else if (id && t.name === "w:outlineLvl" && !levels.has(id)) {
      const n = Number(t.attrs["w:val"]);
      if (n >= 0 && n < 9) levels.set(id, n + 1);
    } else if (id && t.name === "w:basedOn") based.set(id, t.attrs["w:val"]);
  }
  for (const [child, parent] of based) if (!levels.has(child) && levels.has(parent)) levels.set(child, levels.get(parent)!);
  return levels;
}

/** the paragraphs of word/document.xml, in order: deleted tracked changes, text boxes and field codes left out */
export function wordParagraphs(documentXml: string, stylesXml?: string): WordParagraph[] {
  const styles = wordStyles(stylesXml);
  const out: WordParagraph[] = [];
  let skip = 0; // inside something whose text isn't the book: a deletion, a text box, a fallback drawing
  let para: { text: string; level?: number } | null = null;
  let inText = false;
  const SKIP = new Set(["w:del", "w:moveFrom", "w:txbxContent", "mc:Fallback", "w:footnoteReference", "w:commentReference"]);
  for (const t of tokens(documentXml)) {
    if (typeof t === "string") { if (inText && para && !skip) para.text += t; continue; }
    if (SKIP.has(t.name)) { if (!t.empty) skip += t.close ? -1 : 1; continue; }
    if (skip) continue;
    switch (t.name) {
      case "w:p":
        if (t.close) { if (para) out.push(para); para = null; }
        else if (t.empty) out.push({ text: "" });
        else para = { text: "" };
        break;
      case "w:pStyle":
        if (para && styles.has(t.attrs["w:val"])) para.level = styles.get(t.attrs["w:val"]);
        break;
      case "w:outlineLvl":
        if (para && para.level === undefined) { const n = Number(t.attrs["w:val"]); if (n >= 0 && n < 9) para.level = n + 1; }
        break;
      case "w:t":
        inText = !t.close && !t.empty;
        break;
      case "w:tab": case "w:ptab":
        if (para) para.text += "\t";
        break;
      case "w:br":
        // a page break between chapters isn't a line break in the text
        if (para && !t.attrs["w:type"]?.match(/page|column/)) para.text += "\n";
        break;
      case "w:cr":
        if (para) para.text += "\n";
        break;
      case "w:noBreakHyphen":
        if (para) para.text += "‑";
        break;
    }
  }
  return out.map((p) => ({ ...p, text: p.text.replace(/\t/g, " ").replace(/[  ]+\n/g, "\n").replace(/\n[  ]+/g, "\n") }));
}

// ---------- OpenDocument ----------

export function odtParagraphs(contentXml: string): WordParagraph[] {
  const out: WordParagraph[] = [];
  let skip = 0;
  const stack: { text: string; level?: number }[] = [];
  const SKIP = new Set(["text:note", "text:tracked-changes", "office:annotation", "draw:text-box", "text:table-of-content", "office:forms"]);
  for (const t of tokens(contentXml)) {
    const para = stack[stack.length - 1];
    // ODF collapses runs of white space in text, as HTML does; <text:s/> is how it writes the spaces it means
    if (typeof t === "string") { if (para && !skip) para.text += t.replace(/[ \t\r\n]+/g, " "); continue; }
    if (SKIP.has(t.name)) { if (!t.empty) skip += t.close ? -1 : 1; continue; }
    if (skip) continue;
    switch (t.name) {
      case "text:p": case "text:h":
        if (t.empty) { out.push({ text: "" }); break; }
        if (t.close) { const p = stack.pop(); if (p) out.push(p); break; }
        stack.push(t.name === "text:h" ? { text: "", level: Number(t.attrs["text:outline-level"]) || 1 } : { text: "" });
        break;
      case "text:s":
        if (para) para.text += " ".repeat(Number(t.attrs["text:c"]) || 1);
        break;
      case "text:tab":
        if (para) para.text += " ";
        break;
      case "text:line-break":
        if (para) para.text += "\n";
        break;
    }
  }
  return out.map((p) => ({ ...p, text: p.text.replace(/ *\n */g, "\n") }));
}

// ---------- into manuscript text ----------

/** which heading level starts chapters: the level with the most headings, so "Part One" (H1) above
 *  thirty chapters (H2) still splits on the chapters, and a lone document title (H1) doesn't win */
export function chapterLevel(paras: WordParagraph[]): number | undefined {
  const counts = new Map<number, number>();
  for (const p of paras) if (p.level && p.level <= 4 && p.text.trim()) counts.set(p.level, (counts.get(p.level) || 0) + 1);
  let best: number | undefined, most = 0;
  for (const [level, n] of [...counts].sort((a, b) => a[0] - b[0])) if (n > most) { best = level; most = n; }
  return most >= 2 ? best : undefined;
}

export function paragraphsToText(paras: WordParagraph[]): { text: string; chapterHeadings: number } {
  const level = chapterLevel(paras);
  let chapterHeadings = 0;
  const blocks: string[] = [];
  for (const p of paras) {
    const text = p.text.trim();
    if (!text) continue;
    if (level !== undefined && p.level === level) {
      // a heading on one line, as splitManuscript reads it: "# Chapter 1: The Stick"
      blocks.push(`# ${text.replace(/\s*\n\s*/g, ": ")}`);
      chapterHeadings++;
    } else blocks.push(text);
  }
  return { text: blocks.join("\n\n"), chapterHeadings };
}

/** a .docx or .odt file's text, ready to split into chapters; throws with a reason a writer can act on */
export async function readWordFile(buf: ArrayBuffer | Uint8Array): Promise<WordFile> {
  let files;
  try { files = await unzip(buf); } catch { throw new Error("That file couldn’t be opened. If it’s an older .doc file, save it as .docx and try again."); }
  let paras: WordParagraph[];
  let format: WordFile["format"];
  const doc = await readText(files, "word/document.xml");
  if (doc) {
    paras = wordParagraphs(doc, await readText(files, "word/styles.xml"));
    format = "docx";
  } else {
    const content = await readText(files, "content.xml");
    if (!content) throw new Error("That file isn’t a Word or OpenDocument file.");
    paras = odtParagraphs(content);
    format = "odt";
  }
  const { text, chapterHeadings } = paragraphsToText(paras);
  return { text, paragraphs: paras.filter((p) => p.text.trim()).length, chapterHeadings, format };
}
