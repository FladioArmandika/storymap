"use client";
// Claude reads the whole book: every chapter whose bible is still empty, in order, each one added to the bible
// before the next is read, so Claude knows who it has already met. A saved version is taken first, so the
// whole run can be undone at once. The run lives in the project's layout: it carries on while the writer moves
// between sections, and stops if they leave the project or close the tab. Reading again picks up where it stopped.
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AiError, analyseChapter, applyReading, chaptersToRead } from "@/lib/ai/client";
import { db, restoreSnapshot, snapshot, updateProject, useSetting } from "@/lib/db";
import type { Id, Project } from "@/lib/types";
import { chapterLabel, useStudio } from "../ProjectContext";
import "./ai.css";

type Phase = "running" | "done" | "stopped" | "error";
type Tally = { characters: number; places: number; events: number; relationships: number; threads: number; facts: number };

interface Run {
  phase: Phase;
  total: number;
  done: number;
  current?: Id;
  /** seconds each chapter took, for the time left */
  took: number[];
  started: number;
  before: Tally;
  after?: Tally;
  skipped: { chapter: Id; reason: string }[];
  error?: AiError;
  /** the saved version from before the run, to undo it */
  snapshotId?: number;
  undone?: boolean;
}

interface Ctx { run: Run | null; start: () => Promise<void>; stop: () => void; clear: () => void; undo: () => Promise<void> }
const ReaderCtx = createContext<Ctx | null>(null);

const tally = (p: Project): Tally => ({ characters: p.characters.length, places: p.places.length, events: p.events.length, relationships: p.relationships.length, threads: (p.threads || []).length, facts: (p.facts || []).length });
// a chapter Claude can't read is skipped, and the rest are still read; anything else stops the run
const SKIP = new Set(["too-large", "refused", "too-long", "unparsed", "empty"]);

export function BookReaderProvider({ id, children }: { id: string; children: React.ReactNode }) {
  const [run, setRun] = useState<Run | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);
  // closing the tab mid-read loses the chapter in progress: ask first
  useEffect(() => {
    if (run?.phase !== "running") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [run?.phase]);

  const start = useCallback(async () => {
    if (abort.current && !abort.current.signal.aborted) return;
    const p0 = await db.projects.get(id);
    if (!p0) return;
    const queue = chaptersToRead(p0);
    if (!queue.length) return;
    const snapshotId = await snapshot(id, "Before Claude read the whole book");
    const ctl = new AbortController();
    abort.current = ctl;
    setRun({ phase: "running", total: queue.length, done: 0, took: [], started: Date.now(), before: tally(p0), skipped: [], snapshotId });
    let phase: Phase = "done";
    let error: AiError | undefined;
    for (const ch of queue) {
      if (ctl.signal.aborted) { phase = "stopped"; break; }
      setRun((r) => r && { ...r, current: ch });
      const t0 = Date.now();
      try {
        const p = await db.projects.get(id);
        if (!p) break;
        const reading = await analyseChapter(p, ch, ctl.signal);
        await updateProject(id, (d) => { applyReading(d, ch, reading); });
      } catch (e) {
        if (ctl.signal.aborted || (e as Error).name === "AbortError") { phase = "stopped"; break; }
        const err = e instanceof AiError ? e : new AiError("network", "Claude couldn’t be reached. Check the connection, then read on.");
        if (SKIP.has(err.code)) {
          setRun((r) => r && { ...r, done: r.done + 1, skipped: [...r.skipped, { chapter: ch, reason: err.message }] });
          continue;
        }
        phase = "error"; error = err;
        break;
      }
      const took = (Date.now() - t0) / 1000;
      setRun((r) => r && { ...r, done: r.done + 1, took: [...r.took, took] });
    }
    const end = await db.projects.get(id);
    abort.current = null;
    setRun((r) => r && { ...r, phase, error, current: undefined, ...(end ? { after: tally(end) } : {}) });
  }, [id]);

  const stop = useCallback(() => abort.current?.abort(), []);
  const clear = useCallback(() => setRun(null), []);
  const undo = useCallback(async () => {
    if (!run?.snapshotId) return;
    await restoreSnapshot(run.snapshotId);
    setRun((r) => r && { ...r, undone: true });
  }, [run?.snapshotId]);

  const value = useMemo(() => ({ run, start, stop, clear, undo }), [run, start, stop, clear, undo]);
  return <ReaderCtx.Provider value={value}>{children}</ReaderCtx.Provider>;
}

export function useBookReader(): Ctx {
  const ctx = useContext(ReaderCtx);
  if (!ctx) throw new Error("useBookReader outside a project");
  return ctx;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const minutes = (s: number) => (s < 90 ? "about a minute" : `about ${Math.round(s / 60)} minutes`);

/** what the run added, in a sentence */
function added(run: Run): string {
  if (!run.after) return "";
  const d = (k: keyof Tally) => Math.max(0, run.after![k] - run.before[k]);
  const parts = [
    d("characters") && plural(d("characters"), "character"), d("places") && plural(d("places"), "place"),
    d("events") && plural(d("events"), "event"), d("relationships") && plural(d("relationships"), "relationship"),
    d("threads") && plural(d("threads"), "plot thread"), d("facts") && plural(d("facts"), "character detail"),
  ].filter(Boolean) as string[];
  if (!parts.length) return "Nothing new was added.";
  return `Added ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}.`;
}

/** the card that starts a read of the whole book, shows its progress, and reports what it found */
export function ReadBookPanel() {
  const { project } = useStudio();
  const { run, start, stop, clear, undo } = useBookReader();
  const ownKey = useSetting<string>("anthropicKey", "");
  const [now, setNow] = useState(() => Date.now());
  const queue = useMemo(() => chaptersToRead(project), [project]);
  const base = `/studio/${project.id}/`;

  useEffect(() => {
    if (run?.phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [run?.phase]);

  if (!run && !queue.length) return null;
  const withText = project.chapters.filter((c) => c.text.trim()).length;

  if (!run) {
    // a chapter takes Claude about half a minute, and longer the longer it is
    const estimate = queue.reduce((n, id) => n + 30 + (project.chapters.find((c) => c.id === id)?.text.length || 0) / 1000, 0);
    const fresh = queue.length === withText;
    return (
      <section className="ai-panel rb" id="read-book" aria-labelledby="rb-title">
        <div className="ai-head">
          <span className="ai-mark" aria-hidden="true">✦</span>
          <div className="grow">
            <h2 className="ai-title" id="rb-title">{fresh ? "Let Claude build the bible" : "Let Claude read the rest"}</h2>
            <p className="ai-sub rb-sub">
              Claude reads {fresh ? `all ${plural(queue.length, "chapter")}` : `the ${plural(queue.length, "chapter")} whose bible is still empty`}, in order,
              and adds the characters, places, events, relationships and plot threads it finds. Chapters you’ve already filled in are left alone.
              A saved version is kept first, so you can undo the whole read in one step.
            </p>
            <p className="faint rb-note">
              Takes {minutes(estimate)}. You can keep working in other sections; leave this tab open.
              {!ownKey && queue.length > 15 && <> This site lends a limited number of Claude requests an hour: with a long book it stops at the limit and picks up where it left off when you read on. <Link href={`${base}settings/#ai`}>Add your own key</Link> to read it in one go.</>}
            </p>
          </div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={start}>Read {plural(queue.length, "chapter")}</button>
        </div>
      </section>
    );
  }

  const pct = run.total ? Math.round((run.done / run.total) * 100) : 0;
  const avg = run.took.length ? run.took.reduce((a, b) => a + b, 0) / run.took.length : 60;
  const left = Math.max(0, (run.total - run.done) * avg - (run.current ? Math.min(avg, (now - run.started) / 1000 - run.took.reduce((a, b) => a + b, 0)) : 0));
  const current = run.current ? project.chapters.find((c) => c.id === run.current) : undefined;

  return (
    <section className={`ai-panel rb${run.phase === "running" ? " running" : ""}`} id="read-book" aria-labelledby="rb-title">
      <div className="ai-head">
        <span className="ai-mark" aria-hidden="true">✦</span>
        <div className="grow">
          <h2 className="ai-title" id="rb-title">
            {run.phase === "running" ? "Claude is reading the book" : run.undone ? "The read was undone" : run.phase === "done" ? "Claude has read the book" : run.phase === "stopped" ? "Reading stopped" : "Reading paused"}
          </h2>
          {run.phase === "running" ? (
            <p className="ai-sub" role="status">
              <span key={run.current} className="rb-now">Chapter {chapterLabel(project, run.current)} of {project.chapters.length}{current?.title ? `: ${current.title}` : ""}</span>
              <span className="faint"> · {run.done} of {run.total} read · {minutes(left)} left</span>
            </p>
          ) : (
            <p className="ai-sub" role="status">
              {run.undone ? "The bible is back as it was before Claude read it." : <>Read {plural(run.done - run.skipped.length, "chapter")}{run.done < run.total ? ` of ${run.total}` : ""}. {added(run)}</>}
            </p>
          )}
        </div>
      </div>

      <div className="rb-bar" role="progressbar" aria-label="Chapters read" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={run.done}>
        <span style={{ transform: `scaleX(${pct / 100})` }} />
      </div>

      {run.error && (
        <p className="ai-error" role="alert">
          {run.error.message}{" "}
          {(run.error.code === "no-key" || run.error.code === "limit") && <Link href={`${base}settings/#ai`}>Open Settings</Link>}
          {queue.length > 0 && <> Reading on starts at chapter {chapterLabel(project, queue[0])}.</>}
        </p>
      )}
      {run.skipped.length > 0 && !run.undone && (
        <ul className="rb-skipped">
          {run.skipped.map((s) => (
            <li key={s.chapter}><Link href={`${base}manuscript/?ch=${s.chapter}`}>Chapter {chapterLabel(project, s.chapter)}</Link> was skipped: {s.reason}</li>
          ))}
        </ul>
      )}

      <div className="row" style={{ marginTop: 14 }}>
        {run.phase === "running" ? (
          <button className="btn small" onClick={stop}>Stop</button>
        ) : (
          <>
            {queue.length > 0 && !run.undone && <button className="btn small primary" onClick={start}>Read on: {plural(queue.length, "chapter")} left</button>}
            {!run.undone && run.after && (
              <>
                <Link className="btn small" href={`${base}characters/`}>See the cast</Link>
                <Link className="btn small" href={`${base}threads/`}>See the plot threads</Link>
              </>
            )}
            {run.snapshotId && !run.undone && run.done > 0 && <button className="btn small ghost" onClick={() => { if (window.confirm("Undo everything Claude added in this read? The bible goes back to how it was before.")) undo(); }}>Undo the whole read</button>}
            <button className="btn small ghost" onClick={clear}>Close</button>
          </>
        )}
      </div>
    </section>
  );
}

/** a line in the sidebar while Claude reads, so the writer can see it carries on */
export function ReaderStatus({ id }: { id: string }) {
  const { run } = useBookReader();
  if (run?.phase !== "running") return null;
  return (
    <Link className="rb-status" href={`/studio/${id}/#read-book`}>
      <span className="ai-pulse" aria-hidden="true" />
      <span>Claude is reading · {run.done}/{run.total}</span>
    </Link>
  );
}
