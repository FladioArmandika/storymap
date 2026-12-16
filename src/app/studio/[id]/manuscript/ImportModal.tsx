"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import { splitManuscript } from "@/lib/manuscript";
import { chapterHeading, fmt, Modal } from "./shared";

const SHOWN = 6;

export function ImportModal({ onClose, go }: { onClose: () => void; go: (id: string) => void }) {
  const { project, update } = useStudio();
  const [text, setText] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const deferred = useDeferredValue(text);
  const result = useMemo(() => splitManuscript(deferred), [deferred]);
  const words = result.chapters.reduce((n, c) => n + c.words, 0);

  // a new project starts with one empty chapter; an import takes its place rather than following it
  const only = project.chapters.length === 1 ? project.chapters[0] : null;
  const replace = !!only && !only.text.trim() && !only.title.trim() && !only.summary.trim();
  const last = project.chapters[project.chapters.length - 1];

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    if (!/\.(txt|md|markdown|text)$/i.test(f.name) && !/^text\//.test(f.type)) { setError("That file isn’t plain text. Save it as .txt or .md and try again."); return; }
    if (f.size > 20_000_000) { setError("That file is over 20 MB, which is more than a manuscript should be."); return; }
    setText(await f.text());
    setFile(f.name);
  };

  const run = async () => {
    if (!result.chapters.length) return;
    setBusy(true);
    await snapshot(project.id, `Before importing ${file ? file : "a manuscript"}`);
    const made = result.chapters.map((c, k) => ({
      id: newId(), title: c.title, ...(labelOf(c.label, k) ? { label: labelOf(c.label, k) } : {}), text: c.text, summary: "", pov: [], published: false,
    }));
    await update((p) => {
      if (replace) {
        const old = p.chapters[0].id;
        p.chapters = made;
        // anything already recorded against the empty chapter moves to the first imported one
        for (const list of [p.events, p.presence, p.stateChanges, p.reveals]) list.forEach((x) => { if (x.chapter === old) x.chapter = made[0].id; });
        p.relationships.forEach((r) => { if (r.since === old) r.since = made[0].id; });
      } else {
        p.chapters.push(...made);
      }
    });
    onClose();
    go(made[0].id);
  };

  const n = result.chapters.length;
  // the book's own number is kept only where it differs from where the chapter lands in this project
  const offset = replace ? 0 : project.chapters.length;
  const labelOf = (label: string | undefined, k: number) => (label && !(/^\d+$/.test(label) && Number(label) === offset + k + 1) ? label : undefined);
  return (
    <Modal title="Import a manuscript" onClose={onClose} wide>
      <p className="muted ms-modal-lede">
        Paste the book or choose a .txt or .md file. It’s split into chapters at heading lines such as “Chapter 12”, “CHAPTER IV”, “Chapter Twelve”, “# A title”, Prologue, Epilogue and “Part One”.
      </p>

      <label
        className={`ms-drop${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="sr-only" onChange={(e) => read(e.target.files?.[0])} />
        <span className="ms-drop-main">{file ? file : "Choose a file"}</span>
        <span className="faint">{file ? "Choose another, or drop one here" : "or drop it here"}</span>
      </label>
      {error && <p className="ms-error" role="alert">{error}</p>}

      <div className="field" style={{ marginTop: 14 }}>
        <span>Or paste the text</span>
        <textarea
          className="textarea ms-paste" rows={7} value={text} spellCheck={false} aria-label="Manuscript text"
          onChange={(e) => { setText(e.target.value); setFile(null); }}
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
          {replace ? "They replace the empty chapter this story starts with." : `They’re added after ${chapterHeading(project, last.id).replace(/^Chapter/, "chapter")}, as drafts.`}
        </span>
        <div className="row">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={run} disabled={!n || busy}>{n > 1 ? `Import ${n} chapters` : "Import"}</button>
        </div>
      </div>
    </Modal>
  );
}
