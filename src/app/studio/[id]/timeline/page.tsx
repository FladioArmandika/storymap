"use client";
import { chapterLabelAt } from "@/lib/books";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { confirmDelete, sortCharacters } from "@/components/studio/fields";
import { snapshot } from "@/lib/db";
import { newId } from "@/lib/ids";
import { durationLabel, formatStoryDate, parseStoryDate, spanLabel, storyTime, type LabelStyle, type PlacedChapter } from "@/lib/storytime";
import type { Chapter, Project, StoryEvent } from "@/lib/types";
import { EventRow, LookupCtx, type Lookups, type RowActions } from "./EventRow";
import { StoryStrip, type StripChapter } from "./StoryStrip";
import "./timeline.css";

export default function TimelinePage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const who = params.get("who") || "";
  const at = params.get("at") || "";
  const turning = params.get("tp") === "1";
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim().toLowerCase());
  const [quotes, setQuotes] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const filtering = !!(who || at || turning || query);

  const setParam = useCallback((key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value); else next.delete(key);
    const s = next.toString();
    router.replace(s ? `?${s}` : "?", { scroll: false });
  }, [params, router]);

  // names and colours, rebuilt only when characters or places change, so editing an event redraws one row
  const lookSig = JSON.stringify([project.characters.map((c) => [c.id, c.name, c.short, c.color]), project.places.map((p) => [p.id, p.name])]);
  const look = useMemo<Lookups>(() => ({
    projectId: project.id,
    chars: new Map(project.characters.map((c) => [c.id, { name: c.name, short: c.short || shortName(c.name), color: c.color }])),
    places: new Map(project.places.map((p) => [p.id, p.name])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lookSig, project.id]);

  const byChapter = useMemo(() => {
    const m = new Map<string, StoryEvent[]>();
    for (const c of project.chapters) m.set(c.id, []);
    for (const e of project.events) m.get(e.chapter)?.push(e);
    for (const list of m.values()) list.sort((a, b) => a.order - b.order);
    return m;
  }, [project.chapters, project.events]);

  const time = useMemo(() => storyTime(project.chapters.map((c) => ({
    id: c.id, dateStart: c.dateStart, dateEnd: c.dateEnd, eventDates: (byChapter.get(c.id) || []).map((e) => e.date),
  }))), [project.chapters, byChapter]);
  const style: LabelStyle = { hasYears: time.hasYears, yearWord: time.yearWord, dayCounts: time.dayCounts, origin: time.origin };

  const matches = useCallback((e: StoryEvent) => {
    if (who && !e.characters.includes(who)) return false;
    if (at && e.place !== at) return false;
    if (turning && e.weight !== 3) return false;
    if (query) {
      const hay = [e.text, e.quote, e.date, e.place && look.places.get(e.place), ...e.characters.map((c) => look.chars.get(c)?.name)].join(" ").toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }, [who, at, turning, query, look]);

  const view = useMemo(() => project.chapters.map((c, i) => {
    const all = byChapter.get(c.id) || [];
    const shown = filtering ? all.filter((e) => matches(e) || e.id === editing) : all;
    const where = who ? project.presence.filter((x) => x.chapter === c.id && x.character === who).sort((a, b) => a.order - b.order) : [];
    const here = at ? [...new Set(project.presence.filter((x) => x.chapter === c.id && x.place === at).map((x) => x.character))] : [];
    const titleHit = !!query && `${c.title} ${c.summary}`.toLowerCase().includes(query);
    const empty = filtering && shown.length === 0 && where.length === 0 && here.length === 0 && !titleHit;
    return { c, i, all, shown, where, here, empty };
  }), [project.chapters, project.presence, byChapter, filtering, matches, editing, who, at, query]);

  const shownCount = view.reduce((n, v) => n + v.shown.filter((e) => e.id !== editing || matches(e)).length, 0);
  const turningCount = project.events.filter((e) => e.weight === 3).length;

  const strip = useMemo<StripChapter[]>(() => project.chapters.map((c, i) => {
    const evs = byChapter.get(c.id) || [];
    return {
      id: c.id, label: chapterLabelAt(project, i), title: c.title, events: evs.length,
      turns: evs.flatMap((e, k) => (e.weight === 3 ? [(k + 0.5) / evs.length] : [])),
    };
  }), [project.chapters, byChapter]);
  const dimSig = filtering ? view.filter((v) => v.empty).map((v) => v.c.id).join() : "";
  const dim = useMemo(() => (dimSig ? new Set(dimSig.split(",")) : null), [dimSig]);

  const pick = useCallback((id: string) => {
    const el = document.getElementById(`ch-${id}`);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    el.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    setCurrent(id);
  }, []);

  // ?ch=<id> opens the timeline at that chapter
  const jumped = useRef(false);
  useEffect(() => {
    const ch = params.get("ch");
    if (ch && !jumped.current) { jumped.current = true; requestAnimationFrame(() => document.getElementById(`ch-${ch}`)?.scrollIntoView({ block: "start" })); }
  }, [params]);

  // the chapter in view, lit on the strip
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setCurrent((top.target as HTMLElement).dataset.ch || null);
    }, { rootMargin: "-20% 0px -70% 0px" });
    root.querySelectorAll("[data-ch]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [view.length, filtering]);

  const actions = useMemo<RowActions>(() => ({
    edit: (id) => setEditing(id),
    filterPlace: (id) => setParam("at", id),
    move: async (id, dir) => {
      await update((p) => {
        const e = p.events.find((x) => x.id === id);
        if (!e) return;
        const list = p.events.filter((x) => x.chapter === e.chapter).sort((a, b) => a.order - b.order);
        const i = list.indexOf(e);
        const j = i + dir;
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        list.forEach((x, k) => { x.order = k + 1; });
      });
      // the row moves in the page; keep the keyboard on the button that moved it
      requestAnimationFrame(() => {
        const same = document.getElementById(`tl-ev-${id}-${dir < 0 ? "up" : "down"}`) as HTMLButtonElement | null;
        (same && !same.disabled ? same : document.getElementById(`tl-ev-${id}-${dir < 0 ? "down" : "up"}`))?.focus();
      });
    },
    remove: async (id) => {
      if (!confirmDelete("this event")) return;
      await snapshot(project.id, "Before deleting an event");
      await update((p) => {
        const e = p.events.find((x) => x.id === id);
        p.events = p.events.filter((x) => x.id !== id);
        if (e) p.events.filter((x) => x.chapter === e.chapter).sort((a, b) => a.order - b.order).forEach((x, k) => { x.order = k + 1; });
      });
      setEditing((cur) => (cur === id ? null : cur));
    },
  }), [update, project.id, setParam]);

  const add = useCallback(async (chapter: string) => {
    const id = newId();
    await update((p) => {
      const order = Math.max(0, ...p.events.filter((e) => e.chapter === chapter).map((e) => e.order)) + 1;
      p.events.push({ id, chapter, order, text: "", characters: who ? [who] : [], weight: 2, ...(at ? { place: at } : {}) });
    });
    setEditing(id);
  }, [update, who, at]);

  const clear = () => { setQ(""); router.replace("?", { scroll: false }); };
  const following = who ? project.characters.find((c) => c.id === who) : undefined;
  const atPlace = at ? project.places.find((p) => p.id === at) : undefined;

  return (
    <div className="page tl-page">
      <div className="page-head">
        <div>
          <h1>Timeline</h1>
          <p>The whole story, chapter by chapter: what happens, when, where and to whom. Double-click an event to edit it.</p>
        </div>
        <p className="tl-totals">
          <b>{project.events.length}</b> events<span aria-hidden> · </span><b>{turningCount}</b> turning points<span aria-hidden> · </span><b>{project.chapters.length}</b> chapters
        </p>
      </div>

      {project.chapters.length > 0 && <StoryStrip chapters={strip} time={time} dim={dim} current={current} onPick={pick} />}

      <div className="tl-filters" role="search" aria-label="Filter the timeline">
        <input className="input tl-search" type="search" placeholder="Search events, quotes, names" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" />
        <select className="select" value={who} onChange={(e) => setParam("who", e.target.value)} aria-label="Follow one character">
          <option value="">Everyone</option>
          {sortCharacters(project.characters).map((c) => <option key={c.id} value={c.id}>Follow {c.name}</option>)}
        </select>
        <select className="select" value={at} onChange={(e) => setParam("at", e.target.value)} aria-label="Only events at one place">
          <option value="">Everywhere</option>
          {[...project.places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>At {p.name}</option>)}
        </select>
        <button type="button" className={`btn small tl-toggle${turning ? " on" : ""}`} aria-pressed={turning} onClick={() => setParam("tp", turning ? "" : "1")}>
          <span className="tl-toggle-node" aria-hidden />Turning points
        </button>
        <button type="button" className={`btn small tl-toggle${quotes ? " on" : ""}`} aria-pressed={quotes} onClick={() => setQuotes(!quotes)}>Quotes</button>
        <span className="tl-count" aria-live="polite">
          {filtering ? <>{shownCount} of {project.events.length}</> : null}
        </span>
        {filtering && <button type="button" className="btn small ghost" onClick={clear}>Clear</button>}
      </div>

      {following && (
        <p className="notice tl-following">
          <span className="dot" style={{ "--c": following.color } as React.CSSProperties} />
          Following <Link href={`/studio/${project.id}/characters/?c=${following.id}`}>{following.name}</Link> through the book: their events, and where they are in each chapter.
        </p>
      )}
      {atPlace && !following && <p className="notice tl-following">Everything that happens at <b>{atPlace.name}</b>, and who is there.</p>}

      {project.chapters.length === 0 ? (
        <p className="empty card">No chapters yet. Add one in the Manuscript, then give it events here.</p>
      ) : (
        <LookupCtx.Provider value={look}>
          <ol className="tl" ref={listRef}>
            {groupEmpty(view).map((g) => g.kind === "skip" ? (
              <li key={`skip-${g.from.c.id}`} className="tl-skip">
                {g.from === g.to ? `Chapter ${chapterLabel(project, g.from.c.id)}` : `Chapters ${chapterLabel(project, g.from.c.id)}–${chapterLabel(project, g.to.c.id)}`}
                <span> · {following && !query && !turning && !at ? `${shortName(following.name)} isn’t in ${g.from === g.to ? "this chapter" : "these chapters"}` : "nothing matches"}</span>
              </li>
            ) : (
              <ChapterBand
                key={g.v.c.id} project={project} v={g.v} placed={time.chapters[g.v.i] ?? null}
                prev={prevPlaced(time.chapters, g.v.i)} style={style} timeMode={time.mode}
                editing={editing} quotes={quotes} query={query} who={who} at={at} filtering={filtering} actions={actions} onAdd={add}
              />
            ))}
          </ol>
        </LookupCtx.Provider>
      )}
    </div>
  );
}

type ChapterView = { c: Chapter; i: number; all: StoryEvent[]; shown: StoryEvent[]; where: Project["presence"]; here: string[]; empty: boolean };

const HONORIFICS = /^(mr|mrs|ms|miss|dr|sir|lady|lord|captain|count|countess|professor|father|mother|sister|brother|king|queen|prince|princess|aunt|uncle)\.?$/i;
/** what a chip calls someone without a short label: "Lucy", "Mr. Swales", "Dr. Seward" */
function shortName(name: string): string {
  const w = name.trim().split(/\s+/);
  if (/^(the|a|an)$/i.test(w[0])) return name;
  if (w.length <= 2 && (HONORIFICS.test(w[0]) || w.length === 1)) return name;
  if (HONORIFICS.test(w[0])) return w.includes("of") ? name : `${w[0]} ${w[w.length - 1]}`;
  return w[0];
}

/** runs of chapters with nothing to show fold into one quiet line */
function groupEmpty(view: ChapterView[]) {
  const out: ({ kind: "ch"; v: ChapterView } | { kind: "skip"; from: ChapterView; to: ChapterView })[] = [];
  for (const v of view) {
    const last = out[out.length - 1];
    if (!v.empty) out.push({ kind: "ch", v });
    else if (last?.kind === "skip") last.to = v;
    else out.push({ kind: "skip", from: v, to: v });
  }
  return out;
}

function prevPlaced(list: (PlacedChapter | null)[], i: number): PlacedChapter | null {
  for (let k = i - 1; k >= 0; k--) if (list[k]) return list[k];
  return null;
}

const ChapterBand = memo(function ChapterBand({
  project, v, placed, prev, style, timeMode, editing, quotes, query, who, at, filtering, actions, onAdd,
}: {
  project: Project; v: ChapterView; placed: PlacedChapter | null; prev: PlacedChapter | null; style: LabelStyle; timeMode: "dates" | "order";
  editing: string | null; quotes: boolean; query: string; who: string; at: string; filtering: boolean;
  actions: RowActions; onAdd: (chapter: string) => void;
}) {
  const { c, i, all, shown, where, here } = v;
  const label = chapterLabelAt(project, i);
  const ms = `/studio/${project.id}/manuscript/?ch=${c.id}`;
  const chars = `/studio/${project.id}/characters/?c=`;
  const name = (id: string) => project.characters.find((k) => k.id === id);
  const place = (id: string) => project.places.find((p) => p.id === id)?.name || "somewhere unnamed";
  const states = project.stateChanges.filter((s) => s.chapter === c.id && (!who || s.character === who));
  const pov = c.pov.map(name).filter(Boolean);
  const dates = chapterDates(c, placed, style);
  const trail = where.map((x) => x.place).filter((p, k, a) => p !== a[k - 1]);

  return (
    <li className="tl-ch" id={`ch-${c.id}`} data-ch={c.id}>
      {timeMode === "dates" && !filtering && placed && prev && <Passage placed={placed} prev={prev} style={style} />}
      <header className="tl-ch-head">
        <Link className="tl-ch-num" href={ms} aria-label={`Open chapter ${label} in the manuscript`}>{label}</Link>
        <div className="tl-ch-main">
          <div className="tl-ch-meta">
            <span>Chapter {label}</span>
            {dates && <span>{dates}</span>}
            <span>{all.length} {all.length === 1 ? "event" : "events"}</span>
          </div>
          <h2 tabIndex={-1}><Link href={ms}>{c.title || `Chapter ${label}`}</Link></h2>
          {c.summary && <p className="tl-ch-summary">{c.summary}</p>}
          {pov.length > 0 && <p className="tl-ch-pov">Told by {pov.map((k, n) => <span key={k!.id}>{n > 0 && (n === pov.length - 1 ? " and " : ", ")}<Link href={`${chars}${k!.id}`}>{k!.name}</Link></span>)}</p>}
          {trail.length > 0 && (
            <p className="tl-where"><span className="tl-where-k">Where</span>{trail.map((p, k) => <span key={k}>{k > 0 && <span className="tl-arrow" aria-label="then"> → </span>}<button type="button" className="tl-ev-place" onClick={() => actions.filterPlace(p)}>{place(p)}</button></span>)}</p>
          )}
          {here.length > 0 && (
            <p className="tl-where"><span className="tl-where-k">Here</span>{here.map((id, k) => <span key={id}>{k > 0 && ", "}<Link href={`${chars}${id}`}>{name(id)?.name || id}</Link></span>)}</p>
          )}
          {states.length > 0 && (
            <ul className="tl-states" aria-label="Changes of state">
              {states.map((s) => {
                const look = project.states[s.state] || "normal";
                return (
                  <li key={s.id} className={`tl-state ${look}`} title={s.note || undefined}>
                    {look === "gone" && <span aria-hidden>† </span>}
                    <Link href={`${chars}${s.character}`}>{name(s.character)?.short || name(s.character)?.name || s.character}</Link>
                    <span className="tl-state-word">{s.state}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </header>
      {shown.length > 0 ? (
        <ol className="tl-events">
          {shown.map((e) => {
            const k = all.indexOf(e);
            return (
              <EventRow
                key={e.id} e={e} editing={editing === e.id} first={k === 0} last={k === all.length - 1}
                showQuote={quotes} query={query} follow={who} actions={actions}
              />
            );
          })}
        </ol>
      ) : !filtering ? (
        <p className="tl-none">No events yet in this chapter.</p>
      ) : null}
      {(!filtering || who || at) && (
        <button type="button" className="tl-add" onClick={() => onAdd(c.id)}>
          <span aria-hidden>+</span> Add an event to chapter {label}
        </button>
      )}
    </li>
  );
});

/** the story time between this chapter and the one before: time passing, or a step back */
function Passage({ placed, prev, style }: { placed: PlacedChapter; prev: PlacedChapter; style: LabelStyle }) {
  if (placed.flashback) return <div className="tl-pass back"><span>Back to {spanLabel(placed.start, placed.start, style)}, {durationLabel(prev.start - placed.start)} earlier</span></div>;
  if (placed.overlap) return <div className="tl-pass overlap"><span>Goes back to {spanLabel(placed.start, placed.start, style)}</span></div>;
  if (placed.gap >= 2) return <div className="tl-pass"><span>{durationLabel(placed.gap)} pass</span></div>;
  return null;
}

/** the chapter's dates as the writer wrote them, made compact when they're plain calendar days */
function chapterDates(c: Chapter, placed: PlacedChapter | null, style: LabelStyle): string {
  const a = c.dateStart?.trim(), b = c.dateEnd?.trim();
  if (!a && !b) return "";
  const pa = parseStoryDate(a), pb = parseStoryDate(b);
  const exact = (d: ReturnType<typeof parseStoryDate>) => !!d && d.precision === "day" && d.dayCount === undefined;
  if (placed && exact(pa) && (!b || exact(pb))) return spanLabel(placed.start, placed.end, style);
  const fa = formatStoryDate(a), fb = formatStoryDate(b);
  return fa && fb && fa !== fb ? `${fa} – ${fb}` : fa || fb;
}
