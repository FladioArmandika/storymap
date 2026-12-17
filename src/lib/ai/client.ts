"use client";
// The studio's side of the AI features: what to send for a chapter, and how Claude's reading becomes
// suggestions the writer reviews. Nothing in the bible changes until the writer accepts a suggestion.
import { bookNumber, bookOf, bookStarts, chapterLabelAt, isSeries } from "../books";
import { getSetting } from "../db";
import { firstAppearances } from "../continuity";
import { knownAs } from "../convert";
import { factsAt, labelKey, valueKey } from "../facts";
import { newId, slugId } from "../ids";
import { PALETTE, REL_TYPES, ROLES, PLACE_KINDS, THREAD_KINDS, type Id, type Project, type Suggestion } from "../types";
import { planBeats } from "../plan";
import type { PlanCheck } from "../types";
import type { AiRequest, Analysis, ContinuityResult, PlanCheckResult, RosterIn } from "./schema";

export class AiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

async function headers(): Promise<HeadersInit> {
  const key = await getSetting<string>("anthropicKey", "");
  return { "Content-Type": "application/json", ...(key ? { "x-anthropic-key": key } : {}) };
}

async function post<T>(req: AiRequest, signal?: AbortSignal): Promise<T> {
  const r = await fetch("/api/ai/", { method: "POST", headers: await headers(), body: JSON.stringify(req), signal });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new AiError(data.error || "http", data.message || `Claude couldn’t be reached (${r.status}).`);
  return data.result as T;
}

/** the bible as it stands before chapter `index`: what Claude may know when it reads that chapter */
export function rosterBefore(p: Project, index: number, withLore = false): RosterIn {
  const before = new Set(p.chapters.slice(0, index).map((c) => c.id));
  const first = firstAppearances(p);
  const known = p.characters.filter((c) => (first.get(c.id) ?? Infinity) < index || !first.has(c.id));
  const lastState = (id: Id) => p.stateChanges.filter((s) => s.character === id && before.has(s.chapter)).at(-1)?.state;
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const lastPlace = (id: Id) => {
    const xs = p.presence.filter((x) => x.character === id && before.has(x.chapter)).sort((a, b) => idx.get(a.chapter)! - idx.get(b.chapter)! || a.order - b.order);
    const at = xs.at(-1)?.place;
    return at ? p.places.find((pl) => pl.id === at)?.name : undefined;
  };
  return {
    // as readers know them by the end of the previous chapter: the name then in use, the aliases learned so far
    characters: known.map((c) => {
      const { name, aliases } = index > 0 ? knownAs(c, index - 1, idx) : { name: c.name, aliases: c.aliases };
      const details = index > 0 ? factsAt(p, c.id, index - 1).map((f) => `${f.label}: ${f.value} (chapter ${idx.get(f.chapter)! + 1})`) : [];
      return { id: c.id, name, aliases, description: c.description, state: lastState(c.id), lastPlace: lastPlace(c.id), ...(details.length ? { details } : {}) };
    }),
    places: p.places.map((pl) => ({ id: pl.id, name: pl.name, kind: pl.kind })),
    // the ties standing at that point: begun, and not yet ended
    relationships: p.relationships.filter((r) => before.has(r.since) && !(r.until && before.has(r.until))).map((r) => ({ a: r.a, b: r.b, type: r.type })),
    threads: openThreadsBefore(p, index, idx),
    summaries: p.chapters.slice(0, index).map((c, i) => ({ number: i + 1, label: c.label || (isSeries(p) ? chapterLabelAt(p, i) : undefined), summary: c.summary })).filter((s) => s.summary),
    ...(withLore && p.lore.length ? { lore: p.lore.map((l) => ({ title: l.title, category: l.category, body: l.body.slice(0, 2000) })) } : {}),
  };
}

/** threads opened before chapter `index` and not yet paid off by then, with the last thing that happened to each */
function openThreadsBefore(p: Project, index: number, idx: Map<Id, number>): NonNullable<RosterIn["threads"]> {
  const at = (ch: Id) => idx.get(ch) ?? Infinity;
  return (p.threads || [])
    .filter((t) => at(t.opened) < index && !(t.resolved && at(t.resolved) < index))
    .map((t) => {
      const beats = t.beats.filter((b) => at(b.chapter) < index).sort((a, b) => at(a.chapter) - at(b.chapter));
      return { id: t.id, title: t.title, kind: t.kind, opened: at(t.opened) + 1, last: beats.at(-1)?.text || t.description };
    });
}

/** the book's title as Claude is told it: in a series, which book of it the chapter is in */
function titleAt(p: Project, index: number): string {
  const b = bookOf(p, p.chapters[index]);
  return b ? `${p.title || "Untitled series"}, a series; this chapter is in book ${bookNumber(p, b.id)} of ${p.books!.length}, “${b.title}”` : p.title;
}

function chapterIn(p: Project, index: number) {
  const c = p.chapters[index];
  return { number: index + 1, label: c.label || (isSeries(p) ? chapterLabelAt(p, index) : undefined), title: c.title, text: c.text };
}

export function analyseChapter(p: Project, chapterId: Id, signal?: AbortSignal): Promise<Analysis> {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  if (!p.chapters[i]?.text.trim()) return Promise.reject(new AiError("empty", "This chapter has no text yet. Write or paste it first."));
  return post<Analysis>({ task: "analyse", mapMode: p.mapMode, states: Object.keys(p.states), chapter: chapterIn(p, i), roster: rosterBefore(p, i), storyTitle: titleAt(p, i) }, signal);
}

export function checkContinuity(p: Project, chapterId: Id, signal?: AbortSignal): Promise<ContinuityResult> {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  if (!p.chapters[i]?.text.trim()) return Promise.reject(new AiError("empty", "This chapter has no text yet."));
  return post<ContinuityResult>({ task: "continuity", chapter: chapterIn(p, i), roster: rosterBefore(p, i, true), storyTitle: titleAt(p, i) }, signal);
}

/** Claude reads a chapter's draft against its plan; the result, ready to keep on the chapter */
export async function checkPlan(p: Project, chapterId: Id, signal?: AbortSignal): Promise<PlanCheck> {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  const ch = p.chapters[i];
  if (!ch?.text.trim()) throw new AiError("empty", "This chapter has no draft yet.");
  const plan = planBeats(ch.plan);
  if (!plan.length) throw new AiError("empty", "This chapter has no plan to check against.");
  const r = await post<PlanCheckResult>({ task: "plan", chapter: chapterIn(p, i), plan, roster: rosterBefore(p, i), storyTitle: titleAt(p, i) }, signal);
  return {
    at: Date.now(), textLength: ch.text.length, plan: ch.plan || "",
    beats: r.beats.map((b) => ({ beat: b.beat, status: b.status, note: b.note, ...(b.quote && ch.text.includes(b.quote) ? { quote: b.quote } : {}) })),
    extra: r.extra.filter((x) => x.trim()).slice(0, 4),
  };
}

/** Claude's reading of a chapter as suggestions: only what the bible doesn't already have */
export function toSuggestions(p: Project, chapterId: Id, a: Analysis): Suggestion[] {
  const now = Date.now();
  const out: Suggestion[] = [];
  const add = (kind: Suggestion["kind"], data: Record<string, unknown>, reason?: string) =>
    out.push({ id: newId(), chapter: chapterId, kind, data, ...(reason ? { reason } : {}), createdAt: now });
  const chars = new Map(p.characters.map((c) => [c.id, c]));
  const places = new Map(p.places.map((x) => [x.id, x]));
  const ch = p.chapters.find((c) => c.id === chapterId)!;

  const details: Record<string, unknown> = {};
  if (a.summary && a.summary !== ch.summary) details.summary = a.summary;
  if (a.title && !ch.title.trim()) details.title = a.title;
  if (a.pov.length && !ch.pov.length) details.pov = a.pov;
  if (a.dateStart && !ch.dateStart) details.dateStart = a.dateStart;
  if (a.dateEnd && !ch.dateEnd) details.dateEnd = a.dateEnd;
  if (Object.keys(details).length) add("summary", details);

  for (const c of a.characters) {
    const old = chars.get(c.id);
    if (!old) add("character", { id: c.id, name: c.name, aliases: c.aliases, description: c.description, role: ROLES.includes(c.role) ? c.role : "minor" });
    else {
      const extra = c.aliases.filter((x) => x !== old.name && !old.aliases.some((y) => y.toLowerCase() === x.toLowerCase()));
      if (extra.length) add("character", { id: c.id, name: old.name, aliases: extra, existing: true }, `Also called ${extra.join(", ")} here`);
    }
  }
  for (const pl of a.places) {
    if (places.has(pl.id)) continue;
    add("place", {
      id: pl.id, name: pl.name, kind: PLACE_KINDS.includes(pl.kind) ? pl.kind : "other", description: pl.description,
      ...(p.mapMode === "world" && pl.lat != null && pl.lon != null ? { lat: pl.lat, lon: pl.lon } : {}),
    });
  }
  const have = new Set(p.presence.filter((x) => x.chapter === chapterId).map((x) => `${x.character}@${x.place}`));
  for (const x of a.presence) if (!have.has(`${x.character}@${x.place}`)) add("presence", { character: x.character, place: x.place, ...(x.date ? { date: x.date } : {}) });
  const pairs = new Set(p.relationships.map((r) => [r.a, r.b].sort().join("|")));
  for (const r of a.relationships) {
    if (r.a === r.b || pairs.has([r.a, r.b].sort().join("|")) || !REL_TYPES.includes(r.type)) continue;
    add("relationship", { a: r.a, b: r.b, type: r.type, note: r.note });
  }
  const texts = new Set(p.events.filter((e) => e.chapter === chapterId).map((e) => e.text.toLowerCase()));
  for (const e of a.events) {
    if (texts.has(e.text.toLowerCase())) continue;
    // a quote must really be in the chapter, or it isn't kept
    const quote = e.quote && ch.text.includes(e.quote) ? e.quote : "";
    add("event", { text: e.text, characters: e.characters, ...(e.place ? { place: e.place } : {}), ...(e.date ? { date: e.date } : {}), weight: Math.min(3, Math.max(1, Math.round(e.weight))), ...(quote ? { quote } : {}) });
  }
  for (const s of a.states) if (s.state in p.states) add("state", { character: s.character, state: s.state, note: s.note });
  for (const r of a.reveals) if (r.from !== r.to) add("reveal", { from: r.from, to: r.to, text: r.text });
  const at = p.chapters.findIndex((c) => c.id === chapterId);
  const seen = new Set<string>();
  for (const f of a.facts || []) {
    if (!f.label.trim() || !f.value.trim()) continue;
    const k = `${f.character}|${labelKey(f.label)}|${valueKey(f.value)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    // what the bible says by this chapter, this chapter's own details included
    const now = factsAt(p, f.character, at).find((x) => labelKey(x.label) === labelKey(f.label));
    if (now && valueKey(now.value) === valueKey(f.value)) continue;
    const quote = f.quote && ch.text.includes(f.quote) ? f.quote : "";
    add("fact", {
      character: f.character, label: now?.label || f.label.trim(), value: f.value.trim(), ...(f.change ? { change: true } : {}), ...(quote ? { quote } : {}),
      ...(now ? { was: now.value, wasChapter: now.chapter } : {}),
    });
  }
  const threads = new Map((p.threads || []).map((t) => [t.id, t]));
  const kinds = THREAD_KINDS.map((k) => k.kind);
  for (const t of a.threads || []) {
    const old = threads.get(t.id);
    const quote = t.quote && ch.text.includes(t.quote) ? t.quote : "";
    const base = { id: t.id, title: old?.title || t.title, text: t.text, ...(quote ? { quote } : {}) };
    if (!old) {
      // a question raised and answered in the same chapter isn't a thread; one Claude says "develops" but the bible
      // hasn't got is opened here
      if (t.move === "resolves") continue;
      add("thread", { ...base, move: "opens", kind: kinds.includes(t.kind) ? t.kind : "subplot", characters: t.characters });
      continue;
    }
    if (t.move === "resolves") {
      if (old.resolved !== chapterId) add("thread", { ...base, move: "resolves", existing: true });
    } else if (old.opened !== chapterId && !old.beats.some((b) => b.chapter === chapterId)) {
      add("thread", { ...base, move: "develops", existing: true });
    }
  }
  return out;
}

// ---------- reading the whole book ----------

/** chapters reading the whole book would read: those with text whose bible is still empty and that Claude hasn't read */
export function chaptersToRead(p: Project): Id[] {
  const read = new Set((p.aiReads || []).map((r) => r.chapter));
  const filled = new Set([...p.events.map((e) => e.chapter), ...p.presence.map((x) => x.chapter)]);
  return p.chapters.filter((c) => c.text.trim() && !read.has(c.id) && !filled.has(c.id)).map((c) => c.id);
}

/**
 * Puts Claude's reading of a chapter straight into the bible, as reading the whole book does: everything it found,
 * except that a summary the writer already wrote stays theirs. Returns what was added.
 */
export function applyReading(p: Project, chapterId: Id, a: Analysis): Suggestion[] {
  const ch = p.chapters.find((c) => c.id === chapterId);
  if (!ch) return [];
  const found = toSuggestions(p, chapterId, a).flatMap((s) => {
    if (s.kind !== "summary" || !ch.summary.trim()) return [s];
    const { summary: _summary, ...rest } = s.data;
    return Object.keys(rest).length ? [{ ...s, data: rest }] : [];
  });
  p.suggestions = (p.suggestions || []).filter((s) => s.chapter !== chapterId);
  applySuggestions(p, found);
  p.aiReads = [...(p.aiReads || []).filter((r) => r.chapter !== chapterId), { chapter: chapterId, at: Date.now(), textLength: ch.text.length }];
  return found;
}

/** what a suggestion says, in a line */
export function describeSuggestion(p: Project, s: Suggestion, pending: Suggestion[] = []): string {
  const d = s.data as Record<string, any>;
  const name = (id: string) => p.characters.find((c) => c.id === id)?.name
    || (pending.find((x) => x.kind === "character" && x.data.id === id)?.data.name as string) || id;
  const place = (id: string) => p.places.find((x) => x.id === id)?.name
    || (pending.find((x) => x.kind === "place" && x.data.id === id)?.data.name as string) || id;
  switch (s.kind) {
    case "summary": return [d.title && `Title: “${d.title}”`, d.summary && `Summary: ${d.summary}`, d.pov && `Point of view: ${d.pov.map(name).join(", ")}`, d.dateStart && `Dates: ${d.dateStart}${d.dateEnd && d.dateEnd !== d.dateStart ? ` – ${d.dateEnd}` : ""}`].filter(Boolean).join(" · ");
    case "character": return d.existing ? `${d.name}: also known as ${d.aliases.join(", ")}` : `${d.name}${d.description ? ` — ${d.description}` : ""}`;
    case "place": return `${d.name} (${d.kind})${d.description ? ` — ${d.description}` : ""}`;
    case "presence": return `${name(d.character)} at ${place(d.place)}${d.date ? `, ${d.date}` : ""}`;
    case "relationship": return `${name(d.a)} and ${name(d.b)}: ${d.type}${d.note ? ` — ${d.note}` : ""}`;
    case "event": return d.text;
    case "state": return `${name(d.character)} is now ${d.state}${d.note ? ` — ${d.note}` : ""}`;
    case "reveal": return `${name(d.from)} is ${name(d.to)}: ${d.text}`;
    case "fact": return `${name(d.character)} · ${d.label}: ${d.value}${d.was ? (d.change ? ` (was ${d.was})` : ` (the bible has “${d.was}”)`) : ""}`;
    case "thread": return d.move === "opens" ? `Opens “${d.title}”: ${d.text}` : d.move === "resolves" ? `Pays off “${d.title}”: ${d.text}` : `“${d.title}” moves on: ${d.text}`;
  }
}

/**
 * Applies accepted suggestions to the project. A suggestion that needs a new character or place
 * the writer didn't pick (an event with a newcomer in it) brings that character or place along.
 */
export function applySuggestions(p: Project, accepted: Suggestion[]): void {
  const all = p.suggestions || [];
  const chosen = new Map(accepted.map((s) => [s.id, s]));
  const needs = (s: Suggestion): string[] => {
    const d = s.data as Record<string, any>;
    switch (s.kind) {
      case "presence": return [d.character, d.place];
      case "relationship": return [d.a, d.b];
      case "event": return [...d.characters, d.place].filter(Boolean);
      case "state": return [d.character];
      case "reveal": return [d.from, d.to];
      case "summary": return d.pov || [];
      case "thread": return d.characters || [];
      case "fact": return [d.character];
      default: return [];
    }
  };
  for (const s of [...chosen.values()]) {
    for (const ref of needs(s)) {
      const dep = all.find((x) => (x.kind === "character" || x.kind === "place") && !x.data.existing && x.data.id === ref && x.chapter === s.chapter);
      if (dep) chosen.set(dep.id, dep);
    }
  }
  const order: Suggestion["kind"][] = ["character", "place", "summary", "presence", "relationship", "event", "state", "reveal", "fact", "thread"];
  const list = [...chosen.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  // ids Claude coined may clash with ones the writer made since: map them
  const remap = new Map<string, string>();
  const id = (x: string) => remap.get(x) || x;
  let colour = p.characters.filter((c) => c.color).length;
  for (const s of list) {
    const d = s.data as Record<string, any>;
    const ch = p.chapters.find((c) => c.id === s.chapter);
    if (!ch) continue;
    switch (s.kind) {
      case "character": {
        if (d.existing) {
          const c = p.characters.find((k) => k.id === d.id);
          if (c) {
            // a name the book starts using here: readers learn it in this chapter, not before
            for (const a of d.aliases as string[]) {
              if (c.aliases.includes(a)) continue;
              c.aliases.push(a);
              c.aliasFrom = { ...c.aliasFrom, [a]: s.chapter };
            }
          }
          break;
        }
        const nid = p.characters.some((c) => c.id === d.id) ? slugId(d.name, p.characters.map((c) => c.id)) : d.id;
        remap.set(d.id, nid);
        const principal = ["protagonist", "antagonist", "main"].includes(d.role);
        p.characters.push({ id: nid, name: d.name, aliases: d.aliases || [], role: d.role || "minor", description: d.description || "", notes: "", tags: [], ...(principal ? { color: PALETTE[colour++ % PALETTE.length] } : {}) });
        break;
      }
      case "place": {
        const nid = p.places.some((x) => x.id === d.id) ? slugId(d.name, p.places.map((x) => x.id)) : d.id;
        remap.set(d.id, nid);
        p.places.push({ id: nid, name: d.name, kind: d.kind || "other", description: d.description || "", notes: "", ...(d.lat != null ? { lat: d.lat, lon: d.lon } : {}) });
        break;
      }
      case "summary":
        if (d.summary) ch.summary = d.summary;
        if (d.title) ch.title = d.title;
        if (d.pov) ch.pov = d.pov.map(id).filter((x: string) => p.characters.some((c) => c.id === x));
        if (d.dateStart) ch.dateStart = d.dateStart;
        if (d.dateEnd) ch.dateEnd = d.dateEnd;
        break;
      case "presence": {
        const order = Math.max(0, ...p.presence.filter((x) => x.chapter === ch.id).map((x) => x.order)) + 1;
        p.presence.push({ id: newId(), character: id(d.character), chapter: ch.id, place: id(d.place), order, ...(d.date ? { date: d.date } : {}) });
        break;
      }
      case "relationship":
        p.relationships.push({ id: newId(), a: id(d.a), b: id(d.b), type: d.type, note: d.note || "", since: ch.id });
        break;
      case "event": {
        const order = Math.max(0, ...p.events.filter((e) => e.chapter === ch.id).map((e) => e.order)) + 1;
        p.events.push({ id: newId(), chapter: ch.id, order, text: d.text, characters: d.characters.map(id), weight: d.weight || 2, ...(d.place ? { place: id(d.place) } : {}), ...(d.date ? { date: d.date } : {}), ...(d.quote ? { quote: d.quote } : {}) });
        break;
      }
      case "state":
        p.stateChanges.push({ id: newId(), character: id(d.character), chapter: ch.id, state: d.state, note: d.note || "" });
        break;
      case "reveal":
        p.reveals.push({ id: newId(), chapter: ch.id, from: id(d.from), to: id(d.to), text: d.text });
        break;
      case "fact":
        p.facts ||= [];
        p.facts.push({ id: newId(), character: id(d.character), chapter: ch.id, label: d.label, value: d.value, ...(d.change ? { change: true } : {}), ...(d.quote ? { quote: d.quote } : {}) });
        break;
      case "thread": {
        p.threads ||= [];
        if (d.move === "opens") {
          const nid = p.threads.some((t) => t.id === d.id) ? slugId(d.title, p.threads.map((t) => t.id)) : d.id;
          remap.set(d.id, nid);
          p.threads.push({
            id: nid, title: d.title, kind: d.kind || "subplot", description: d.text || "", notes: "", opened: ch.id, beats: [],
            characters: (d.characters || []).map(id).filter((x: string) => p.characters.some((c) => c.id === x)),
          });
          break;
        }
        const t = p.threads.find((x) => x.id === d.id);
        if (!t) break;
        if (d.move === "resolves") { t.resolved = ch.id; t.resolution = d.text; t.leaveOpen = false; }
        else t.beats.push({ id: newId(), chapter: ch.id, text: d.text, ...(d.quote ? { quote: d.quote } : {}) });
        break;
      }
    }
  }
  const done = new Set(chosen.keys());
  p.suggestions = all.filter((s) => !done.has(s.id));
}

/** the bible as text for "Ask the bible": compact, readable, everything but the manuscript */
export function bibleText(p: Project): string {
  const label = (cid: string) => { const i = p.chapters.findIndex((c) => c.id === cid); return i < 0 ? "?" : chapterLabelAt(p, i); };
  const name = (cid: string) => p.characters.find((c) => c.id === cid)?.name || cid;
  const place = (pid?: string) => (pid ? p.places.find((x) => x.id === pid)?.name || pid : "");
  const lines: string[] = [];
  if (p.logline) lines.push(`Logline: ${p.logline}`);
  const starts = bookStarts(p);
  lines.push("## Chapters", ...p.chapters.map((c, i) => {
    const plan = planBeats(c.plan);
    const book = isSeries(p) && (i === 0 || starts.has(i)) ? `### Book ${bookNumber(p, bookOf(p, c)!.id)}: ${bookOf(p, c)!.title}\n` : "";
    return `${book}${chapterLabelAt(p, i)}. ${c.title || "(untitled)"}${c.dateStart ? ` [${c.dateStart}${c.dateEnd && c.dateEnd !== c.dateStart ? ` – ${c.dateEnd}` : ""}]` : ""}: ${c.summary || "(no summary)"}${c.text.trim() ? "" : " (not written yet)"}${plan.length ? `\n  Plan: ${plan.join(" / ")}` : ""}`;
  }));
  lines.push("## Characters", ...p.characters.map((c) => {
    const details = (p.facts || []).filter((f) => f.character === c.id && f.value.trim()).map((f) => `${f.label}: ${f.value} (ch ${label(f.chapter)}${f.change ? ", changed" : ""})`);
    return `- ${c.name} (${c.role})${c.aliases.length ? `, also ${c.aliases.join(", ")}` : ""}: ${c.description}${c.notes ? ` Notes: ${c.notes}` : ""}${details.length ? ` Details: ${details.join("; ")}` : ""}`;
  }));
  lines.push("## Places", ...p.places.map((x) => `- ${x.name} (${x.kind})${x.description ? `: ${x.description}` : ""}${x.notes ? ` Notes: ${x.notes}` : ""}`));
  lines.push("## Relationships", ...p.relationships.map((r) => `- ${name(r.a)} & ${name(r.b)}: ${r.type} from ch ${label(r.since)}${r.until ? ` to ch ${label(r.until)}` : ""}${r.note ? ` (${r.note})` : ""}`));
  lines.push("## Events by chapter", ...p.chapters.flatMap((c) => {
    const evs = p.events.filter((e) => e.chapter === c.id).sort((a, b) => a.order - b.order);
    return evs.length ? [`### Chapter ${label(c.id)}`, ...evs.map((e) => `- ${e.date ? `[${e.date}] ` : ""}${e.text}${e.place ? ` @ ${place(e.place)}` : ""}${e.characters.length ? ` (${e.characters.map(name).join(", ")})` : ""}`)] : [];
  }));
  lines.push("## Whereabouts", ...p.presence.map((x) => `- ch ${label(x.chapter)}: ${name(x.character)} at ${place(x.place)}${x.date ? ` (${x.date})` : ""}`));
  if (p.stateChanges.length) lines.push("## Changes of state", ...p.stateChanges.map((s) => `- ch ${label(s.chapter)}: ${name(s.character)} ${s.state}${s.note ? ` (${s.note})` : ""}`));
  if (p.reveals.length) lines.push("## Reveals", ...p.reveals.map((r) => `- ch ${label(r.chapter)}: ${name(r.from)} is ${name(r.to)}. ${r.text}`));
  if (p.threads?.length) {
    lines.push("## Plot threads", ...p.threads.map((t) => [
      `- ${t.title} (${t.kind}), opened in ch ${label(t.opened)}: ${t.description}`,
      ...t.beats.map((b) => `  - ch ${label(b.chapter)}: ${b.text}`),
      t.resolved ? `  - paid off in ch ${label(t.resolved)}: ${t.resolution || ""}` : t.leaveOpen ? "  - left open on purpose" : "  - still open",
      ...(t.notes ? [`  Notes: ${t.notes}`] : []),
    ].join("\n")));
  }
  if (p.lore.length) lines.push("## Lore", ...p.lore.map((l) => `### ${l.title} (${l.category})\n${l.body}`));
  let text = lines.join("\n");
  if (text.length > 230_000) text = text.slice(0, 230_000) + "\n(…the bible continues, cut for length)";
  return text;
}

/** manuscript passages that mention the question's names and words: the chapters with the most hits */
export function passagesFor(p: Project, question: string, max = 3): { chapter: string; text: string }[] {
  const words = [...new Set(question.toLowerCase().match(/[\p{L}']{4,}/gu) || [])].filter((w) => !STOP.has(w));
  const names = p.characters.flatMap((c) => [c.name, ...c.aliases]).filter((n) => question.toLowerCase().includes(n.toLowerCase()));
  const terms = [...words, ...names.map((n) => n.toLowerCase())];
  if (!terms.length) return [];
  const scored = p.chapters.map((c, i) => {
    const t = c.text.toLowerCase();
    return { i, score: terms.reduce((s, w) => s + (t.split(w).length - 1), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, max);
  let budget = 75_000;
  return scored.map(({ i }) => {
    const c = p.chapters[i];
    const text = c.text.slice(0, Math.max(0, Math.min(c.text.length, budget)));
    budget -= text.length;
    return { chapter: `Chapter ${chapterLabelAt(p, i)}${c.title ? `: ${c.title}` : ""}`, text };
  }).filter((x) => x.text);
}

const STOP = new Set("what when where which while with would could should there their they them this that does have been from into about after before because being does doing each just like more most only other over same some such than then these those through under very will your yours whom whose why how ever also".split(" "));

export async function* askBible(p: Project, question: string, history: { role: "user" | "assistant"; content: string }[], signal?: AbortSignal): AsyncGenerator<string> {
  const r = await fetch("/api/ai/", {
    method: "POST", headers: await headers(), signal,
    body: JSON.stringify({ task: "ask", question, history, bible: bibleText(p), passages: passagesFor(p, question), storyTitle: p.title } satisfies AiRequest),
  });
  if (!r.ok || !r.body) {
    const data = await r.json().catch(() => ({}));
    throw new AiError(data.error || "http", data.message || `Claude couldn’t be reached (${r.status}).`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    yield dec.decode(value, { stream: true });
  }
}
