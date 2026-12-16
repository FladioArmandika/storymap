// Rule-based continuity checks: what the bible itself says is inconsistent. Claude's reading of the manuscript
// (src/lib/ai.ts) adds the ones only a reader can catch. Each issue has a stable key, so the writer can dismiss it.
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

export function issuesOf(p: Project, dismissed: string[] = []): Issue[] {
  const out: Issue[] = [];
  const chars = new Map(p.characters.map((c) => [c.id, c]));
  const places = new Map(p.places.map((x) => [x.id, x]));
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const name = (id: Id) => chars.get(id)?.name || id;
  const label = (chapter: Id) => { const i = idx.get(chapter); return i == null ? "?" : p.chapters[i].label || String(i + 1); };
  const first = firstAppearances(p);
  const gone = new Set(Object.entries(p.states).filter(([, s]) => s === "gone").map(([k]) => k));

  // someone acts after their death
  const states = [...p.stateChanges].filter((s) => idx.has(s.chapter)).sort((a, b) => idx.get(a.chapter)! - idx.get(b.chapter)!);
  for (const c of p.characters) {
    const mine = states.filter((s) => s.character === c.id);
    for (let k = 0; k < mine.length; k++) {
      if (!gone.has(mine[k].state)) continue;
      const diedAt = idx.get(mine[k].chapter)!;
      const back = mine.slice(k + 1).find((s) => !gone.has(s.state));
      const until = back ? idx.get(back.chapter)! : Infinity;
      const acts = p.events.filter((e) => e.characters.includes(c.id) && (idx.get(e.chapter) ?? -1) > diedAt && (idx.get(e.chapter) ?? -1) < until);
      for (const e of acts.slice(0, 3)) {
        out.push({
          key: `dead-acts:${c.id}:${e.id}`, level: "error", kind: "Acts after death",
          message: `${c.name} is ${mine[k].state} from chapter ${label(mine[k].chapter)}, but takes part in “${e.text}” in chapter ${label(e.chapter)}.`,
          chapter: e.chapter, characters: [c.id],
        });
      }
    }
  }

  // someone in two places at the same moment
  const byKey = new Map<string, Set<Id>>();
  for (const x of p.presence) {
    if (!x.date) continue;
    const k = `${x.character}|${x.chapter}|${x.date}`;
    byKey.set(k, (byKey.get(k) || new Set()).add(x.place));
  }
  for (const [k, set] of byKey) {
    if (set.size < 2) continue;
    const [character, chapter, date] = k.split("|");
    out.push({
      key: `two-places:${k}`, level: "warning", kind: "In two places at once",
      message: `${name(character)} is at ${[...set].map((id) => places.get(id)?.name || id).join(" and ")} on ${date}, in chapter ${label(chapter)}.`,
      chapter, characters: [character], places: [...set],
    });
  }

  // a relationship readers learn of before they meet one of the two
  for (const r of p.relationships) {
    const at = idx.get(r.since);
    if (at == null) continue;
    for (const id of [r.a, r.b]) {
      if (!chars.has(id)) continue;
      const f = first.get(id);
      if (f == null || f > at) {
        out.push({
          key: `rel-early:${r.id}:${id}`, level: "warning", kind: "Relationship before a meeting",
          message: `The ${r.type} between ${name(r.a)} and ${name(r.b)} starts in chapter ${label(r.since)}, but ${name(id)} ${f == null ? "never appears" : `first appears in chapter ${p.chapters[f].label || f + 1}`}. Readers won’t see it until then.`,
          chapter: r.since, characters: [r.a, r.b],
        });
      }
    }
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
  for (const r of p.reveals) {
    const at = idx.get(r.chapter);
    for (const id of [r.from, r.to]) {
      const f = first.get(id);
      if (at != null && (f == null || f > at)) {
        out.push({ key: `reveal-early:${r.id}:${id}`, level: "warning", kind: "Reveal before a meeting", message: `Chapter ${label(r.chapter)} reveals “${r.text}”, but ${name(id)} hasn’t appeared by then.`, chapter: r.chapter, characters: [id] });
      }
    }
  }

  // two entries for one person
  const seen = new Map<string, Id>();
  for (const c of p.characters) {
    for (const n of [c.name, ...c.aliases].map((s) => s.trim().toLowerCase()).filter((s) => s.length > 2)) {
      const other = seen.get(n);
      if (other && other !== c.id) {
        out.push({ key: `dup:${[other, c.id].sort().join(":")}`, level: "warning", kind: "Possible duplicate", message: `${name(other)} and ${c.name} share the name “${n}”. Is it one person? Merge them, or record a reveal.`, characters: [other, c.id] });
        break;
      }
      seen.set(n, c.id);
    }
  }

  // story time running backwards (a flashback is fine: dismiss it)
  for (let i = 1; i < p.chapters.length; i++) {
    const prev = p.chapters[i - 1].dateEnd || p.chapters[i - 1].dateStart, cur = p.chapters[i].dateStart;
    if (prev && cur && ISO.test(prev) && ISO.test(cur) && cur < prev) {
      out.push({ key: `time-back:${p.chapters[i].id}`, level: "info", kind: "Time runs backwards", message: `Chapter ${label(p.chapters[i].id)} starts on ${cur}, before chapter ${label(p.chapters[i - 1].id)} ends (${prev}). A flashback? Dismiss this if so.`, chapter: p.chapters[i].id });
    }
  }

  // published chapters readers would find empty
  for (const c of p.chapters) {
    if (c.published && !c.summary.trim()) out.push({ key: `no-summary:${c.id}`, level: "info", kind: "No summary", message: `Chapter ${label(c.id)} is published without a summary, so its recap line is blank.`, chapter: c.id });
  }

  const skip = new Set(dismissed);
  const order: Record<Level, number> = { error: 0, warning: 1, info: 2 };
  return out.filter((i) => !skip.has(i.key)).sort((a, b) => order[a.level] - order[b.level] || (idx.get(a.chapter!) ?? 0) - (idx.get(b.chapter!) ?? 0));
}
