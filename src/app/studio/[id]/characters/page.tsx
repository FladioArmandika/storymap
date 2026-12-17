"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { chapterIndex, chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { Field, SaveText, confirmDelete, sortCharacters } from "@/components/studio/fields";
import { snapshot } from "@/lib/db";
import { slugId } from "@/lib/ids";
import { PALETTE, ROLES, type Character, type Project } from "@/lib/types";
import { Details } from "./Details";

export default function CharactersPage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const selected = project.characters.find((c) => c.id === params.get("c")) || sortCharacters(project.characters)[0];
  const base = `/studio/${project.id}/characters/`;

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = sortCharacters(project.characters).filter((c) => !s || c.name.toLowerCase().includes(s) || c.aliases.some((a) => a.toLowerCase().includes(s)));
    return ROLES.map((r) => ({ role: r, items: list.filter((c) => c.role === r) })).filter((g) => g.items.length);
  }, [project.characters, q]);

  const add = async () => {
    const id = slugId("new character", project.characters.map((c) => c.id));
    await update((p) => { p.characters.push({ id, name: "New character", aliases: [], role: "supporting", description: "", notes: "", tags: [] }); });
    router.replace(`${base}?c=${id}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Characters</h1>
          <p>Everyone in the story. What you write in <em>description</em> is what readers see once the character appears; <em>notes</em> stay private.</p>
        </div>
        <div className="page-actions"><button className="btn primary" onClick={add}>New character</button></div>
      </div>
      {project.characters.length === 0 ? (
        <p className="empty card">No characters yet. Add one, or let Claude find them in a chapter from the Manuscript.</p>
      ) : (
        <div className="split">
          <div className="list">
            <div className="list-search"><input className="input" placeholder="Search names and aliases" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search characters" /></div>
            <ul className="list-items">
              {groups.map((g) => (
                <li key={g.role}>
                  <div className="list-group">{g.role}</div>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {g.items.map((c) => (
                      <li key={c.id}>
                        <button className={`list-item${c.id === selected?.id ? " on" : ""}`} onClick={() => router.replace(`${base}?c=${c.id}`)}>
                          <span className="dot" style={{ "--c": c.color } as React.CSSProperties} />
                          <span className="main">{c.name}{c.aliases.length > 0 && <span className="sub">{c.aliases.join(", ")}</span>}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
          {selected && <CharacterDetail key={selected.id} c={selected} />}
        </div>
      )}
    </div>
  );
}

function CharacterDetail({ c }: { c: Character }) {
  const { project, update } = useStudio();
  const router = useRouter();
  const set = (fn: (x: Character) => void) => update((p) => { const x = p.characters.find((k) => k.id === c.id); if (x) fn(x); });
  const facts = useMemo(() => factsAbout(project, c.id), [project, c.id]);
  const name = (id: string) => project.characters.find((k) => k.id === id)?.name || id;
  const ms = `/studio/${project.id}/manuscript/`;

  const remove = async () => {
    const uses = facts.events.length + facts.rels.length + facts.presence.length;
    if (!confirmDelete(`${c.name}${uses ? ` and the ${uses} things in the bible that involve them` : ""}`)) return;
    await snapshot(project.id, `Before deleting ${c.name}`);
    await update((p) => {
      p.characters = p.characters.filter((k) => k.id !== c.id);
      p.relationships = p.relationships.filter((r) => r.a !== c.id && r.b !== c.id);
      p.presence = p.presence.filter((x) => x.character !== c.id);
      p.stateChanges = p.stateChanges.filter((s) => s.character !== c.id);
      p.reveals = p.reveals.filter((r) => r.from !== c.id && r.to !== c.id);
      if (p.facts) p.facts = p.facts.filter((f) => f.character !== c.id);
      p.events.forEach((e) => { e.characters = e.characters.filter((k) => k !== c.id); });
      p.chapters.forEach((ch) => { ch.pov = ch.pov.filter((k) => k !== c.id); });
    });
    router.replace(`/studio/${project.id}/characters/`);
  };

  return (
    <article className="detail">
      <div className="row" style={{ alignItems: "center" }}>
        <span className="dot" style={{ "--c": c.color, width: 16, height: 16 } as React.CSSProperties} />
        <SaveText className="input bare detail-title grow" value={c.name} onSave={(v) => set((x) => {
          const name = v.trim() || x.name;
          // the name in the bible is the one readers end up knowing: the last of the names they learn
          if (x.names?.length) x.names[x.names.length - 1].name = name;
          x.name = name;
        })} aria-label="Name" />
        <button className="btn small ghost danger" onClick={remove}>Delete</button>
      </div>
      <p className="faint" style={{ margin: "2px 0 24px", fontSize: 14 }}>
        {facts.first != null ? <>First appears in <Link href={`${ms}?ch=${project.chapters[facts.first].id}`}>chapter {chapterLabel(project, project.chapters[facts.first].id)}</Link> · in {facts.chapters.size} of {project.chapters.length} chapters</> : "Not in any chapter yet"}
        {facts.state && <> · now <b style={{ color: "var(--ink)" }}>{facts.state}</b></>}
      </p>

      <div className="detail-grid">
        <Field label="Role">
          <select className="select" value={c.role} onChange={(e) => { const v = e.target.value as Character["role"]; set((x) => { x.role = v; }); }}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Short label" hint="On the map and graph, once the name has been used: “Holmes”">
          <SaveText value={c.short || ""} onSave={(v) => set((x) => { x.short = v.trim() || undefined; })} placeholder={c.name.split(" ").slice(-1)[0]} />
        </Field>
      </div>
      <Field label="Also known as" hint="Comma-separated: nicknames, titles, what others call them. Readers see one from its first chapter.">
        <SaveText value={c.aliases.join(", ")} onSave={(v) => set((x) => {
          x.aliases = v.split(",").map((s) => s.trim()).filter(Boolean);
          if (x.aliasFrom) for (const a of Object.keys(x.aliasFrom)) if (!x.aliases.includes(a)) delete x.aliasFrom[a];
        })} />
      </Field>
      <KnownAs c={c} project={project} onForget={(which) => set((x) => {
        if (which === "names") delete x.names;
        else if (x.aliasFrom) delete x.aliasFrom[which];
      })} />
      <div className="field">
        <span>Colour on the map</span>
        <div className="swatches">
          {PALETTE.map((col) => (
            <button key={col} className={`swatch${c.color === col ? " on" : ""}`} style={{ background: col }} aria-label={`Colour ${col}`} aria-pressed={c.color === col} onClick={() => set((x) => { x.color = col; })} />
          ))}
          <button className="btn small ghost" onClick={() => set((x) => { delete x.color; })}>{c.color ? "No colour" : "Grey (minor)"}</button>
        </div>
      </div>
      <Field label="Description" hint="Readers see this from the character’s first chapter, so keep later twists out of it.">
        <SaveText multiline rows={3} value={c.description} onSave={(v) => set((x) => { x.description = v; })} />
      </Field>
      <div className="private">
        <Field label="Notes">
          <SaveText multiline rows={5} value={c.notes} onSave={(v) => set((x) => { x.notes = v; })} placeholder="Backstory, arc, secrets, voice. Never published." />
        </Field>
      </div>
      <Field label="Tags">
        <SaveText value={c.tags.join(", ")} onSave={(v) => set((x) => { x.tags = v.split(",").map((s) => s.trim()).filter(Boolean); })} placeholder="family, the crew, point of view" />
      </Field>

      <Details c={c} firstChapter={facts.first != null ? project.chapters[facts.first].id : undefined} />

      <section className="detail-block">
        <h2 className="section-label">Relationships</h2>
        {facts.rels.length === 0 ? <p className="faint">None yet. Add them in Relationships.</p> : (
          <ul className="facts">
            {facts.rels.map((r) => (
              <li key={r.id}><span className="ch">ch {chapterLabel(project, r.since)}</span>
                <span><b style={{ color: "var(--ink)", fontWeight: 500 }}>{r.type}</b> of <Link href={`?c=${r.a === c.id ? r.b : r.a}`}>{name(r.a === c.id ? r.b : r.a)}</Link>{r.note && <> · {r.note}</>}</span></li>
            ))}
          </ul>
        )}
      </section>

      <section className="detail-block">
        <h2 className="section-label">Whereabouts</h2>
        {facts.presence.length === 0 ? <p className="faint">Not placed anywhere yet.</p> : (
          <ul className="facts">
            {facts.presence.map((x) => (
              <li key={x.id}><span className="ch">ch {chapterLabel(project, x.chapter)}</span><span>{project.places.find((p) => p.id === x.place)?.name || "?"}{x.date && <span className="faint"> · {x.date}</span>}</span></li>
            ))}
          </ul>
        )}
      </section>

      <section className="detail-block">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 className="section-label">Their story</h2>
          {facts.events.length > 0 && <Link className="ov-more" href={`/studio/${project.id}/timeline/?who=${c.id}`}>Follow them on the timeline →</Link>}
        </div>
        {facts.events.length === 0 ? <p className="faint">No events yet.</p> : (
          <ul className="facts">
            {facts.events.map((e) => (
              <li key={e.id}><span className="ch">ch {chapterLabel(project, e.chapter)}</span><span style={e.weight === 3 ? { color: "var(--ink)" } : undefined}>{e.text}</span></li>
            ))}
          </ul>
        )}
        {facts.states.length > 0 && (
          <ul className="facts" style={{ marginTop: 14 }}>
            {facts.states.map((s) => (
              <li key={s.id}><span className="ch">ch {chapterLabel(project, s.chapter)}</span><span><b style={{ color: "var(--gold)", fontWeight: 400 }}>{s.state}</b>{s.note && <> · {s.note}</>}</span></li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

/** everything the bible says about one character, in story order */
function factsAbout(p: Project, id: string) {
  const order = (ch: string) => chapterIndex(p, ch);
  const events = p.events.filter((e) => e.characters.includes(id)).sort((a, b) => order(a.chapter) - order(b.chapter) || a.order - b.order);
  const presence = p.presence.filter((x) => x.character === id).sort((a, b) => order(a.chapter) - order(b.chapter) || a.order - b.order);
  const rels = p.relationships.filter((r) => r.a === id || r.b === id).sort((a, b) => order(a.since) - order(b.since));
  const states = p.stateChanges.filter((s) => s.character === id).sort((a, b) => order(a.chapter) - order(b.chapter));
  const chapters = new Set([...events.map((e) => e.chapter), ...presence.map((x) => x.chapter), ...p.chapters.filter((c) => c.pov.includes(id)).map((c) => c.id)]);
  const idx = [...chapters].map(order).filter((i) => i >= 0);
  return { events, presence, rels, states, chapters, first: idx.length ? Math.min(...idx) : null, state: states.at(-1)?.state };
}

/** when readers learn each of a character's names: what publishing goes by */
function KnownAs({ c, project, onForget }: { c: Character; project: Project; onForget: (which: string) => void }) {
  const learned = Object.entries(c.aliasFrom || {}).filter(([a, ch]) => c.aliases.includes(a) && project.chapters.some((x) => x.id === ch));
  const names = (c.names || []).filter((n) => project.chapters.some((x) => x.id === n.chapter));
  if (!learned.length && names.length < 2) return null;
  return (
    <div className="known-as">
      <span className="label">What readers know, and when</span>
      {names.length > 1 && (
        <p>
          Called {names.map((n, i) => <span key={i}>{i > 0 && (i === names.length - 1 ? ", then " : ", ")}<b>{n.name}</b> from chapter {chapterLabel(project, n.chapter)}</span>)}.{" "}
          <button className="linkish" onClick={() => onForget("names")}>Use “{c.name}” throughout</button>
        </p>
      )}
      {learned.length > 0 && (
        <ul className="chips">
          {learned.map(([a, ch]) => (
            <li key={a} className="chip" title="Readers aren’t told this name before this chapter">
              {a} <span className="faint mono" style={{ fontSize: 11 }}>ch {chapterLabel(project, ch)}</span>
              <button aria-label={`Show “${a}” from the first chapter`} onClick={() => onForget(a)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
