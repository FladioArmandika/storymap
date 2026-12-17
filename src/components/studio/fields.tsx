"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Character, Id, Project } from "@/lib/types";
import { bookParts } from "@/lib/books";
import { chapterStage } from "@/lib/plan";
import { chapterLabel } from "./ProjectContext";

/** a text input or textarea that keeps its own state while typing and saves after a pause, and on blur */
export function SaveText({
  value, onSave, multiline, className, delay = 450, ...rest
}: {
  value: string;
  onSave: (v: string) => void;
  multiline?: boolean;
  className?: string;
  delay?: number;
  placeholder?: string;
  rows?: number;
  "aria-label"?: string;
  id?: string;
  spellCheck?: boolean;
  style?: React.CSSProperties;
  title?: string;
  list?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onInput?: (e: React.SyntheticEvent<HTMLElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLElement>) => void;
}) {
  const [v, setV] = useState(value);
  const dirty = useRef(false);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onSave);
  latest.current = onSave;
  const current = useRef(v);
  current.current = v;
  const outside = useRef(value);
  outside.current = value;
  // take outside changes (another tab, an AI suggestion accepted) unless the writer is in the field: a save that
  // tidies the text (a trimmed name) mustn't eat the space they just typed
  useEffect(() => { if (!dirty.current && !focused.current) setV(value); }, [value]);
  const flush = (next: string) => {
    clearTimeout(timer.current);
    if (dirty.current) { dirty.current = false; latest.current(next); }
  };
  // leaving the page or the chapter mid-pause still saves
  useEffect(() => () => flush(current.current), []); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: string) => {
    setV(next);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(next), delay);
  };
  const { onFocus, ...pass } = rest;
  const common = {
    value: v, className, ...pass,
    onFocus: (e: React.FocusEvent<HTMLElement>) => { focused.current = true; onFocus?.(e); },
    onBlur: () => {
      focused.current = false;
      if (dirty.current) flush(v);
      else if (v !== outside.current) setV(outside.current);
    },
  };
  return multiline
    ? <textarea {...common} onChange={(e) => change(e.target.value)} className={className ?? "textarea"} />
    : <input {...common} onChange={(e) => change(e.target.value)} className={className ?? "input"} />;
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="faint" style={{ fontSize: 12 }}>{hint}</small>}
    </label>
  );
}

/** pick characters: chips for those chosen, and a search box to add more */
export function CharacterPicker({
  project, value, onChange, placeholder = "Add someone…", label,
}: { project: Project; value: Id[]; onChange: (ids: Id[]) => void; placeholder?: string; label: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const byId = useMemo(() => new Map(project.characters.map((c) => [c.id, c])), [project.characters]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return project.characters
      .filter((c) => !value.includes(c.id))
      .filter((c) => !s || c.name.toLowerCase().includes(s) || c.aliases.some((a) => a.toLowerCase().includes(s)))
      .slice(0, 8);
  }, [q, value, project.characters]);
  return (
    <div className="picker">
      <div className="chips">
        {value.map((id) => {
          const c = byId.get(id);
          return (
            <span className="chip" key={id}>
              <span className="dot" style={{ "--c": c?.color } as React.CSSProperties} />
              {c?.name || "(deleted)"}
              <button type="button" aria-label={`Remove ${c?.name || id}`} onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
            </span>
          );
        })}
      </div>
      <div style={{ position: "relative", marginTop: value.length ? 8 : 0 }}>
        <input
          className="input" value={q} placeholder={placeholder} aria-label={label} role="combobox" aria-expanded={open && matches.length > 0} aria-controls={listId}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); onChange([...value, matches[0].id]); setQ(""); } }}
        />
        {open && matches.length > 0 && (
          <ul className="menu" id={listId} role="listbox">
            {matches.map((c) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange([...value, c.id]); setQ(""); }}>
                  <span className="dot" style={{ "--c": c.color } as React.CSSProperties} />{c.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ChapterSelect({ project, value, onChange, label, allowNone }: { project: Project; value?: Id; onChange: (id: Id | undefined) => void; label: string; allowNone?: string }) {
  return (
    <select className="select" aria-label={label} value={value || ""} onChange={(e) => onChange(e.target.value || undefined)}>
      {allowNone !== undefined && <option value="">{allowNone}</option>}
      {bookParts(project).map(({ book, number, chapters }) => {
        const options = chapters.map(({ c }) => (
          <option key={c.id} value={c.id}>Chapter {chapterLabel(project, c.id)}{c.title ? `: ${c.title}` : ""}{chapterStage(c) === "planned" ? " (planned)" : ""}</option>
        ));
        return book ? <optgroup key={book.id} label={`Book ${number}: ${book.title}`}>{options}</optgroup> : options;
      })}
    </select>
  );
}

export function PlaceSelect({ project, value, onChange, label }: { project: Project; value?: Id; onChange: (id: Id | undefined) => void; label: string }) {
  return (
    <select className="select" aria-label={label} value={value || ""} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">No place</option>
      {[...project.places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

export function CharacterSelect({ project, value, onChange, label }: { project: Project; value?: Id; onChange: (id: Id) => void; label: string }) {
  return (
    <select className="select" aria-label={label} value={value || ""} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>Choose…</option>
      {sortCharacters(project.characters).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

const ROLE_ORDER = { protagonist: 0, antagonist: 1, main: 2, supporting: 3, minor: 4 };
export function sortCharacters(cs: Character[]): Character[] {
  return [...cs].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
}

/** confirm before a destructive step, in a sentence that says what will go */
export function confirmDelete(what: string): boolean {
  return window.confirm(`Delete ${what}? This can be undone from Settings → Version history.`);
}
