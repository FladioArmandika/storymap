"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { ChapterSelect, CharacterSelect, SaveText, confirmDelete, sortCharacters } from "@/components/studio/fields";
import { RelationshipGraph, type GraphLink, type GraphNode } from "@/components/studio/maps/RelationshipGraph";
import { ROLE_RADIUS, colorOf, isMajor, relGroup } from "@/components/studio/maps/relationships";
import { firstAppearances } from "@/lib/continuity";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import { REL_TYPES, type Character, type Id, type Project, type Relationship, type RelType } from "@/lib/types";
import "./relationships.css";

type View = "graph" | "table";

export default function RelationshipsPage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const view: View = params.get("view") === "table" ? "table" : "graph";
  const base = `/studio/${project.id}/relationships/`;
  const last = Math.max(0, project.chapters.length - 1);
  const [chapter, setChapter] = useState(last);
  const n = Math.min(chapter, last);
  const [fresh, setFresh] = useState<Id | null>(null);
  const [filterChar, setFilterChar] = useState<Id>("");
  const [filterType, setFilterType] = useState<string>("");

  const setView = (v: View) => router.replace(v === "table" ? `${base}?view=table` : base, { scroll: false });

  const add = async () => {
    const cast = sortCharacters(project.characters);
    const a = filterChar || cast[0]?.id;
    const b = cast.find((c) => c.id !== a)?.id;
    if (!a || !b) return;
    const id = newId();
    const type: RelType = (REL_TYPES as string[]).includes(filterType) ? (filterType as RelType) : "friend";
    await update((p) => { p.relationships.push({ id, a, b, type, note: "", since: p.chapters[n]?.id ?? p.chapters[0]?.id ?? "" }); });
    setFresh(id);
    if (view !== "table") setView("table");
  };

  return (
    <div className="page rel-page">
      <div className="page-head">
        <div>
          <h1>Relationships</h1>
          <p>Who is bound to whom, and from which chapter. Readers learn of a relationship in its <em>since</em> chapter, and it leaves the graph in its <em>until</em> chapter.</p>
        </div>
        <div className="page-actions">
          <button className="btn primary" onClick={add} disabled={project.characters.length < 2} title={project.characters.length < 2 ? "Add at least two characters first" : undefined}>New relationship</button>
        </div>
      </div>

      <Tabs view={view} onChange={setView} />

      {view === "graph" ? (
        <div role="tabpanel" id="rel-panel-graph" aria-labelledby="rel-tab-graph">
          <GraphView n={n} setN={setChapter} />
        </div>
      ) : (
        <div role="tabpanel" id="rel-panel-table" aria-labelledby="rel-tab-table">
          <TableView fresh={fresh} filterChar={filterChar} setFilterChar={setFilterChar} filterType={filterType} setFilterType={setFilterType} onAdd={add} />
        </div>
      )}
    </div>
  );
}

function Tabs({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const tabs: { v: View; label: string }[] = [{ v: "graph", label: "Graph" }, { v: "table", label: "Table" }];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="tabs rel-tabs" role="tablist" aria-label="Relationships view">
      {tabs.map((t, i) => (
        <button
          key={t.v} ref={(el) => { refs.current[i] = el; }} role="tab" id={`rel-tab-${t.v}`} aria-controls={`rel-panel-${t.v}`}
          aria-selected={view === t.v} tabIndex={view === t.v ? 0 : -1} className={view === t.v ? "on" : ""}
          onClick={() => onChange(t.v)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const j = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
            onChange(tabs[j].v); refs.current[j]?.focus();
          }}
        >{t.label}</button>
      ))}
    </div>
  );
}

// ---------- graph ----------

function GraphView({ n, setN }: { n: number; setN: (n: number) => void }) {
  const { project } = useStudio();
  const [onlyMet, setOnlyMet] = useState(true);
  const [sel, setSel] = useState<Id | null>(null);
  const first = useMemo(() => firstAppearances(project), [project]);
  const idx = useMemo(() => new Map(project.chapters.map((c, i) => [c.id, i])), [project.chapters]);
  const chars = useMemo(() => new Map(project.characters.map((c) => [c.id, c])), [project.characters]);
  const ch = project.chapters[n];

  const visible = useMemo(() => {
    const met = (id: Id) => !onlyMet || (first.get(id) ?? Infinity) <= n;
    return project.relationships.filter((r) => {
      const s = idx.get(r.since) ?? -1;
      const u = r.until ? idx.get(r.until) : undefined;
      return s <= n && (u == null || u > n) && r.a !== r.b && chars.has(r.a) && chars.has(r.b) && met(r.a) && met(r.b);
    });
  }, [project.relationships, idx, chars, first, n, onlyMet]);

  const { nodes, links } = useMemo(() => {
    const ids = new Set(visible.flatMap((r) => [r.a, r.b]));
    // the principal cast shows from their first chapter even before they have ties
    for (const c of project.characters) if (isMajor(c) && (onlyMet ? (first.get(c.id) ?? Infinity) <= n : true)) ids.add(c.id);
    const nodes: GraphNode[] = sortCharacters(project.characters).filter((c) => ids.has(c.id)).map((c) => ({
      id: c.id, name: c.name, label: c.short || c.name, color: colorOf(c), r: ROLE_RADIUS[c.role] ?? 6, major: isMajor(c),
    }));
    const links: GraphLink[] = visible.map((r) => ({ id: r.id, a: r.a, b: r.b, type: r.type, fresh: idx.get(r.since) === n }));
    return { nodes, links };
  }, [visible, project.characters, first, idx, n, onlyMet]);

  const selected = sel && nodes.some((x) => x.id === sel) ? sel : null;
  const label = (i: number) => {
    const c = project.chapters[i];
    return c ? `Chapter ${chapterLabel(project, c.id)}${c.title ? `: ${c.title}` : ""}` : "";
  };

  if (!project.chapters.length) return <p className="empty card">Add a chapter in the Manuscript first: the graph follows the story chapter by chapter.</p>;

  return (
    <>
      <div className="rel-controls">
        <div className="rel-now" aria-live="polite">
          <span className="label">By chapter</span>
          <b>{chapterLabel(project, ch?.id)}</b>
          {ch?.title && <em>{ch.title}</em>}
        </div>
        <div className="rel-slider">
          <button type="button" className="icon-btn" aria-label="Previous chapter" disabled={n <= 0} onClick={() => setN(Math.max(0, n - 1))}>‹</button>
          <input
            type="range" min={0} max={Math.max(0, project.chapters.length - 1)} step={1} value={n}
            onChange={(e) => setN(Number(e.target.value))} aria-label="Chapter" aria-valuetext={label(n)}
            style={{ "--p": `${project.chapters.length > 1 ? (n / (project.chapters.length - 1)) * 100 : 100}%` } as React.CSSProperties}
          />
          <button type="button" className="icon-btn" aria-label="Next chapter" disabled={n >= project.chapters.length - 1} onClick={() => setN(Math.min(project.chapters.length - 1, n + 1))}>›</button>
        </div>
        <label className="rel-check">
          <input type="checkbox" checked={onlyMet} onChange={(e) => setOnlyMet(e.target.checked)} />
          <span>Only people readers have met</span>
        </label>
      </div>

      <RelationshipGraph
        nodes={nodes} links={links} selected={selected} onSelect={setSel} reserveRight={selected ? 300 : 0}
        label={`Relationships by ${label(n).toLowerCase()}`}
        empty={project.relationships.length === 0
          ? "No relationships yet. Add them in the table, or accept Claude’s suggestions from a chapter."
          : onlyMet ? "No one readers have met is tied to anyone yet by this chapter." : "No relationships by this chapter."}
      >
        {selected && <PersonCard id={selected} rels={visible} onSelect={setSel} />}
      </RelationshipGraph>
      <p className="rel-foot">
        {nodes.length} {nodes.length === 1 ? "person" : "people"} and {links.length} {links.length === 1 ? "relationship" : "relationships"} by chapter {chapterLabel(project, ch?.id)}.
        {" "}Drag someone to make room; click them to see their ties. The table lists the same relationships in full.
      </p>
    </>
  );
}

function PersonCard({ id, rels, onSelect }: { id: Id; rels: Relationship[]; onSelect: (id: Id | null) => void }) {
  const { project } = useStudio();
  const c = project.characters.find((k) => k.id === id);
  const first = useMemo(() => firstAppearances(project).get(id), [project, id]);
  if (!c) return null;
  const mine = rels.filter((r) => r.a === id || r.b === id);
  const name = (k: Id) => project.characters.find((x) => x.id === k)?.name || k;
  return (
    <aside className="rel-card" aria-label={`${c.name}’s relationships`}>
      <button type="button" className="icon-btn rel-card-x" aria-label="Close" onClick={() => onSelect(null)}>×</button>
      <div className="row" style={{ gap: 8, paddingRight: 28 }}>
        <span className="dot" style={{ "--c": colorOf(c) } as React.CSSProperties} />
        <h3>{c.name}</h3>
      </div>
      <p className="rel-card-meta">{c.role}{first != null && <> · from chapter {chapterLabel(project, project.chapters[first]?.id)}</>}</p>
      {mine.length === 0 ? <p className="faint" style={{ margin: "8px 0" }}>No ties yet at this point.</p> : (
        <ul>
          {mine.map((r) => {
            const other = r.a === id ? r.b : r.a;
            const g = relGroup(r.type);
            return (
              <li key={r.id}>
                <i className={g.dashed ? "dashed" : ""} style={{ "--c": g.color } as React.CSSProperties} aria-hidden="true" />
                <span><span className="rel-card-type">{r.type}</span> <button type="button" className="linkish" onClick={() => onSelect(other)}>{name(other)}</button>
                  {r.note && <span className="rel-card-note">{r.note}</span>}</span>
              </li>
            );
          })}
        </ul>
      )}
      <Link className="rel-card-open" href={`/studio/${project.id}/characters/?c=${encodeURIComponent(c.id)}`}>Open in Characters →</Link>
    </aside>
  );
}

// ---------- table ----------

function TableView({ fresh, filterChar, setFilterChar, filterType, setFilterType, onAdd }: {
  fresh: Id | null; filterChar: Id; setFilterChar: (id: Id) => void; filterType: string; setFilterType: (t: string) => void; onAdd: () => void;
}) {
  const { project } = useStudio();
  const first = useMemo(() => firstAppearances(project), [project]);
  const idx = useMemo(() => new Map(project.chapters.map((c, i) => [c.id, i])), [project.chapters]);
  const types = useMemo(() => [...new Set([...REL_TYPES, ...project.relationships.map((r) => r.type)])], [project.relationships]);
  const cast = useMemo(() => sortCharacters(project.characters), [project.characters]);
  const rows = project.relationships.filter((r) => (!filterChar || r.a === filterChar || r.b === filterChar) && (!filterType || r.type === filterType));
  const tbody = useRef<HTMLTableSectionElement>(null);

  // a new row: bring it into view and put the cursor in it
  useEffect(() => {
    if (!fresh) return;
    const tr = tbody.current?.querySelector<HTMLTableRowElement>(`tr[data-id="${fresh}"]`);
    if (!tr) return;
    tr.scrollIntoView({ block: "center", behavior: "smooth" });
    tr.querySelector<HTMLSelectElement>("select")?.focus({ preventScroll: true });
  }, [fresh]);

  if (project.characters.length < 2) return <p className="empty card">A relationship needs two people. Add characters first.</p>;

  return (
    <>
      <div className="rel-filters">
        <div className="rel-filter">
          <label className="label" htmlFor="rel-filter-char">Character</label>
          <select id="rel-filter-char" className="select" value={filterChar} onChange={(e) => setFilterChar(e.target.value)}>
            <option value="">Everyone</option>
            {cast.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="rel-filter">
          <label className="label" htmlFor="rel-filter-type">Type</label>
          <select id="rel-filter-type" className="select" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
            <option value="">Every type</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <p className="rel-shown">{rows.length === project.relationships.length ? `${rows.length} ${rows.length === 1 ? "relationship" : "relationships"}` : `${rows.length} of ${project.relationships.length}`}</p>
      </div>

      {project.relationships.length === 0 ? (
        <div className="empty card">
          <p style={{ margin: "0 0 14px" }}>No relationships yet.</p>
          <button className="btn" onClick={onAdd}>Add the first one</button>
        </div>
      ) : rows.length === 0 ? (
        <p className="empty card">Nothing matches these filters.</p>
      ) : (
        <div className="rel-table-wrap">
          <table className="table rel-table">
            <caption className="sr-only">Relationships, one per row. Every cell can be edited.</caption>
            <thead>
              <tr>
                <th scope="col">One</th>
                <th scope="col">The other</th>
                <th scope="col">Type</th>
                <th scope="col">Note</th>
                <th scope="col">Since</th>
                <th scope="col">Until</th>
                <th scope="col"><span className="sr-only">Delete</span></th>
              </tr>
            </thead>
            <tbody ref={tbody}>
              {rows.map((r, i) => <Row key={r.id} r={r} n={i + 1} types={types} first={first} idx={idx} fresh={r.id === fresh} />)}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Row({ r, n, types, first, idx, fresh }: { r: Relationship; n: number; types: string[]; first: Map<Id, number>; idx: Map<Id, number>; fresh: boolean }) {
  const { project, update } = useStudio();
  const set = (fn: (x: Relationship) => void) => update((p) => { const x = p.relationships.find((k) => k.id === r.id); if (x) fn(x); });
  const name = (id: Id) => project.characters.find((c) => c.id === id)?.name || "(deleted)";
  const g = relGroup(r.type);
  const warnings = rowWarnings(project, r, first, idx);

  const remove = async () => {
    if (!confirmDelete(`the relationship between ${name(r.a)} and ${name(r.b)} (${r.type})`)) return;
    await snapshot(project.id, `Before deleting a relationship between ${name(r.a)} and ${name(r.b)}`);
    await update((p) => { p.relationships = p.relationships.filter((k) => k.id !== r.id); });
  };

  return (
    <>
    <tr data-id={r.id} className={`${fresh ? "fresh" : ""}${warnings.length ? " warned" : ""}`.trim() || undefined}>
      <td data-label="One"><CharacterSelect project={project} value={r.a} onChange={(id) => set((x) => { x.a = id; })} label={`Relationship ${n}: one`} /></td>
      <td data-label="The other"><CharacterSelect project={project} value={r.b} onChange={(id) => set((x) => { x.b = id; })} label={`Relationship ${n}: the other`} /></td>
      <td data-label="Type">
        <div className="rel-type">
          <i className={g.dashed ? "dashed" : ""} style={{ "--c": g.color } as React.CSSProperties} aria-hidden="true" />
          <select className="select" value={r.type} aria-label={`Relationship ${n}: type`} onChange={(e) => { const v = e.target.value as RelType; set((x) => { x.type = v; }); }}>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </td>
      <td data-label="Note"><SaveText value={r.note} onSave={(v) => set((x) => { x.note = v; })} aria-label={`Relationship ${n}: note`} placeholder="How they’re bound" /></td>
      <td data-label="Since">
        <ChapterSelect project={project} value={r.since} onChange={(id) => id && set((x) => { x.since = id; })} label={`Relationship ${n}: since chapter`} />
      </td>
      <td data-label="Until" className={r.until ? undefined : "rel-none"}>
        <ChapterSelect project={project} value={r.until} onChange={(id) => set((x) => { if (id) x.until = id; else delete x.until; })} label={`Relationship ${n}: until chapter`} allowNone="Doesn’t end" />
      </td>
      <td className="rel-del">
        <button type="button" className="btn small ghost danger" onClick={remove} aria-label={`Delete relationship ${n}: ${r.type} between ${name(r.a)} and ${name(r.b)}`}>Delete</button>
      </td>
    </tr>
    {warnings.length > 0 && (
      <tr className="rel-warn">
        <td colSpan={7}>{warnings.map((w) => <span key={w}>{w}</span>)}</td>
      </tr>
    )}
    </>
  );
}

function rowWarnings(p: Project, r: Relationship, first: Map<Id, number>, idx: Map<Id, number>): string[] {
  const out: string[] = [];
  const char = (id: Id): Character | undefined => p.characters.find((c) => c.id === id);
  if (r.a === r.b) out.push("Both sides are the same person.");
  const s = idx.get(r.since), u = r.until ? idx.get(r.until) : undefined;
  if (s == null) out.push("Its chapter has been deleted: pick another.");
  if (s != null && u != null && u <= s) out.push("It ends before it starts, so the graph never shows it.");
  return out;
}
