"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { publishedChapters, toViewerStory } from "@/lib/convert";
import { issuesOf } from "@/lib/continuity";
import { PublishError, fingerprint, publish, unpublish } from "@/lib/publish-client";

export default function PublishPage() {
  const { project, update } = useStudio();
  const [busy, setBusy] = useState<"" | "publish" | "unpublish">("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const base = `/studio/${project.id}/`;
  const pub = project.publication;
  const upTo = publishedChapters(project).length;
  const story = useMemo(() => toViewerStory(project, { publishedOnly: true }), [project]);
  const behind = pub && pub.fingerprint !== fingerprint(project);
  const met = new Set(story.chapters.flatMap((c) => c.characters.map((x) => x.id))).size;
  const placed = new Set(story.chapters.flatMap((c) => c.places.map((x) => x.id))).size;
  const events = story.chapters.reduce((n, c) => n + c.events.length, 0);
  const chapterIds = new Set(project.chapters.slice(0, upTo).map((c) => c.id));
  const readerIssues = issuesOf(project, project.dismissed).filter((i) => (i.kind === "No summary" && i.chapter && chapterIds.has(i.chapter)) || i.kind === "Not on the map");

  const setUpTo = (n: number) => update((p) => { p.chapters.forEach((c, i) => { c.published = i < n; }); });
  const run = async (what: "publish" | "unpublish") => {
    if (what === "unpublish" && !window.confirm("Take the story down? Its link will stop working. You can publish again later, at a new address.")) return;
    setBusy(what); setError("");
    try { await (what === "publish" ? publish(project) : unpublish(project)); }
    catch (e) { setError(e instanceof PublishError ? e.message : "Couldn’t reach the server. Check your connection and try again."); }
    finally { setBusy(""); }
  };
  const copy = async () => {
    if (!pub) return;
    await navigator.clipboard.writeText(pub.url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="page publish">
      <div className="page-head">
        <div>
          <h1>Publish</h1>
          <p>Give readers a map of your story that never runs ahead of them. Publish the chapters that are out; each reader sees only up to the chapter they’ve reached.</p>
        </div>
      </div>

      {pub && (
        <section className={`pub-live${behind ? " behind" : ""}`} aria-label="Published story">
          <div className="grow">
            <div className="pub-state"><span className="pub-dot" aria-hidden="true" />{behind ? "Published · you have changes readers don’t see yet" : "Published · up to date"}</div>
            <a className="pub-url" href={pub.url} target="_blank" rel="noopener">{pub.url.replace(/^https?:\/\//, "")}</a>
            <div className="faint" style={{ fontSize: 13 }}>
              First published {new Date(pub.publishedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
              {pub.updatedAt && pub.updatedAt !== pub.publishedAt && <>, updated {new Date(pub.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</>}
            </div>
          </div>
          <div className="page-actions">
            <button className="btn small" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
            <a className="btn small" href={pub.url} target="_blank" rel="noopener">Open ↗</a>
          </div>
        </section>
      )}

      <section className="set-block" aria-labelledby="p-upto">
        <h2 id="p-upto" className="section-label">How far readers can read</h2>
        {project.chapters.length === 0 ? <p className="faint">No chapters yet.</p> : (
          <>
            <div className="pub-range">
              <label className="field" style={{ minWidth: 260 }}>
                <span>Published up to</span>
                <select className="select" value={upTo} onChange={(e) => setUpTo(Number(e.target.value))}>
                  <option value={0}>Nothing yet</option>
                  {project.chapters.map((c, i) => (
                    <option key={c.id} value={i + 1}>Chapter {chapterLabel(project, c.id)}{c.title ? `: ${c.title}` : ""}{i + 1 === project.chapters.length ? " (the whole book)" : ""}</option>
                  ))}
                </select>
              </label>
              <ol className="pub-strip" aria-hidden="true">
                {project.chapters.map((c, i) => (
                  <li key={c.id} className={i < upTo ? "on" : ""} title={`Chapter ${chapterLabel(project, c.id)}`}>
                    <button tabIndex={-1} onClick={() => setUpTo(i + 1 === upTo ? i : i + 1)} />
                  </li>
                ))}
              </ol>
            </div>
            <p className="set-help" style={{ marginTop: 12 }}>Chapters after this stay private, and so does everything that first happens in them: a character introduced in chapter 9 doesn’t exist for readers until chapter 9 is published.</p>
          </>
        )}
      </section>

      <section className="set-block" aria-labelledby="p-what">
        <h2 id="p-what" className="section-label">What readers get</h2>
        <div className="stat-row" style={{ marginBottom: 14 }}>
          <div className="stat"><b>{story.chapters.length}</b><span>chapters</span></div>
          <div className="stat"><b>{met}</b><span>characters met</span></div>
          <div className="stat"><b>{placed}</b><span>places on the map</span></div>
          <div className="stat"><b>{events}</b><span>events</span></div>
        </div>
        <ul className="pub-checks">
          <li className="ok">Character descriptions and chapter summaries, each from the chapter it first appears in.</li>
          <li className="ok">Never your private notes, the lore, the manuscript text, or anything from unpublished chapters.</li>
          {readerIssues.slice(0, 4).map((i) => <li key={i.key} className="warn">{i.message}</li>)}
          {readerIssues.length > 4 && <li className="warn">And {readerIssues.length - 4} more on the <Link href={`${base}continuity/`}>Continuity</Link> page.</li>}
        </ul>
        <p className="row" style={{ marginTop: 12 }}><Link className="btn small ghost" href={`${base}map/`}>See it as readers will</Link></p>
      </section>

      <section className="set-block pub-go" aria-label="Publish">
        {error && <p className="form-error" role="alert" style={{ marginTop: 0, marginBottom: 14 }}>{error}</p>}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button className="btn primary" disabled={!!busy || upTo === 0 || (pub && !behind)} onClick={() => run("publish")}>
            {busy === "publish" ? "Publishing…" : pub ? (behind ? "Update the published story" : "Published") : "Publish"}
          </button>
          {pub && <button className="btn ghost danger" disabled={!!busy} onClick={() => run("unpublish")}>{busy === "unpublish" ? "Taking it down…" : "Unpublish"}</button>}
          {upTo === 0 && <span className="faint" style={{ fontSize: 14 }}>Choose how far readers can read first.</span>}
        </div>
        <p className="faint" style={{ fontSize: 13, margin: "12px 0 0", maxWidth: "44em" }}>
          Anyone with the link can read the published map. Only this browser can update or unpublish it{project.demoOf ? "" : ": download a backup in Settings to keep that ability if you clear your browser"}.
        </p>
      </section>
    </div>
  );
}
