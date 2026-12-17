"use client";
// The book chapter by chapter as the writer plans it: chapters planned before they're written, moved around until the
// order is right, each with the plot threads it carries and, once drafted, how the draft measures up to its plan.
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { PlanCheck } from "@/components/studio/ai/PlanCheck";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { SaveText } from "@/components/studio/fields";
import { issuesOf } from "@/lib/continuity";
import { bookParts, insertChapter, isSeries, placeChapter, stepChapter, tidyBooks } from "@/lib/books";
import { countWords } from "@/lib/manuscript";
import { chapterStage, planBeats, planCheckStale } from "@/lib/plan";
import type { Chapter, Id, Project } from "@/lib/types";
import "./outline.css";

const STAGE = { empty: "Empty", planned: "Planned", drafted: "Drafted" } as const;

/** what each chapter does with the plot threads: opens one, moves it on, pays it off */
function threadMoves(p: Project): Map<Id, { id: Id; title: string; move: "opens" | "moves" | "pays off" }[]> {
  const out = new Map<Id, { id: Id; title: string; move: "opens" | "moves" | "pays off" }[]>();
  const add = (ch: Id | undefined, id: Id, title: string, move: "opens" | "moves" | "pays off") => {
    if (!ch) return;
    const list = out.get(ch) || [];
    if (!list.some((x) => x.id === id && x.move === move)) list.push({ id, title, move });
    out.set(ch, list);
  };
  for (const t of p.threads || []) {
    add(t.opened, t.id, t.title, "opens");
    t.beats.forEach((b) => add(b.chapter, t.id, t.title, "moves"));
    add(t.resolved, t.id, t.title, "pays off");
  }
  return out;
}

export default function OutlinePage() {
  const { project: p, update } = useStudio();
  const base = `/studio/${p.id}/`;
  const [dragging, setDragging] = useState<Id | null>(null);
  const [over, setOver] = useState<{ id: Id; after: boolean } | null>(null);

  const moves = useMemo(() => threadMoves(p), [p]);
  const notes = useMemo(() => {
    const n = new Map<Id, number>();
    for (const i of issuesOf(p, p.dismissed)) if (i.chapter && i.level !== "info") n.set(i.chapter, (n.get(i.chapter) || 0) + 1);
    return n;
  }, [p]);
  const stages = p.chapters.map(chapterStage);
  const drafted = stages.filter((s) => s === "drafted").length;
  const planned = stages.filter((s) => s === "planned").length;
  const short = p.chapters.filter((c) => c.planCheck && !planCheckStale(c) && c.planCheck.beats.some((b) => b.status === "missing")).length;

  const set = (id: Id, fn: (c: Chapter) => void) => update((q) => { const c = q.chapters.find((x) => x.id === id); if (c) fn(c); });
  const series = isSeries(p);
  const parts = bookParts(p);
  const step = async (id: Id, dir: -1 | 1) => {
    await update((q) => stepChapter(q, id, dir));
    // keep the keyboard on the same chapter's button as it moves
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-ch="${id}"] [data-dir="${dir}"]:not(:disabled)`)?.focus());
  };
  const add = async (book?: Id) => {
    let id = "";
    await update((q) => { id = insertChapter(q, undefined, book).id; });
    setTimeout(() => {
      const card = document.querySelector<HTMLElement>(`[data-ch="${id}"]`);
      card?.scrollIntoView({ block: "center", behavior: "smooth" });
      card?.querySelector<HTMLInputElement>(".ol-title")?.focus({ preventScroll: true });
    }, 120);
  };

  const drop = (target: Id, after: boolean) => {
    const id = dragging;
    setDragging(null); setOver(null);
    if (!id || id === target) return;
    update((q) => placeChapter(q, id, target, after));
  };
  /** dropped on a book's title: into that book */
  const dropInto = (book: Id) => {
    const id = dragging;
    setDragging(null); setOver(null);
    if (id) update((q) => { const c = q.chapters.find((x) => x.id === id); if (c) { c.book = book; tidyBooks(q); } });
  };

  return (
    <div className="page ol-page">
      <div className="page-head">
        <div>
          <h1>Outline</h1>
          <p>The book chapter by chapter. Plan chapters before you write them, give each the beats it should have, and move them until the order is right. Once a chapter is drafted, Claude can check it against its plan.</p>
        </div>
        <button className="btn primary" onClick={() => add()}>Plan a chapter</button>
      </div>

      <p className="ol-sum" aria-live="polite">
        {p.chapters.length} {p.chapters.length === 1 ? "chapter" : "chapters"}: {drafted} drafted{planned ? `, ${planned} only planned` : ""}
        {short ? <>. <b>{short}</b> {short === 1 ? "draft leaves out" : "drafts leave out"} part of the plan</> : null}.
      </p>

      <ol className="ol-list" onDragEnd={() => { setDragging(null); setOver(null); }}>
        {parts.map(({ book, number, chapters }) => (
          <Fragment key={book?.id ?? "book"}>
          {series && book && (
            <li
              className={`ol-book${over?.id === book.id ? " drop-into" : ""}`}
              onDragOver={(e) => { if (!dragging) return; e.preventDefault(); if (over?.id !== book.id) setOver({ id: book.id, after: false }); }}
              onDrop={(e) => { e.preventDefault(); dropInto(book.id); }}
            >
              <h2 className="ol-book-title"><span className="ol-book-n">Book {number}</span> {book.title}</h2>
              <span className="ol-book-meta">{chapters.length} {chapters.length === 1 ? "chapter" : "chapters"}</span>
              <button className="btn small ghost" onClick={() => add(book.id)} aria-label={`Plan a chapter at the end of book ${number}`}>+ Plan a chapter</button>
            </li>
          )}
          {chapters.map(({ c, i }) => {
          const stage = stages[i];
          const n = chapterLabel(p, c.id);
          const words = countWords(c.text);
          const beats = planBeats(c.plan);
          const ts = moves.get(c.id) || [];
          const issues = notes.get(c.id) || 0;
          const pov = c.pov.map((id) => p.characters.find((x) => x.id === id)?.name).filter(Boolean);
          const cls = ["ol-card", `st-${stage}`, dragging === c.id && "dragging", over?.id === c.id && (over.after ? "drop-after" : "drop-before")].filter(Boolean).join(" ");
          return (
            <li
              key={c.id} data-ch={c.id} className={cls}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                if (over?.id !== c.id || over.after !== after) setOver({ id: c.id, after });
              }}
              onDrop={(e) => { e.preventDefault(); drop(c.id, over?.after ?? false); }}
            >
              <div className="ol-side">
                <span
                  className="ol-handle" draggable title="Drag to move" aria-hidden="true"
                  onDragStart={(e) => { setDragging(c.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.title || n); const card = e.currentTarget.closest("li"); if (card) e.dataTransfer.setDragImage(card, 24, 24); }}
                >⋮⋮</span>
                <span className="ol-n">{n.length <= 4 ? n : ""}</span>
                <span className="ol-moves">
                  <button className="icon-btn" data-dir={-1} disabled={i === 0} onClick={() => step(c.id, -1)} aria-label={`Move chapter ${n} earlier`} title="Move earlier">↑</button>
                  <button className="icon-btn" data-dir={1} disabled={i === p.chapters.length - 1} onClick={() => step(c.id, 1)} aria-label={`Move chapter ${n} later`} title="Move later">↓</button>
                </span>
              </div>

              <div className="ol-main">
                <div className="ol-top">
                  <span className={`ol-stage st-${stage}`}>{STAGE[stage]}</span>
                  {n.length > 4 && <span className="ol-label">{n}</span>}
                  <SaveText className="input bare ol-title" value={c.title} onSave={(v) => set(c.id, (x) => { x.title = v.replace(/\s*\n\s*/g, " "); })} placeholder="Untitled chapter" aria-label={`Title of chapter ${n}`} />
                  <Link className="btn small ghost ol-open" href={`${base}manuscript/?ch=${c.id}`}>{stage === "drafted" ? "Open" : "Write it"}</Link>
                </div>

                <SaveText
                  multiline rows={Math.max(1, Math.min(8, beats.length))} className="textarea ol-plan"
                  value={c.plan || ""} onSave={(v) => set(c.id, (x) => { if (v.trim()) x.plan = v; else delete x.plan; })}
                  placeholder={stage === "drafted" ? "What this chapter should do, one beat a line" : "The beats this chapter should have, one a line"}
                  aria-label={`Plan for chapter ${n}`}
                />

                <div className="ol-meta">
                  {pov.length > 0 && <span>Told by {pov.join(" and ")}</span>}
                  {words > 0 && <span>{words.toLocaleString("en")} words</span>}
                  {c.summary.trim() && <span className="ol-summary" title={c.summary}>{c.summary}</span>}
                  {issues > 0 && <Link href={`${base}continuity/`} className="ol-issues">{issues} continuity {issues === 1 ? "note" : "notes"}</Link>}
                </div>

                {ts.length > 0 && (
                  <ul className="ol-threads" aria-label="Plot threads">
                    {ts.map((t) => (
                      <li key={`${t.id}-${t.move}`} className={`mv-${t.move.replace(" ", "-")}`}>
                        <Link href={`${base}threads/?t=${t.id}`}><span className="ol-move">{t.move}</span> {t.title || "Untitled thread"}</Link>
                      </li>
                    ))}
                  </ul>
                )}

                <PlanCheck chapter={c} compact />
              </div>
            </li>
          );
          })}
          </Fragment>
        ))}
      </ol>

      <button className="ol-add" onClick={() => add()}>+ Plan a chapter at the end{series ? " of the last book" : ""}</button>
    </div>
  );
}
