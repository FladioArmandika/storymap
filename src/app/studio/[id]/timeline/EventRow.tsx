"use client";
import Link from "next/link";
import { createContext, memo, useContext, useEffect, useId, useRef } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { CharacterPicker, PlaceSelect, SaveText } from "@/components/studio/fields";
import { formatStoryDate, parseStoryDate } from "@/lib/storytime";
import type { StoryEvent } from "@/lib/types";

/** what rows need to show names and colours, kept stable while only events change, so a save doesn't redraw every row */
export interface Lookups {
  projectId: string;
  chars: Map<string, { name: string; short: string; color?: string }>;
  places: Map<string, string>;
}
export const LookupCtx = createContext<Lookups | null>(null);

export interface RowActions {
  edit: (id: string | null) => void;
  move: (id: string, dir: -1 | 1) => void;
  remove: (id: string) => void;
  filterPlace: (id: string) => void;
}

const WEIGHTS: { w: 1 | 2 | 3; label: string }[] = [
  { w: 1, label: "Minor" },
  { w: 2, label: "Notable" },
  { w: 3, label: "Turning point" },
];

function sameEvent(a: StoryEvent, b: StoryEvent) {
  return a.text === b.text && a.date === b.date && a.place === b.place && a.weight === b.weight && a.quote === b.quote
    && a.order === b.order && a.chapter === b.chapter && a.characters.join() === b.characters.join();
}

interface RowProps {
  e: StoryEvent;
  editing: boolean;
  first: boolean;
  last: boolean;
  showQuote: boolean;
  query: string;
  follow: string;
  actions: RowActions;
}

export const EventRow = memo(function EventRow({ e, editing, first, last, showQuote, query, follow, actions }: RowProps) {
  const look = useContext(LookupCtx)!;
  const place = e.place ? look.places.get(e.place) : undefined;
  return (
    <li className={`tl-ev w${e.weight}${editing ? " editing" : ""}`} id={`tl-ev-${e.id}`}>
      <span className="tl-ev-date">{e.date ? formatStoryDate(e.date) : ""}</span>
      <span className="tl-ev-node" aria-hidden />
      <div className="tl-ev-body">
        <p className="tl-ev-text" onDoubleClick={() => actions.edit(e.id)}>
          {e.weight === 3 && <span className="sr-only">Turning point: </span>}
          {e.text ? <Highlight text={e.text} q={query} /> : <span className="faint">An event with no words yet</span>}
        </p>
        {(place || e.characters.length > 0) && (
          <div className="tl-ev-meta">
            {place && (
              <button type="button" className="tl-ev-place" onClick={() => actions.filterPlace(e.place!)} title={`Show only events at ${place}`}>
                {place}
              </button>
            )}
            {e.characters.map((id) => {
              const c = look.chars.get(id);
              return (
                <Link key={id} className={`tl-ev-chip${follow === id ? " on" : ""}`} href={`/studio/${look.projectId}/characters/?c=${id}`} title={c?.name}>
                  <span className="dot" style={{ "--c": c?.color } as React.CSSProperties} />{c?.short || id}
                </Link>
              );
            })}
          </div>
        )}
        {showQuote && e.quote && !editing && <blockquote className="tl-ev-quote"><Highlight text={e.quote} q={query} /></blockquote>}
      </div>
      <div className="tl-ev-actions">
        <button type="button" className="icon-btn" onClick={() => actions.edit(editing ? null : e.id)} aria-expanded={editing} aria-label={editing ? "Close the editor" : `Edit: ${e.text.slice(0, 60)}`} title="Edit">
          <Pen />
        </button>
        <button type="button" className="icon-btn" id={`tl-ev-${e.id}-up`} disabled={first} onClick={() => actions.move(e.id, -1)} aria-label="Move earlier in the chapter" title="Move up">↑</button>
        <button type="button" className="icon-btn" id={`tl-ev-${e.id}-down`} disabled={last} onClick={() => actions.move(e.id, 1)} aria-label="Move later in the chapter" title="Move down">↓</button>
        <button type="button" className="icon-btn tl-ev-del" onClick={() => actions.remove(e.id)} aria-label="Delete this event" title="Delete">×</button>
      </div>
      {editing && <EventEditor e={e} onClose={() => actions.edit(null)} />}
    </li>
  );
}, (a, b) => sameEvent(a.e, b.e) && a.editing === b.editing && a.first === b.first && a.last === b.last
  && a.showQuote === b.showQuote && a.query === b.query && a.follow === b.follow && a.actions === b.actions);

function EventEditor({ e, onClose }: { e: StoryEvent; onClose: () => void }) {
  const { project, update } = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId();
  const set = (fn: (x: StoryEvent) => void) => update((p) => { const x = p.events.find((k) => k.id === e.id); if (x) fn(x); });
  useEffect(() => { ref.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus(); }, []);
  const parsed = e.date ? parseStoryDate(e.date) : null;
  return (
    <div
      className="tl-ev-editor" ref={ref} role="group" aria-label="Edit event"
      onKeyDown={(k) => { if (k.key === "Escape") { k.stopPropagation(); onClose(); document.getElementById(`tl-ev-${e.id}`)?.querySelector<HTMLButtonElement>(".tl-ev-actions button")?.focus(); } }}
    >
      <label className="field">
        <span>What happens</span>
        <SaveText multiline rows={2} value={e.text} onSave={(v) => set((x) => { x.text = v.trim(); })} placeholder="One line: who does what" />
      </label>
      <div className="tl-ev-editor-grid">
        <label className="field">
          <span>Date</span>
          <SaveText value={e.date || ""} onSave={(v) => set((x) => { if (v.trim()) x.date = v.trim(); else delete x.date; })} placeholder="1893-05-03, 3 May, Year 3…" />
          <small className="tl-ev-hint">
            {!e.date ? "Optional. Any form you like." : parsed ? `Read as ${formatStoryDate(e.date) === e.date ? "a date" : formatStoryDate(e.date)}` : "Kept as written. The strip can’t place it."}
          </small>
        </label>
        <label className="field">
          <span>Place</span>
          <PlaceSelect project={project} value={e.place} onChange={(v) => set((x) => { if (v) x.place = v; else delete x.place; })} label="Place" />
        </label>
      </div>
      <fieldset className="field tl-ev-weight">
        <legend>Weight</legend>
        <div className="tl-seg">
          {WEIGHTS.map(({ w, label }) => (
            <label key={w} className={e.weight === w ? "on" : ""}>
              <input type="radio" name={`${uid}-w`} value={w} checked={e.weight === w} onChange={() => set((x) => { x.weight = w; })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <span>Who’s in it</span>
        <CharacterPicker project={project} value={e.characters} onChange={(ids) => set((x) => { x.characters = ids; })} label="Add a character to this event" />
      </div>
      <label className="field">
        <span>Quote</span>
        <SaveText multiline rows={2} value={e.quote || ""} onSave={(v) => set((x) => { if (v.trim()) x.quote = v.trim(); else delete x.quote; })} placeholder="A line from the manuscript it rests on" className="textarea tl-ev-quote-input" />
      </label>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <span className="faint tl-ev-hint grow">Changes save as you type. Esc closes.</span>
        <button type="button" className="btn small" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

/** the text with the search term marked */
export function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  for (let k = lower.indexOf(q); k >= 0; k = lower.indexOf(q, i)) {
    if (k > i) out.push(text.slice(i, k));
    out.push(<mark key={k}>{text.slice(k, k + q.length)}</mark>);
    i = k + q.length;
  }
  out.push(text.slice(i));
  return <>{out}</>;
}

function Pen() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11.5 2.5l2 2L6 12l-3 1 1-3 7.5-7.5z" />
    </svg>
  );
}
