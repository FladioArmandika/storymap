// The story bible as a document: something to hand an editor, a co-author or a cover designer.
// Built once as a list of blocks, then drawn three ways: on screen (and printed to PDF), as Word, as Markdown.
// Pure functions, so the studio and the tests share them.

import { bookNumber, bookOf, bookStarts, chapterLabelAt, isSeries } from "./books";
import { planBeats } from "./plan";
import { factsOf, labelKey } from "./facts";
import { countWords } from "./manuscript";
import { formatStoryDate } from "./storytime";
import { REL_TYPES, ROLES, THREAD_KINDS, type Character, type Fact, type Id, type Project, type Role } from "./types";

export type Run = string | { text: string; b?: boolean; i?: boolean };

export type Block =
  | { t: "title" | "subtitle" | "h1" | "h2" | "h3"; text: string }
  /** body text; `meta` is a quiet line of facts, `note` the writer's private notes, `quote` a line from the book */
  | { t: "p"; runs: Run[]; style?: "meta" | "note" | "quote" | "lede" }
  | { t: "li"; runs: Run[] };

export const BIBLE_SECTIONS = [
  { key: "chapters", label: "Chapters" },
  { key: "characters", label: "Characters" },
  { key: "places", label: "Places" },
  { key: "relationships", label: "Relationships" },
  { key: "timeline", label: "Timeline" },
  { key: "threads", label: "Plot threads" },
  { key: "lore", label: "Lore" },
] as const;
export type BibleSection = (typeof BIBLE_SECTIONS)[number]["key"];

export interface BibleOptions {
  sections: BibleSection[];
  /** the writer's private notes on characters, places and threads */
  notes: boolean;
  /** "17 December 2026": passed in so the same project makes the same document in tests */
  date?: string;
}

const ROLE_GROUP: Record<Role, string> = { protagonist: "Protagonists", antagonist: "Antagonists", main: "Main characters", supporting: "Supporting characters", minor: "Minor characters" };
const REL_WORD: Record<string, string> = {
  love: "in love with", engaged: "engaged to", married: "married to", suitor: "courting", family: "family of", friend: "friend of",
  ally: "ally of", mentor: "mentor to", colleague: "colleague of", servant: "in the service of", rival: "rival of", enemy: "enemy of", prey: "hunting",
};

const REL_BACK: Record<string, string> = { love: "loved by", suitor: "courted by", mentor: "mentored by", servant: "served by", prey: "hunted by" };

const plural = (n: number, w: string) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;
const paras = (text: string) => text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);

/** helpers that name things in the project the way the studio does */
function namer(p: Project) {
  const index = new Map(p.chapters.map((c, i) => [c.id, i]));
  const people = new Map(p.characters.map((c) => [c.id, c]));
  const places = new Map(p.places.map((x) => [x.id, x]));
  const label = (id?: Id) => { const i = id ? index.get(id) : undefined; return i === undefined ? "?" : chapterLabelAt(p, i); };
  /** "chapter 3", or "the Prologue" for chapters the book names */
  const ch = (id?: Id) => { const l = label(id); return /^[\divxlc.]+$/i.test(l) || l === "?" ? `chapter ${l}` : l; };
  const heading = (i: number) => {
    const c = p.chapters[i];
    const l = chapterLabelAt(p, i);
    const base = /^[\divxlc.]+$/i.test(l) ? `Chapter ${l}` : l;
    return c.title ? `${base}: ${c.title}` : base;
  };
  const who = (id: Id) => people.get(id)?.name || "someone";
  const where = (id?: Id) => (id ? places.get(id)?.name : undefined);
  return { index, label, ch, heading, who, where };
}

export function bibleDocument(p: Project, opts: BibleOptions): Block[] {
  const n = namer(p);
  const want = new Set(opts.sections);
  const out: Block[] = [];
  const words = p.chapters.reduce((s, c) => s + countWords(c.text), 0);

  out.push({ t: "title", text: p.title || "Untitled story" });
  if (p.author) out.push({ t: "subtitle", text: `by ${p.author}` });
  out.push({ t: "p", style: "meta", runs: [[p.genre, plural(p.chapters.length, "chapter"), words ? plural(words, "word") : "", `Story bible${opts.date ? `, ${opts.date}` : ""}`].filter(Boolean).join(" · ")] });
  if (p.logline) out.push({ t: "p", style: "lede", runs: [p.logline] });

  if (want.has("chapters") && p.chapters.length) {
    out.push({ t: "h1", text: "Chapters" });
    const starts = bookStarts(p);
    p.chapters.forEach((c, i) => {
      if (isSeries(p) && (i === 0 || starts.has(i))) { const b = bookOf(p, c)!; out.push({ t: "h2", text: `Book ${bookNumber(p, b.id)}: ${b.title}` }); }
      out.push({ t: "h3", text: n.heading(i) });
      const facts = [
        c.pov.length ? `Told by ${c.pov.map(n.who).join(" and ")}` : "",
        c.dateStart ? (c.dateEnd && c.dateEnd !== c.dateStart ? `${formatStoryDate(c.dateStart)} to ${formatStoryDate(c.dateEnd)}` : formatStoryDate(c.dateStart)) : "",
        c.text.trim() ? plural(countWords(c.text), "word") : "Not written yet",
      ].filter(Boolean);
      out.push({ t: "p", style: "meta", runs: [facts.join(" · ")] });
      if (c.summary.trim()) out.push({ t: "p", runs: [c.summary.trim()] });
      const beats = planBeats(c.plan);
      if (opts.notes && beats.length) out.push({ t: "p", style: "note", runs: [{ text: "Plan: ", b: true }, beats.join(" / ")] });
    });
  }

  if (want.has("characters") && p.characters.length) {
    out.push({ t: "h1", text: "Characters" });
    const firstSeen = new Map<Id, number>();
    for (const x of [...p.presence, ...p.events.flatMap((e) => e.characters.map((character) => ({ character, chapter: e.chapter })))]) {
      const i = n.index.get(x.chapter);
      if (i !== undefined && (firstSeen.get(x.character) ?? Infinity) > i) firstSeen.set(x.character, i);
    }
    for (const role of ROLES) {
      const cast = p.characters.filter((c) => c.role === role);
      if (!cast.length) continue;
      out.push({ t: "h2", text: ROLE_GROUP[role] });
      for (const c of cast) out.push(...character(p, c, n, firstSeen.get(c.id), opts.notes));
    }
  }

  if (want.has("places") && p.places.length) {
    out.push({ t: "h1", text: "Places" });
    for (const x of p.places) {
      out.push({ t: "h3", text: x.name });
      const visitors = [...new Set(p.presence.filter((v) => v.place === x.id).map((v) => v.character))].map(n.who);
      const first = p.presence.filter((v) => v.place === x.id).map((v) => n.index.get(v.chapter) ?? Infinity).sort((a, b) => a - b)[0];
      const facts = [cap(x.kind), first !== undefined && first !== Infinity ? `first in ${n.ch(p.chapters[first].id)}` : "", visitors.length ? `visited by ${listOf(visitors)}` : ""].filter(Boolean);
      out.push({ t: "p", style: "meta", runs: [facts.join(" · ")] });
      for (const t of paras(x.description)) out.push({ t: "p", runs: [t] });
      if (opts.notes && x.notes.trim()) out.push(...notes(x.notes));
    }
  }

  if (want.has("relationships") && p.relationships.length) {
    out.push({ t: "h1", text: "Relationships" });
    const sorted = [...p.relationships].sort((a, b) => (n.index.get(a.since) ?? 0) - (n.index.get(b.since) ?? 0) || REL_TYPES.indexOf(a.type) - REL_TYPES.indexOf(b.type));
    for (const r of sorted) {
      out.push({ t: "li", runs: [
        { text: n.who(r.a), b: true }, ` ${REL_WORD[r.type] || r.type} `, { text: n.who(r.b), b: true },
        `, from ${n.ch(r.since)}${r.until ? ` to ${n.ch(r.until)}` : ""}.`,
        ...(r.note.trim() ? [` ${r.note.trim()}`] : []),
      ] });
    }
  }

  if (want.has("timeline") && p.events.length) {
    out.push({ t: "h1", text: "Timeline" });
    out.push({ t: "p", style: "meta", runs: ["What happens, chapter by chapter. Turning points are in bold."] });
    p.chapters.forEach((c, i) => {
      const evs = p.events.filter((e) => e.chapter === c.id).sort((a, b) => a.order - b.order);
      if (!evs.length) return;
      out.push({ t: "h3", text: n.heading(i) });
      for (const e of evs) {
        const where = n.where(e.place);
        const tail = [e.date ? formatStoryDate(e.date) : "", where || "", e.characters.length ? e.characters.map(n.who).join(", ") : ""].filter(Boolean);
        out.push({ t: "li", runs: [
          e.weight === 3 ? { text: e.text, b: true } : e.text,
          ...(tail.length ? [{ text: `  ${tail.join(" · ")}`, i: true }] : []),
        ] });
      }
    });
  }

  const threads = p.threads || [];
  if (want.has("threads") && threads.length) {
    out.push({ t: "h1", text: "Plot threads" });
    const sorted = [...threads].sort((a, b) => (n.index.get(a.opened) ?? 0) - (n.index.get(b.opened) ?? 0));
    for (const t of sorted) {
      out.push({ t: "h3", text: t.title || "Untitled thread" });
      const kind = THREAD_KINDS.find((k) => k.kind === t.kind)?.label || t.kind;
      const state = t.resolved ? `paid off in ${n.ch(t.resolved)}` : t.leaveOpen ? "left open on purpose" : "still open";
      out.push({ t: "p", style: "meta", runs: [[kind, `opens in ${n.ch(t.opened)}`, state, t.characters.length ? t.characters.map(n.who).join(", ") : ""].filter(Boolean).join(" · ")] });
      for (const d of paras(t.description)) out.push({ t: "p", runs: [d] });
      const beats = [...t.beats].sort((a, b) => (n.index.get(a.chapter) ?? 0) - (n.index.get(b.chapter) ?? 0));
      for (const b of beats) out.push({ t: "li", runs: [{ text: `${cap(n.ch(b.chapter))}: `, b: true }, b.text] });
      if (t.resolved) out.push({ t: "li", runs: [{ text: `Pays off in ${n.ch(t.resolved)}: `, b: true }, t.resolution?.trim() || "(how is not written down)"] });
      if (opts.notes && t.notes.trim()) out.push(...notes(t.notes));
    }
  }

  if (want.has("lore") && p.lore.length) {
    out.push({ t: "h1", text: "Lore" });
    const cats = [...new Set(p.lore.map((l) => l.category.trim() || "Other"))];
    for (const cat of cats) {
      if (cats.length > 1) out.push({ t: "h2", text: cat });
      for (const l of p.lore.filter((x) => (x.category.trim() || "Other") === cat)) {
        out.push({ t: "h3", text: l.title || "Untitled" });
        for (const t of paras(l.body)) out.push({ t: "p", runs: [t] });
      }
    }
  }
  return out;
}

function character(p: Project, c: Character, n: ReturnType<typeof namer>, first: number | undefined, withNotes: boolean): Block[] {
  const out: Block[] = [{ t: "h3", text: c.name }];
  const facts = [
    c.aliases.length ? `also ${listOf(c.aliases, "or")}` : "",
    first !== undefined ? `first in ${n.ch(p.chapters[first].id)}` : "",
    c.tags.length ? c.tags.join(", ") : "",
  ].filter(Boolean);
  if (facts.length) out.push({ t: "p", style: "meta", runs: [cap(facts.join(" · "))] });
  for (const t of paras(c.description)) out.push({ t: "p", runs: [t] });
  // details, one line a label: "Eyes: grey, chapter 3; blue from chapter 12"
  const byLabel = new Map<string, Fact[]>();
  for (const f of factsOf(p, c.id)) if (f.label.trim() && f.value.trim() && n.index.has(f.chapter)) byLabel.set(labelKey(f.label), [...(byLabel.get(labelKey(f.label)) || []), f]);
  for (const list of byLabel.values()) {
    const said = list.map((f, i) => i === 0 ? `${f.value}, ${n.ch(f.chapter)}` : `${f.value} ${f.change ? "from" : "in"} ${n.ch(f.chapter)}`).join("; ");
    out.push({ t: "li", runs: [{ text: `${cap(list[0].label.trim())}: `, b: true }, said] });
  }
  const bonds = p.relationships.filter((r) => r.a === c.id || r.b === c.id)
    .sort((a, b) => (n.index.get(a.since) ?? 0) - (n.index.get(b.since) ?? 0));
  for (const r of bonds) {
    const other = r.a === c.id ? r.b : r.a;
    // a relationship reads from a's side: "mentor to Watson"; from b's side it turns round: "mentored by Holmes"
    const word = r.a === c.id ? REL_WORD[r.type] || r.type : REL_BACK[r.type] || REL_WORD[r.type] || r.type;
    const line = `${cap(word)} ${n.who(other)}`;
    out.push({ t: "li", runs: [`${line}, from ${n.ch(r.since)}${r.until ? ` to ${n.ch(r.until)}` : ""}`] });
  }
  for (const s of p.stateChanges.filter((x) => x.character === c.id).sort((a, b) => (n.index.get(a.chapter) ?? 0) - (n.index.get(b.chapter) ?? 0))) {
    out.push({ t: "li", runs: [{ text: `${cap(n.ch(s.chapter))}: `, b: true }, `${s.state}${s.note ? `, ${s.note}` : ""}`] });
  }
  for (const r of p.reveals.filter((x) => x.from === c.id)) {
    out.push({ t: "li", runs: [{ text: `${cap(n.ch(r.chapter))}: `, b: true }, `revealed to be ${n.who(r.to)}${r.text ? `. ${r.text}` : ""}`] });
  }
  if (withNotes && c.notes.trim()) out.push(...notes(c.notes));
  return out;
}

function notes(text: string): Block[] {
  return paras(text).map((t, i) => ({ t: "p", style: "note", runs: i === 0 ? [{ text: "Notes: ", b: true }, t] : [t] }));
}

function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }
function listOf(xs: string[], and = "and"): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${and} ${xs[xs.length - 1]}`;
}

// ---------- the manuscript ----------

/** one book of a series on its own, its chapters numbered from 1, as if it were a project of its own */
export function oneBook(p: Project, book: Id): Project {
  const b = p.books?.find((x) => x.id === book);
  if (!b || !isSeries(p)) return p;
  return { ...p, title: b.title, books: undefined, chapters: p.chapters.filter((c) => bookOf(p, c)!.id === book).map(({ book: _, ...c }) => c) };
}

/** the book itself, chapter by chapter, for Word; or one book of a series */
export function manuscriptDocument(whole: Project, book?: Id): Block[] {
  const p = book ? oneBook(whole, book) : whole;
  const n = namer(p);
  const out: Block[] = [{ t: "title", text: p.title || "Untitled story" }];
  if (p.author) out.push({ t: "subtitle", text: `by ${p.author}` });
  p.chapters.forEach((c, i) => {
    out.push({ t: "h1", text: n.heading(i) });
    for (const t of paras(c.text)) out.push({ t: "p", runs: [t] });
  });
  return out;
}

/** the book as plain text, the way the studio imports it back */
export function manuscriptText(whole: Project, book?: Id): string {
  const p = book ? oneBook(whole, book) : whole;
  const n = namer(p);
  const head = [p.title || "Untitled story", p.author ? `by ${p.author}` : ""].filter(Boolean).join("\n");
  return [head, ...p.chapters.map((c, i) => `${n.heading(i)}\n\n${paras(c.text).join("\n\n")}`)].join("\n\n\n") + "\n";
}

// ---------- Markdown ----------

export function runText(r: Run): string { return typeof r === "string" ? r : r.text; }

export function toMarkdown(blocks: Block[]): string {
  const esc = (s: string) => s.replace(/([*_`\\])/g, "\\$1");
  const md = (runs: Run[]) => runs.map((r) => {
    if (typeof r === "string") return esc(r);
    const lead = r.text.match(/^\s*/)![0], trail = r.text.match(/\s*$/)![0], core = esc(r.text.trim());
    if (!core) return r.text;
    const mark = r.b && r.i ? "***" : r.b ? "**" : r.i ? "*" : "";
    return `${lead}${mark}${core}${mark}${trail}`;
  }).join("");
  const out: string[] = [];
  let list = false;
  for (const b of blocks) {
    if (b.t !== "li" && list) { out.push(""); list = false; }
    switch (b.t) {
      case "title": out.push(`# ${b.text}`, ""); break;
      case "subtitle": out.push(`*${esc(b.text)}*`, ""); break;
      case "h1": out.push(`## ${b.text}`, ""); break;
      case "h2": out.push(`### ${b.text}`, ""); break;
      case "h3": out.push(`#### ${b.text}`, ""); break;
      case "li": out.push(`- ${md(b.runs).replace(/\n/g, " ")}`); list = true; break;
      case "p":
        if (b.style === "quote" || b.style === "note") out.push(`> ${md(b.runs).replace(/\n/g, "\n> ")}`, "");
        else if (b.style === "meta") out.push(`*${md(b.runs).trim()}*`, "");
        else out.push(md(b.runs), "");
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
