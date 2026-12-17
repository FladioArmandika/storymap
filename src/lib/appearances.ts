// Who is in which chapter, from what the bible already records: the grid behind "Appearances", and the gaps
// continuity points out when someone important drops off the page for a stretch.
import type { Id, Project } from "./types";

/** 0 absent, 1 only named (a relationship, a change of state, a detail), 2 on the page, 3 telling the chapter */
export type Mark = 0 | 1 | 2 | 3;

export interface Gap {
  /** the last chapter they were on the page before the gap, by index; -1 when the gap opens the book */
  from: number;
  /** the chapter they come back in, by index; null when they haven't come back */
  to: number | null;
  /** chapters with text in between */
  length: number;
}

export interface Row {
  id: Id;
  marks: Mark[];
  /** chapters they're on the page in */
  onPage: number;
  first: number | null;
  last: number | null;
  /** the longest stretch of written chapters without them, after they first appear */
  gap: Gap | null;
}

export const words = (s: string) => (s.match(/\S+/g) || []).length;

export function appearances(p: Project): Row[] {
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const n = p.chapters.length;
  const marks = new Map<Id, Mark[]>(p.characters.map((c) => [c.id, new Array<Mark>(n).fill(0)]));
  const mark = (id: Id, ch: Id | undefined, m: Mark) => {
    const i = ch == null ? undefined : idx.get(ch);
    const row = marks.get(id);
    if (row && i != null && row[i] < m) row[i] = m;
  };
  for (const r of p.relationships) { mark(r.a, r.since, 1); mark(r.b, r.since, 1); }
  for (const s of p.stateChanges) mark(s.character, s.chapter, 1);
  for (const f of p.facts || []) mark(f.character, f.chapter, 1);
  for (const e of p.events) for (const c of e.characters) mark(c, e.chapter, 2);
  for (const x of p.presence) mark(x.character, x.chapter, 2);
  p.chapters.forEach((c) => c.pov.forEach((id) => mark(id, c.id, 3)));

  const written = p.chapters.map((c) => !!c.text.trim());
  const gone = goneFrom(p, idx);
  return p.characters.map((c) => {
    const m = marks.get(c.id)!;
    const on = m.map((x, i) => (x >= 2 ? i : -1)).filter((i) => i >= 0);
    let gap: Gap | null = null;
    const consider = (from: number, to: number | null) => {
      const end = to ?? n;
      let length = 0;
      for (let i = from + 1; i < end; i++) if (written[i]) length++;
      if (length && (!gap || length > gap.length)) gap = { from, to, length };
    };
    for (let k = 1; k < on.length; k++) consider(on[k - 1], on[k]);
    // still missing at the end of the book, unless the story has put them out of it
    if (on.length && !gone.has(c.id)) consider(on.at(-1)!, null);
    return { id: c.id, marks: m, onPage: on.length, first: on[0] ?? null, last: on.at(-1) ?? null, gap };
  });
}

/** the chapter each character leaves the story for good (dead, destroyed): the gone state they never come back from */
function goneFrom(p: Project, idx: Map<Id, number>): Map<Id, number> {
  const goneStates = new Set(Object.entries(p.states).filter(([, s]) => s === "gone").map(([k]) => k));
  const out = new Map<Id, number>();
  const sorted = p.stateChanges.filter((s) => idx.has(s.chapter)).sort((a, b) => idx.get(a.chapter)! - idx.get(b.chapter)!);
  for (const s of sorted) {
    if (goneStates.has(s.state)) out.set(s.character, idx.get(s.chapter)!);
    else out.delete(s.character);
  }
  return out;
}

/** how much of the book each point-of-view character tells, in chapters and words */
export function povShare(p: Project): { id: Id; chapters: number; words: number }[] {
  const by = new Map<Id, { chapters: number; words: number }>();
  for (const c of p.chapters) {
    const w = words(c.text);
    for (const id of c.pov) {
      const x = by.get(id) || { chapters: 0, words: 0 };
      x.chapters++; x.words += w;
      by.set(id, x);
    }
  }
  return [...by].map(([id, x]) => ({ id, ...x })).sort((a, b) => b.words - a.words || b.chapters - a.chapters);
}
