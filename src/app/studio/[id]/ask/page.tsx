"use client";
import { chapterLabelAt } from "@/lib/books";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { sortCharacters } from "@/components/studio/fields";
import { AiError, askBible } from "@/lib/ai/client";
import type { Project } from "@/lib/types";
import "@/components/studio/ai/ai.css";

interface Turn { role: "user" | "assistant"; content: string; error?: { code: string; message: string } }

/** questions worth asking this book, from what's in it */
function starters(p: Project): string[] {
  const [lead, second] = sortCharacters(p.characters);
  const out: string[] = [];
  if (lead) out.push(`Trace ${lead.name}’s arc: where does it start, and what changes along the way?`);
  if (lead && second) out.push(`What does ${second.name} know about ${lead.name} by the last chapter, and from which chapter on?`);
  out.push("Which threads are still open: promises, mysteries, characters who vanish?");
  if (p.places.length) out.push("Which places matter most, and does anyone travel faster than they could?");
  out.push("Is there anything in the bible that contradicts itself?");
  return out.slice(0, 4);
}

/** an answer's text, with paragraphs and lists, bold, and “chapter 4” linking to the chapter */
function Answer({ text, project }: { text: string; project: Project }) {
  const base = `/studio/${project.id}/manuscript/`;
  const byLabel = new Map(project.chapters.map((c, i) => [chapterLabelAt(project, i).toLowerCase(), c.id]));
  const inline = (s: string, key: string) =>
    s.split(/(\*\*[^*]+\*\*|\bchapters? [\w.]+(?:(?:,| and| to|–|-) ?[\w.]+)*)/gi).map((part, k) => {
      if (/^\*\*.+\*\*$/.test(part)) return <strong key={`${key}-${k}`}>{part.slice(2, -2)}</strong>;
      const m = /^chapter ([\w.]+)$/i.exec(part);
      const id = m && byLabel.get(m[1].toLowerCase());
      return id ? <Link key={`${key}-${k}`} href={`${base}?ch=${id}`}>{part}</Link> : <Fragment key={`${key}-${k}`}>{part}</Fragment>;
    });
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          const Tag = /^\s*\d+\./.test(lines[0]) ? "ol" : "ul";
          return <Tag key={i}>{lines.map((l, k) => <li key={k}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ""), `${i}-${k}`)}</li>)}</Tag>;
        }
        return <p key={i}>{lines.map((l, k) => <Fragment key={k}>{k > 0 && <br />}{inline(l, `${i}-${k}`)}</Fragment>)}</p>;
      })}
    </>
  );
}

export default function AskPage() {
  const { project } = useStudio();
  const store = `storymap-ask:${project.id}`;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ideas = useMemo(() => starters(project), [project]);
  const empty = !project.characters.length && !project.chapters.some((c) => c.text.trim());

  // the conversation lasts as long as the tab
  useEffect(() => { try { setTurns(JSON.parse(sessionStorage.getItem(store) || "[]")); } catch { /* a fresh start */ } }, [store]);
  useEffect(() => { if (!busy) sessionStorage.setItem(store, JSON.stringify(turns)); }, [turns, busy, store]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [turns.length, busy]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    const history = turns.filter((t) => !t.error && t.content).slice(-8).map(({ role, content }) => ({ role, content }));
    setTurns((t) => [...t, { role: "user", content: text }, { role: "assistant", content: "" }]);
    setQ("");
    setBusy(true);
    abort.current = new AbortController();
    try {
      for await (const chunk of askBible(project, text, history, abort.current.signal)) {
        setTurns((t) => { const n = [...t]; n[n.length - 1] = { ...n[n.length - 1], content: n[n.length - 1].content + chunk }; return n; });
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        const err = e instanceof AiError ? e : new AiError("unknown", String((e as Error).message || e));
        setTurns((t) => { const n = [...t]; n[n.length - 1] = { ...n[n.length - 1], error: { code: err.code, message: err.message } }; return n; });
      }
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  return (
    <div className="page ask">
      <div className="page-head">
        <div>
          <h1>Ask the bible</h1>
          <p>Ask Claude anything about your book. It answers from the bible and the chapters themselves, names where things happen, and says when the book doesn’t settle it.</p>
        </div>
        {turns.length > 0 && <div className="page-actions"><button className="btn small ghost" disabled={busy} onClick={() => setTurns([])}>New conversation</button></div>}
      </div>

      <div className="ask-thread" aria-live="polite">
        {turns.length === 0 && (
          <div className="ask-start">
            {empty ? (
              <p className="empty card">The bible is empty so far. Add chapters or characters first, and Claude will have something to answer from.</p>
            ) : (
              <>
                <h2 className="section-label">Try</h2>
                <ul className="ask-ideas">
                  {ideas.map((s) => <li key={s}><button onClick={() => ask(s)}>{s}</button></li>)}
                </ul>
              </>
            )}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`ask-turn ${t.role}`}>
            {t.role === "user" ? <p>{t.content}</p> : (
              <>
                {t.content ? <Answer text={t.content} project={project} /> : !t.error && <span className="ai-running" style={{ margin: 0 }}><span className="ai-pulse" aria-hidden="true" /> Reading the bible…</span>}
                {t.error && (
                  <p className="form-error" role="alert">
                    {t.error.message}{" "}
                    {(t.error.code === "no-key" || t.error.code === "limit") && <Link href={`/studio/${project.id}/settings/#ai`}>Open Settings</Link>}
                  </p>
                )}
              </>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      <form className="ask-box" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <textarea
          ref={input} className="textarea" rows={2} value={q} placeholder="Who has seen the letter by chapter 12?" aria-label="Your question"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q); } }}
        />
        {busy
          ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
          : <button type="submit" className="btn primary" disabled={!q.trim()}>Ask</button>}
      </form>
      <p className="faint ask-note">Enter to send, Shift+Enter for a new line. Your bible and the chapters that match the question are sent to Claude with each question.</p>
    </div>
  );
}
