"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { AiError, checkContinuity } from "@/lib/ai/client";
import { issuesOf, type Issue, type Level } from "@/lib/continuity";
import type { AiCheck, Project } from "@/lib/types";
import "@/components/studio/ai/ai.css";

type Filter = "open" | Level | "dismissed";
const LEVEL_NAME: Record<Level, string> = { error: "Errors", warning: "Warnings", info: "Notes" };

export default function ContinuityPage() {
  const { project, update } = useStudio();
  const [filter, setFilter] = useState<Filter>("open");
  const base = `/studio/${project.id}/`;
  const all = useMemo(() => issuesOf(project), [project]);
  const dismissed = useMemo(() => new Set(project.dismissed || []), [project.dismissed]);
  const open = all.filter((i) => !dismissed.has(i.key));
  const count = (l: Level) => open.filter((i) => i.level === l).length;
  const shown = filter === "dismissed" ? all.filter((i) => dismissed.has(i.key)) : open.filter((i) => filter === "open" || i.level === filter);

  const dismiss = (key: string, on: boolean) =>
    update((p) => { const s = new Set(p.dismissed || []); if (on) s.add(key); else s.delete(key); p.dismissed = [...s]; });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Continuity</h1>
          <p>What the bible contradicts itself on, checked as you work, and what Claude notices when it reads a chapter against everything before it. Dismiss what’s intended: a flashback, a ghost, a lie.</p>
        </div>
      </div>

      <div className="cont-tabs" role="tablist" aria-label="Show">
        {(["open", "error", "warning", "info", "dismissed"] as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={`cont-tab${filter === f ? " on" : ""}`} onClick={() => setFilter(f)}>
            {f === "open" ? "All open" : f === "dismissed" ? "Dismissed" : LEVEL_NAME[f]}
            <span className={`mono cont-n ${f}`}>{f === "open" ? open.length : f === "dismissed" ? all.length - open.length : count(f)}</span>
          </button>
        ))}
      </div>

      <section aria-labelledby="c-rules" style={{ marginBottom: 44 }}>
        <h2 id="c-rules" className="section-label">From the bible</h2>
        {shown.length === 0 ? (
          <p className="empty card">{filter === "dismissed" ? "Nothing dismissed." : all.length === 0 ? "Nothing contradicts itself. As you add deaths, journeys, dates and relationships, the studio checks them against each other here." : "Nothing here."}</p>
        ) : (
          <div>
            {shown.map((i) => <IssueRow key={i.key} issue={i} project={project} base={base} dismissed={dismissed.has(i.key)} onDismiss={(on) => dismiss(i.key, on)} />)}
          </div>
        )}
      </section>

      <AiChecks />
    </div>
  );
}

function IssueRow({ issue, project, base, dismissed, onDismiss }: { issue: Issue; project: Project; base: string; dismissed: boolean; onDismiss: (on: boolean) => void }) {
  const chars = new Map(project.characters.map((c) => [c.id, c]));
  return (
    <div className={`issue ${issue.level}`}>
      <span className="lvl" aria-label={issue.level} />
      <div>
        <div className="kind">{issue.kind}{issue.chapter && <> · <Link href={`${base}manuscript/?ch=${issue.chapter}`}>chapter {chapterLabel(project, issue.chapter)}</Link></>}</div>
        <div style={{ marginTop: 2 }}>{issue.message}</div>
        {(issue.characters?.length || issue.places?.length || issue.threads?.length) ? (
          <div className="chips" style={{ marginTop: 8 }}>
            {issue.characters?.filter((id) => chars.has(id)).map((id) => (
              <Link key={id} className="chip" href={`${base}characters/?c=${id}`}><span className="dot" style={{ "--c": chars.get(id)!.color } as React.CSSProperties} />{chars.get(id)!.name}</Link>
            ))}
            {issue.places?.map((id) => {
              const pl = project.places.find((x) => x.id === id);
              return pl ? <Link key={id} className="chip" href={`${base}places/?pl=${id}`}>{pl.name}</Link> : null;
            })}
            {issue.threads?.map((id) => {
              const t = project.threads?.find((x) => x.id === id);
              return t ? <Link key={id} className="chip" href={`${base}threads/?t=${id}`}>Thread: {t.title}</Link> : null;
            })}
          </div>
        ) : null}
      </div>
      <button className="btn small ghost" onClick={() => onDismiss(!dismissed)}>{dismissed ? "Bring back" : "Dismiss"}</button>
    </div>
  );
}

/** Claude reads chapters against the bible before them; one stored reading per chapter */
function AiChecks() {
  const { project, update } = useStudio();
  const [running, setRunning] = useState<string | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [error, setError] = useState<AiError | null>(null);
  const abort = useRef<AbortController | null>(null);
  const base = `/studio/${project.id}/`;
  const checks = new Map((project.aiChecks || []).map((c) => [c.chapter, c]));
  const written = project.chapters.filter((c) => c.text.trim());
  const stale = (id: string) => { const c = checks.get(id); const ch = project.chapters.find((x) => x.id === id); return !c || (ch && c.textLength !== ch.text.length); };
  const todo = written.filter((c) => stale(c.id));
  const found = written.reduce((n, c) => n + (checks.get(c.id)?.issues.length || 0), 0);

  // one chapter at a time, in story order, so each is read against the bible as the writer left it
  const latest = useRef(project);
  latest.current = project;
  useEffect(() => {
    if (running || !queue.length) return;
    const [id, ...rest] = queue;
    setRunning(id);
    abort.current = new AbortController();
    checkContinuity(latest.current, id, abort.current.signal)
      .then(async (r) => {
        const ch = latest.current.chapters.find((c) => c.id === id);
        const check: AiCheck = { chapter: id, at: Date.now(), textLength: ch?.text.length || 0, issues: r.issues };
        await update((p) => { p.aiChecks = [...(p.aiChecks || []).filter((c) => c.chapter !== id), check]; });
        setQueue(rest);
      })
      .catch((e) => {
        setQueue([]);
        if ((e as Error).name !== "AbortError") setError(e instanceof AiError ? e : new AiError("unknown", String((e as Error).message || e)));
      })
      .finally(() => setRunning(null));
  }, [queue, running, update]);
  useEffect(() => () => abort.current?.abort(), []);

  const start = (ids: string[]) => { setError(null); setQueue(ids); };
  const stop = () => { setQueue([]); abort.current?.abort(); };
  const busy = running !== null || queue.length > 0;

  return (
    <section aria-labelledby="c-ai">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
        <div>
          <h2 id="c-ai" className="section-label" style={{ marginBottom: 4 }}>From Claude’s reading</h2>
          <p className="faint" style={{ margin: 0, fontSize: 14, maxWidth: "44em" }}>
            Claude reads a chapter against the bible as it stands before it, for what a careful reader would catch: a scar on the wrong cheek, a name spelt two ways, a letter that arrives before it was sent.
          </p>
        </div>
        {busy ? (
          <button className="btn small" onClick={stop}>Stop</button>
        ) : (
          <button className="btn small primary" disabled={!todo.length} onClick={() => start(todo.map((c) => c.id))}>
            {todo.length ? (todo.length === 1 ? "Check 1 chapter" : todo.length === written.length ? `Check all ${todo.length} chapters` : `Check ${todo.length} chapters`) : "All chapters checked"}
          </button>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error.message}{" "}
          {(error.code === "no-key" || error.code === "limit") && <Link href={`${base}settings/#ai`}>Open Settings</Link>}
        </p>
      )}
      {!written.length ? (
        <p className="empty card">No chapter has text yet. Write or paste chapters in the Manuscript and Claude can read them here.</p>
      ) : (
        <>
          {found > 0 && <p className="faint mono" style={{ fontSize: 12 }}>{found} thing{found === 1 ? "" : "s"} noticed in {written.filter((c) => checks.get(c.id)?.issues.length).length} chapters</p>}
          <ol className="ai-checks">
            {written.map((c) => {
              const check = checks.get(c.id);
              const isStale = check && stale(c.id);
              return (
                <li key={c.id}>
                  <div className="ai-check-head">
                    <span className="mono faint">{chapterLabel(project, c.id)}</span>
                    <Link href={`${base}manuscript/?ch=${c.id}`} className="grow">{c.title || <span className="faint">Untitled</span>}</Link>
                    {running === c.id ? (
                      <span className="ai-running" style={{ margin: 0 }}><span className="ai-pulse" aria-hidden="true" /> Reading…</span>
                    ) : queue.includes(c.id) ? (
                      <span className="faint" style={{ fontSize: 13 }}>Waiting</span>
                    ) : (
                      <>
                        <span className="faint" style={{ fontSize: 13 }}>
                          {!check ? "Not checked" : isStale ? "Changed since checked" : check.issues.length ? `${check.issues.length} noticed` : "Nothing noticed"}
                        </span>
                        <button className="btn small ghost" disabled={busy} onClick={() => start([c.id])}>{check ? "Check again" : "Check"}</button>
                      </>
                    )}
                  </div>
                  {check && check.issues.length > 0 && (
                    <ul className="ai-check-issues">
                      {check.issues.map((i, k) => {
                        const at = i.quote ? c.text.indexOf(i.quote) : -1;
                        return (
                          <li key={k} className={`issue ${i.level}`}>
                            <span className="lvl" aria-label={i.level} />
                            <div>
                              <div className="kind">{i.kind}</div>
                              <div style={{ marginTop: 2 }}>{i.message}</div>
                              {i.quote && (at >= 0
                                ? <Link className="ai-quote" href={`${base}manuscript/?ch=${c.id}&at=${at}&len=${i.quote.length}`}>{i.quote}</Link>
                                : <q className="ai-quote">{i.quote}</q>)}
                            </div>
                            <button className="btn small ghost" onClick={() => update((p) => {
                              const ck = p.aiChecks?.find((x) => x.chapter === c.id);
                              if (ck) ck.issues.splice(k, 1);
                            })}>Dismiss</button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
