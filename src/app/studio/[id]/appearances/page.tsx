"use client";
// Who is on the page in each chapter, read from what the bible already records: events, whereabouts and points of
// view. Along with chapter lengths and who tells each chapter, it shows the book's pacing at a glance.
import { bookParts, bookStarts, isSeries } from "@/lib/books";
import Link from "next/link";
import { useMemo, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { sortCharacters } from "@/components/studio/fields";
import { appearances, povShare, words, type Mark, type Row } from "@/lib/appearances";
import type { Character } from "@/lib/types";
import "./appearances.css";

type Who = "main" | "supporting" | "all";
type Sort = "story" | "most";
const WHO: { who: Who; label: string }[] = [{ who: "main", label: "Main cast" }, { who: "supporting", label: "With supporting" }, { who: "all", label: "Everyone" }];
const MARK_TEXT = ["not in it", "named", "on the page", "tells it"];

export default function AppearancesPage() {
  const { project: p } = useStudio();
  const [who, setWho] = useState<Who>("main");
  const [sort, setSort] = useState<Sort>("story");
  const base = `/studio/${p.id}/`;
  const rows = useMemo(() => appearances(p), [p]);
  const lengths = useMemo(() => p.chapters.map((c) => words(c.text)), [p.chapters]);
  const most = Math.max(1, ...lengths);
  const pov = useMemo(() => povShare(p), [p]);
  const chars = useMemo(() => new Map(p.characters.map((c) => [c.id, c])), [p.characters]);
  // a gap worth pointing out: as long as a plot thread going quiet
  const quiet = Math.max(5, Math.ceil(p.chapters.filter((c) => c.text.trim()).length / 4));

  const shown = useMemo(() => {
    const keep = (c: Character) => who === "all" || c.role === "protagonist" || c.role === "antagonist" || c.role === "main" || (who === "supporting" && c.role === "supporting");
    const order = new Map(sortCharacters(p.characters).map((c, i) => [c.id, i]));
    const list = rows.filter((r) => keep(chars.get(r.id)!) && r.marks.some((m) => m > 0));
    return list.sort(sort === "most"
      ? (a, b) => b.onPage - a.onPage || order.get(a.id)! - order.get(b.id)!
      : (a, b) => (a.first ?? Infinity) - (b.first ?? Infinity) || order.get(a.id)! - order.get(b.id)!);
  }, [rows, chars, who, sort, p.characters]);
  const hidden = rows.filter((r) => r.marks.some((m) => m > 0)).length - shown.length;

  if (!p.chapters.length) return <div className="page"><h1>Appearances</h1><p className="empty card">No chapters yet.</p></div>;
  const n = p.chapters.length;
  const totalWords = lengths.reduce((a, b) => a + b, 0);
  // in a series: a row of book titles, a line where each book starts, and chapters numbered within their book
  const books = isSeries(p) ? bookParts(p).filter((b) => b.chapters.length) : [];
  const starts = bookStarts(p);
  const bk = (i: number) => (starts.has(i) ? "bk" : undefined);
  const axis = (i: number) => { const l = chapterLabel(p, p.chapters[i].id); return books.length && !starts.has(i) && i > 0 ? l.replace(/^\d+\./, "") : l; };
  // label every chapter while they fit, then every second, third or fifth: long labels like "III.11" need more room
  const longest = Math.max(...p.chapters.map((_, i) => axis(i).length));
  const every = Math.max(n <= 24 ? 1 : n <= 48 ? 2 : 5, Math.ceil((n * longest) / 90));
  // the last chapter is always labelled, so the regular label just before it steps aside when they'd touch
  const labelled = (i: number) => i === n - 1 || starts.has(i) || (i % every === 0 && n - 1 - i >= every);

  return (
    <div className="page ap-page">
      <div className="page-head">
        <div>
          <h1>Appearances</h1>
          <p>Who is on the page in each chapter, how long each chapter runs, and who tells it. Read from the events, whereabouts and points of view in the bible.</p>
        </div>
      </div>

      <section className="card ap-chart" aria-labelledby="ap-title">
        <div className="ap-head">
          <h2 id="ap-title" className="section-label">Chapter by chapter</h2>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="seg" role="group" aria-label="Who to show">
              {WHO.map((w) => <button key={w.who} className={who === w.who ? "on" : ""} aria-pressed={who === w.who} onClick={() => setWho(w.who)}>{w.label}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Order">
              <button className={sort === "story" ? "on" : ""} aria-pressed={sort === "story"} onClick={() => setSort("story")}>By first appearance</button>
              <button className={sort === "most" ? "on" : ""} aria-pressed={sort === "most"} onClick={() => setSort("most")}>Most present</button>
            </div>
          </div>
        </div>
        <div className="ap-legend" aria-hidden="true">
          <span><i className="ap-m ap-m3" /> tells the chapter</span>
          <span><i className="ap-m ap-m2" /> on the page</span>
          <span><i className="ap-m ap-m1" /> only named</span>
          <span><i className="ap-gap-key" /> off the page for {quiet}+ chapters</span>
        </div>

        <div className="ap-scroll">
          <table className="ap-grid" style={{ "--n": n } as React.CSSProperties}>
            <caption className="sr-only">Characters by chapter: who tells each chapter, who is on the page, and who is only named</caption>
            <thead>
              {books.length > 0 && (
                <tr className="ap-books">
                  <th />
                  {books.map((b) => <th key={b.book!.id} scope="colgroup" colSpan={b.chapters.length} className={b.chapters[0].i > 0 ? "bk" : undefined} title={b.book!.title}><span>{b.number}. {b.book!.title}</span></th>)}
                  <td />
                </tr>
              )}
              <tr className="ap-lengths" aria-hidden="true">
                <th />
                {p.chapters.map((c, i) => (
                  <td key={c.id} className={bk(i)}><span className="ap-bar" style={{ "--h": `${Math.max(4, (lengths[i] / most) * 100)}%` } as React.CSSProperties} title={`${lengths[i].toLocaleString()} words`} /></td>
                ))}
                <td />
              </tr>
              <tr className="ap-axis">
                <th scope="col"><span className="ap-axis-label">Chapter</span></th>
                {p.chapters.map((c, i) => (
                  <th key={c.id} scope="col" className={bk(i)}>
                    <Link href={`${base}manuscript/?ch=${c.id}`} title={`Chapter ${chapterLabel(p, c.id)}${c.title ? `: ${c.title}` : ""} · ${lengths[i].toLocaleString()} words`}
                      className={labelled(i) ? "" : "ap-quiet-label"}>
                      {axis(i)}
                    </Link>
                  </th>
                ))}
                <th scope="col"><span className="ap-axis-label">On page</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => <CastRow key={r.id} r={r} c={chars.get(r.id)!} n={n} quiet={quiet} href={`${base}characters/?c=${r.id}`} label={(i) => chapterLabel(p, p.chapters[i].id)} starts={starts} />)}
            </tbody>
          </table>
        </div>
        {shown.length === 0 && <p className="faint" style={{ margin: "10px 0 0" }}>{rows.some((r) => r.marks.some((m) => m > 0)) ? "No one in this group is in a chapter yet." : "No one is placed in a chapter yet. Events, whereabouts and points of view put characters on the page; Claude records them as it reads."}</p>}
        {hidden > 0 && who !== "all" && <p className="faint ap-more"><button className="linkish" onClick={() => setWho("all")}>Show {hidden} more</button></p>}
      </section>

      <section className="ap-pov" aria-labelledby="ap-pov">
        <h2 id="ap-pov" className="section-label">Who tells the book</h2>
        {pov.length === 0 ? <p className="faint">No chapter has a point of view yet. Set one on each chapter in the Manuscript.</p> : (
          <ul>
            {pov.map((x) => {
              const c = chars.get(x.id);
              const share = totalWords ? x.words / totalWords : 0;
              return (
                <li key={x.id}>
                  <Link href={`${base}characters/?c=${x.id}`} className="ap-pov-name"><span className="dot" style={{ "--c": c?.color } as React.CSSProperties} />{c?.name || x.id}</Link>
                  <span className="ap-pov-track"><span style={{ "--w": `${Math.max(1, share * 100)}%`, "--c": c?.color || "var(--ink-3)" } as React.CSSProperties} /></span>
                  <span className="ap-pov-n mono">{x.chapters} ch · {Math.round(share * 100)}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function CastRow({ r, c, n, quiet, href, label, starts }: { r: Row; c: Character; n: number; quiet: number; href: string; label: (i: number) => string; starts: Map<number, unknown> }) {
  const g = r.gap && r.gap.length >= quiet ? r.gap : null;
  const inGap = (i: number) => !!g && i > g.from && i < (g.to ?? n);
  return (
    <tr style={{ "--c": c.color || "var(--ink-3)" } as React.CSSProperties}>
      <th scope="row">
        <Link href={href} className="ap-name"><span className="dot" style={{ "--c": c.color } as React.CSSProperties} /><span>{c.name}</span></Link>
        {g && <span className="ap-gap-note">off the page {g.to == null ? `since ch ${label(g.from)}` : `ch ${label(g.from + 1)}–${label(g.to - 1)}`}</span>}
      </th>
      {r.marks.map((m: Mark, i) => (
        <td key={i} className={[inGap(i) && "gap", starts.has(i) && "bk"].filter(Boolean).join(" ") || undefined}>
          {m > 0 && <i className={`ap-m ap-m${m}`} />}
          <span className="sr-only">{`Chapter ${label(i)}: ${MARK_TEXT[m]}`}</span>
        </td>
      ))}
      <td className="ap-count mono">{r.onPage}</td>
    </tr>
  );
}
