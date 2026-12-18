"use client";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { CharacterPicker, Field, SaveText } from "@/components/studio/fields";
import { PlanCheck } from "@/components/studio/ai/PlanCheck";
import { bookOf, chapterLabelAt } from "@/lib/books";
import { countWords, readingMinutes } from "@/lib/manuscript";
import type { Chapter } from "@/lib/types";
import { chapterHeading, fmt, minutesLabel } from "./shared";

export function ChapterEditor({ chapter, go, jump }: { chapter: Chapter; go: (id: string) => void; jump?: { at: number; len: number } }) {
  const { project, update } = useStudio();
  const set = (fn: (c: Chapter) => void) => update((p) => { const c = p.chapters.find((x) => x.id === chapter.id); if (c) fn(c); });
  const i = project.chapters.findIndex((c) => c.id === chapter.id);
  const prev = project.chapters[i - 1];
  const next = project.chapters[i + 1];
  const firstDraft = project.chapters.slice(0, i).find((c) => !c.published);
  const book = bookOf(project, chapter);

  // what's in the textarea now, before it's saved, for a live count
  const [live, setLive] = useState(chapter.text);
  const sheet = useRef<HTMLDivElement>(null);
  const textarea = () => sheet.current?.querySelector("textarea") ?? null;
  useEffect(() => {
    // an outside change (an import, another tab) reaches the textarea a frame later
    const r = requestAnimationFrame(() => setLive(textarea()?.value ?? chapter.text));
    return () => cancelAnimationFrame(r);
  }, [chapter.text]);
  const words = countWords(useDeferredValue(live));
  const saved = live === chapter.text;

  // the chapter's details fold into one line, so the page opens on the writing; the choice is remembered
  const [details, setDetails] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(DETAILS_KEY) === "open");
  const toggleDetails = () => setDetails((d) => { try { localStorage.setItem(DETAILS_KEY, d ? "closed" : "open"); } catch { /* private mode */ } return !d; });
  const pov = (chapter.pov || []).map((id) => project.characters.find((c) => c.id === id)?.name).filter(Boolean) as string[];
  const when = [chapter.dateStart, chapter.dateEnd].filter(Boolean).join(" to ");

  // arriving from Find: select the match and bring it into view
  useEffect(() => {
    const ta = textarea();
    if (!jump || !ta || !Number.isFinite(jump.at)) return;
    const r = requestAnimationFrame(() => {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(jump.at, jump.at + (jump.len || 0));
      const y = caretOffset(ta, jump.at);
      if (ta.scrollHeight > ta.clientHeight + 2) ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
      else window.scrollTo({ top: ta.getBoundingClientRect().top + window.scrollY + y - window.innerHeight / 3, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(r);
  }, [jump?.at, jump?.len]);

  return (
    <article className="ms-editor">
      <div className="ms-kicker">
        <span>
          {chapterHeading(project, chapter.id)}{" "}
          <span className="faint">{book ? `· ${book.title} · ${i + 1} of ${project.chapters.length}` : chapterLabel(project, chapter.id) === String(i + 1) ? `of ${project.chapters.length}` : `· ${i + 1} of ${project.chapters.length}`}</span>
        </span>
        <span className="ms-pager-mini">
          <button className="icon-btn" disabled={!prev} onClick={() => prev && go(prev.id)} aria-label="Previous chapter" title="Previous chapter">‹</button>
          <button className="icon-btn" disabled={!next} onClick={() => next && go(next.id)} aria-label="Next chapter" title="Next chapter">›</button>
        </span>
      </div>

      {/* a textarea so long titles wrap; Enter goes on to the text instead of breaking the line */}
      <div onKeyDownCapture={(e) => { if (e.key === "Enter") { e.preventDefault(); textarea()?.focus(); } }}>
        <SaveText multiline rows={1} className="textarea bare ms-title" value={chapter.title} onSave={(v) => set((c) => { c.title = v.replace(/\s*\n\s*/g, " "); })} placeholder="Untitled chapter" aria-label="Chapter title" spellCheck={false} />
      </div>

      <button type="button" className={`ms-facts${details ? " open" : ""}`} aria-expanded={details} aria-controls={`ms-meta-${chapter.id}`} onClick={toggleDetails}>
        <span className="ms-facts-line">
          <span>{pov.length ? `Told by ${listNames(pov)}` : <i>No point of view</i>}</span>
          {when && <span>{when}</span>}
          <span className={chapter.published ? "ms-facts-pub" : ""}>{chapter.published ? "Published" : "Draft"}</span>
          {!chapter.summary.trim() && <span className="ms-facts-todo">No summary yet</span>}
        </span>
        <span className="ms-facts-do">{details ? "Hide details" : "Chapter details"}</span>
      </button>

      <div className="ms-meta" id={`ms-meta-${chapter.id}`} hidden={!details}>
      <div className="ms-fields">
        <Field label="Label" hint={`Leave empty to number it ${chapterLabelAt({ books: project.books, chapters: project.chapters.map((c) => (c.id === chapter.id ? { ...c, label: undefined } : c)) }, i)}`}>
          <SaveText value={chapter.label || ""} onSave={(v) => set((c) => { if (v.trim()) c.label = v; else delete c.label; })} placeholder="Prologue, II.3" />
        </Field>
        <Field label="Story time from">
          <SaveText value={chapter.dateStart || ""} onSave={(v) => set((c) => { if (v.trim()) c.dateStart = v; else delete c.dateStart; })} placeholder="1889-10-01" />
        </Field>
        <Field label="To">
          <SaveText value={chapter.dateEnd || ""} onSave={(v) => set((c) => { if (v.trim()) c.dateEnd = v; else delete c.dateEnd; })} placeholder={chapter.dateStart || "Year 3, spring"} />
        </Field>
      </div>

      <div className="field">
        <span>Point of view</span>
        <CharacterPicker project={project} value={chapter.pov} onChange={(pov) => set((c) => { c.pov = pov; })} label="Point of view" placeholder="Whose eyes is it told through?" />
      </div>

      <Field label="Summary" hint="One sentence. Readers see it in the published story map, so keep later twists out of it.">
        <SaveText multiline rows={2} className="textarea ms-summary" value={chapter.summary} onSave={(v) => set((c) => { c.summary = v; })} placeholder="What happens in this chapter" />
      </Field>

      <Field label="Plan" hint="The beats you mean this chapter to have, one a line. Only you see it.">
        <SaveText multiline rows={3} className="textarea ms-plan" value={chapter.plan || ""} onSave={(v) => set((c) => { if (v.trim()) c.plan = v; else delete c.plan; })} placeholder={"She finds the letter\nHe lies about where he was"} />
      </Field>

      <div className="ms-publish">
        <button type="button" role="switch" aria-checked={chapter.published} className={`ms-switch${chapter.published ? " on" : ""}`} onClick={() => set((c) => { c.published = !c.published; })}>
          <span className="ms-switch-track" aria-hidden="true"><span /></span>
          {chapter.published ? "Published" : "Draft"}
        </button>
        <span className="faint">
          {chapter.published
            ? firstDraft ? `Readers won’t see it until ${chapterHeading(project, firstDraft.id).replace(/^Chapter/, "chapter")} is published too.` : "Readers of the published story can see this chapter."
            : "Hidden from readers. The text itself is never published."}
        </span>
      </div>
      </div>

      <div className="ms-sheet" ref={sheet} onInput={(e) => { const t = e.target as HTMLElement; if (t.tagName === "TEXTAREA") setLive((t as HTMLTextAreaElement).value); }}>
        <div className="ms-sheet-bar" aria-live="polite">
          <span>{fmt(words)} {words === 1 ? "word" : "words"}</span>
          {words > 0 && <span>{minutesLabel(readingMinutes(words))} read</span>}
          <span className={`ms-saved${saved ? "" : " pending"}`}>{saved ? "Saved" : "Saving…"}</span>
        </div>
        <SaveText
          multiline delay={800} className="ms-text" value={chapter.text} spellCheck
          onSave={(v) => set((c) => { c.text = v; })}
          aria-label={`Text of ${chapterHeading(project, chapter.id).toLowerCase()}`}
          placeholder="Start writing, or paste the chapter here."
        />
      </div>

      <PlanCheck chapter={chapter} />

      <nav className="ms-pager" aria-label="Chapters">
        {prev ? (
          <button className="ms-pager-btn" onClick={() => go(prev.id)}>
            <span className="label">‹ Previous</span>
            <span className="ms-pager-name">{chapterLabel(project, prev.id)}{prev.title ? ` · ${prev.title}` : ""}</span>
          </button>
        ) : <span />}
        {next && (
          <button className="ms-pager-btn next" onClick={() => go(next.id)}>
            <span className="label">Next ›</span>
            <span className="ms-pager-name">{chapterLabel(project, next.id)}{next.title ? ` · ${next.title}` : ""}</span>
          </button>
        )}
      </nav>
    </article>
  );
}

const DETAILS_KEY = "kenning:chapter-details";
const listNames = (n: string[]) => (n.length < 3 ? n.join(" and ") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);

/** how far down the textarea's content a character offset sits, measured with an invisible copy of it */
function caretOffset(ta: HTMLTextAreaElement, pos: number): number {
  const cs = getComputedStyle(ta);
  const div = document.createElement("div");
  const copy = ["boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "wordSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle", "textIndent", "tabSize", "overflowWrap", "wordBreak"] as const;
  for (const k of copy) div.style[k] = cs[k];
  Object.assign(div.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", whiteSpace: "pre-wrap", overflow: "hidden" });
  div.textContent = ta.value.slice(0, pos);
  const mark = document.createElement("span");
  mark.textContent = "​";
  div.appendChild(mark);
  document.body.appendChild(div);
  const y = mark.offsetTop;
  div.remove();
  return y;
}
