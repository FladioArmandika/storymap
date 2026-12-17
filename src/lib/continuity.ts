// Rule-based continuity checks: what the bible itself says is inconsistent. Claude's reading of the manuscript
// (src/lib/ai.ts) adds the ones only a reader can catch. Each issue has a stable key, so the writer can dismiss it.
import { chapterLabelAt } from "./books";
import { appearances } from "./appearances";
import { clashes } from "./facts";
import type { Id, Project } from "./types";

export type Level = "error" | "warning" | "info";

export interface Issue {
  key: string;
  level: Level;
  kind: string;
  message: string;
  chapter?: Id;
  characters?: Id[];
  places?: Id[];
  threads?: Id[];
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

export function firstAppearances(p: Project): Map<Id, number> {
  const first = new Map<Id, number>();
  const at = (id: Id, i: number) => { if (!first.has(id) || first.get(id)! > i) first.set(id, i); };
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  for (const e of p.events) { const i = idx.get(e.chapter); if (i != null) e.characters.forEach((c) => at(c, i)); }
  for (const x of p.presence) { const i = idx.get(x.chapter); if (i != null) at(x.character, i); }
  p.chapters.forEach((c, i) => c.pov.forEach((id) => at(id, i)));
  return first;
}

/** the chapter where readers first hear of each character: on the page, or named in a relationship or a change of state */
export function firstMentions(p: Project): Map<Id, number> {
  const first = firstAppearances(p);
  const at = (id: Id, i: number | undefined) => { if (i != null && (!first.has(id) || first.get(id)! > i)) first.set(id, i); };
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  for (const r of p.relationships) { at(r.a, idx.get(r.since)); at(r.b, idx.get(r.since)); }
  for (const s of p.stateChanges) at(s.character, idx.get(s.chapter));
  return first;
}

export function issuesOf(p: Project, dismissed: string[] = []): Issue[] {
  const out: Issue[] = [];
  const chars = new Map(p.characters.map((c) => [c.id, c]));
  const places = new Map(p.places.map((x) => [x.id, x]));
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const name = (id: Id) => chars.get(id)?.name || id;
  const label = (chapter: Id) => { const i = idx.get(chapter); return i == null ? "?" : chapterLabelAt(p, i); };
  const gone = new Set(Object.entries(p.states).filter(([, s]) => s === "gone").map(([k]) => k));

  // someone still moving about the map, or telling the story, after they are gone from it
  const states = [...p.stateChanges].filter((s) => idx.has(s.chapter)).sort((a, b) => idx.get(a.chapter)! - idx.get(b.chapter)!);
  for (const c of p.characters) {
    const mine = states.filter((s) => s.character === c.id);
    for (let k = 0; k < mine.length; k++) {
      if (!gone.has(mine[k].state)) continue;
      const goneAt = idx.get(mine[k].chapter)!;
      const back = mine.slice(k + 1).find((s) => !gone.has(s.state));
      const until = back ? idx.get(back.chapter)! : Infinity;
      const after = (chapter: Id) => { const i = idx.get(chapter) ?? -1; return i > goneAt && i < until; };
      const moves = p.presence.filter((x) => x.character === c.id && after(x.chapter));
      const tells = p.chapters.filter((ch) => ch.pov.includes(c.id) && after(ch.id));
      const first = [...moves.map((x) => x.chapter), ...tells.map((ch) => ch.id)].sort((a, b) => idx.get(a)! - idx.get(b)!)[0];
      if (!first) continue;
      out.push({
        key: `gone-moves:${c.id}:${mine[k].chapter}`, level: "error", kind: "Moves after death",
        message: `${c.name} is ${mine[k].state} from chapter ${label(mine[k].chapter)}, yet ${moves.length ? `is placed on the map` : `narrates`} in chapter ${label(first)}${moves.length + tells.length > 1 ? ` and ${moves.length + tells.length - 1} more` : ""}. The map hides them once ${mine[k].state}: record a new state if they come back.`,
        chapter: first, characters: [c.id],
      });
    }
  }

  // the same day told twice, chapters apart, with the character somewhere else entirely: chapter 4 has her in Whitby
  // on 10 August, chapter 9 in London. A day's journey told in one chapter, or carried into the next, is just travel.
  const days = new Map<string, Map<Id, Set<Id>>>(); // character|date -> chapter -> places
  for (const x of p.presence) {
    if (!x.date || !idx.has(x.chapter)) continue;
    const k = `${x.character}|${x.date}`;
    const m = days.get(k) || new Map<Id, Set<Id>>();
    m.set(x.chapter, (m.get(x.chapter) || new Set()).add(x.place));
    days.set(k, m);
  }
  for (const [k, m] of days) {
    const chs = [...m.keys()].sort((a, b) => idx.get(a)! - idx.get(b)!);
    let hit: [Id, Id] | undefined;
    for (let i = 0; i < chs.length && !hit; i++) {
      for (let j = i + 1; j < chs.length && !hit; j++) {
        if (idx.get(chs[j])! - idx.get(chs[i])! < 2) continue;
        const A = m.get(chs[i])!, B = m.get(chs[j])!;
        // "British consulate, Suez" is in Suez: a place named inside another counts as the same place
        const nm = (pl: Id) => (places.get(pl)?.name || pl).toLowerCase();
        const near = (x: Id, y: Id) => x === y || nm(x).includes(nm(y)) || nm(y).includes(nm(x));
        if (![...A].some((x) => [...B].some((y) => near(x, y)))) hit = [chs[i], chs[j]];
      }
    }
    if (!hit) continue;
    const [character, date] = k.split("|");
    const at = (ch: Id) => [...m.get(ch)!].map((pl) => places.get(pl)?.name || pl).join(", ");
    out.push({
      key: `two-places:${k}`, level: "info", kind: "Same day, somewhere else",
      message: `On ${date}, ${name(character)} is at ${at(hit[0])} in chapter ${label(hit[0])}, and at ${at(hit[1])} in chapter ${label(hit[1])}. A day’s journey, or a slip?`,
      chapter: hit[1], characters: [character],
    });
  }

  // a relationship that ends before it begins
  for (const r of p.relationships) {
    const from = idx.get(r.since), to = r.until ? idx.get(r.until) : undefined;
    if (from != null && to != null && to < from) {
      out.push({ key: `rel-backwards:${r.id}`, level: "error", kind: "Ends before it begins", message: `The ${r.type} between ${name(r.a)} and ${name(r.b)} ends in chapter ${label(r.until!)}, before it starts in chapter ${label(r.since)}.`, chapter: r.since, characters: [r.a, r.b] });
    }
    if (!chars.has(r.a) || !chars.has(r.b)) out.push({ key: `dangling-rel:${r.id}`, level: "error", kind: "Missing character", message: `A ${r.type} relationship points to someone who has been deleted.`, chapter: r.since });
  }

  // references to things that are gone
  for (const e of p.events) {
    const missing = e.characters.filter((id) => !chars.has(id));
    if (missing.length) out.push({ key: `dangling-ev:${e.id}`, level: "error", kind: "Missing character", message: `“${e.text}” mentions someone who has been deleted.`, chapter: e.chapter });
    if (e.place && !places.has(e.place)) out.push({ key: `dangling-evp:${e.id}`, level: "error", kind: "Missing place", message: `“${e.text}” happens at a place that has been deleted.`, chapter: e.chapter });
    if (!idx.has(e.chapter)) out.push({ key: `orphan-ev:${e.id}`, level: "error", kind: "Event in a deleted chapter", message: `“${e.text}” belongs to a chapter that no longer exists.` });
  }

  // places the map can't draw
  const usedPlaces = new Set([...p.presence.map((x) => x.place), ...p.events.map((e) => e.place).filter(Boolean)]);
  for (const id of usedPlaces) {
    const pl = places.get(id!);
    if (!pl) continue;
    const onMap = p.mapMode === "image" ? pl.x != null && pl.y != null : pl.lat != null && pl.lon != null;
    if (!onMap) out.push({ key: `unplaced:${pl.id}`, level: "warning", kind: "Not on the map", message: `${pl.name} is where things happen, but it has no position on the map yet, so readers won’t see it.`, places: [pl.id] });
  }

  // a reveal of someone readers haven't met
  const named = firstMentions(p);
  for (const r of p.reveals) {
    const at = idx.get(r.chapter);
    for (const id of [r.from, r.to]) {
      const f = named.get(id);
      if (at != null && (f == null || f > at)) {
        out.push({ key: `reveal-early:${r.id}:${id}`, level: "warning", kind: "Reveal before a meeting", message: `Chapter ${label(r.chapter)} reveals “${r.text}”, but ${name(id)} hasn’t been mentioned by then, so readers can’t follow it.`, chapter: r.chapter, characters: [id] });
      }
    }
  }

  // two entries for one person: one's name is the other's name or alias, and no reveal joins them yet
  const joined = new Set(p.reveals.map((r) => [r.from, r.to].sort().join("|")));
  const owner = new Map<string, Id[]>();
  for (const c of p.characters) {
    for (const n of new Set([c.name, ...c.aliases].map((s) => s.trim().toLowerCase()).filter((s) => s.length > 2))) owner.set(n, [...(owner.get(n) || []), c.id]);
  }
  const flagged = new Set<string>();
  for (const c of p.characters) {
    const n = c.name.trim().toLowerCase();
    for (const other of owner.get(n) || []) {
      const pair = [c.id, other].sort().join("|");
      if (other === c.id || joined.has(pair) || flagged.has(pair)) continue;
      flagged.add(pair);
      out.push({ key: `dup:${pair.replace("|", ":")}`, level: "warning", kind: "Possible duplicate", message: `${name(other)} is also called “${c.name}”, which is another character’s name. One person? Merge them, or record a reveal.`, characters: [other, c.id] });
    }
  }

  // story time running backwards (a flashback is fine: dismiss it)
  for (let i = 1; i < p.chapters.length; i++) {
    const prev = p.chapters[i - 1].dateEnd || p.chapters[i - 1].dateStart, cur = p.chapters[i].dateStart;
    if (prev && cur && ISO.test(prev) && ISO.test(cur) && cur < prev) {
      out.push({ key: `time-back:${p.chapters[i].id}`, level: "info", kind: "Time runs backwards", message: `Chapter ${label(p.chapters[i].id)} starts on ${cur}, before chapter ${label(p.chapters[i - 1].id)} ends (${prev}). A flashback? Dismiss this if so.`, chapter: p.chapters[i].id });
    }
  }

  // plot threads: paid off before they open, beats outside their span, and threads left hanging
  const written = p.chapters.map((c, i) => (c.text.trim() ? i : -1)).filter((i) => i >= 0);
  const lastWritten = written.at(-1) ?? -1;
  // a thread untouched for this many written chapters has gone quiet: a quarter of the book, and never fewer than 5
  const quiet = Math.max(5, Math.ceil(written.length / 4));
  for (const t of p.threads || []) {
    const open = idx.get(t.opened);
    if (open == null) {
      out.push({ key: `thread-orphan:${t.id}`, level: "error", kind: "Thread in a deleted chapter", message: `“${t.title}” opens in a chapter that no longer exists. Choose where it opens.`, threads: [t.id] });
      continue;
    }
    const end = t.resolved ? idx.get(t.resolved) : undefined;
    if (end != null && end < open) {
      out.push({ key: `thread-backwards:${t.id}`, level: "error", kind: "Paid off before it opens", message: `“${t.title}” is paid off in chapter ${label(t.resolved!)}, before it opens in chapter ${label(t.opened)}.`, chapter: t.resolved, threads: [t.id] });
      continue;
    }
    const stray = t.beats.find((b) => { const i = idx.get(b.chapter); return i == null || i < open || (end != null && i > end); });
    if (stray) {
      const i = idx.get(stray.chapter);
      out.push({
        key: `thread-stray:${t.id}:${stray.id}`, level: "warning", kind: "Thread out of order",
        message: i == null ? `A step in “${t.title}” belongs to a chapter that no longer exists.`
          : `“${t.title}” moves on in chapter ${label(stray.chapter)}, ${i < open ? `before it opens in chapter ${label(t.opened)}` : `after it was paid off in chapter ${label(t.resolved!)}`}.`,
        chapter: i == null ? undefined : stray.chapter, threads: [t.id],
      });
    }
    if (t.resolved || t.leaveOpen) continue;
    const touched = [t.opened, ...t.beats.map((b) => b.chapter)].reduce((m, ch) => (idx.get(ch) ?? -1) > (idx.get(m) ?? -1) ? ch : m, t.opened);
    const since = written.filter((i) => i > idx.get(touched)!).length;
    if (since >= quiet) {
      out.push({
        key: `thread-quiet:${t.id}:${touched}`, level: "warning", kind: "Thread gone quiet",
        message: `“${t.title}” was last touched in chapter ${label(touched)}, ${since} chapters ago${lastWritten >= 0 ? `, and is still open at chapter ${label(p.chapters[lastWritten].id)}` : ""}. Move it on, pay it off, or mark it as meant to stay open.`,
        chapter: touched, threads: [t.id],
      });
    }
  }

  // a detail that changes when the story doesn't change it: grey eyes in chapter 3, blue in chapter 12
  for (const { earlier, later } of clashes(p)) {
    out.push({
      key: `fact-clash:${later.id}`, level: "warning", kind: "Detail changes",
      message: `${name(later.character)}’s ${later.label.trim().toLowerCase()} is “${earlier.value.trim()}” in chapter ${label(earlier.chapter)}, and “${later.value.trim()}” in chapter ${label(later.chapter)}. If the story changes it, mark the change on ${name(later.character)}; if not, one of them is a slip.`,
      chapter: later.chapter, characters: [later.character],
    });
  }
  for (const f of p.facts || []) {
    if (!chars.has(f.character)) out.push({ key: `fact-dangling:${f.id}`, level: "error", kind: "Missing character", message: `The detail “${f.label}: ${f.value}” belongs to someone who has been deleted.`, chapter: idx.has(f.chapter) ? f.chapter : undefined });
    else if (!idx.has(f.chapter)) out.push({ key: `fact-orphan:${f.id}`, level: "warning", kind: "Detail in a deleted chapter", message: `${name(f.character)}’s “${f.label}: ${f.value}” was stated in a chapter that no longer exists. Choose the chapter that states it now.`, characters: [f.character] });
  }

  // someone at the heart of the book off the page for a long stretch: as long as a thread going quiet
  // a long absence before someone comes back, for anyone in the main cast; still absent at the end only for the
  // protagonist and antagonist, since in a finished book the rest of the cast may simply have left the story
  const role = new Map(p.characters.map((c) => [c.id, c.role]));
  for (const r of appearances(p)) {
    const who = role.get(r.id);
    if (!r.gap || r.gap.length < quiet || !(who === "protagonist" || who === "antagonist" || (who === "main" && r.gap.to != null))) continue;
    const g = r.gap;
    const back = g.to == null ? null : p.chapters[g.to].id;
    out.push({
      key: `off-page:${r.id}:${p.chapters[g.from].id}`, level: "info", kind: "Off the page",
      message: back
        ? `${name(r.id)} is off the page for ${g.length} chapters, between chapter ${label(p.chapters[g.from].id)} and chapter ${label(back)}. Fine if the book means it; readers may forget them.`
        : `${name(r.id)} hasn’t been on the page since chapter ${label(p.chapters[g.from].id)}, ${g.length} chapters ago.`,
      chapter: back ?? p.chapters[g.from].id, characters: [r.id],
    });
  }

  // published chapters readers would find empty
  for (const c of p.chapters) {
    if (c.published && !c.summary.trim()) out.push({ key: `no-summary:${c.id}`, level: "info", kind: "No summary", message: `Chapter ${label(c.id)} is published without a summary, so its recap line is blank.`, chapter: c.id });
  }

  const skip = new Set(dismissed);
  const order: Record<Level, number> = { error: 0, warning: 1, info: 2 };
  return out.filter((i) => !skip.has(i.key)).sort((a, b) => order[a.level] - order[b.level] || (idx.get(a.chapter!) ?? 0) - (idx.get(b.chapter!) ?? 0));
}
