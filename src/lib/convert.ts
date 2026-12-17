// Between the studio's story bible (Project) and the viewer's per-chapter format (ViewerStory).
//
// The viewer is spoiler-safe by construction: chapter n of a ViewerStory holds only what that chapter adds.
// So toViewerStory puts each character, place, relationship and event in the chapter that introduces it,
// and nothing the bible knows but the story hasn't told yet reaches a reader.
import { chapterLabelAt, isSeries } from "./books";
import { DEMO_EXTRAS } from "./demo-extras";
import { newId } from "./ids";
import {
  DEFAULT_STATES, PALETTE, PLACE_KINDS,
  type Character, type Chapter, type Id, type PlaceKind, type Project, type Role, type ViewerChapter, type ViewerStory,
} from "./types";

const PRINCIPAL: Role[] = ["protagonist", "antagonist", "main"];

/** the chapters a reader of the published story sees: the published ones from the first, up to the first gap */
export function publishedChapters(project: Project): Chapter[] {
  const out: Chapter[] = [];
  for (const c of project.chapters) {
    if (!c.published) break;
    out.push(c);
  }
  return out;
}

/** who the map and graph give a colour to: principal roles, and anyone the writer gave a colour */
export function castOf(project: Project): ViewerStory["cast"] {
  let i = 0;
  return project.characters
    .filter((c) => c.color || PRINCIPAL.includes(c.role))
    .map((c) => ({ id: c.id, color: c.color || PALETTE[i++ % PALETTE.length], ...(c.short ? { short: c.short } : {}) }));
}

export function toViewerStory(project: Project, opts: { publishedOnly?: boolean; slug?: string } = {}): ViewerStory {
  const chapters = opts.publishedOnly ? publishedChapters(project) : project.chapters;
  const chars = new Map(project.characters.map((c) => [c.id, c]));
  const places = new Map(project.places.map((p) => [p.id, p]));
  const seen = new Set<Id>();
  const placed = new Set<Id>();

  const at = new Map(project.chapters.map((c, i) => [c.id, i]));
  const out: ViewerChapter[] = chapters.map((ch, i) => {
    const n = i + 1;
    const here = at.get(ch.id)!;
    const events = project.events.filter((e) => e.chapter === ch.id).sort((a, b) => a.order - b.order);
    const presence = project.presence.filter((p) => p.chapter === ch.id).sort((a, b) => a.order - b.order);
    const rels = project.relationships.filter((r) => r.since === ch.id);
    const states = project.stateChanges.filter((s) => s.chapter === ch.id);

    const onPage = new Set<Id>([...ch.pov, ...events.flatMap((e) => e.characters), ...presence.map((p) => p.character)]);
    const mentioned = new Set<Id>([...onPage, ...rels.flatMap((r) => [r.a, r.b]), ...states.map((s) => s.character)]);
    const characters = [...mentioned]
      .map((id) => chars.get(id))
      .filter((c): c is Character => !!c)
      .map((c) => {
        const first = !seen.has(c.id);
        seen.add(c.id);
        const { name, aliases } = knownAs(c, here, at);
        return {
          id: c.id, name,
          ...(aliases.length ? { aliases } : {}),
          ...(first && c.description ? { blurb: c.description } : {}),
          onPage: onPage.has(c.id),
        };
      });

    const placeIds = [...new Set([...presence.map((p) => p.place), ...events.map((e) => e.place).filter((p): p is Id => !!p)])];
    const chPlaces = placeIds
      .map((id) => places.get(id))
      .filter((p) => !!p && (project.mapMode === "image" ? p.x != null && p.y != null : p.lat != null && p.lon != null))
      .filter((p) => !placed.has(p!.id) && placed.add(p!.id))
      .map((p) => ({
        id: p!.id, name: p!.name, kind: p!.kind,
        ...(project.mapMode === "image" ? { x: p!.x, y: p!.y } : { lat: p!.lat, lon: p!.lon }),
      }));

    return {
      chapter: n,
      ...(ch.label || isSeries(project) ? { label: chapterLabelAt(project, here) } : {}),
      title: ch.title || null,
      narrators: ch.pov.filter((id) => chars.has(id)),
      dateStart: ch.dateStart || null,
      dateEnd: ch.dateEnd || ch.dateStart || null,
      summary: ch.summary,
      characters,
      places: chPlaces,
      movements: presence.map((p, k) => ({ character: p.character, place: p.place, date: p.date || null, order: k + 1 })),
      relationships: rels.map((r) => ({ a: r.a, b: r.b, type: r.type, note: r.note, status: "new" })),
      events: events.map((e) => ({
        date: e.date || null, place: e.place || null, characters: e.characters, text: e.text, weight: e.weight,
        ...(e.quote ? { quote: e.quote } : {}),
      })),
      states: states.map((s) => ({ character: s.character, state: s.state, note: s.note })),
    };
  });

  const index = new Map(chapters.map((c, i) => [c.id, i + 1]));
  return {
    slug: opts.slug || project.id,
    title: project.title || "Untitled",
    ...(project.author ? { author: project.author } : {}),
    ...(project.logline ? { blurb: project.logline } : {}),
    // only who readers can meet in these chapters: a colour, or a short label, would give the rest away
    cast: castOf(project).filter((c) => seen.has(c.id)),
    // the conditions these chapters use: a custom one nobody has reached yet ("turned") would be a hint
    states: Object.fromEntries(Object.entries({ ...DEFAULT_STATES, ...project.states })
      .filter(([k]) => k in DEFAULT_STATES || out.some((c) => c.states.some((x) => x.state === k)))),
    map: { mode: project.mapMode, ...(project.mapMode === "image" && project.mapImage ? { image: project.mapImage } : {}) },
    chapters: out,
    reveals: project.reveals
      .filter((r) => index.has(r.chapter))
      .map((r) => ({ chapter: index.get(r.chapter)!, from: r.from, into: r.to, text: r.text })),
  };
}

/** the classics call a ship a ship; the studio has one kind for anything that moves */
function placeKind(k: string | undefined): PlaceKind {
  if (k === "ship" || k === "vehicle" || k === "train") return "vessel";
  return PLACE_KINDS.includes(k as PlaceKind) ? (k as PlaceKind) : "other";
}

/** a character as readers know them in the chapter at `index`: the name in use then, and only the aliases learned by then */
export function knownAs(c: Character, index: number, at: Map<Id, number>): { name: string; aliases: string[] } {
  const by = (ch: Id) => at.get(ch) ?? Infinity;
  const names = (c.names || []).filter((x) => at.has(x.chapter)).sort((a, b) => by(a.chapter) - by(b.chapter));
  const now = [...names].reverse().find((x) => by(x.chapter) <= index) || names[0];
  const name = now?.name || c.name;
  const aliases = c.aliases.filter((a) => a !== name && (!c.aliasFrom?.[a] || by(c.aliasFrom[a]) <= index));
  return { name, aliases };
}

/** a studio project from a classic's viewer story: the ready-made demo */
export function fromViewerStory(story: ViewerStory, texts: string[] = []): Project {
  const now = Date.now();
  const chId = (n: number) => `ch-${n}`;
  const cast = new Map(story.cast.map((c, i) => [c.id, { ...c, i }]));
  const chars = new Map<Id, Character>();
  const places = new Map<Id, Project["places"][number]>();
  const rels = new Map<string, Project["relationships"][number]>();
  const p: Project = {
    id: newId(), title: story.title, author: story.author || "", logline: story.blurb || "", genre: "",
    createdAt: now, updatedAt: now, mapMode: story.map?.mode || "world",
    ...(story.map?.image ? { mapImage: story.map.image } : {}),
    states: { ...story.states },
    chapters: [], characters: [], places: [], relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [],
    demoOf: story.slug,
  };
  for (const ch of story.chapters) {
    const id = chId(ch.chapter);
    p.chapters.push({
      id, ...(ch.label ? { label: ch.label } : {}), title: ch.title || "", text: texts[ch.chapter - 1] || "",
      summary: ch.summary || "", pov: ch.narrators || [],
      ...(ch.dateStart ? { dateStart: ch.dateStart } : {}), ...(ch.dateEnd ? { dateEnd: ch.dateEnd } : {}),
      published: true,
    });
    for (const c of ch.characters) {
      const k = chars.get(c.id);
      const cc = cast.get(c.id);
      if (!k) {
        chars.set(c.id, {
          id: c.id, name: c.name, aliases: c.aliases || [], aliasFrom: {}, names: [{ chapter: id, name: c.name }],
          role: cc ? (cc.i === 0 ? "protagonist" : "main") : "minor",
          ...(cc ? { color: cc.color } : {}), ...(cc?.short ? { short: cc.short } : {}),
          description: c.blurb || "", notes: "", tags: [],
        });
      } else {
        if (c.name !== k.name) { k.name = c.name; k.names!.push({ chapter: id, name: c.name }); }
        for (const a of c.aliases || []) {
          if (!k.aliases.includes(a)) { k.aliases.push(a); k.aliasFrom![a] = id; }
        }
        if (!k.description && c.blurb) k.description = c.blurb;
      }
    }
    for (const pl of ch.places) {
      if (!places.has(pl.id)) {
        places.set(pl.id, {
          id: pl.id, name: pl.name, kind: placeKind(pl.kind), description: "", notes: "",
          ...(pl.lat != null ? { lat: pl.lat, lon: pl.lon } : {}), ...(pl.x != null ? { x: pl.x, y: pl.y } : {}),
        });
      }
    }
    ch.movements.forEach((m, i) => p.presence.push({ id: newId(), character: m.character, chapter: id, place: m.place, order: i + 1, ...(m.date ? { date: m.date } : {}) }));
    for (const r of ch.relationships) {
      const key = [r.a, r.b].sort().join("|");
      const k = rels.get(key);
      if (k && k.type === r.type) { if (!k.note && r.note) k.note = r.note; continue; }
      // what they are to each other changes ("sister" turns out to be "wife"): the old tie ends where the new one starts
      if (k) { k.until = id; rels.set(`${key}@${id}`, k); }
      rels.set(key, { id: newId(), a: r.a, b: r.b, type: r.type as Project["relationships"][number]["type"], note: r.note || "", since: id });
    }
    ch.events.forEach((e, i) => p.events.push({
      id: newId(), chapter: id, order: i + 1, text: e.text, characters: e.characters,
      weight: (Math.min(3, Math.max(1, e.weight || 1)) as 1 | 2 | 3),
      ...(e.date ? { date: e.date } : {}), ...(e.place ? { place: e.place } : {}), ...(e.quote ? { quote: e.quote } : {}),
    }));
    for (const s of ch.states) p.stateChanges.push({ id: newId(), character: s.character, chapter: id, state: s.state, note: s.note || "" });
  }
  for (const c of chars.values()) {
    // earlier names stay searchable in the bible, as aliases readers learned when the name was in use
    for (const n of c.names!.slice(0, -1)) if (n.name !== c.name && !c.aliases.includes(n.name)) { c.aliases.push(n.name); c.aliasFrom![n.name] = n.chapter; }
    if (c.names!.length < 2) delete c.names;
    if (!Object.keys(c.aliasFrom!).length) delete c.aliasFrom;
  }
  p.characters = [...chars.values()];
  p.places = [...places.values()];
  p.relationships = [...rels.values()];
  p.reveals = story.reveals.map((r) => ({ id: newId(), chapter: chId(r.chapter), from: r.from, to: r.into, text: r.text }));
  addDemoExtras(p);
  return p;
}

/** a demo's hand-written lore, plot threads and character details; only ever fills sections the demo has left empty */
export function addDemoExtras(p: Project): boolean {
  const extra = p.demoOf ? DEMO_EXTRAS[p.demoOf] : undefined;
  if (!extra) return false;
  const chapters = new Set(p.chapters.map((c) => c.id));
  const cast = new Set(p.characters.map((c) => c.id));
  let changed = false;
  if (!p.lore.length && extra.lore.length) { p.lore = structuredClone(extra.lore); changed = true; }
  if (!p.facts?.length && extra.facts?.length) {
    p.facts = structuredClone(extra.facts).filter((f) => chapters.has(f.chapter) && cast.has(f.character));
    changed = true;
  }
  if (!p.threads?.length && extra.threads.length) {
    p.threads = structuredClone(extra.threads)
      .filter((t) => chapters.has(t.opened))
      .map((t) => ({
        ...t,
        characters: t.characters.filter((c) => cast.has(c)),
        beats: t.beats.filter((b) => chapters.has(b.chapter)),
        ...(t.resolved && !chapters.has(t.resolved) ? { resolved: undefined, resolution: undefined } : {}),
      }));
    changed = true;
  }
  return changed;
}
