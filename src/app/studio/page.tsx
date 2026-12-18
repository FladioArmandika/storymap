"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/Wordmark";
import { addDemoExtras } from "@/lib/convert";
import { blankProject, createProject, deleteProject, duplicateProject, importClassic, importProjectFile, updateProject, useProjects } from "@/lib/db";
import "./studio.css";

interface Classic { slug: string; title: string; author?: string; year?: number; chapters?: number }

export default function Dashboard() {
  const projects = useProjects();
  const router = useRouter();
  const [classics, setClassics] = useState<Classic[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/classics/stories/index.json").then((r) => r.json()).then(setClassics).catch(() => setClassics([]));
  }, []);

  const run = async (label: string, f: () => Promise<string | undefined>) => {
    setBusy(label); setError(null);
    try { const id = await f(); if (id) router.push(`/studio/${id}/`); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };

  // /studio/?try=<book>: the front page's "try a finished bible" opens that demo, made once per browser
  const tried = useRef(false);
  useEffect(() => {
    const slug = new URLSearchParams(location.search).get("try");
    if (!slug || tried.current || projects === undefined || !classics.length) return;
    tried.current = true;
    if (!classics.some((c) => c.slug === slug)) return;
    const have = projects.find((p) => p.demoOf === slug);
    run(slug, async () => {
      if (!have) return importClassic(slug);
      // demos made before they had lore and threads get them now
      if (addDemoExtras(structuredClone(have))) await updateProject(have.id, (p) => { addDemoExtras(p); });
      return have.id;
    });
  }, [projects, classics]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="dash">
      <header className="dash-top">
        <Link href="/" className="side-home"><Wordmark height={30} title="Kenning" /></Link>
        <span className="faint" style={{ fontSize: 13 }}>Your stories are saved in this browser, on this device.</span>
      </header>
      <main className="page" style={{ margin: "0 auto" }}>
        <div className="page-head">
          <div>
            <h1>Your stories</h1>
            <p>Each story has its own bible: chapters, characters, places, relationships, timeline and lore.</p>
          </div>
          <div className="page-actions">
            <button className="btn" onClick={() => file.current?.click()} disabled={!!busy}>Import a backup</button>
            <button className="btn primary" onClick={() => run("new", () => createProject(blankProject()))} disabled={!!busy}>New story</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (f) run("import", () => importProjectFile(f));
            }} />
          </div>
        </div>
        {error && <p className="notice" role="alert">{error}</p>}

        {projects === undefined ? <p className="empty">Loading…</p> : projects.length === 0 ? (
          <div className="dash-empty card">
            <h2>Start a story, or explore one</h2>
            <p className="muted">Start from a blank page, or open a classic below as a finished bible to explore. A classic comes with its full text, its cast, its map and its timeline.</p>
          </div>
        ) : (
          <ul className="proj-grid">
            {projects.map((p) => (
              <li key={p.id} className="proj card">
                <Link href={`/studio/${p.id}/`} className="proj-link">
                  <span className="proj-title">{p.title || "Untitled"}</span>
                  <span className="proj-meta">
                    {p.chapters.length} chapters · {p.characters.length} characters · {p.places.length} places
                  </span>
                  {p.logline && <span className="proj-line">{p.logline}</span>}
                  <span className="proj-when faint">Edited {new Date(p.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}{p.publication ? " · published" : ""}{p.demoOf ? " · demo" : ""}</span>
                </Link>
                <div className="proj-actions">
                  <button className="btn small ghost" onClick={() => run("dup", () => duplicateProject(p.id))}>Duplicate</button>
                  <button className="btn small ghost danger" onClick={async () => {
                    if (window.confirm(`Delete “${p.title || "Untitled"}” from this browser? This can’t be undone. Export a backup first if you might want it back.`)) await deleteProject(p.id);
                  }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <section style={{ marginTop: 56 }}>
          <h2 className="section-label">Explore a finished bible</h2>
          <p className="muted" style={{ marginTop: -4, marginBottom: 16 }}>Open a classic novel as a demo project: every chapter’s text, the cast, places, relationships and timeline, ready to explore and edit.</p>
          <ul className="classic-grid">
            {classics.map((c) => (
              <li key={c.slug}>
                <button className="classic" disabled={!!busy} onClick={() => run(c.slug, () => importClassic(c.slug))}>
                  <span className="classic-title">{c.title}</span>
                  <span className="faint">{[c.author, c.year].filter(Boolean).join(", ")}</span>
                  <span className="classic-go">{busy === c.slug ? "Opening…" : "Open as a demo →"}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
