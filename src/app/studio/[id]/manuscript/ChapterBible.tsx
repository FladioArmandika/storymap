"use client";
import Link from "next/link";
import { useState } from "react";
import { AnalyseChapter } from "@/components/studio/ai/AnalyseChapter";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { CharacterPicker, CharacterSelect, ChapterSelect, Field, PlaceSelect, SaveText, sortCharacters } from "@/components/studio/fields";
import { clashes } from "@/lib/facts";
import { newId } from "@/lib/ids";
import { DEFAULT_STATES, REL_TYPES, type Chapter, type Fact, type Id, type Presence, type Project, type RelType, type StoryEvent } from "@/lib/types";
import { chapterHeading } from "./shared";

/** how many bible entries this chapter adds */
export function bibleCount(p: Project, ch: Id): number {
  return p.events.filter((e) => e.chapter === ch).length + p.presence.filter((x) => x.chapter === ch).length
    + p.relationships.filter((r) => r.since === ch).length + p.stateChanges.filter((s) => s.chapter === ch).length
    + p.reveals.filter((r) => r.chapter === ch).length + (p.facts || []).filter((f) => f.chapter === ch).length;
}

type Ordered = "events" | "presence";
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

export function ChapterBible({ chapter }: { chapter: Chapter }) {
  const { project, update } = useStudio();
  const [open, setOpen] = useState<Id | null>(null);
  const ch = chapter.id;
  const toggle = (id: Id) => setOpen((o) => (o === id ? null : id));

  const chars = new Map(project.characters.map((c) => [c.id, c]));
  const who = (id: Id) => chars.get(id)?.short || chars.get(id)?.name || "(deleted)";
  const where = (id?: Id) => (id ? project.places.find((p) => p.id === id)?.name || "(deleted place)" : "");
  const people = sortCharacters(project.characters);
  const lead = chapter.pov[0] || people[0]?.id;
  const other = (not?: Id) => people.find((c) => c.id !== not)?.id || not || "";
  const stateNames = Object.keys(project.states).length ? Object.keys(project.states) : Object.keys(DEFAULT_STATES);

  const events = project.events.filter((e) => e.chapter === ch).sort(byOrder);
  const presence = project.presence.filter((x) => x.chapter === ch).sort(byOrder);
  const rels = project.relationships.filter((r) => r.since === ch);
  const states = project.stateChanges.filter((s) => s.chapter === ch);
  const reveals = project.reveals.filter((r) => r.chapter === ch);
  const facts = (project.facts || []).filter((f) => f.chapter === ch);
  const clash = new Map(clashes(project).filter((x) => x.later.chapter === ch).map((x) => [x.later.id, x.earlier]));
  const editFact = (id: Id, fn: (f: Fact) => void) => update((p) => { const f = p.facts?.find((x) => x.id === id); if (f) fn(f); });

  // edits by id, on whichever list holds the item
  const edit = <K extends "events" | "presence" | "relationships" | "stateChanges" | "reveals">(key: K, id: Id, fn: (x: Project[K][number]) => void) =>
    update((p) => { const x = (p[key] as { id: Id }[]).find((k) => k.id === id); if (x) fn(x as Project[K][number]); });
  const remove = (key: "events" | "presence" | "relationships" | "stateChanges" | "reveals", id: Id) =>
    update((p) => { (p[key] as { id: Id }[]) = (p[key] as { id: Id }[]).filter((k) => k.id !== id); });
  const move = (key: Ordered, id: Id, dir: -1 | 1) => update((p) => {
    const list = (p[key] as (StoryEvent | Presence)[]).filter((x) => x.chapter === ch).sort(byOrder);
    const a = list.findIndex((x) => x.id === id), b = a + dir;
    if (a < 0 || b < 0 || b >= list.length) return;
    [list[a], list[b]] = [list[b], list[a]];
    list.forEach((x, k) => { x.order = k + 1; });
  });
  const nextOrder = (list: { order: number }[]) => (list.length ? Math.max(...list.map((x) => x.order)) + 1 : 1);
  const add = async (fn: (p: Project, id: Id) => void) => {
    const id = newId();
    await update((p) => fn(p, id));
    setOpen(id);
    // straight into the new entry's first field
    setTimeout(() => document.querySelector<HTMLElement>(`[data-item="${id}"] .ms-item-body :is(textarea, input, select)`)?.focus(), 60);
  };

  const noPeople = project.characters.length === 0;
  const noPlaces = project.places.length === 0;
  const base = `/studio/${project.id}/`;

  return (
    <aside className="ms-bible" aria-label={`In ${chapterHeading(project, ch).toLowerCase()}`}>
      <div className="ms-bible-head">
        <h2 className="section-label">In this chapter</h2>
        <p className="faint">What the bible records as happening in {chapterHeading(project, ch).replace(/^Chapter/, "chapter")}. Readers of the map learn it here.</p>
      </div>
      <AnalyseChapter chapterId={ch} />

      <Section
        title="Events" count={events.length}
        onAdd={() => add((p, id) => { p.events.push({ id, chapter: ch, order: nextOrder(events), text: "", characters: chapter.pov.slice(0, 1), weight: 2 }); })}
        empty="What happens here that the story turns on, or that a reader might want to look up later?"
      >
        {events.map((e, k) => (
          <Item
            key={e.id} id={e.id} open={open === e.id} onToggle={() => toggle(e.id)} className={`w${e.weight}`}
            onRemove={() => remove("events", e.id)} onUp={k > 0 ? () => move("events", e.id, -1) : undefined} onDown={k < events.length - 1 ? () => move("events", e.id, 1) : undefined}
            summary={<>
              {e.weight === 3 && <span className="ms-turn">Turning point</span>}
              <span className={`ms-item-text${e.text ? "" : " faint"}`}>{e.text || "New event"}</span>
              <span className="ms-item-meta">{[where(e.place), e.characters.map(who).join(", "), e.date].filter(Boolean).join(" · ")}</span>
            </>}
          >
            <Field label="What happens">
              <SaveText multiline rows={3} value={e.text} onSave={(v) => edit("events", e.id, (x) => { x.text = v; })} placeholder="Holmes deduces Dr Mortimer from his stick" />
            </Field>
            <div className="field">
              <span id={`w-${e.id}`}>Weight</span>
              <div className="ms-seg" role="radiogroup" aria-labelledby={`w-${e.id}`}>
                {([1, 2, 3] as const).map((w) => (
                  <button key={w} type="button" role="radio" aria-checked={e.weight === w} className={e.weight === w ? "on" : ""} onClick={() => edit("events", e.id, (x) => { x.weight = w; })}>
                    {w === 1 ? "Minor" : w === 2 ? "Notable" : "Turning point"}
                  </button>
                ))}
              </div>
            </div>
            <div className="ms-two">
              <Field label="Where"><PlaceSelect project={project} value={e.place} onChange={(v) => edit("events", e.id, (x) => { if (v) x.place = v; else delete x.place; })} label="Where it happens" /></Field>
              <Field label="When"><SaveText value={e.date || ""} onSave={(v) => edit("events", e.id, (x) => { if (v.trim()) x.date = v; else delete x.date; })} placeholder={chapter.dateStart || "Story date"} /></Field>
            </div>
            <div className="field">
              <span>Who</span>
              <CharacterPicker project={project} value={e.characters} onChange={(ids) => edit("events", e.id, (x) => { x.characters = ids; })} label="Characters in this event" />
            </div>
            <Field label="Quote" hint="A line from the chapter it rests on">
              <SaveText multiline rows={2} value={e.quote || ""} onSave={(v) => edit("events", e.id, (x) => { if (v.trim()) x.quote = v; else delete x.quote; })} />
            </Field>
          </Item>
        ))}
      </Section>

      <Section
        title="Who’s where" count={presence.length} disabled={noPeople || noPlaces}
        onAdd={() => add((p, id) => {
          const place = presence.at(-1)?.place || [...p.places].sort((a, b) => a.name.localeCompare(b.name))[0].id;
          p.presence.push({ id, chapter: ch, character: lead, place, order: nextOrder(presence) });
        })}
        empty={noPeople || noPlaces ? <>Needs {noPeople && <Link href={`${base}characters/`}>characters</Link>}{noPeople && noPlaces && " and "}{noPlaces && <Link href={`${base}places/`}>places</Link>} first.</> : "Where each character goes in this chapter. In order, these draw their trails on the map."}
      >
        {presence.map((x, k) => {
          const c = chars.get(x.character);
          return (
            <Item
              key={x.id} id={x.id} open={open === x.id} onToggle={() => toggle(x.id)}
              onRemove={() => remove("presence", x.id)} onUp={k > 0 ? () => move("presence", x.id, -1) : undefined} onDown={k < presence.length - 1 ? () => move("presence", x.id, 1) : undefined}
              summary={<span className="ms-item-line">
                <span className="dot" style={{ "--c": c?.color } as React.CSSProperties} />
                <span>{who(x.character)}</span><span className="faint" aria-label="at">→</span><span>{where(x.place)}</span>
                {x.date && <span className="faint">· {x.date}</span>}
              </span>}
            >
              <div className="ms-two">
                <Field label="Who"><CharacterSelect project={project} value={x.character} onChange={(v) => edit("presence", x.id, (y) => { y.character = v; })} label="Character" /></Field>
                <Field label="Where"><PlaceSelect project={project} value={x.place} onChange={(v) => v && edit("presence", x.id, (y) => { y.place = v; })} label="Place" /></Field>
              </div>
              <Field label="When">
                <SaveText value={x.date || ""} onSave={(v) => edit("presence", x.id, (y) => { if (v.trim()) y.date = v; else delete y.date; })} placeholder={chapter.dateStart || "Story date"} />
              </Field>
            </Item>
          );
        })}
      </Section>

      <Section
        title="New relationships" count={rels.length} disabled={project.characters.length < 2}
        onAdd={() => add((p, id) => { p.relationships.push({ id, a: lead, b: other(lead), type: "friend", note: "", since: ch }); })}
        empty={project.characters.length < 2 ? <>Needs two <Link href={`${base}characters/`}>characters</Link> first.</> : "Ties that readers learn of in this chapter."}
      >
        {rels.map((r) => (
          <Item
            key={r.id} id={r.id} open={open === r.id} onToggle={() => toggle(r.id)} onRemove={() => remove("relationships", r.id)}
            summary={<>
              <span className="ms-item-line"><span>{who(r.a)}</span><span className="tag">{r.type}</span><span>{who(r.b)}</span></span>
              {r.note && <span className="ms-item-meta">{r.note}</span>}
            </>}
          >
            <div className="ms-two">
              <Field label="One"><CharacterSelect project={project} value={r.a} onChange={(v) => edit("relationships", r.id, (y) => { y.a = v; })} label="First character" /></Field>
              <Field label="The other"><CharacterSelect project={project} value={r.b} onChange={(v) => edit("relationships", r.id, (y) => { y.b = v; })} label="Second character" /></Field>
            </div>
            <div className="ms-two">
              <Field label="Kind">
                <select className="select" value={r.type} onChange={(e) => { const v = e.target.value as RelType; edit("relationships", r.id, (y) => { y.type = v; }); }}>
                  {REL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Ends in">
                <ChapterSelect project={project} value={r.until} allowNone="It doesn’t end" onChange={(v) => edit("relationships", r.id, (y) => { if (v) y.until = v; else delete y.until; })} label="Chapter where it ends" />
              </Field>
            </div>
            <Field label="Note">
              <SaveText value={r.note} onSave={(v) => edit("relationships", r.id, (y) => { y.note = v; })} placeholder="Engaged in secret" />
            </Field>
          </Item>
        ))}
      </Section>

      <Section
        title="State changes" count={states.length} disabled={noPeople}
        onAdd={() => add((p, id) => { p.stateChanges.push({ id, chapter: ch, character: lead, state: stateNames.includes("injured") ? "injured" : stateNames[0], note: "" }); })}
        empty={noPeople ? <>Needs <Link href={`${base}characters/`}>characters</Link> first.</> : "Someone is hurt, taken, lost or killed. The map marks them from here on."}
      >
        {states.map((s) => (
          <Item
            key={s.id} id={s.id} open={open === s.id} onToggle={() => toggle(s.id)} onRemove={() => remove("stateChanges", s.id)}
            summary={<>
              <span className="ms-item-line"><span>{who(s.character)}</span><span className="faint">is</span><span className={`ms-state ${project.states[s.state] || "normal"}`}>{s.state}</span></span>
              {s.note && <span className="ms-item-meta">{s.note}</span>}
            </>}
          >
            <div className="ms-two">
              <Field label="Who"><CharacterSelect project={project} value={s.character} onChange={(v) => edit("stateChanges", s.id, (y) => { y.character = v; })} label="Character" /></Field>
              <Field label="Now">
                <select className="select" value={s.state} onChange={(e) => { const v = e.target.value; edit("stateChanges", s.id, (y) => { y.state = v; }); }}>
                  {[...new Set([...stateNames, s.state])].map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Note">
              <SaveText value={s.note} onSave={(v) => edit("stateChanges", s.id, (y) => { y.note = v; })} placeholder="Found dead at the end of the yew alley" />
            </Field>
          </Item>
        ))}
      </Section>

      <Section
        title="Character details" count={facts.length} disabled={noPeople}
        onAdd={() => add((p, id) => { (p.facts ||= []).push({ id, chapter: ch, character: lead, label: "", value: "" }); })}
        empty={noPeople ? <>Needs <Link href={`${base}characters/`}>characters</Link> first.</> : "Eyes, a scar, an age, as this chapter states them. Continuity checks later chapters against them."}
      >
        {facts.map((f) => (
          <Item
            key={f.id} id={f.id} open={open === f.id} onToggle={() => toggle(f.id)}
            onRemove={() => update((p) => { p.facts = (p.facts || []).filter((x) => x.id !== f.id); })}
            summary={<>
              <span className="ms-item-line"><span>{who(f.character)}</span><span className="faint">{f.label || "detail"}</span><span>{f.value || "…"}</span></span>
              {clash.has(f.id) && <span className="ms-item-meta" style={{ color: "var(--gold)" }}>⚠ Chapter {chapterLabel(project, clash.get(f.id)!.chapter)} has “{clash.get(f.id)!.value}”</span>}
            </>}
          >
            <div className="ms-two">
              <Field label="Who"><CharacterSelect project={project} value={f.character} onChange={(v) => editFact(f.id, (y) => { y.character = v; })} label="Character" /></Field>
              <Field label="Detail"><SaveText value={f.label} list="ms-fact-labels" placeholder="Eyes" onSave={(v) => editFact(f.id, (y) => { y.label = v.trim(); })} /></Field>
            </div>
            <Field label="As this chapter has it">
              <SaveText value={f.value} placeholder="Grey, and very steady" onSave={(v) => editFact(f.id, (y) => { y.value = v.trim(); })} />
            </Field>
            <label className="ms-check">
              <input type="checkbox" checked={!!f.change} onChange={(e) => { const on = e.target.checked; editFact(f.id, (y) => { if (on) y.change = true; else delete y.change; }); }} />
              The story changes it in this chapter
            </label>
          </Item>
        ))}
      </Section>
      <datalist id="ms-fact-labels">{[...new Set((project.facts || []).map((f) => f.label).filter(Boolean))].map((l) => <option key={l} value={l} />)}</datalist>

      <Section
        title="Reveals" count={reveals.length} disabled={project.characters.length < 2}
        onAdd={() => add((p, id) => { p.reveals.push({ id, chapter: ch, from: other(lead), to: lead, text: "" }); })}
        empty={project.characters.length < 2 ? <>Needs two <Link href={`${base}characters/`}>characters</Link> first.</> : "An identity twist: the stranger was the Count. From here on, the map shows one as the other."}
      >
        {reveals.map((r) => (
          <Item
            key={r.id} id={r.id} open={open === r.id} onToggle={() => toggle(r.id)} onRemove={() => remove("reveals", r.id)}
            summary={<>
              <span className="ms-item-line"><span>{who(r.from)}</span><span className="faint">was</span><span>{who(r.to)}</span></span>
              {r.text && <span className="ms-item-meta">{r.text}</span>}
            </>}
          >
            <div className="ms-two">
              <Field label="Who they seemed"><CharacterSelect project={project} value={r.from} onChange={(v) => edit("reveals", r.id, (y) => { y.from = v; })} label="Who they seemed to be" /></Field>
              <Field label="Who they are"><CharacterSelect project={project} value={r.to} onChange={(v) => edit("reveals", r.id, (y) => { y.to = v; })} label="Who they really are" /></Field>
            </div>
            <Field label="How readers learn it">
              <SaveText multiline rows={2} value={r.text} onSave={(v) => edit("reveals", r.id, (y) => { y.text = v; })} placeholder="The man on the tor was Holmes all along" />
            </Field>
          </Item>
        ))}
      </Section>
    </aside>
  );
}

function Section({ title, count, onAdd, disabled, empty, children }: {
  title: string; count: number; onAdd: () => void; disabled?: boolean; empty: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className="ms-section">
      <header className="ms-section-head">
        <h3>{title}{count > 0 && <span className="ms-count">{count}</span>}</h3>
        <button className="btn small ghost" onClick={onAdd} disabled={disabled} aria-label={`Add to ${title.toLowerCase()}`}>Add</button>
      </header>
      {count === 0 ? <p className="ms-empty">{empty}</p> : <ul className="ms-items">{children}</ul>}
    </section>
  );
}

function Item({ id, open, onToggle, summary, children, onRemove, onUp, onDown, className = "" }: {
  id: Id; open: boolean; onToggle: () => void; summary: React.ReactNode; children: React.ReactNode;
  onRemove: () => void; onUp?: () => void; onDown?: () => void; className?: string;
}) {
  const ordered = onUp !== undefined || onDown !== undefined;
  return (
    <li className={`ms-item ${className}${open ? " open" : ""}`} data-item={id}>
      <div className="ms-item-row">
        <button type="button" className="ms-item-sum" aria-expanded={open} onClick={onToggle}>{summary}</button>
        {ordered && (
          <span className="ms-item-order">
            <button type="button" className="icon-btn" onClick={onUp} disabled={!onUp} aria-label="Move up" title="Earlier">↑</button>
            <button type="button" className="icon-btn" onClick={onDown} disabled={!onDown} aria-label="Move down" title="Later">↓</button>
          </span>
        )}
      </div>
      {open && (
        <div className="ms-item-body">
          {children}
          <div className="ms-item-tools">
            <button type="button" className="btn small ghost danger" onClick={onRemove}>Remove</button>
            <button type="button" className="btn small" onClick={onToggle}>Done</button>
          </div>
        </div>
      )}
    </li>
  );
}
