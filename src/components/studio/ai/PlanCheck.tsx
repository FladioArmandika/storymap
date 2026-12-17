"use client";
// Claude reads a chapter's draft against its plan: which beats the draft delivers, which it only half does or
// leaves out, and what it does that the plan never mentioned. The result stays on the chapter until either changes.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AiError, checkPlan } from "@/lib/ai/client";
import { planBeats, planCheckStale, planTally } from "@/lib/plan";
import type { Chapter } from "@/lib/types";
import { useStudio } from "../ProjectContext";
import "./ai.css";

const MARK = { done: "✓", partly: "◐", missing: "✗" } as const;
const SAID = { done: "in the draft", partly: "partly in the draft", missing: "not in the draft" } as const;

export function PlanCheck({ chapter, compact = false }: { chapter: Chapter; compact?: boolean }) {
  const { project, update } = useStudio();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<AiError | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { setError(null); }, [chapter.id]);

  const beats = planBeats(chapter.plan);
  const check = chapter.planCheck;
  if (!beats.length || !chapter.text.trim()) return null;
  const stale = planCheckStale(chapter);
  const t = check ? planTally(check) : null;

  const run = async () => {
    setRunning(true); setError(null);
    abort.current = new AbortController();
    try {
      const result = await checkPlan(project, chapter.id, abort.current.signal);
      await update((p) => { const c = p.chapters.find((x) => x.id === chapter.id); if (c) c.planCheck = result; });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof AiError ? e : new AiError("unknown", String((e as Error).message || e)));
    } finally {
      setRunning(false);
    }
  };

  const button = running
    ? <span className="ai-running" role="status"><span className="ai-pulse" aria-hidden="true" /> Reading the draft against the plan… <button className="btn small ghost" onClick={() => abort.current?.abort()}>Cancel</button></span>
    : <button className={`btn small${check && !stale ? " ghost" : ""}`} onClick={run}>{check ? "Check again" : "Check the draft against the plan"}</button>;

  return (
    <div className={`plan-check${compact ? " compact" : ""}`} aria-live="polite">
      {check && t && (
        <>
          <p className="plan-tally">
            <span className="ai-mark" aria-hidden="true">✦</span>
            {t.missing || t.partly
              ? <>The draft has <b>{t.done}</b> of {check.beats.length} beats{t.partly ? <>, <b>{t.partly}</b> partly</> : null}{t.missing ? <>, and leaves out <b>{t.missing}</b></> : null}.</>
              : <>The draft has every beat of the plan.</>}
            {stale && <span className="plan-stale"> The draft or the plan has changed since.</span>}
          </p>
          {!compact && (
            <ul className="plan-beats">
              {check.beats.map((b, i) => (
                <li key={i} className={`s-${b.status}`}>
                  <span className="plan-mark" aria-hidden="true">{MARK[b.status]}</span>
                  <span>
                    <span className="plan-beat">{b.beat}</span> <span className="sr-only">({SAID[b.status]})</span>
                    {b.note && <span className="plan-note">{b.note}</span>}
                    {b.quote && <q className="ai-quote">{b.quote}</q>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!compact && check.extra.length > 0 && (
            <div className="plan-extra">
              <span className="section-label">Not in the plan</span>
              <ul>{check.extra.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
          {compact && check.beats.some((b) => b.status !== "done") && (
            <ul className="plan-beats">
              {check.beats.filter((b) => b.status !== "done").map((b, i) => (
                <li key={i} className={`s-${b.status}`}><span className="plan-mark" aria-hidden="true">{MARK[b.status]}</span><span className="plan-beat">{b.beat} <span className="sr-only">({SAID[b.status]})</span></span></li>
              ))}
            </ul>
          )}
        </>
      )}
      {!compact && <div className="row" style={{ marginTop: check ? 10 : 0 }}>{button}</div>}
      {compact && !check && <div className="row">{button}</div>}
      {error && (
        <p className="ai-error" role="alert">
          {error.message}{" "}
          {(error.code === "no-key" || error.code === "limit") && <Link href={`/studio/${project.id}/settings/#ai`}>Open Settings</Link>}
        </p>
      )}
    </div>
  );
}
