"use client";
// The books of a series, on the overview: their titles and order, a new book, or another project brought in as the
// next book. A single book only gets the way in.
import Link from "next/link";
import { useState } from "react";
import { addBook, appendProject, bookParts, isSeries, moveBook, removeBook, startSeries, type MergeReport } from "@/lib/books";
import { snapshot, useProjects } from "@/lib/db";
import { countWords } from "@/lib/manuscript";
import { useStudio } from "./ProjectContext";
import { SaveText, confirmDelete } from "./fields";

const plural = (n: number, w: string) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;

export function Books() {
  const { project: p, update } = useStudio();
  const projects = useProjects();
  const others = (projects || []).filter((x) => x.id !== p.id);
  const [pick, setPick] = useState("");
  const [done, setDone] = useState<(MergeReport & { from: string }) | null>(null);
  const base = `/studio/${p.id}/`;
  const series = isSeries(p);
  const parts = bookParts(p);

  const start = () => update((q) => { startSeries(q, q.title, "Book 2"); });
  const bring = async () => {
    const other = others.find((x) => x.id === pick);
    if (!other) return;
    await snapshot(p.id, `Before adding “${other.title}” as the next book`);
    let report: MergeReport | null = null;
    await update((q) => { report = appendProject(q, structuredClone(other)); });
    if (report) setDone({ ...(report as MergeReport), from: other.title });
    setPick("");
  };
  const remove = (id: string, title: string, chapters: number) => {
    const k = parts.findIndex((x) => x.book?.id === id);
    const into = parts[k - 1]?.book?.title ?? parts[k + 1]?.book?.title;
    if (chapters && !confirmDelete(`the book “${title}” (its ${plural(chapters, "chapter")} join “${into}”; nothing else is deleted)`)) return;
    update((q) => removeBook(q, id));
  };

  const bringIn = others.length > 0 && (
    <div className="bk-bring">
      <select className="select" value={pick} onChange={(e) => { const v = e.target.value; setPick(v); }} aria-label="Project to add as the next book">
        <option value="">Another of your projects…</option>
        {others.map((x) => <option key={x.id} value={x.id}>{x.title}{x.chapters.length ? ` (${plural(x.chapters.length, "chapter")})` : ""}</option>)}
      </select>
      <button className="btn small" disabled={!pick} onClick={bring}>Add as the next book</button>
    </div>
  );

  if (!series) {
    return (
      <section className="ov-block bk bk-single" aria-labelledby="bk-title">
        <h2 id="bk-title" className="section-label">A series?</h2>
        <p className="bk-lede">Make this the first book of a series. The books share one bible: the cast, places and lore carry over, and readers of a book see nothing from the books after it.</p>
        <div className="bk-actions">
          <button className="btn small" onClick={start}>Start book 2</button>
          {bringIn && <span className="faint bk-or">or bring in an earlier draft</span>}
          {bringIn}
        </div>
      </section>
    );
  }

  return (
    <section className="ov-block bk" aria-labelledby="bk-title">
      <div className="ov-block-head">
        <h2 id="bk-title" className="section-label">Books in the series</h2>
        <Link href={`${base}outline/`} className="ov-more">Outline →</Link>
      </div>
      <ol className="bk-list">
        {parts.map(({ book, number, chapters }) => {
          const words = chapters.reduce((n, { c }) => n + countWords(c.text), 0);
          const published = chapters.filter(({ c }) => c.published).length;
          const first = chapters[0]?.c;
          return (
            <li key={book!.id} className="bk-row">
              <span className="bk-n">{number}</span>
              <SaveText className="input bare bk-name" value={book!.title} onSave={(v) => update((q) => { const b = q.books?.find((x) => x.id === book!.id); if (b) b.title = v.trim() || b.title; })} aria-label={`Title of book ${number}`} />
              <span className="bk-meta">
                {first ? <Link href={`${base}manuscript/?ch=${first.id}`}>{plural(chapters.length, "chapter")}</Link> : "No chapters"}
                {words > 0 && <span>{plural(words, "word")}</span>}
                {published > 0 && <span>{published === chapters.length ? "published" : `${published} published`}</span>}
              </span>
              <span className="bk-tools">
                <button className="icon-btn" disabled={number === 1} onClick={() => update((q) => moveBook(q, book!.id, -1))} aria-label={`Move book ${number} earlier`} title="Move earlier">↑</button>
                <button className="icon-btn" disabled={number === parts.length} onClick={() => update((q) => moveBook(q, book!.id, 1))} aria-label={`Move book ${number} later`} title="Move later">↓</button>
                <button className="icon-btn" onClick={() => remove(book!.id, book!.title, chapters.length)} aria-label={`Take book ${number} out of the series`} title="Take out of the series (keeps its chapters)">×</button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="bk-actions">
        <button className="btn small" onClick={() => update((q) => { addBook(q, `Book ${(q.books?.length ?? 1) + 1}`); })}>Add a book</button>
        {bringIn}
      </div>
      {done && (
        <p className="bk-done" role="status">
          “{done.from}” is now {done.books.length === 1 ? `book ${parts.length}` : `books ${parts.length - done.books.length + 1} to ${parts.length}`}: {plural(done.chapters, "chapter")}
          {done.sameCharacters ? `, ${plural(done.sameCharacters, "character")} already in the bible` : ""}{done.newCharacters ? `, ${done.newCharacters} new` : ""}
          {done.samePlaces || done.newPlaces ? `, ${plural(done.samePlaces + done.newPlaces, "place")} (${done.newPlaces} new)` : ""}. Its chapters stay unpublished until you publish them, and “{done.from}” itself is left as it was. The project from before is under <Link href={`${base}settings/#versions`}>earlier versions</Link>.
        </p>
      )}
    </section>
  );
}
