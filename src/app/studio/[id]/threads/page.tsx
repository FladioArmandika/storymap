"use client";
// Plot threads: the questions the book asks and the promises it makes, where each opens, moves on and pays off.
// The chart shows them all across the book at once; the selected one is edited below it. Private: never published.
import { bookParts, bookStarts, isSeries } from "@/lib/books";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { chapterIndex, chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { ChapterSelect, CharacterPicker, Field, SaveText, confirmDelete } from "@/components/studio/fields";
import { issuesOf } from "@/lib/continuity";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import { THREAD_KINDS, type Project, type Thread, type ThreadKind } from "@/lib/types";
import "./threads.css";

type Status = "open" | "quiet" | "resolved" | "kept";
const FILTERS: { key: "all" | Status; label: string }[] = [
  { key: "all", label: "All" }, { key: "open", label: "Open" }, { key: "quiet", label: "Gone quiet" }, { key: "resolved", label: "Paid off" },
];
const kindLabel = (k: ThreadKind) => THREAD_KINDS.find((x) => x.kind === k)?.label || k;
const STATUS_LABEL: Record<Status, string> = { open: "open", quiet: "gone quiet", resolved: "paid off", kept: "left open on purpose" };

function statusOf(t: Thread, quiet: Set<string>): Status {
  if (t.resolved) return "resolved";
  if (t.leaveOpen) return "kept";
  return quiet.has(t.id) ? "quiet" : "open";
}

/** the last chapter with any text: open threads run to here */
function lastWritten(p: Project): number {
  for (let i = p.chapters.length - 1; i >= 0; i--) if (p.chapters[i].text.trim()) return i;
  return p.chapters.length - 1;
}

export default function ThreadsPage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [fresh, setFresh] = useState<string | null>(null);
  const base = `/studio/${project.id}/threads/`;
  const threads = useMemo(() => project.threads || [], [project.threads]);
  const quiet = useMemo(() => new Set(issuesOf(project, project.dismissed).filter((i) => i.kind === "Thread gone quiet").flatMap((i) => i.threads || [])), [project]);
  const sorted = useMemo(() => [...threads].sort((a, b) => chapterIndex(project, a.opened) - chapterIndex(project, b.opened) || a.title.localeCompare(b.title)), [threads, project]);
  const shown = sorted.filter((t) => filter === "all" || statusOf(t, quiet) === filter || (filter === "open" && statusOf(t, quiet) === "quiet"));
  const selected = threads.find((t) => t.id === params.get("t")) || shown[0] || sorted[0];
  const open = threads.filter((t) => !t.resolved && !t.leaveOpen).length;

  const add = async (kind: ThreadKind = "subplot") => {
    const id = newId();
    const first = project.chapters.find((c) => c.text.trim()) || project.chapters[0];
    await update((p) => {
      (p.threads ||= []).push({ id, title: `New ${kindLabel(kind).toLowerCase()}`, kind, description: "", notes: "", characters: [], opened: first.id, beats: [] });
    });
    setFilter("all");
    setFresh(id);
    router.replace(`${base}?t=${id}`);
  };

  return (
    <div className="page th-page">
      <div className="page-head">
        <div>
          <h1>Plot threads</h1>
          <p>The questions your book asks and the promises it makes: where each one opens, moves on, and pays off. Threads stay private; readers never see them.</p>
        </div>
        {threads.length > 0 && (
          <div className="page-actions">
            <p className="th-totals"><b>{threads.length}</b> threads <b>{open}</b> open{quiet.size > 0 && <> <b className="th-gold">{quiet.size}</b> gone quiet</>}</p>
            <button className="btn primary" onClick={() => add()}>New thread</button>
          </div>
        )}
      </div>

      {threads.length === 0 ? <ThreadsEmpty project={project} onAdd={add} /> : (
        <>
          <ThreadChart project={project} threads={shown} quiet={quiet} selected={selected?.id} filter={filter} setFilter={setFilter}
            onSelect={(id) => router.replace(`${base}?t=${id}`, { scroll: false })} />
          {selected && <ThreadDetail key={selected.id} t={selected} status={statusOf(selected, quiet)} focusTitle={fresh === selected.id} />}
        </>
      )}
    </div>
  );
}

function ThreadsEmpty({ project, onAdd }: { project: Project; onAdd: (k: ThreadKind) => void }) {
  return (
    <section className="th-empty card">
      <div className="th-empty-intro">
        <h2>Every promise your book makes</h2>
        <p>
          A thread is a question readers carry from chapter to chapter: who did it, will they reach the city, what the letter said.
          Mark where each one opens, where it moves on and where it pays off, and the studio shows you the whole book’s threads at once,
          and warns you when one has gone quiet.
        </p>
        <p className="faint">
          Claude picks threads up as it reads: <Link href={`/studio/${project.id}/`}>read the whole book</Link>, or one chapter from the manuscript. Or start one yourself:
        </p>
      </div>
      <ul className="th-starters">
        {THREAD_KINDS.map((k) => (
          <li key={k.kind}>
            <button type="button" className={`th-starter k-${k.kind}`} onClick={() => onAdd(k.kind)}>
              <span className="th-starter-title"><span className="th-dot" aria-hidden />{k.label}</span>
              <span className="th-starter-line">{k.line}</span>
              <span className="th-starter-go" aria-hidden>Add →</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ThreadChart({ project, threads, quiet, selected, filter, setFilter, onSelect }: {
  project: Project; threads: Thread[]; quiet: Set<string>; selected?: string; filter: "all" | Status;
  setFilter: (f: "all" | Status) => void; onSelect: (id: string) => void;
}) {
  const n = Math.max(1, project.chapters.length);
  const end = lastWritten(project);
  const at = (ch: string | undefined) => chapterIndex(project, ch);
  const x = (i: number) => `${((i + 0.5) / n) * 100}%`;
  const every = Math.max(1, Math.ceil(n / 12));
  // in a series, the axis names the books and a line marks where each one starts
  const books = isSeries(project) ? bookParts(project).filter((b) => b.chapters.length) : [];
  const breaks = [...bookStarts(project).keys()];

  return (
    <section className="th-chart card" aria-label="Threads across the book">
      <div className="th-chart-head">
        <h2 className="section-label">Across the book</h2>
        <div className="th-filters" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className={`th-filter${filter === f.key ? " on" : ""}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>
      </div>
      <div className="th-legend" aria-hidden>
        <span><i className="m-open" /> opens</span><span><i className="m-beat" /> moves on</span><span><i className="m-paid" /> pays off</span>
        <span><i className="m-quiet" /> gone quiet</span>
        {THREAD_KINDS.map((k) => <span key={k.kind} className={`k-${k.kind}`}><i className="th-dot" /> {k.label.toLowerCase()}</span>)}
      </div>

      <div className="th-grid" style={{ "--n": n } as React.CSSProperties}>
        <div className="th-axis" aria-hidden>
          <span className="th-axis-label">Chapter</span>
          <span className="th-axis-track">
            {books.length
              ? books.map((b) => <span key={b.book!.id} className="th-book-label" style={{ left: `${(b.chapters[0].i / n) * 100}%` }} title={b.book!.title}>Book {b.number}</span>)
              : project.chapters.map((c, i) => (i % every === 0 || i === n - 1) && <span key={c.id} style={{ left: x(i) }}>{chapterLabel(project, c.id)}</span>)}
          </span>
        </div>
        {threads.length === 0 && <p className="th-none">No threads here.</p>}
        {threads.map((t, row) => {
          const s = statusOf(t, quiet);
          const o = at(t.opened);
          const r = t.resolved ? at(t.resolved) : -1;
          const beats = t.beats.map((b) => at(b.chapter)).filter((i) => i >= 0);
          const last = Math.max(o, ...beats);
          const stop = r >= 0 ? r : Math.max(last, end);
          const spanEnd = Math.max(o, r >= 0 ? r : last);
          // each thread draws itself from where it opens; marks land as the line reaches them
          const len = Math.max(stop - o, 1);
          const along = (i: number, to = i) => ({ "--a": (i - o) / len, "--b": (to - i) / len }) as React.CSSProperties;
          const describe = `${kindLabel(t.kind)}: ${t.title}. Opens in chapter ${chapterLabel(project, t.opened)}${t.beats.length ? `, moves on ${t.beats.length} ${t.beats.length === 1 ? "time" : "times"}` : ""}, ${t.resolved ? `paid off in chapter ${chapterLabel(project, t.resolved)}` : STATUS_LABEL[s]}.`;
          return (
            <button key={t.id} type="button" style={{ "--r": `${Math.min(row, 10) * 45}ms` } as React.CSSProperties} className={`th-row k-${t.kind} s-${s}${t.id === selected ? " on" : ""}`} aria-current={t.id === selected ? "true" : undefined} aria-label={describe} onClick={() => onSelect(t.id)}>
              <span className="th-row-label">
                <span className="th-row-title"><span className="th-dot" aria-hidden /><span className="th-row-text">{t.title || "Untitled thread"}</span></span>
                <span className="th-row-sub">{kindLabel(t.kind)} · {STATUS_LABEL[s]}</span>
              </span>
              <span className="th-track" aria-hidden>
                {breaks.map((i) => <span key={`bk${i}`} className="th-bk" style={{ left: `${(i / n) * 100}%` }} />)}
                {o >= 0 && (
                  <>
                    <span className={`th-span${r < 0 ? " running" : ""}`} style={{ left: x(o), width: `${((spanEnd - o) / n) * 100}%`, ...along(o, spanEnd) }} />
                    {r < 0 && stop > last && <span className={`th-tail${s === "quiet" ? " quiet" : ""}`} style={{ left: x(last), width: `${((stop - last) / n) * 100}%`, ...along(last, stop) }} />}
                    <span className="th-mark m-open" style={{ left: x(o), ...along(o) }} title={`Opens, chapter ${chapterLabel(project, t.opened)}`} />
                    {t.beats.map((b) => at(b.chapter) >= 0 && <span key={b.id} className="th-mark m-beat" style={{ left: x(at(b.chapter)), ...along(at(b.chapter)) }} title={`Chapter ${chapterLabel(project, b.chapter)}: ${b.text}`} />)}
                    {r >= 0 && <span className="th-mark m-paid" style={{ left: x(r), ...along(r) }} title={`Pays off, chapter ${chapterLabel(project, t.resolved)}`} />}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ThreadDetail({ t, status, focusTitle }: { t: Thread; status: Status; focusTitle: boolean }) {
  const { project, update } = useStudio();
  const router = useRouter();
  const set = (fn: (x: Thread) => void) => update((p) => { const x = p.threads?.find((k) => k.id === t.id); if (x) fn(x); });
  const base = `/studio/${project.id}/`;
  const beats = [...t.beats].sort((a, b) => chapterIndex(project, a.chapter) - chapterIndex(project, b.chapter));

  useEffect(() => {
    if (!focusTitle) return;
    const el = document.querySelector<HTMLInputElement>(".th-detail .detail-title");
    el?.focus();
    el?.select();
  }, [focusTitle]);

  const remove = async () => {
    if (!confirmDelete(`the thread “${t.title || "Untitled"}”`)) return;
    await snapshot(project.id, `Before deleting the thread ${t.title}`);
    await update((p) => { p.threads = (p.threads || []).filter((k) => k.id !== t.id); });
    router.replace(`${base}threads/`);
  };
  const addBeat = () => {
    const after = Math.max(chapterIndex(project, t.opened), ...t.beats.map((b) => chapterIndex(project, b.chapter)));
    const next = project.chapters[Math.min(project.chapters.length - 1, after + 1)];
    const id = newId();
    set((x) => { x.beats.push({ id, chapter: next.id, text: "" }); });
    setTimeout(() => document.querySelector<HTMLElement>(`[data-beat="${id}"] input`)?.focus(), 60);
  };
  const quoteLink = (chapter: string, quote: string) => {
    const at = project.chapters.find((c) => c.id === chapter)?.text.indexOf(quote) ?? -1;
    return at >= 0 ? `${base}manuscript/?ch=${chapter}&at=${at}&len=${quote.length}` : `${base}manuscript/?ch=${chapter}`;
  };

  return (
    <article className={`detail th-detail k-${t.kind}`} aria-label={`Thread: ${t.title}`}>
      <div className="row" style={{ alignItems: "center" }}>
        <SaveText className="input bare detail-title grow" value={t.title} onSave={(v) => set((x) => { x.title = v.trim() || x.title; })} aria-label="Thread" placeholder="Name the question or promise" />
        <button className="btn small ghost danger" onClick={remove}>Delete</button>
      </div>
      <p className="faint th-meta">
        <span className={`th-status s-${status}`}>{STATUS_LABEL[status]}</span>
        <span aria-hidden> · </span>opens in chapter {chapterLabel(project, t.opened)}
        {t.resolved && <><span aria-hidden> · </span>paid off in chapter {chapterLabel(project, t.resolved)}</>}
      </p>

      <div className="detail-grid">
        <Field label="Kind" hint={THREAD_KINDS.find((k) => k.kind === t.kind)?.line}>
          <select className="select" value={t.kind} onChange={(e) => { const v = e.target.value as ThreadKind; set((x) => { x.kind = v; }); }}>
            {THREAD_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </select>
        </Field>
        <Field label="Opens in">
          <ChapterSelect project={project} value={t.opened} label="Opens in" onChange={(v) => v && set((x) => { x.opened = v; })} />
        </Field>
      </div>
      <Field label="What it is" hint="The question readers want answered, or the promise the book makes">
        <SaveText multiline rows={2} value={t.description} onSave={(v) => set((x) => { x.description = v; })} placeholder="Who sent the letter, and why does it frighten her?" />
      </Field>
      <div className="field">
        <span>Who it’s about</span>
        <CharacterPicker project={project} label="Who it’s about" value={t.characters} onChange={(ids) => set((x) => { x.characters = ids; })} />
      </div>

      <section className="detail-block">
        <h2 className="section-label">How it moves</h2>
        <ol className="th-steps">
          <li className="th-step opens">
            <span className="th-step-ch">ch {chapterLabel(project, t.opened)}</span>
            <span className="th-step-body"><b>Opens.</b> {t.description || <span className="faint">Say what it is above.</span>}</span>
          </li>
          {beats.map((b) => (
            <li key={b.id} className="th-step" data-beat={b.id}>
              <ChapterSelect project={project} value={b.chapter} label="Chapter" onChange={(v) => v && set((x) => { const k = x.beats.find((y) => y.id === b.id); if (k) k.chapter = v; })} />
              <span className="th-step-body">
                <SaveText value={b.text} aria-label="What happens to it here" placeholder="What happens to it here" onSave={(v) => set((x) => { const k = x.beats.find((y) => y.id === b.id); if (k) k.text = v; })} />
                {b.quote && <Link className="ai-quote th-quote" href={quoteLink(b.chapter, b.quote)}>{b.quote}</Link>}
              </span>
              <button className="btn small ghost" aria-label="Remove this step" onClick={() => set((x) => { x.beats = x.beats.filter((y) => y.id !== b.id); })}>×</button>
            </li>
          ))}
          {t.resolved && (
            <li className="th-step paid">
              <span className="th-step-ch">ch {chapterLabel(project, t.resolved)}</span>
              <span className="th-step-body"><b>Pays off.</b> {t.resolution || <span className="faint">Say how below.</span>}</span>
            </li>
          )}
        </ol>
        {!t.resolved && <button className="btn small" style={{ marginTop: 10 }} onClick={addBeat}>Add a step</button>}
      </section>

      <section className="detail-block">
        <h2 className="section-label">Pay-off</h2>
        <div className="detail-grid">
          <Field label="Paid off in">
            <ChapterSelect project={project} value={t.resolved} label="Paid off in" allowNone="Not yet" onChange={(v) => set((x) => { x.resolved = v; if (v) x.leaveOpen = false; })} />
          </Field>
          {t.resolved ? (
            <Field label="How">
              <SaveText value={t.resolution || ""} onSave={(v) => set((x) => { x.resolution = v; })} placeholder="The letter was her brother’s; he is alive." />
            </Field>
          ) : (
            <label className="th-keep">
              <input type="checkbox" checked={!!t.leaveOpen} onChange={(e) => { const on = e.target.checked; set((x) => { x.leaveOpen = on; }); }} />
              <span>Meant to stay open<small className="faint">A sequel hook or a deliberate ambiguity: continuity won’t flag it.</small></span>
            </label>
          )}
        </div>
      </section>

      <section className="detail-block">
        <Field label="Notes" hint="Private, like the thread itself">
          <SaveText multiline rows={4} value={t.notes} onSave={(v) => set((x) => { x.notes = v; })} placeholder="Where it’s going, what readers should suspect by now, what you haven’t decided." />
        </Field>
      </section>
    </article>
  );
}
