"use client";
import Link from "next/link";
import { useMemo } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { ReadBookPanel } from "@/components/studio/ai/BookReader";
import { Books } from "@/components/studio/Books";
import { SaveText, sortCharacters } from "@/components/studio/fields";
import { bookStarts } from "@/lib/books";
import { publishedChapters } from "@/lib/convert";
import { issuesOf } from "@/lib/continuity";
import { useSetting } from "@/lib/db";
import { PALETTE } from "@/lib/types";

const words = (s: string) => (s.match(/\S+/g) || []).length;

export default function Overview() {
  const { project: p, update } = useStudio();
  const base = `/studio/${p.id}/`;
  const key = useSetting<string>("anthropicKey", "");
  const counts = useMemo(() => p.chapters.map((c) => words(c.text)), [p.chapters]);
  const total = counts.reduce((a, b) => a + b, 0);
  const most = Math.max(1, ...counts);
  const upTo = publishedChapters(p).length;
  const starts = bookStarts(p);
  const issues = useMemo(() => issuesOf(p, p.dismissed).filter((i) => i.level !== "info"), [p]);
  const aiFound = (p.aiChecks || []).reduce((n, c) => n + c.issues.length, 0);
  const pending = p.suggestions || [];
  const pendingChapters = [...new Set(pending.map((s) => s.chapter))];
  const cast = sortCharacters(p.characters).filter((c) => c.role === "protagonist" || c.role === "antagonist" || c.role === "main").slice(0, 8);
  const turning = p.events.filter((e) => e.weight === 3).length;
  const threads = p.threads || [];
  const openThreads = threads.filter((t) => !t.resolved && !t.leaveOpen).length;

  const steps = [
    { done: total > 0, label: "Write or paste your chapters", href: "manuscript/" },
    { done: p.characters.length > 0, label: "Add characters, or let Claude find them", href: "manuscript/" },
    { done: p.places.some((x) => (p.mapMode === "image" ? x.x != null : x.lat != null)), label: "Put places on the map", href: "places/" },
    { done: p.relationships.length > 0, label: "Say who is who to whom", href: "relationships/" },
    { done: !!p.publication, label: "Publish a spoiler-free map for readers", href: "publish/" },
  ];
  const fresh = total > 0 && steps.filter((s) => s.done).length < 3;

  return (
    <div className="page overview">
      <header className="ov-head">
        <SaveText multiline rows={1} className="textarea bare ov-title" value={p.title} onSave={(v) => update((d) => { d.title = v.replace(/\s*\n\s*/g, " ").trim() || d.title; })} aria-label="Title" spellCheck={false} />
        <div className="ov-by">
          <SaveText className="input bare ov-author" value={p.author} placeholder="Author" onSave={(v) => update((d) => { d.author = v; })} aria-label="Author" />
          {p.genre && <span className="tag">{p.genre}</span>}
          {p.demoOf && <span className="tag" style={{ color: "var(--gold)" }}>demo</span>}
        </div>
        <SaveText multiline rows={2} className="textarea bare ov-logline" value={p.logline} placeholder="The story in a sentence or two. Readers see it on the published map." onSave={(v) => update((d) => { d.logline = v; })} aria-label="Logline" />
      </header>

      <ReadBookPanel />

      {fresh && (
        <section className="ov-steps card" aria-labelledby="ov-start">
          <h2 id="ov-start" className="section-label">Building the bible</h2>
          <ol>
            {steps.map((s) => (
              <li key={s.label} className={s.done ? "done" : ""}>
                <span className="ov-check" aria-hidden="true">{s.done ? "✓" : ""}</span>
                <Link href={`${base}${s.href}`}>{s.label}</Link>
                {s.done && <span className="sr-only"> (done)</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {total === 0 ? (
        <section className="ov-begin" aria-labelledby="ov-begin">
          <h2 id="ov-begin">Begin with chapter one.</h2>
          <p>Write it here, or bring in a draft you already have: paste it or import a Word file, and it splits into chapters. Then Claude can read it and fill in the bible: who appears, where they go, what happens.</p>
          <div className="row">
            <Link className="btn primary" href={`${base}manuscript/`}>Write chapter one</Link>
            <Link className="btn" href={`${base}manuscript/?import=1`}>Paste or import a draft</Link>
          </div>
        </section>
      ) : (<>
      <section aria-labelledby="ov-ms" className="ov-block">
        <div className="ov-block-head">
          <h2 id="ov-ms" className="section-label">Manuscript</h2>
          <Link href={`${base}manuscript/`} className="ov-more">Open →</Link>
        </div>
        <div className="ov-ms-stats">
          <span><b>{total.toLocaleString()}</b> words</span>
          <span><b>{p.chapters.length}</b> chapter{p.chapters.length === 1 ? "" : "s"}</span>
          <span><b>{Math.max(1, Math.round(total / 250)).toLocaleString()}</b> min to read</span>
          <span><b>{upTo}</b> published</span>
        </div>
        <ol className="ov-strip" aria-label="Chapters by length; published ones in red">
          {p.chapters.map((c, i) => (
            <li key={c.id} className={starts.has(i) ? "bk-start" : undefined}>
              <Link href={`${base}manuscript/?ch=${c.id}`} className={i < upTo ? "pub" : ""} style={{ "--h": `${Math.max(6, (counts[i] / most) * 100)}%` } as React.CSSProperties}
                title={`Chapter ${chapterLabel(p, c.id)}${c.title ? `: ${c.title}` : ""} · ${counts[i].toLocaleString()} words${i < upTo ? " · published" : ""}`}>
                <span className="sr-only">Chapter {chapterLabel(p, c.id)}, {counts[i]} words</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <Books />

      <section aria-label="The bible" className="ov-block">
        <div className="stat-row">
          <Link className="stat" href={`${base}characters/`}><b>{p.characters.length}</b><span>characters</span></Link>
          <Link className="stat" href={`${base}places/`}><b>{p.places.length}</b><span>places</span></Link>
          <Link className="stat" href={`${base}relationships/`}><b>{p.relationships.length}</b><span>relationships</span></Link>
          <Link className="stat" href={`${base}timeline/`}><b>{p.events.length}</b><span>events{turning ? ` · ${turning} turning points` : ""}</span></Link>
          <Link className="stat" href={`${base}threads/`}><b>{threads.length}</b><span>plot threads{openThreads ? ` · ${openThreads} open` : ""}</span></Link>
          <Link className="stat" href={`${base}lore/`}><b>{p.lore.length}</b><span>lore entries</span></Link>
        </div>
      </section>

      <div className="ov-two">
        <section aria-labelledby="ov-cast" className="ov-block">
          <div className="ov-block-head">
            <h2 id="ov-cast" className="section-label">Principal cast</h2>
            <Link href={`${base}characters/`} className="ov-more">All →</Link>
          </div>
          {cast.length ? (
            <ul className="ov-cast">
              {cast.map((c, i) => (
                <li key={c.id}>
                  <Link href={`${base}characters/?c=${c.id}`}>
                    <span className="dot" style={{ "--c": c.color || PALETTE[i % PALETTE.length] } as React.CSSProperties} />
                    <span className="grow"><span className="ov-cast-name">{c.name}</span><span className="faint ov-cast-role">{c.role}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="faint" style={{ fontSize: 14 }}>No principal characters yet.</p>}
        </section>

        <section aria-labelledby="ov-health" className="ov-block">
          <div className="ov-block-head">
            <h2 id="ov-health" className="section-label">Needs attention</h2>
          </div>
          <ul className="ov-attn">
            <li>
              <Link href={`${base}continuity/`}>
                <span className={`ov-n${issues.length ? " warn" : ""}`}>{issues.length}</span>
                <span>{issues.length === 1 ? "continuity problem" : "continuity problems"} in the bible{aiFound ? `, and ${aiFound} noticed by Claude` : ""}</span>
              </Link>
            </li>
            <li>
              {pendingChapters.length ? (
                <Link href={`${base}manuscript/?ch=${pendingChapters[0]}`}>
                  <span className="ov-n gold">{pending.length}</span>
                  <span>suggestion{pending.length === 1 ? "" : "s"} from Claude to review, in {pendingChapters.length === 1 ? `chapter ${chapterLabel(p, pendingChapters[0])}` : `${pendingChapters.length} chapters`}</span>
                </Link>
              ) : (
                <Link href={`${base}manuscript/`}><span className="ov-n">–</span><span>No suggestions waiting. Let Claude read a chapter to fill in the bible.</span></Link>
              )}
            </li>
            <li>
              <Link href={`${base}publish/`}>
                <span className={`ov-n${p.publication ? " ok" : ""}`}>{p.publication ? "✓" : "–"}</span>
                <span>{p.publication ? `Published, up to chapter ${upTo ? chapterLabel(p, p.chapters[upTo - 1].id) : "–"}` : "Not published yet"}</span>
              </Link>
            </li>
            <li>
              <Link href={`${base}settings/#ai`}>
                <span className={`ov-n${key ? " ok" : ""}`}>{key ? "✓" : "–"}</span>
                <span>{key ? "Claude is using your own API key" : "Claude uses this site’s shared allowance. Add your key for more."}</span>
              </Link>
            </li>
          </ul>
        </section>
      </div>
      </>)}
    </div>
  );
}
