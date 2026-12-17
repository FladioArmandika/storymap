"use client";
// Taking the bible out of Storymap: as Word, as a PDF (the browser prints this page's document), or as Markdown;
// and the manuscript itself as Word or plain text. Everything is made here, in the browser.
import { isSeries } from "@/lib/books";
import { Fragment, useMemo, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { BIBLE_SECTIONS, bibleDocument, manuscriptDocument, manuscriptText, oneBook, toMarkdown, type BibleSection, type Block, type Run } from "@/lib/bible-doc";
import { toDocx } from "@/lib/docx";
import { countWords } from "@/lib/manuscript";
import type { Project } from "@/lib/types";
import "./export.css";

const COUNT: Record<BibleSection, (p: Project) => number> = {
  chapters: (p) => p.chapters.length,
  characters: (p) => p.characters.length,
  places: (p) => p.places.length,
  relationships: (p) => p.relationships.length,
  timeline: (p) => p.events.length,
  threads: (p) => (p.threads || []).length,
  lore: (p) => p.lore.length,
};

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function ExportPage() {
  const { project } = useStudio();
  const [off, setOff] = useState<Set<BibleSection>>(new Set());
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState("");
  const date = useMemo(() => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), []);
  const sections = BIBLE_SECTIONS.filter((s) => COUNT[s.key](project) > 0 && !off.has(s.key)).map((s) => s.key);
  const blocks = useMemo(() => bibleDocument(project, { sections, notes, date }), [project, sections.join(), notes, date]);
  const name = (project.title || "Untitled story").replace(/[\\/:*?"<>|]+/g, "").trim() || "Story";
  // in a series, the manuscript of the whole series or of one book
  const series = isSeries(project);
  const [book, setBook] = useState("");
  const ms = book ? oneBook(project, book) : project;
  const msName = book ? (ms.title.replace(/[\\/:*?"<>|]+/g, "").trim() || name) : name;
  const words = useMemo(() => ms.chapters.reduce((n, c) => n + countWords(c.text), 0), [ms.chapters]);
  const written = ms.chapters.filter((c) => c.text.trim()).length;

  const run = async (what: string, make: () => Promise<Blob> | Blob, file: string) => {
    setBusy(what);
    try { save(await make(), file); } finally { setBusy(""); }
  };
  const print = () => {
    // the PDF is named after the page's title
    const was = document.title;
    document.title = `${name} – Story bible`;
    window.addEventListener("afterprint", () => { document.title = was; }, { once: true });
    window.print();
  };
  const toggle = (k: BibleSection) => setOff((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <div className="page exp">
      <div className="page-head exp-head">
        <div>
          <h1>Export</h1>
          <p>Take the bible out of Storymap, to send to an editor, a co-author or a cover designer, or to keep beside the draft. It’s made here, in your browser.</p>
        </div>
      </div>

      <div className="exp-layout">
        <aside className="exp-controls" aria-label="What to export">
          <section className="exp-block" aria-labelledby="x-bible">
            <h2 id="x-bible" className="exp-title">The story bible</h2>
            <fieldset className="exp-sections">
              <legend className="section-label">What goes in</legend>
              {BIBLE_SECTIONS.map((s) => {
                const n = COUNT[s.key](project);
                return (
                  <label key={s.key} className={`exp-check${n ? "" : " none"}`}>
                    <input type="checkbox" checked={n > 0 && !off.has(s.key)} disabled={!n} onChange={() => toggle(s.key)} />
                    <span>{s.label}</span>
                    <span className="exp-n">{n || "none yet"}</span>
                  </label>
                );
              })}
            </fieldset>
            <label className="exp-check exp-notes">
              <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
              <span>Private notes<small>Your notes on characters, places and threads. Leave them out for anyone who shouldn’t see them.</small></span>
            </label>
            <div className="exp-actions">
              <button className="btn primary" disabled={!!busy || !sections.length} onClick={() => run("bible-docx", () => toDocx(blocks, { title: `${project.title || "Untitled story"}: story bible`, author: project.author }), `${name} – Story bible.docx`)}>
                {busy === "bible-docx" ? "Making it…" : "Download for Word"}
              </button>
              <button className="btn" disabled={!sections.length} onClick={print}>Save as PDF</button>
              <button className="btn ghost" disabled={!sections.length} onClick={() => run("bible-md", () => new Blob([toMarkdown(blocks)], { type: "text/markdown;charset=utf-8" }), `${name} – Story bible.md`)}>Markdown</button>
            </div>
            <p className="exp-help faint">Save as PDF opens your browser’s print window; choose “Save as PDF” as the printer.</p>
          </section>

          <section className="exp-block" aria-labelledby="x-ms">
            <h2 id="x-ms" className="exp-title">The manuscript</h2>
            <p className="exp-help">
              {written ? <>All {ms.chapters.length} chapters{book ? ` of ${ms.title}` : ""}, {words.toLocaleString("en")} words, each chapter on a new page. It imports back into Storymap as it was.</> : "Nothing is written yet."}
            </p>
            {series && (
              <select className="select exp-book" value={book} onChange={(e) => { const v = e.target.value; setBook(v); }} aria-label="Which book">
                <option value="">The whole series</option>
                {project.books!.map((b, k) => <option key={b.id} value={b.id}>Book {k + 1}: {b.title}</option>)}
              </select>
            )}
            <div className="exp-actions">
              <button className="btn" disabled={!written || !!busy} onClick={() => run("ms-docx", () => toDocx(manuscriptDocument(project, book || undefined), { title: ms.title || "Untitled story", author: project.author }), `${msName}.docx`)}>
                {busy === "ms-docx" ? "Making it…" : "Word"}
              </button>
              <button className="btn ghost" disabled={!written} onClick={() => run("ms-txt", () => new Blob([manuscriptText(project, book || undefined)], { type: "text/plain;charset=utf-8" }), `${msName}.txt`)}>Plain text</button>
            </div>
          </section>
        </aside>

        <div className="exp-preview" aria-label="Preview of the story bible">
          <article className="paper">
            {sections.length ? <Doc blocks={blocks} /> : <p className="paper-empty">Choose something to put in the bible.</p>}
          </article>
        </div>
      </div>
    </div>
  );
}

function Runs({ runs }: { runs: Run[] }) {
  return <>{runs.map((r, i) => {
    if (typeof r === "string") return <Fragment key={i}>{r}</Fragment>;
    const t = r.i ? <em>{r.text}</em> : r.text;
    return r.b ? <strong key={i}>{t}</strong> : <Fragment key={i}>{t}</Fragment>;
  })}</>;
}

/** the document as the reader of the PDF sees it; consecutive list items become one list */
function Doc({ blocks }: { blocks: Block[] }) {
  const out: React.ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === "li") {
      const items: Run[][] = [];
      while (i < blocks.length && blocks[i].t === "li") { items.push((blocks[i] as Extract<Block, { t: "li" }>).runs); i++; }
      i--;
      out.push(<ul key={i}>{items.map((runs, k) => <li key={k}><Runs runs={runs} /></li>)}</ul>);
      continue;
    }
    switch (b.t) {
      case "title": out.push(<h1 key={i} className="doc-title">{b.text}</h1>); break;
      case "subtitle": out.push(<p key={i} className="doc-sub">{b.text}</p>); break;
      case "h1": out.push(<h2 key={i} className="doc-h1">{b.text}</h2>); break;
      case "h2": out.push(<h3 key={i} className="doc-h2">{b.text}</h3>); break;
      case "h3": out.push(<h4 key={i} className="doc-h3">{b.text}</h4>); break;
      case "p": out.push(<p key={i} className={b.style ? `doc-${b.style}` : undefined}><Runs runs={b.runs} /></p>); break;
    }
  }
  return <>{out}</>;
}
