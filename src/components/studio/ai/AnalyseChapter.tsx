"use client";
// Claude reads one chapter and proposes additions to the bible; the writer picks what to keep.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { snapshot } from "@/lib/db";
import { AiError, analyseChapter, applySuggestions, describeSuggestion, toSuggestions } from "@/lib/ai/client";
import type { Suggestion } from "@/lib/types";
import { chapterLabel, useStudio } from "../ProjectContext";
import { useBookReader } from "./BookReader";
import "./ai.css";

const GROUPS: { kind: Suggestion["kind"]; label: string }[] = [
  { kind: "summary", label: "Chapter details" },
  { kind: "character", label: "Characters" },
  { kind: "place", label: "Places" },
  { kind: "event", label: "Events" },
  { kind: "presence", label: "Who’s where" },
  { kind: "relationship", label: "Relationships" },
  { kind: "state", label: "Changes of state" },
  { kind: "reveal", label: "Reveals" },
  { kind: "fact", label: "Character details" },
  { kind: "thread", label: "Plot threads" },
];

export function AnalyseChapter({ chapterId }: { chapterId: string }) {
  const { project, update } = useStudio();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<AiError | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [off, setOff] = useState<Set<string>>(new Set());
  const abort = useRef<AbortController | null>(null);
  // one read at a time: while Claude reads the whole book, it reads this chapter in turn
  const bookRun = useBookReader().run?.phase === "running";
  const chapter = project.chapters.find((c) => c.id === chapterId);
  const pending = useMemo(() => (project.suggestions || []).filter((s) => s.chapter === chapterId), [project.suggestions, chapterId]);

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { setError(null); setOff(new Set()); }, [chapterId]);

  if (!chapter) return null;
  const label = chapterLabel(project, chapterId);
  // "chapter 4", but "the Prologue"
  const named = /^[\dIVXLC.]+$/i.test(label) ? `chapter ${label}` : label;

  const run = async () => {
    setRunning(true); setError(null); setElapsed(0);
    abort.current = new AbortController();
    try {
      const result = await analyseChapter(project, chapterId, abort.current.signal);
      await update((p) => {
        p.suggestions = [...(p.suggestions || []).filter((s) => s.chapter !== chapterId), ...toSuggestions(p, chapterId, result)];
      });
      setOff(new Set());
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof AiError ? e : new AiError("unknown", String((e as Error).message || e)));
    } finally {
      setRunning(false);
    }
  };

  const accept = async (which: Suggestion[]) => {
    if (!which.length) return;
    await snapshot(project.id, `Before adding Claude’s suggestions for ${named}`);
    await update((p) => applySuggestions(p, which));
  };
  const dismiss = (which: Suggestion[]) => {
    const ids = new Set(which.map((s) => s.id));
    return update((p) => { p.suggestions = (p.suggestions || []).filter((s) => !ids.has(s.id)); });
  };
  const chosen = pending.filter((s) => !off.has(s.id));

  return (
    <section className="ai-panel" aria-label="Claude">
      <div className="ai-head">
        <span className="ai-mark" aria-hidden="true">✦</span>
        <div className="grow">
          <div className="ai-title">Read with Claude</div>
          <p className="ai-sub">
            {pending.length ? `${pending.length} suggestion${pending.length === 1 ? "" : "s"} from chapter ${label} to review.`
              : "Claude reads this chapter and suggests the characters, places, events and relationships to add. Nothing changes until you accept."}
          </p>
        </div>
      </div>

      {running ? (
        <div className="ai-running" role="status">
          <span className="ai-pulse" aria-hidden="true" />
          <span>Reading {named}… {elapsed > 2 && <span className="faint">{elapsed}s</span>}</span>
          <button className="btn small ghost" onClick={() => abort.current?.abort()}>Cancel</button>
        </div>
      ) : (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small primary" onClick={run} disabled={!chapter.text.trim() || bookRun} title={chapter.text.trim() ? undefined : "Add the chapter’s text first"}>
            {pending.length ? "Read it again" : `Read ${named}`}
          </button>
          {!chapter.text.trim() && <span className="faint" style={{ fontSize: 13 }}>Add the chapter’s text first.</span>}
          {bookRun && chapter.text.trim() && <span className="faint" style={{ fontSize: 13 }}>Claude is reading the whole book.</span>}
        </div>
      )}

      {error && (
        <p className="ai-error" role="alert">
          {error.message}{" "}
          {(error.code === "no-key" || error.code === "limit") && <Link href={`/studio/${project.id}/settings/#ai`}>Open Settings</Link>}
        </p>
      )}

      {pending.length > 0 && !running && (
        <div className="ai-review">
          {GROUPS.map((g) => {
            const items = pending.filter((s) => s.kind === g.kind);
            if (!items.length) return null;
            return (
              <div key={g.kind} className="ai-group">
                <div className="ai-group-head">
                  <span className="section-label" style={{ margin: 0 }}>{g.label}</span>
                  <span className="faint mono" style={{ fontSize: 11 }}>{items.filter((s) => !off.has(s.id)).length}/{items.length}</span>
                </div>
                <ul>
                  {items.map((s) => (
                    <li key={s.id}>
                      <label className={`ai-item${off.has(s.id) ? " off" : ""}`}>
                        <input type="checkbox" checked={!off.has(s.id)} onChange={() => setOff((o) => { const n = new Set(o); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} />
                        <span>
                          {describeSuggestion(project, s, pending)}
                          {s.kind === "character" && !s.data.existing && <span className="ai-new">new</span>}
                          {(s.kind === "place" || (s.kind === "thread" && s.data.move === "opens")) && <span className="ai-new">new</span>}
                          {typeof s.data.quote === "string" && <q className="ai-quote">{s.data.quote}</q>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div className="ai-actions">
            <button className="btn small primary" onClick={() => accept(chosen)} disabled={!chosen.length}>Add {chosen.length} to the bible</button>
            <button className="btn small ghost" onClick={() => dismiss(pending)}>Dismiss all</button>
          </div>
        </div>
      )}
    </section>
  );
}
