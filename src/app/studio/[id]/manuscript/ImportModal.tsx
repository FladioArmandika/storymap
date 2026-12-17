"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { snapshot } from "@/lib/db";
import { addBook, isSeries, tidyBooks } from "@/lib/books";
import { newId } from "@/lib/ids";
import type { Chapter } from "@/lib/types";
import { splitManuscript } from "@/lib/manuscript";
import { readWordFile } from "@/lib/wordfile";
import { chapterHeading, fmt, Modal } from "./shared";

const SHOWN = 6;

export function ImportModal({ onClose, go }: { onClose: () => void; go: (id: string) => void }) {
  const { project, update } = useStudio();
  const [text, setText] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  /** what a Word file's headings said, to tell the writer how the book was split */
  const [styled, setStyled] = useState<number | null>(null);
  const deferred = useDeferredValue(text);
  const result = useMemo(() => splitManuscript(deferred), [deferred]);
  const words = result.chapters.reduce((n, c) => n + c.words, 0);

  // a new project starts with one empty chapter; an import takes its place rather than following it
  const only = project.chapters.length === 1 ? project.chapters[0] : null;
  const replace = !!only && !only.text.trim() && !only.title.trim() && !only.summary.trim();
  const last = project.chapters[project.chapters.length - 1];
  // where the chapters go: the end of a book of the series, or a new book
  const series = isSeries(project);
  const [into, setInto] = useState<string>(series ? project.books!.at(-1)!.id : "");

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    if (f.size > 60_000_000) { setError("That file is over 60 MB, which is more than a manuscript should be."); return; }
    if (/\.(docx|odt)$/i.test(f.name)) {
      setReading(true);
      try {
        const w = await readWordFile(await f.arrayBuffer());
        if (!w.text.trim()) { setError("That file has no text in it."); return; }
        setText(w.text);
        setFile(f.name);
        setStyled(w.chapterHeadings);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That file couldn’t be read.");
      } finally {
        setReading(false);
      }
      return;
    }
    if (/\.(doc|rtf|pages)$/i.test(f.name)) { setError(`Storymap can’t read .${f.name.split(".").pop()} files. Save it as .docx (Word, Pages and Google Docs all can) and try again.`); return; }
    if (!/\.(txt|md|markdown|text)$/i.test(f.name) && !/^text\//.test(f.type)) { setError("Storymap reads Word (.docx), OpenDocument (.odt), plain text and Markdown files."); return; }
    setText(await f.text());
    setFile(f.name);
    setStyled(null);
  };

  const run = async () => {
    if (!result.chapters.length) return;
    setBusy(true);
    await snapshot(project.id, `Before importing ${file ? file : "a manuscript"}`);
    const made: Chapter[] = result.chapters.map((c, k) => ({
      id: newId(), title: c.title, ...(labelOf(c.label, k) ? { label: labelOf(c.label, k) } : {}), text: c.text, summary: "", pov: [], published: false,
    }));
    await update((p) => {
      if (replace) {
        const old = p.chapters[0].id;
        p.chapters = made;
        // anything already recorded against the empty chapter moves to the first imported one
        for (const list of [p.events, p.presence, p.stateChanges, p.reveals, p.facts || []]) list.forEach((x) => { if (x.chapter === old) x.chapter = made[0].id; });
        p.relationships.forEach((r) => { if (r.since === old) r.since = made[0].id; });
      } else if (into === "new") {
        addBook(p, file ? file.replace(/\.[a-z]+$/i, "") : `Book ${(p.books?.length || 1) + 1}`, made);
      } else {
        if (into && isSeries(p)) for (const c of made) c.book = into;
        p.chapters.push(...made);
        tidyBooks(p);
      }
    });
    onClose();
    go(made[0].id);
  };

  const n = result.chapters.length;
  // the book's own number is kept only where it differs from where the chapter lands in this project
  const offset = replace || into === "new" ? 0 : series ? project.chapters.filter((c) => c.book === into).length : project.chapters.length;
  const intoBook = series ? project.books!.find((b) => b.id === into) : undefined;
  const labelOf = (label: string | undefined, k: number) => (label && !(/^\d+$/.test(label) && Number(label) === offset + k + 1) ? label : undefined);
  return (
    <Modal title="Import a manuscript" onClose={onClose} wide>
      <p className="muted ms-modal-lede">
        Choose a Word file (.docx, as Word, Google Docs and Pages save), an .odt, a .txt or .md file, or paste the book.
        It’s split into chapters at headings: the ones styled as headings in Word, and lines such as “Chapter 12”, “CHAPTER IV”, “Chapter Twelve”, Prologue, Epilogue and “Part One”. It’s read here, in your browser.
      </p>

      <label
        className={`ms-drop${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept=".docx,.odt,.txt,.md,.markdown,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text" className="sr-only" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
        <span className="ms-drop-main">{reading ? "Reading…" : file ? file : "Choose a file"}</span>
        <span className="faint">{file ? "Choose another, or drop one here" : "Word, OpenDocument, text or Markdown · or drop it here"}</span>
      </label>
      {error && <p className="ms-error" role="alert">{error}</p>}

      <div className="field" style={{ marginTop: 14 }}>
        <span>Or paste the text</span>
        <textarea
          className="textarea ms-paste" rows={7} value={text} spellCheck={false} aria-label="Manuscript text"
          onChange={(e) => { setText(e.target.value); setFile(null); setStyled(null); }}
          placeholder={"Chapter 1\nThe Stick\n\nMr. Sherlock Holmes, who was usually very late in the mornings…"}
        />
      </div>

      {text.trim() && (
        <div className="ms-preview" aria-live="polite">
          {n === 0 ? <p className="faint">No words found yet.</p> : (
            <>
              <p className="ms-preview-sum">
                {result.headings === 0
                  ? <>No chapter headings found, so it comes in as <b>one chapter</b> of {fmt(words)} words.</>
                  : <><b>{n} {n === 1 ? "chapter" : "chapters"}</b> found · {fmt(words)} words</>}
              </p>
              {styled !== null && <p className="faint ms-preview-note">{styled > 0 ? "Split at the headings styled in the file. " : ""}Italics and other formatting aren’t kept; the words are.</p>}
              <ol className="ms-preview-list">
                {result.chapters.slice(0, SHOWN).map((c, k) => (
                  <li key={k}>
                    <span className="ms-ch-n">{labelOf(c.label, k) || offset + k + 1}</span>
                    <span className={c.title ? "" : "faint"}>{c.title || "Untitled"}</span>
                    <span className="ms-ch-meta">{fmt(c.words)}</span>
                  </li>
                ))}
              </ol>
              {n > SHOWN && <p className="faint ms-preview-more">and {n - SHOWN} more</p>}
              {result.skippedWords > 0 && <p className="faint ms-preview-more">The {fmt(result.skippedWords)} {result.skippedWords === 1 ? "word" : "words"} before the first heading are left out.</p>}
            </>
          )}
        </div>
      )}

      <div className="ms-modal-foot">
        <span className="faint">
          {replace ? "They replace the empty chapter this story starts with." : (
            <label className="ms-into">
              <span className="sr-only">Where the chapters go</span>
              <select className="select" value={into} onChange={(e) => { const v = e.target.value; setInto(v); }}>
                {series
                  ? project.books!.map((b, k) => <option key={b.id} value={b.id}>At the end of book {k + 1}, {b.title}</option>)
                  : <option value="">After {chapterHeading(project, last.id).replace(/^Chapter/, "chapter")}</option>}
                <option value="new">{series ? "As a new book" : "As book 2 of a series"}</option>
              </select>
              <span>{into === "new" ? "Characters, places and lore carry over." : intoBook ? `After ${intoBook.title}’s last chapter, as drafts.` : "As drafts."}</span>
            </label>
          )}
        </span>
        <div className="row">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={run} disabled={!n || busy}>{n > 1 ? `Import ${n} chapters` : "Import"}</button>
        </div>
      </div>
    </Modal>
  );
}
