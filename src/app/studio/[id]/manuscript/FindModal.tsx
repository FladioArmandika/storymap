"use client";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { findInChapters } from "@/lib/manuscript";
import { chapterName, fmt, Modal } from "./shared";

export function FindModal({ onClose }: { onClose: () => void }) {
  const { project } = useStudio();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const result = useMemo(() => findInChapters(project.chapters, query), [project.chapters, query]);
  const byId = new Map(project.chapters.map((c) => [c.id, c]));
  const base = `/studio/${project.id}/manuscript/`;
  const searched = query.trim().length >= 2;

  return (
    <Modal title="Find in the manuscript" onClose={onClose} wide className="ms-find">
      <input
        className="input ms-find-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} data-autofocus
        placeholder="A name, a phrase, a word you overuse" aria-label="Find in all chapters"
      />
      <p className="ms-find-sum faint" aria-live="polite">
        {!searched ? "Searches the text of every chapter. Case doesn’t matter."
          : result.total === 0 ? <>Nothing matches “{query.trim()}”.</>
          : <>{fmt(result.total)} {result.total === 1 ? "match" : "matches"} in {result.groups.length} {result.groups.length === 1 ? "chapter" : "chapters"}{result.truncated && ", the first 300 shown"}</>}
      </p>
      {searched && result.groups.length > 0 && (
        <ol className="ms-find-groups">
          {result.groups.map((g) => {
            const c = byId.get(g.chapterId)!;
            return (
              <li key={g.chapterId}>
                <div className="ms-find-ch">
                  <span>{chapterName(project, c)}</span>
                  <span className="faint">{g.matches.length}</span>
                </div>
                <ul>
                  {g.matches.map((m) => (
                    <li key={m.at}>
                      <Link replace href={`${base}?ch=${g.chapterId}&at=${m.at}&len=${m.match.length}`} onClick={onClose} className="ms-find-hit">
                        {m.before}<mark>{m.match}</mark>{m.after}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
