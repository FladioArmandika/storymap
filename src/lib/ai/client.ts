"use client";
// The studio's side of the AI features: what to send for a chapter, and how Claude's reading becomes
// suggestions the writer reviews. Nothing in the bible changes until the writer accepts a suggestion.
import { getSetting } from "../db";
import { firstAppearances } from "../continuity";
import { knownAs } from "../convert";
import { newId, slugId } from "../ids";
import { PALETTE, REL_TYPES, ROLES, PLACE_KINDS, type Id, type Project, type Suggestion } from "../types";
import type { AiRequest, Analysis, ContinuityResult, RosterIn } from "./schema";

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
      return { id: c.id, name, aliases, description: c.description, state: lastState(c.id), lastPlace: lastPlace(c.id) };
    }),
    places: p.places.map((pl) => ({ id: pl.id, name: pl.name, kind: pl.kind })),
    // the ties standing at that point: begun, and not yet ended
    relationships: p.relationships.filter((r) => before.has(r.since) && !(r.until && before.has(r.until))).map((r) => ({ a: r.a, b: r.b, type: r.type })),
    summaries: p.chapters.slice(0, index).filter((c) => c.summary).map((c, i) => ({ number: i + 1, label: c.label, summary: c.summary })),
    ...(withLore && p.lore.length ? { lore: p.lore.map((l) => ({ title: l.title, category: l.category, body: l.body.slice(0, 2000) })) } : {}),
  };
}

function chapterIn(p: Project, index: number) {
  const c = p.chapters[index];
  return { number: index + 1, label: c.label, title: c.title, text: c.text };
}

export function analyseChapter(p: Project, chapterId: Id, signal?: AbortSignal): Promise<Analysis> {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  if (!p.chapters[i]?.text.trim()) return Promise.reject(new AiError("empty", "This chapter has no text yet. Write or paste it first."));
  return post<Analysis>({ task: "analyse", mapMode: p.mapMode, states: Object.keys(p.states), chapter: chapterIn(p, i), roster: rosterBefore(p, i), storyTitle: p.title }, signal);
}

export function checkContinuity(p: Project, chapterId: Id, signal?: AbortSignal): Promise<ContinuityResult> {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  if (!p.chapters[i]?.text.trim()) return Promise.reject(new AiError("empty", "This chapter has no text yet."));
  return post<ContinuityResult>({ task: "continuity", chapter: chapterIn(p, i), roster: rosterBefore(p, i, true), storyTitle: p.title }, signal);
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
  return out;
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
      default: return [];
    }
  };
  for (const s of [...chosen.values()]) {
    for (const ref of needs(s)) {
      const dep = all.find((x) => (x.kind === "character" || x.kind === "place") && !x.data.existing && x.data.id === ref && x.chapter === s.chapter);
      if (dep) chosen.set(dep.id, dep);
    }
  }
  const order: Suggestion["kind"][] = ["character", "place", "summary", "presence", "relationship", "event", "state", "reveal"];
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
    }
  }
  const done = new Set(chosen.keys());
  p.suggestions = all.filter((s) => !done.has(s.id));
}

/** the bible as text for "Ask the bible": compact, readable, everything but the manuscript */
export function bibleText(p: Project): string {
  const label = (cid: string) => { const i = p.chapters.findIndex((c) => c.id === cid); return i < 0 ? "?" : p.chapters[i].label || String(i + 1); };
  const name = (cid: string) => p.characters.find((c) => c.id === cid)?.name || cid;
  const place = (pid?: string) => (pid ? p.places.find((x) => x.id === pid)?.name || pid : "");
  const lines: string[] = [];
  if (p.logline) lines.push(`Logline: ${p.logline}`);
  lines.push("## Chapters", ...p.chapters.map((c, i) => `${c.label || i + 1}. ${c.title || "(untitled)"}${c.dateStart ? ` [${c.dateStart}${c.dateEnd && c.dateEnd !== c.dateStart ? ` – ${c.dateEnd}` : ""}]` : ""}: ${c.summary || "(no summary)"}`));
  lines.push("## Characters", ...p.characters.map((c) => `- ${c.name} (${c.role})${c.aliases.length ? `, also ${c.aliases.join(", ")}` : ""}: ${c.description}${c.notes ? ` Notes: ${c.notes}` : ""}`));
  lines.push("## Places", ...p.places.map((x) => `- ${x.name} (${x.kind})${x.description ? `: ${x.description}` : ""}${x.notes ? ` Notes: ${x.notes}` : ""}`));
  lines.push("## Relationships", ...p.relationships.map((r) => `- ${name(r.a)} & ${name(r.b)}: ${r.type} from ch ${label(r.since)}${r.until ? ` to ch ${label(r.until)}` : ""}${r.note ? ` (${r.note})` : ""}`));
  lines.push("## Events by chapter", ...p.chapters.flatMap((c) => {
    const evs = p.events.filter((e) => e.chapter === c.id).sort((a, b) => a.order - b.order);
    return evs.length ? [`### Chapter ${label(c.id)}`, ...evs.map((e) => `- ${e.date ? `[${e.date}] ` : ""}${e.text}${e.place ? ` @ ${place(e.place)}` : ""}${e.characters.length ? ` (${e.characters.map(name).join(", ")})` : ""}`)] : [];
  }));
  lines.push("## Whereabouts", ...p.presence.map((x) => `- ch ${label(x.chapter)}: ${name(x.character)} at ${place(x.place)}${x.date ? ` (${x.date})` : ""}`));
  if (p.stateChanges.length) lines.push("## Changes of state", ...p.stateChanges.map((s) => `- ch ${label(s.chapter)}: ${name(s.character)} ${s.state}${s.note ? ` (${s.note})` : ""}`));
  if (p.reveals.length) lines.push("## Reveals", ...p.reveals.map((r) => `- ch ${label(r.chapter)}: ${name(r.from)} is ${name(r.to)}. ${r.text}`));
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
    return { chapter: `Chapter ${c.label || i + 1}${c.title ? `: ${c.title}` : ""}`, text };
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
