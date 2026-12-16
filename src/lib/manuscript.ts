// The manuscript as text: splitting a pasted or uploaded book into chapters, counting its words,
// and finding a phrase across every chapter. Pure functions, so the studio and the tests share them.

export interface SplitChapter {
  /** "Prologue", "Part One", or the book's own number when it isn't the chapter's position */
  label?: string;
  title: string;
  text: string;
  words: number;
}

export interface SplitResult {
  chapters: SplitChapter[];
  /** how many heading lines were recognised */
  headings: number;
  /** words before the first heading that were left out (a title page, a dedication) */
  skippedWords: number;
}

// ---------- words ----------

/** words as a writer counts them: "half-hearted" is one, an em dash on its own is none */
export function countWords(text: string): number {
  let n = 0;
  for (const token of text.match(/[^\s—–]+/g) || []) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
}

/** minutes to read, at an unhurried 250 words a minute */
export function readingMinutes(words: number): number {
  return words === 0 ? 0 : Math.max(1, Math.round(words / 250));
}

// ---------- numbers as books write them ----------

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ROMAN = /^(?=[mdclxvi])m{0,3}(c[md]|d?c{0,3})(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})$/i;

function fromWords(s: string): number | undefined {
  const parts = s.toLowerCase().split(/[\s-]+/).filter((w) => w && w !== "and");
  if (!parts.length || parts.length > 4) return;
  let total = 0;
  let current = 0;
  for (const w of parts) {
    const small = SMALL.indexOf(w);
    const tens = TENS.indexOf(w);
    if (small >= 0) current += small;
    else if (tens >= 2) current += tens * 10;
    else if (w === "hundred") current = (current || 1) * 100;
    else return;
  }
  total += current;
  return total;
}

function fromRoman(s: string): number | undefined {
  if (!ROMAN.test(s)) return;
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  const t = s.toLowerCase();
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const a = v[t[i]], b = v[t[i + 1]] ?? 0;
    n += a < b ? -a : a;
  }
  return n;
}

/** "12", "XII", "Twelve", "twenty-one" -> a number */
export function parseNumber(s: string): number | undefined {
  const t = s.trim();
  if (/^\d{1,4}$/.test(t)) return Number(t);
  return fromRoman(t) ?? fromWords(t);
}

const WORD_NUM = `(?:${TENS.slice(2).join("|")})(?:[\\s-](?:${SMALL.slice(1, 10).join("|")}))?|(?:one\\s+)?hundred(?:\\s+and)?(?:\\s+(?:${SMALL.slice(1).join("|")}))?|${SMALL.slice().reverse().join("|")}`;
const NUM = `(\\d{1,4}|[ivxlcdm]+|${WORD_NUM})`;
const SEP = "[.:\\-–—)]";

// ---------- headings ----------

type HeadingKind = "chapter" | "part" | "named" | "md";
interface Heading {
  kind: HeadingKind;
  number?: number;
  /** how the book names it, for parts and prologues: "Part One", "Prologue" */
  name?: string;
  title: string;
}

const NUMBERED = new RegExp(`^(chapter|chap\\.|ch\\.|part|book|act)\\s+${NUM}(?=$|\\s|${SEP}|,)\\s*(${SEP})?\\s*(.*)$`, "i");
const NAMED = /^(prologue|epilogue|interlude|afterword|foreword|preface)(?=$|[\s.:\-–—])\s*([.:\-–—])?\s*(.*)$/i;
const MD = /^(#{1,3})\s+(.+?)\s*#*\s*$/;

function stripEmphasis(s: string): string {
  let t = s.trim();
  for (let i = 0; i < 2; i++) {
    const m = t.match(/^(\*\*|__|\*|_)(.+)\1$/);
    if (!m) break;
    t = m[2].trim();
  }
  return t;
}

const SMALL_WORDS = new Set(["a", "an", "the", "and", "but", "or", "nor", "of", "in", "on", "at", "to", "for", "by", "with", "from", "as"]);

/** "JONATHAN HARKER’S JOURNAL" -> "Jonathan Harker’s Journal"; titles in mixed case stay as written */
export function titleCase(s: string): string {
  if (!/[A-Z]/.test(s) || /[a-z]/.test(s)) return s;
  return s
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => {
      if (/^\s+$/.test(w)) return w;
      if (w.length > 1 && ROMAN.test(w.replace(/[.,:;]$/, ""))) return w.toUpperCase();
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.replace(/[\p{L}]/u, (c) => c.toUpperCase());
    })
    .join("");
}

function cleanTitle(s: string): string {
  return titleCase(stripEmphasis(s).replace(/\s*[.:\-–—]+\s*$/, "").replace(/\s+/g, " ").trim());
}

/** the heading a line is, if it is one */
function readHeading(line: string): Heading | null {
  let s = line.trim();
  if (!s || s.length > 120) return null;
  const md = s.match(MD);
  if (md) s = md[2];
  s = stripEmphasis(s);

  const num = s.match(NUMBERED);
  if (num) {
    const n = parseNumber(num[2]);
    const sep = num[3];
    const rest = num[4].trim();
    // "Chapter one was hard to write." is a sentence, not a heading
    const sentence = !sep && rest && (/^[a-z]/.test(rest) || rest.split(/\s+/).length > 12 || /[,;]$/.test(rest));
    if (n !== undefined && !sentence) {
      const word = num[1].toLowerCase().replace(/\.$/, "");
      const kind: HeadingKind = word === "chapter" || word === "chap" || word === "ch" ? "chapter" : "part";
      const numText = fromRoman(num[2]) !== undefined ? num[2].toUpperCase() : cap(num[2].toLowerCase());
      const name = kind === "part" ? `${cap(word)} ${numText}` : undefined;
      return { kind, number: n, name, title: cleanTitle(rest) };
    }
  }
  const named = s.match(NAMED);
  if (named) {
    const rest = named[3].trim();
    if (named[2] || !rest || /^[A-Z“"‘']/.test(rest)) return { kind: "named", name: cap(named[1].toLowerCase()), title: cleanTitle(rest) };
  }
  if (md) return { kind: "md", title: cleanTitle(s) };
  return null;
}

function cap(s: string): string {
  return s.replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

/** a short line straight after "CHAPTER IV", on its own, that names the chapter */
function looksLikeTitle(line: string): boolean {
  const s = stripEmphasis(line.trim());
  if (!s || s.length > 80 || s.split(/\s+/).length > 12) return false;
  if (!/^[\p{Lu}\p{N}“"‘']/u.test(s)) return false;
  if (/[,;]$/.test(s)) return false;
  const caps = !/[a-z]/.test(s);
  if (/[.!?”"’]$/.test(s) && !caps) return false;
  return true;
}

// ---------- paragraphs ----------

type LineStyle = "wrapped" | "lines" | "blocks";

/** how a text breaks its lines: hard-wrapped (Gutenberg, plain-text exports), one paragraph a line (word processors),
 *  or paragraphs between blank lines whose line breaks mean something (verse, letters) */
export function lineStyle(text: string): LineStyle {
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!/\n[ \t]*\n/.test(t)) return "lines";
  const inner = t.split(/\n\s*\n/).flatMap((b) => b.split("\n").slice(0, -1)).map((l) => l.trim());
  return inner.length > 0 && inner.filter((l) => l.length <= 100).length / inner.length >= 0.7 ? "wrapped" : "blocks";
}

/** a chapter body as the editor wants it: paragraphs separated by one blank line */
export function tidyParagraphs(body: string, style: LineStyle = lineStyle(body)): string {
  const text = body.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).join("\n").replace(/^\n+|\n+$/g, "");
  if (!text) return "";
  if (style === "lines") return text.split("\n").filter(Boolean).join("\n\n");
  return text
    .split(/\n\s*\n/)
    .map((b) => (style === "wrapped" ? b.replace(/\s*\n\s*/g, " ") : b).trim())
    .filter(Boolean)
    .join("\n\n");
}

// ---------- splitting ----------

interface Mark { line: number; end: number; h: Heading }

/** "1." or "IV" on a line of its own, between blank lines: some books number chapters and nothing more */
function bareNumberMarks(lines: string[]): Mark[] {
  const marks: Mark[] = [];
  lines.forEach((l, i) => {
    const m = l.trim().match(/^(\d{1,3}|[IVXLC]+)\.?$/);
    if (!m) return;
    const blankAround = (i === 0 || !lines[i - 1].trim()) && (i === lines.length - 1 || !lines[i + 1].trim());
    const n = parseNumber(m[1]);
    if (blankAround && n !== undefined) marks.push({ line: i, end: i + 1, h: { kind: "chapter", number: n, title: "" } });
  });
  // only when they count up from one, so a stray "I" or a year can't split the book
  const ok = marks.length >= 2 && marks.every((m, i) => m.h.number === i + 1);
  return ok ? marks : [];
}

/** splits a whole manuscript into chapters on its heading lines: "Chapter 12", "CHAPTER IV", "Chapter Twelve",
 *  markdown headings, Prologue and Epilogue, "Part One". With no headings, the text is one chapter. */
export function splitManuscript(raw: string): SplitResult {
  const lines = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  // decided once for the whole book: a short chapter on its own can't tell wrapped lines from paragraphs
  const style = lineStyle(raw);
  let marks: Mark[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = readHeading(lines[i]);
    if (!h) continue;
    let end = i + 1;
    if (!h.title && h.kind !== "md") {
      // the title may be on the next line or two: "Chapter 1." then "Mr. Sherlock Holmes"
      let j = i + 1;
      while (j < lines.length && j <= i + 3 && !lines[j].trim()) j++;
      const next = lines[j];
      const alone = j + 1 >= lines.length || !lines[j + 1].trim();
      if (next !== undefined && alone && looksLikeTitle(next) && !readHeading(next)) {
        h.title = cleanTitle(next);
        end = j + 1;
      }
    }
    marks.push({ line: i, end, h });
    i = end - 1;
  }
  if (!marks.length) marks = bareNumberMarks(lines);

  if (!marks.length) {
    const text = tidyParagraphs(raw, style);
    const words = countWords(text);
    return { chapters: words ? [{ title: "", text, words }] : [], headings: 0, skippedWords: 0 };
  }

  const sections: { h: Heading; text: string; words: number }[] = [];
  const preamble = tidyParagraphs(lines.slice(0, marks[0].line).join("\n"), style);
  const preambleWords = countWords(preamble);
  // a long opening with no heading is the start of the story; a short one is a title page
  let skippedWords = 0;
  if (preambleWords >= 200) sections.push({ h: { kind: "md", title: "" }, text: preamble, words: preambleWords });
  else skippedWords = preambleWords;

  marks.forEach((m, k) => {
    const text = tidyParagraphs(lines.slice(m.end, marks[k + 1]?.line ?? lines.length).join("\n"), style);
    const words = countWords(text);
    // a heading with nothing under it is a contents line, or a part title before its first chapter
    if (words) sections.push({ h: m.h, text, words });
  });

  const chapters: SplitChapter[] = sections.map(({ h, text, words }, i) => {
    let label: string | undefined;
    if (h.kind === "chapter" && h.number !== undefined && h.number !== i + 1) label = String(h.number);
    else if (h.kind === "part" || h.kind === "named") label = h.name;
    return { ...(label ? { label } : {}), title: h.title, text, words };
  });
  return { chapters, headings: marks.length, skippedWords };
}

// ---------- finding ----------

export interface FindMatch { at: number; before: string; match: string; after: string }
export interface FindGroup { chapterId: string; matches: FindMatch[] }
export interface FindResult { total: number; groups: FindGroup[]; truncated: boolean }

/** every place `query` appears in the chapters' text, ignoring case, with some words either side */
export function findInChapters(
  chapters: { id: string; text: string }[],
  query: string,
  { context = 70, limit = 300 }: { context?: number; limit?: number } = {},
): FindResult {
  const q = query.trim();
  if (q.length < 2) return { total: 0, groups: [], truncated: false };
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "giu");
  const groups: FindGroup[] = [];
  let total = 0;
  let shown = 0;
  for (const ch of chapters) {
    const matches: FindMatch[] = [];
    for (const m of ch.text.matchAll(re)) {
      total++;
      if (shown >= limit) continue;
      shown++;
      const at = m.index!;
      const end = at + m[0].length;
      let a = Math.max(0, at - context);
      let b = Math.min(ch.text.length, end + context);
      // start and stop on whole words
      if (a > 0) { const sp = ch.text.indexOf(" ", a); if (sp > 0 && sp < at) a = sp + 1; }
      if (b < ch.text.length) { const sp = ch.text.lastIndexOf(" ", b); if (sp > end) b = sp; }
      const flat = (s: string) => s.replace(/\s+/g, " ");
      matches.push({
        at,
        before: (a > 0 ? "…" : "") + flat(ch.text.slice(a, at)).trimStart(),
        match: m[0],
        after: flat(ch.text.slice(end, b)).trimEnd() + (b < ch.text.length ? "…" : ""),
      });
    }
    if (matches.length) groups.push({ chapterId: ch.id, matches });
  }
  return { total, groups, truncated: total > shown };
}
