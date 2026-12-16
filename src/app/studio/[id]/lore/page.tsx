"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { Field, SaveText, confirmDelete } from "@/components/studio/fields";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import type { LoreEntry, Project } from "@/lib/types";
import "./lore.css";

const CATEGORIES = ["Factions", "Objects", "Magic & technology", "History", "Customs", "Languages", "Other"];

const STARTERS: { title: string; category: string; line: string; body: string }[] = [
  {
    title: "The rules of magic", category: "Magic & technology", line: "What it can do, what it costs, and what it can never do.",
    body: "What it can do:\n\nWhat it costs the one who uses it:\n\nWho can use it, and how they learn:\n\nWhat it can never do:",
  },
  {
    title: "Factions", category: "Factions", line: "Who wants what, who leads them, and who stands against them.",
    body: "Who they are:\n\nWhat they want:\n\nWho leads them:\n\nWho they stand against:",
  },
  {
    title: "Before the story begins", category: "History", line: "The past your characters keep half-remembering.",
    body: "What happened:\n\nWho still remembers it, and how:\n\nWhat people get wrong about it:",
  },
  {
    title: "An object that matters", category: "Objects", line: "Where it came from and whose hands it passes through.",
    body: "What it looks like:\n\nWhere it came from:\n\nWho has it, chapter by chapter:",
  },
  {
    title: "Customs and manners", category: "Customs", line: "Greetings, taboos, feasts and rites.",
    body: "How people greet each other:\n\nWhat is forbidden, and what happens to those who do it:\n\nFeasts and rites:",
  },
  {
    title: "Languages and names", category: "Languages", line: "Who speaks what, and how names are made.",
    body: "Who speaks what:\n\nHow names are made:\n\nWords the reader will meet:",
  },
];

export default function LorePage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const base = `/studio/${project.id}/lore/`;

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = [...project.lore]
      .filter((l) => !s || `${l.title} ${l.category} ${l.tags.join(" ")} ${l.body}`.toLowerCase().includes(s))
      .sort((a, b) => a.title.localeCompare(b.title));
    return orderCategories(list.map((l) => l.category)).map((c) => ({ category: c, items: list.filter((l) => categoryOf(l) === c) }));
  }, [project.lore, q]);
  const ordered = groups.flatMap((g) => g.items);
  const selected = project.lore.find((l) => l.id === params.get("l")) || ordered[0] || project.lore[0];

  const add = async (entry?: Partial<LoreEntry>) => {
    const id = newId();
    await update((p) => {
      p.lore.push({ id, title: "Untitled entry", category: selected?.category || "Other", body: "", tags: [], ...entry });
    });
    setQ("");
    setFresh(entry?.title ? null : id);
    router.replace(`${base}?l=${id}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Lore</h1>
          <p>The world beyond its people and places: factions, objects, rules, history, customs and tongues. Write <code className="lore-code">[[Name]]</code> to link a character, a place or another entry.</p>
        </div>
        {project.lore.length > 0 && <div className="page-actions"><button className="btn primary" onClick={() => add()}>New entry</button></div>}
      </div>
      {project.lore.length === 0 ? (
        <LoreEmpty onAdd={add} />
      ) : (
        <div className="split">
          <div className="list">
            <div className="list-search">
              <input className="input" type="search" placeholder="Search titles, tags and text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search lore" />
            </div>
            <ul className="list-items">
              {groups.length === 0 && <li className="lore-nomatch">Nothing matches “{q.trim()}”.</li>}
              {groups.map((g) => (
                <li key={g.category}>
                  <div className="list-group">{g.category} <span className="lore-n">{g.items.length}</span></div>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {g.items.map((l) => (
                      <li key={l.id}>
                        <button className={`list-item${l.id === selected?.id ? " on" : ""}`} aria-current={l.id === selected?.id ? "true" : undefined} onClick={() => router.replace(`${base}?l=${l.id}`)}>
                          <span className="main">
                            {l.title || "Untitled entry"}
                            <span className="sub">{l.tags.length ? l.tags.join(", ") : firstLine(l.body) || (l.body.trim() ? "Not filled in yet" : "Nothing written yet")}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
          {selected && <LoreDetail key={selected.id} l={selected} focusTitle={fresh === selected.id} onCreate={(title) => add({ title, category: "Other" })} />}
        </div>
      )}
    </div>
  );
}

function LoreEmpty({ onAdd }: { onAdd: (e?: Partial<LoreEntry>) => void }) {
  return (
    <section className="lore-empty card">
      <div className="lore-empty-intro">
        <h2>Everything your story takes for granted</h2>
        <p>
          Lore is where the rules of your world live: how its magic works and what it costs, who the factions are and what they want,
          the history your characters keep half-remembering. Write it down once, link it from anywhere with <code className="lore-code">[[Name]]</code>,
          and the bible shows you every chapter that mentions it.
        </p>
        <p className="faint">Start with one of these, or with a blank page.</p>
      </div>
      <ul className="lore-starters">
        {STARTERS.map((s) => (
          <li key={s.title}>
            <button type="button" className="lore-starter" onClick={() => onAdd({ title: s.title, category: s.category, body: s.body })}>
              <span className="lore-starter-cat">{s.category}</span>
              <span className="lore-starter-title">{s.title}</span>
              <span className="lore-starter-line">{s.line}</span>
              <span className="lore-starter-go" aria-hidden>Add →</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="lore-empty-foot"><button type="button" className="btn primary" onClick={() => onAdd()}>Start a blank entry</button></div>
    </section>
  );
}

function LoreDetail({ l, focusTitle, onCreate }: { l: LoreEntry; focusTitle: boolean; onCreate: (title: string) => void }) {
  const { project, update } = useStudio();
  const router = useRouter();
  const set = (fn: (x: LoreEntry) => void) => update((p) => { const x = p.lore.find((k) => k.id === l.id); if (x) fn(x); });
  const mentions = useMemo(() => mentionsOf(project, l.title), [project.chapters, l.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const backlinks = useMemo(() => {
    const t = l.title.trim().toLowerCase();
    return t ? project.lore.filter((o) => o.id !== l.id && [...o.body.matchAll(LINK)].some((m) => m[1].trim().toLowerCase() === t)) : [];
  }, [project.lore, l.id, l.title]);
  const total = mentions.reduce((n, m) => n + m.count, 0);

  useEffect(() => {
    if (!focusTitle) return;
    const el = document.querySelector<HTMLInputElement>(".lore-detail .detail-title");
    el?.focus();
    el?.select();
  }, [focusTitle]);

  const remove = async () => {
    if (!confirmDelete(`“${l.title || "this entry"}”`)) return;
    await snapshot(project.id, `Before deleting ${l.title || "a lore entry"}`);
    await update((p) => { p.lore = p.lore.filter((k) => k.id !== l.id); });
    router.replace(`/studio/${project.id}/lore/`);
  };

  return (
    <article className="detail lore-detail">
      <div className="row" style={{ alignItems: "center" }}>
        <SaveText className="input bare detail-title grow" value={l.title} onSave={(v) => set((x) => { x.title = v.trim() || x.title; })} aria-label="Title" placeholder="Name this entry" />
        <button className="btn small ghost danger" onClick={remove}>Delete</button>
      </div>
      <p className="faint lore-meta">
        {l.category || "Other"}
        <span aria-hidden> · </span>
        {mentions.length ? `Mentioned ${total} ${total === 1 ? "time" : "times"} in ${mentions.length} ${mentions.length === 1 ? "chapter" : "chapters"}` : "Not mentioned in the manuscript yet"}
        {backlinks.length > 0 && <><span aria-hidden> · </span>linked from {backlinks.length} {backlinks.length === 1 ? "entry" : "entries"}</>}
      </p>

      <div className="detail-grid">
        <Field label="Category" hint="Pick one, or type your own">
          <CategoryInput value={l.category} options={orderCategories(project.lore.map((k) => k.category))} onSave={(v) => set((x) => { x.category = v; })} />
        </Field>
        <Field label="Tags" hint="Comma-separated">
          <SaveText value={l.tags.join(", ")} onSave={(v) => set((x) => { x.tags = v.split(",").map((s) => s.trim()).filter(Boolean); })} placeholder="the north, forbidden, act two" />
        </Field>
      </div>

      <div className="field lore-body-field">
        <span className="lore-body-label">
          <label htmlFor={`lore-body-${l.id}`}>Entry</label>
          <small>Link with <code className="lore-code">[[Name]]</code>, or <code className="lore-code">[[Name|other words]]</code></small>
        </span>
        <SaveText
          id={`lore-body-${l.id}`} multiline rows={14} className="textarea lore-body" value={l.body}
          onSave={(v) => set((x) => { x.body = v; })}
          placeholder="Write it as you'd explain it to a new reader of the series: what it is, where it came from, why it matters to the story."
        />
      </div>

      {/\[\[[^\]]+\]\]/.test(l.body) && (
        <section className="detail-block">
          <h2 className="section-label">As it reads, with its links</h2>
          <LoreText project={project} text={l.body} onCreate={onCreate} />
        </section>
      )}

      <section className="detail-block">
        <h2 className="section-label">Mentioned in</h2>
        {l.title.trim().length < 3 ? <p className="faint">Give the entry a name to find it in the manuscript.</p>
          : mentions.length === 0 ? <p className="faint">No chapter mentions “{l.title.trim()}” yet.</p> : (
            <ul className="lore-mentions">
              {mentions.map((m) => (
                <li key={m.id}>
                  <Link href={`/studio/${project.id}/manuscript/?ch=${m.id}`} className="lore-mention">
                    <span className="lore-mention-ch">ch {chapterLabel(project, m.id)}</span>
                    <span className="lore-mention-main">
                      <span className="lore-mention-title">{m.title || `Chapter ${chapterLabel(project, m.id)}`}{m.count > 1 && <span className="faint"> · {m.count} times</span>}</span>
                      <span className="lore-snippet">…{m.before}<mark>{m.hit}</mark>{m.after}…</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        {backlinks.length > 0 && (
          <>
            <h3 className="section-label" style={{ marginTop: 20 }}>Linked from</h3>
            <div className="chips">
              {backlinks.map((b) => <Link key={b.id} className="chip lore-chip" href={`?l=${b.id}`}>{b.title}</Link>)}
            </div>
          </>
        )}
      </section>
    </article>
  );
}

/** a category box with the categories in use as suggestions; saves on a pick, on Enter and on leaving the box */
function CategoryInput({ value, options, onSave }: { value: string; options: string[]; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const listId = useId();
  useEffect(() => setV(value), [value]);
  const commit = (next: string) => { const t = next.trim() || "Other"; if (t !== value) onSave(t); setV(t); };
  return (
    <>
      <input
        className="input" list={listId} value={v} aria-label="Category"
        onChange={(e) => { setV(e.target.value); if (options.includes(e.target.value)) commit(e.target.value); }}
        onBlur={() => commit(v)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(v); } }}
      />
      <datalist id={listId}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}

// ---------- [[Name]] links ----------

const LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;

type Target = { href: string; kind: "character" | "place" | "lore"; color?: string };

function linkTargets(p: Project): Map<string, Target> {
  const m = new Map<string, Target>();
  const put = (name: string | undefined, t: Target) => { const k = name?.trim().toLowerCase(); if (k && !m.has(k)) m.set(k, t); };
  for (const c of p.characters) {
    const t: Target = { href: `/studio/${p.id}/characters/?c=${c.id}`, kind: "character", color: c.color };
    put(c.name, t); put(c.short, t); c.aliases.forEach((a) => put(a, t));
  }
  for (const pl of p.places) put(pl.name, { href: `/studio/${p.id}/places/?pl=${pl.id}`, kind: "place" });
  for (const l of p.lore) put(l.title, { href: `/studio/${p.id}/lore/?l=${l.id}`, kind: "lore" });
  return m;
}

/** the entry's text in paragraphs, with [[Name]] made into links; a link to nothing offers to make the entry */
function LoreText({ project, text, onCreate }: { project: Project; text: string; onCreate: (title: string) => void }) {
  const targets = useMemo(() => linkTargets(project), [project]);
  return (
    <div className="lore-preview">
      {text.split(/\n\s*\n/).filter((p) => p.trim()).map((para, i) => (
        <p key={i}>
          {para.split("\n").map((line, k) => (
            <span key={k}>
              {k > 0 && <br />}
              {renderLinks(line, targets, onCreate)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

function renderLinks(line: string, targets: Map<string, Target>, onCreate: (title: string) => void): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(LINK)) {
    const at = m.index ?? 0;
    if (at > last) out.push(line.slice(last, at));
    const name = m[1].trim();
    const shown = (m[2] || m[1]).trim();
    const t = targets.get(name.toLowerCase());
    out.push(t ? (
      <Link key={at} href={t.href} className={`lore-link ${t.kind}`} title={`${t.kind === "lore" ? "Lore" : t.kind === "place" ? "Place" : "Character"}: ${name}`}>
        {t.kind === "character" && <span className="dot" style={{ "--c": t.color } as React.CSSProperties} />}{shown}
      </Link>
    ) : (
      <button key={at} type="button" className="lore-link missing" onClick={() => onCreate(name)} title={`Nothing is called “${name}” yet. Make it a lore entry.`}>
        {shown}<span className="sr-only">: nothing by this name yet; make a lore entry</span>
      </button>
    ));
    last = at + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

// ---------- helpers ----------

function categoryOf(l: LoreEntry) { return l.category.trim() || "Other"; }

/** the standard categories first, in their order, then the writer's own, alphabetically; only those in use */
function orderCategories(used: string[]): string[] {
  const set = new Set(used.map((c) => c.trim() || "Other"));
  const own = [...set].filter((c) => !CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b));
  const std = CATEGORIES.filter((c) => c !== "Other" && set.has(c));
  return [...std, ...own, ...(set.has("Other") ? ["Other"] : [])];
}

function firstLine(body: string) {
  return body.split("\n").map((s) => s.replace(LINK, (_, a, b) => b || a).trim()).find((s) => s && !s.endsWith(":")) || "";
}

/** the chapters whose text has the title in it, with how often and a few words around the first time */
function mentionsOf(p: Project, title: string) {
  const t = title.trim();
  if (t.length < 3) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
  const out: { id: string; title: string; count: number; before: string; hit: string; after: string }[] = [];
  for (const c of p.chapters) {
    if (!c.text) continue;
    const hits = [...c.text.matchAll(re)];
    if (!hits.length) continue;
    const at = hits[0].index ?? 0;
    const before = c.text.slice(Math.max(0, at - 70), at).replace(/^\S*\s/, "").replace(/\s+/g, " ");
    const after = c.text.slice(at + hits[0][0].length, at + hits[0][0].length + 90).replace(/\s\S*$/, "").replace(/\s+/g, " ");
    out.push({ id: c.id, title: c.title, count: hits.length, before, hit: hits[0][0], after });
  }
  return out;
}
