"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { chapterIndex, chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { Field, SaveText, confirmDelete } from "@/components/studio/fields";
import { PlaceMap, isPlaced, type MapPick } from "@/components/studio/maps/PlaceMap";
import { colorOf } from "@/components/studio/maps/relationships";
import { formatLatLon } from "@/components/studio/maps/world";
import { snapshot } from "@/lib/db";
import { slugId } from "@/lib/ids";
import { PLACE_KINDS, type Id, type Place, type PlaceKind, type Project } from "@/lib/types";
import "./places.css";

type View = "list" | "map";

interface Usage { chapters: Set<Id>; people: Set<Id>; presence: number; events: number }

function usageOf(p: Project): Map<Id, Usage> {
  const out = new Map<Id, Usage>();
  const get = (id: Id) => { let u = out.get(id); if (!u) out.set(id, (u = { chapters: new Set(), people: new Set(), presence: 0, events: 0 })); return u; };
  for (const x of p.presence) { const u = get(x.place); u.chapters.add(x.chapter); u.people.add(x.character); u.presence++; }
  for (const e of p.events) if (e.place) { const u = get(e.place); u.chapters.add(e.chapter); u.events++; }
  return out;
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export default function PlacesPage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const view: View = params.get("view") === "map" ? "map" : "list";
  const base = `/studio/${project.id}/places/`;
  const usage = useMemo(() => usageOf(project), [project]);
  const sorted = useMemo(() => [...project.places].sort((a, b) => a.name.localeCompare(b.name)), [project.places]);
  const kinds = useMemo(() => [...PLACE_KINDS, ...new Set(project.places.map((p) => p.kind).filter((k) => !PLACE_KINDS.includes(k)).sort())], [project.places]);
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = sorted.filter((p) => !s || p.name.toLowerCase().includes(s) || p.description.toLowerCase().includes(s));
    return kinds.map((k) => ({ kind: k, items: list.filter((p) => p.kind === k) })).filter((g) => g.items.length);
  }, [sorted, kinds, q]);
  const selected = project.places.find((p) => p.id === params.get("pl")) || groups[0]?.items[0] || sorted[0];
  // keep the selected place in view in the list, which scrolls on its own
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = listRef.current, el = ul?.querySelector<HTMLElement>(".list-item.on");
    if (!ul || !el) return;
    const a = ul.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom) ul.scrollTop += b.top - a.top - a.height / 2 + b.height / 2;
  }, [selected?.id, view]);
  const go = (v: View, pl?: Id) => {
    const sp = new URLSearchParams();
    if (v === "map") sp.set("view", "map");
    if (pl) sp.set("pl", pl);
    const qs = sp.toString();
    router.replace(qs ? `${base}?${qs}` : base, { scroll: false });
  };

  const add = async () => {
    const id = slugId("new place", project.places.map((p) => p.id));
    await update((p) => { p.places.push({ id, name: "New place", kind: "other", description: "", notes: "" }); });
    go("list", id);
  };

  return (
    <div className="page pl-page">
      <div className="page-head">
        <div>
          <h1>Places</h1>
          <p>Everywhere the story goes. A place’s <em>description</em> is shown to readers on the published map; <em>notes</em> stay private.</p>
        </div>
        <div className="page-actions"><button className="btn primary" onClick={add}>New place</button></div>
      </div>

      {project.places.length === 0 ? (
        <p className="empty card">No places yet. Add one, or let Claude find them in a chapter from the Manuscript.</p>
      ) : (
        <>
          <Tabs view={view} onChange={(v) => go(v, selected?.id)} />
          {view === "map" ? (
            <div role="tabpanel" id="pl-panel-map" aria-labelledby="pl-tab-map">
              <Overview selected={params.get("pl") ? selected : undefined} usage={usage} onSelect={(id) => go("map", id)} onEdit={(id) => go("list", id)} />
            </div>
          ) : (
            <div role="tabpanel" id="pl-panel-list" aria-labelledby="pl-tab-list" className="split">
              <div className="list">
                <div className="list-search"><input className="input" placeholder="Search places" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search places" /></div>
                <ul className="list-items" ref={listRef}>
                  {groups.length === 0 && <li className="faint" style={{ padding: "14px 10px", fontStyle: "italic" }}>No place matches.</li>}
                  {groups.map((g) => (
                    <li key={g.kind}>
                      <div className="list-group">{g.kind}</div>
                      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                        {g.items.map((p) => {
                          const placed = isPlaced(p, project.mapMode);
                          const n = usage.get(p.id)?.chapters.size ?? 0;
                          return (
                            <li key={p.id}>
                              <button className={`list-item${p.id === selected?.id ? " on" : ""}`} onClick={() => go("list", p.id)} aria-current={p.id === selected?.id ? "true" : undefined}>
                                <span className={`pl-pin${placed ? "" : " off"}`} aria-hidden="true" />
                                <span className="main">{p.name}
                                  <span className={`sub${placed ? "" : " pl-unplaced"}`}>{placed ? (n ? `In ${plural(n, "chapter")}` : "In no chapter yet") : "Not on the map"}</span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
              {selected && <PlaceDetail pl={selected} usage={usage.get(selected.id)} kinds={kinds} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Tabs({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const tabs: { v: View; label: string }[] = [{ v: "list", label: "Places" }, { v: "map", label: "Map" }];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="tabs pl-tabs" role="tablist" aria-label="Places view">
      {tabs.map((t, i) => (
        <button
          key={t.v} ref={(el) => { refs.current[i] = el; }} role="tab" id={`pl-tab-${t.v}`} aria-controls={`pl-panel-${t.v}`}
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

// ---------- one place ----------

function PlaceDetail({ pl, usage, kinds }: { pl: Place; usage?: Usage; kinds: PlaceKind[] }) {
  const { project, update } = useStudio();
  const router = useRouter();
  const set = (fn: (x: Place) => void) => update((p) => { const x = p.places.find((k) => k.id === pl.id); if (x) fn(x); });
  const firstCh = useMemo(() => {
    const idx = [...(usage?.chapters ?? [])].map((c) => chapterIndex(project, c)).filter((i) => i >= 0);
    return idx.length ? project.chapters[Math.min(...idx)] : undefined;
  }, [usage, project]);

  const remove = async () => {
    const pres = usage?.presence ?? 0, evs = usage?.events ?? 0;
    const also = [pres && `the ${plural(pres, "whereabouts entry", "whereabouts entries")} there`, evs && `its place in ${plural(evs, "event")}`].filter(Boolean).join(" and ");
    if (!confirmDelete(`${pl.name}${also ? `, with ${also}` : ""}`)) return;
    await snapshot(project.id, `Before deleting ${pl.name}`);
    await update((p) => {
      p.places = p.places.filter((x) => x.id !== pl.id);
      p.presence = p.presence.filter((x) => x.place !== pl.id);
      p.events.forEach((e) => { if (e.place === pl.id) delete e.place; });
    });
    router.replace(`/studio/${project.id}/places/`, { scroll: false });
  };

  return (
    <article className="detail">
      <div key={pl.id}>
        <div className="row" style={{ alignItems: "center" }}>
          <SaveText className="input bare detail-title grow" value={pl.name} onSave={(v) => set((x) => { x.name = v.trim() || x.name; })} aria-label="Name" />
          <button className="btn small ghost danger" onClick={remove}>Delete</button>
        </div>
        <p className="faint" style={{ margin: "2px 0 20px", fontSize: 14 }}>
          {firstCh ? <>First in <Link href={`/studio/${project.id}/manuscript/?ch=${firstCh.id}`}>chapter {chapterLabel(project, firstCh.id)}</Link> · in {usage!.chapters.size} of {project.chapters.length} chapters{usage!.people.size > 0 && <> · {plural(usage!.people.size, "person has", "people have")} been here</>}</> : "Not in any chapter yet"}
        </p>
      </div>

      <PositionEditor pl={pl} set={set} />

      <div key={`${pl.id}-about`} className="detail-block pl-about">
        <div className="detail-grid">
          <Field label="Kind">
            <select className="select" value={pl.kind} onChange={(e) => { const v = e.target.value as PlaceKind; set((x) => { x.kind = v; }); }}>
              {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" hint="Readers see this on the published map, from the first chapter the place appears in.">
          <SaveText multiline rows={3} value={pl.description} onSave={(v) => set((x) => { x.description = v; })} />
        </Field>
        <div className="private">
          <Field label="Notes">
            <SaveText multiline rows={4} value={pl.notes} onSave={(v) => set((x) => { x.notes = v; })} placeholder="What it looks like, who owns it, what’s hidden there. Never published." />
          </Field>
        </div>
      </div>
      <PlaceUsage pl={pl} />
    </article>
  );
}

function PositionEditor({ pl, set }: { pl: Place; set: (fn: (x: Place) => void) => void }) {
  const { project } = useStudio();
  const [centreKey, setCentreKey] = useState(0);
  const mode = project.mapMode;
  const placed = isPlaced(pl, mode);
  const noImage = mode === "image" && !project.mapImage;
  const pick = (pos: MapPick) => set((x) => { Object.assign(x, pos); });
  const clear = () => set((x) => { if (mode === "image") { delete x.x; delete x.y; } else { delete x.lat; delete x.lon; } });

  return (
    <section className="pl-pos" aria-labelledby="pl-pos-h">
      <div className="pl-pos-head">
        <h2 className="section-label" id="pl-pos-h">On the map</h2>
        <span className={`pl-pos-now${placed ? "" : " off"}`}>
          {placed ? (mode === "image" ? `${(pl.x! * 100).toFixed(1)}% across · ${(pl.y! * 100).toFixed(1)}% down` : formatLatLon(pl.lat!, pl.lon!))
            : noImage ? "No map picture yet" : "Not placed yet: click the map where it is"}
        </span>
      </div>
      {noImage ? (
        <p className="notice pl-noimage">
          This story uses its own map, but there’s no picture yet. <Link href={`/studio/${project.id}/settings/`}>Add your map in Settings</Link>, then pin places on it here. Or switch the story to the real-world map there.
        </p>
      ) : (
        <PlaceMap
          mode={mode} image={project.mapImage} places={project.places} selected={pl.id} onPick={pick} centreKey={centreKey}
          label={`Map of the story’s places. Click to set where ${pl.name} is.`} className="pl-editmap"
        />
      )}
      <div className="pl-coords">
        {mode === "image" ? (
          <>
            <NumField label="Across" suffix="%" value={pl.x} scale={100} digits={1} min={0} max={100} onSave={(v) => set((x) => { x.x = v; if (x.y == null) x.y = 0.5; })} />
            <NumField label="Down" suffix="%" value={pl.y} scale={100} digits={1} min={0} max={100} onSave={(v) => set((x) => { x.y = v; if (x.x == null) x.x = 0.5; })} />
          </>
        ) : (
          // clicking the map is the way in; exact numbers are for someone copying them from an atlas
          <details className="pl-exact">
            <summary>Type exact coordinates</summary>
            <div className="pl-coords">
              <NumField label="Latitude" suffix="°" value={pl.lat} digits={4} min={-90} max={90} hint="Minus for south" onSave={(v) => set((x) => { x.lat = v; if (x.lon == null) x.lon = 0; })} />
              <NumField label="Longitude" suffix="°" value={pl.lon} digits={4} min={-180} max={180} hint="Minus for west" onSave={(v) => set((x) => { x.lon = v; if (x.lat == null) x.lat = 0; })} />
            </div>
          </details>
        )}
        <div className="pl-coord-actions">
          <button type="button" className="btn small" disabled={!placed || noImage} onClick={() => setCentreKey((k) => k + 1)}>Centre on it</button>
          {placed && <button type="button" className="btn small ghost danger" onClick={clear}>Take off the map</button>}
        </div>
      </div>
    </section>
  );
}

/** a number typed in by hand: saved on Enter or when the field is left, if it's in range */
function NumField({ label, value, onSave, min, max, scale = 1, digits, suffix, hint }: {
  label: string; value?: number; onSave: (v: number) => void; min: number; max: number; scale?: number; digits: number; suffix?: string; hint?: string;
}) {
  const shown = value == null ? "" : String(Math.round(value * scale * 10 ** digits) / 10 ** digits);
  const [v, setV] = useState(shown);
  const [bad, setBad] = useState(false);
  const editing = useRef(false);
  const id = useId();
  useEffect(() => { if (!editing.current) { setV(shown); setBad(false); } }, [shown]);
  const commit = () => {
    editing.current = false;
    const t = v.trim().replace("−", "-").replace(",", ".");
    if (t === "") { setV(shown); setBad(false); return; }
    const n = Number(t);
    if (!Number.isFinite(n) || n < min || n > max) { setBad(true); return; }
    setBad(false);
    if (t !== shown) onSave(n / scale);
  };
  return (
    <div className="field pl-num">
      <label htmlFor={id}>{label}</label>
      <div className="pl-num-box">
        <input
          id={id} className="input" inputMode="decimal" autoComplete="off" value={v} aria-invalid={bad || undefined} aria-describedby={`${id}-h`}
          placeholder="–"
          onFocus={() => { editing.current = true; }}
          onChange={(e) => { editing.current = true; setV(e.target.value); setBad(false); }}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape") { editing.current = false; setV(shown); setBad(false); } }}
        />
        {suffix && <span className="pl-num-suffix" aria-hidden="true">{suffix}</span>}
      </div>
      <small id={`${id}-h`} className={bad ? "pl-num-bad" : "faint"}>{bad ? `Between ${min} and ${max}.` : hint || `${min} to ${max}`}</small>
    </div>
  );
}

function PlaceUsage({ pl }: { pl: Place }) {
  const { project } = useStudio();
  const chars = useMemo(() => new Map(project.characters.map((c) => [c.id, c])), [project.characters]);
  const order = (ch: Id) => chapterIndex(project, ch);
  const visits = useMemo(() => {
    const by = new Map<Id, { id: Id; character: Id; date?: string }[]>();
    for (const x of project.presence) {
      if (x.place !== pl.id) continue;
      const list = by.get(x.chapter) ?? [];
      if (!list.some((y) => y.character === x.character)) list.push({ id: x.id, character: x.character, date: x.date });
      by.set(x.chapter, list);
    }
    return [...by.entries()].sort((a, b) => chapterIndex(project, a[0]) - chapterIndex(project, b[0]));
  }, [project, pl.id]);
  const events = project.events.filter((e) => e.place === pl.id).sort((a, b) => order(a.chapter) - order(b.chapter) || a.order - b.order);
  const ms = `/studio/${project.id}/manuscript/`;
  const chars_ = `/studio/${project.id}/characters/`;

  return (
    <>
      <section className="detail-block">
        <h2 className="section-label">Who’s been here</h2>
        {visits.length === 0 ? <p className="faint">No one yet. Whereabouts are added from a chapter, or by Claude when it reads one.</p> : (
          <ul className="facts">
            {visits.map(([ch, list]) => (
              <li key={ch}>
                <Link className="ch" href={`${ms}?ch=${ch}`} style={{ textDecoration: "none" }}>ch {chapterLabel(project, ch)}</Link>
                <span className="pl-people">
                  {list.map((v) => {
                    const c = chars.get(v.character);
                    return (
                      <span key={v.id} className="pl-person">
                        <span className="dot" style={{ "--c": colorOf(c), width: 8, height: 8 } as React.CSSProperties} />
                        {c ? <Link href={`${chars_}?c=${encodeURIComponent(c.id)}`}>{c.short || c.name}</Link> : <span className="faint">(deleted)</span>}
                        {v.date && <span className="faint"> · {v.date}</span>}
                      </span>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="detail-block">
        <h2 className="section-label">What happens here</h2>
        {events.length === 0 ? <p className="faint">No events here yet.</p> : (
          <ul className="facts">
            {events.map((e) => (
              <li key={e.id}><span className="ch">ch {chapterLabel(project, e.chapter)}</span><span style={e.weight === 3 ? { color: "var(--ink)" } : undefined}>{e.text}</span></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

// ---------- every place on one map ----------

function Overview({ selected, usage, onSelect, onEdit }: { selected?: Place; usage: Map<Id, Usage>; onSelect: (id: Id) => void; onEdit: (id: Id) => void }) {
  const { project } = useStudio();
  const mode = project.mapMode;
  const unplaced = useMemo(() => [...project.places].filter((p) => !isPlaced(p, mode)).sort((a, b) => (usage.get(b.id)?.chapters.size ?? 0) - (usage.get(a.id)?.chapters.size ?? 0) || a.name.localeCompare(b.name)), [project.places, mode, usage]);
  const priority = useMemo(() => new Map([...usage].map(([id, u]) => [id, u.chapters.size])), [usage]);
  const placedCount = project.places.length - unplaced.length;
  const noImage = mode === "image" && !project.mapImage;
  const sel = selected && isPlaced(selected, mode) ? selected : undefined;
  const u = sel ? usage.get(sel.id) : undefined;

  return (
    <div className="pl-overview">
      <div className="pl-overmap-wrap">
        {noImage ? (
          <div className="pl-overmap pl-overmap-empty">
            <p className="notice">This story uses its own map, but there’s no picture yet. <Link href={`/studio/${project.id}/settings/`}>Add your map in Settings</Link> to see your places on it.</p>
          </div>
        ) : (
          <PlaceMap mode={mode} image={project.mapImage} places={project.places} selected={sel?.id} onSelect={onSelect} priority={priority} label="Every place in the story" className="pl-overmap" />
        )}
        {!noImage && <p className="pl-overmap-foot">{placedCount} of {plural(project.places.length, "place")} on the map. Click a place to see it; scroll to zoom, drag to move.</p>}
      </div>

      <aside className="pl-side">
        {sel ? (
          <div className="pl-sel">
            <div className="label">{sel.kind}</div>
            <h2>{sel.name}</h2>
            <p className={sel.description ? "pl-sel-desc" : "pl-sel-desc faint"}>{sel.description || "No description yet."}</p>
            <p className="pl-sel-meta">{u ? `In ${plural(u.chapters.size, "chapter")}${u.people.size ? ` · ${plural(u.people.size, "person", "people")}` : ""}${u.events ? ` · ${plural(u.events, "event")}` : ""}` : "In no chapter yet"}</p>
            <button className="btn small" onClick={() => onEdit(sel.id)}>Edit place</button>
          </div>
        ) : (
          <p className="pl-sel faint" style={{ fontStyle: "italic" }}>Choose a place on the map to see it here.</p>
        )}

        <section className="pl-unplaced-list">
          <h2 className="section-label">{unplaced.length ? `Not on the map (${unplaced.length})` : "Not on the map"}</h2>
          {unplaced.length === 0 ? <p className="faint">Every place is on the map.</p> : (
            <>
              <p className="pl-prompt">Readers won’t see these until they have a position. Open one and click the map where it is.</p>
              <ul>
                {unplaced.map((p) => {
                  const n = usage.get(p.id)?.chapters.size ?? 0;
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => onEdit(p.id)}>
                        <span className="pl-pin off" aria-hidden="true" />
                        <span className="grow">{p.name}<span className="sub">{p.kind}{n ? ` · in ${plural(n, "chapter")}` : ""}</span></span>
                        <span className="pl-place-it">Place it →</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </aside>
    </div>
  );
}
