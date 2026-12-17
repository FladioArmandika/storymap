"use client";
import { useEffect, useRef } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { confirmDelete } from "@/components/studio/fields";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import { countWords } from "@/lib/manuscript";
import type { Chapter, Project } from "@/lib/types";
import { chapterHeading, fmt } from "./shared";

export function ChapterList({ selected, go }: { selected: Chapter; go: (id: string) => void }) {
  const { project, update } = useStudio();
  const listRef = useRef<HTMLOListElement>(null);
  const i = project.chapters.findIndex((c) => c.id === selected.id);
  const last = project.chapters.length - 1;

  // keep the selected chapter in view inside the list, without scrolling the page
  useEffect(() => {
    const ol = listRef.current;
    const row = ol?.querySelector<HTMLElement>("[aria-current='true']");
    if (!ol || !row) return;
    const top = row.offsetTop - ol.offsetTop;
    if (top < ol.scrollTop || top + row.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTop = top - ol.clientHeight / 2 + row.offsetHeight / 2;
  }, [selected.id]);

  const add = async () => {
    const id = newId();
    await update((p) => {
      const at = p.chapters.findIndex((c) => c.id === selected.id);
      p.chapters.splice(at + 1, 0, { id, title: "", text: "", summary: "", pov: [], published: false });
    });
    go(id);
    setTimeout(() => document.querySelector<HTMLInputElement>(".ms-title")?.focus(), 120);
  };

  const move = (dir: -1 | 1) => update((p) => {
    const a = p.chapters.findIndex((c) => c.id === selected.id);
    const b = a + dir;
    if (a < 0 || b < 0 || b >= p.chapters.length) return;
    [p.chapters[a], p.chapters[b]] = [p.chapters[b], p.chapters[a]];
  });

  const togglePublished = () => update((p) => {
    const c = p.chapters.find((x) => x.id === selected.id);
    if (c) c.published = !c.published;
  });

  const remove = async () => {
    const uses = chapterUses(project, selected.id);
    const name = `${chapterHeading(project, selected.id).replace(/^Chapter/, "chapter")}${selected.title ? ` (“${selected.title}”)` : ""}`;
    if (!confirmDelete(`${name}, its text${uses ? ` and the ${uses} things the bible records in it` : ""}`)) return;
    await snapshot(project.id, `Before deleting ${name}`);
    const next = project.chapters[i + 1]?.id || project.chapters[i - 1]?.id;
    await update((p) => deleteChapter(p, selected.id));
    if (next) go(next);
  };

  return (
    <aside className="ms-list" aria-label="Chapters">
      <div className="ms-list-head">
        <h2 className="section-label">Chapters</h2>
        <button className="btn small ghost" onClick={add} title="Add a chapter after the selected one">Add</button>
      </div>
      <ol className="ms-chapters" ref={listRef}>
        {project.chapters.map((c) => {
          const words = countWords(c.text);
          const on = c.id === selected.id;
          // a long label ("Prologue", "Part Two") goes with the title rather than in the number column
          const n = chapterLabel(project, c.id);
          return (
            <li key={c.id}>
              <button className={`ms-ch${on ? " on" : ""}`} aria-current={on} onClick={() => go(c.id)}>
                <span className="ms-ch-n">{n.length <= 4 ? n : ""}</span>
                <span className="ms-ch-main">
                  <span className={`ms-ch-title${c.title ? "" : " untitled"}`}>{c.title || (n.length > 4 ? n : "Untitled")}</span>
                  <span className="ms-ch-meta">{n.length > 4 && c.title ? `${n} · ` : ""}{words ? `${fmt(words)} words` : "Empty"}</span>
                </span>
                <span className={`ms-pub${c.published ? " on" : ""}`} title={c.published ? "Published" : "Draft"}>
                  <span className="sr-only">{c.published ? "published" : "draft"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="ms-list-tools" role="toolbar" aria-label={`Selected: ${chapterHeading(project, selected.id)}`}>
        <button className="icon-btn" onClick={() => move(-1)} disabled={i <= 0} aria-label="Move chapter up" title="Move up">↑</button>
        <button className="icon-btn" onClick={() => move(1)} disabled={i >= last} aria-label="Move chapter down" title="Move down">↓</button>
        <button className="btn small ghost grow" onClick={togglePublished} aria-pressed={selected.published}>
          {selected.published ? "Unpublish" : "Publish"}
        </button>
        <button className="btn small ghost danger" onClick={remove} disabled={project.chapters.length <= 1} title={project.chapters.length <= 1 ? "A story keeps at least one chapter" : undefined}>
          Delete
        </button>
      </div>
    </aside>
  );
}

/** how many bible entries point at a chapter */
export function chapterUses(p: Project, id: string): number {
  return p.events.filter((e) => e.chapter === id).length
    + p.presence.filter((x) => x.chapter === id).length
    + p.stateChanges.filter((s) => s.chapter === id).length
    + p.relationships.filter((r) => r.since === id).length
    + p.reveals.filter((r) => r.chapter === id).length
    + (p.facts || []).filter((f) => f.chapter === id).length;
}

/** removes a chapter and everything the bible records as happening in it */
export function deleteChapter(p: Project, id: string) {
  p.chapters = p.chapters.filter((c) => c.id !== id);
  p.events = p.events.filter((e) => e.chapter !== id);
  p.presence = p.presence.filter((x) => x.chapter !== id);
  p.stateChanges = p.stateChanges.filter((s) => s.chapter !== id);
  p.relationships = p.relationships.filter((r) => r.since !== id);
  p.relationships.forEach((r) => { if (r.until === id) delete r.until; });
  p.reveals = p.reveals.filter((r) => r.chapter !== id);
  if (p.facts) p.facts = p.facts.filter((f) => f.chapter !== id);
  if (p.suggestions) p.suggestions = p.suggestions.filter((s) => s.chapter !== id);
}
