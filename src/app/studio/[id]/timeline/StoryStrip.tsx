"use client";
import { memo, useEffect, useRef, useState } from "react";
import { durationLabel, spanLabel, storyAxis, ticks, type LabelStyle, type StoryTime } from "@/lib/storytime";

export interface StripChapter {
  id: string;
  /** "4", or the book's own label */
  label: string;
  title: string;
  events: number;
  /** where its turning points fall, 0..1 through the chapter */
  turns: number[];
}

/** the compact band of story time above the timeline: each chapter's span, so gaps, overlaps and flashbacks show */
export const StoryStrip = memo(function StoryStrip({
  chapters, time, dim, current, onPick,
}: {
  chapters: StripChapter[];
  time: StoryTime;
  /** chapters with nothing that matches the filters */
  dim: Set<string> | null;
  current: string | null;
  onPick: (id: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // how many axis labels fit depends on how wide the strip is
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [time.mode]);
  const style: LabelStyle = { hasYears: time.hasYears, yearWord: time.yearWord, dayCounts: time.dayCounts, origin: time.origin };
  const name = (c: StripChapter) => `Chapter ${c.label}${c.title ? `: ${c.title}` : ""}`;

  if (time.mode === "order") {
    const total = chapters.reduce((n, c) => n + Math.max(1, c.events), 0);
    const h = hover != null ? chapters[hover] : null;
    return (
      <section className="tl-strip" aria-label="Chapters in reading order">
        <div className="tl-strip-head">
          <h2 className="section-label">Reading order</h2>
          <span className="tl-strip-note">
            {time.dated > 0 ? `Only ${time.dated} of ${chapters.length} chapters have dates, so this shows reading order, sized by events.` : "Sized by events."}
            {" "}Date chapters (“1893-05-03”, “3 May”, “Year 3, spring”) to see story time.
          </span>
        </div>
        <div className="tl-strip-order" onMouseLeave={() => setHover(null)}>
          {chapters.map((c, i) => (
            <button
              key={c.id} type="button"
              className={`tl-strip-seg${current === c.id ? " on" : ""}${dim?.has(c.id) ? " dim" : ""}`}
              style={{ flexGrow: Math.max(1, c.events), flexBasis: 0 }}
              aria-label={`${name(c)}, ${c.events} events`}
              onClick={() => onPick(c.id)} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            >
              {Math.max(1, c.events) / total > 0.025 && <span className="tl-strip-seg-n">{c.label}</span>}
              {c.turns.map((t, k) => <i key={k} className="tl-strip-turn" style={{ left: `${t * 100}%` }} />)}
            </button>
          ))}
        </div>
        <p className="tl-strip-readout" aria-hidden>
          {h ? <><b>{name(h)}</b> · {h.events} {h.events === 1 ? "event" : "events"}{h.turns.length > 0 && <> · {h.turns.length} turning {h.turns.length === 1 ? "point" : "points"}</>}</>
            : <>{chapters.length} chapters · {chapters.reduce((n, c) => n + c.events, 0)} events</>}
        </p>
      </section>
    );
  }

  const span = Math.max(1, time.max - time.min + 1);
  const n = chapters.length;
  const placedSpans = time.chapters.filter((c): c is NonNullable<typeof c> => !!c);
  const axis = storyAxis(placedSpans, time.min, time.max);
  const x = (d: number) => axis.x(d) * 100;
  // ticks for each stretch drawn to scale, a few per stretch in proportion to its width
  const marks = axis.segments.flatMap((sg) => (sg.to - sg.from > 1
    ? ticks(sg.from, sg.to - 1, style, Math.max(1, Math.floor((width / 75) * (sg.x1 - sg.x0))))
    : []));
  const rowH = Math.max(2.5, Math.min(10, 170 / n));
  const height = rowH * n;
  const placed = time.chapters;
  const backs = placed.filter((c) => c?.flashback).length;
  const overlaps = placed.filter((c) => c?.overlap).length;
  const longest = placed.reduce<{ gap: number; i: number } | null>((m, c) => (c && c.gap > (m?.gap ?? 0) ? { gap: c.gap, i: c.index } : m), null);
  const undated = n - time.dated;
  // the reading path: from each chapter's start to the next one's, so a step back in time shows as a line running left
  const path = placed
    .map((c, i) => (c ? `${x(c.start)},${(i + 0.5) * rowH}` : null))
    .filter(Boolean)
    .join(" ");
  const h = hover != null ? chapters[hover] : null;
  const hp = hover != null ? placed[hover] : null;

  return (
    <section className="tl-strip" aria-label="Story time">
      <div className="tl-strip-head">
        <h2 className="section-label">Story time</h2>
        <span className="tl-strip-note">Left to right: when it happens. Top to bottom: the order you tell it.</span>
      </div>
      <div className="tl-strip-plot" ref={plot} style={{ height }} onMouseLeave={() => setHover(null)}>
        <div className="tl-strip-grid" aria-hidden>
          {marks.map((t) => <i key={t.day} className={t.major ? "major" : ""} style={{ left: `${x(t.day)}%` }} />)}
        </div>
        {axis.breaks.map((b) => <div key={b.from} className="tl-strip-break" style={{ left: `${b.x0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%` }} aria-hidden />)}
        <svg className="tl-strip-path" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
          <polyline points={path} vectorEffect="non-scaling-stroke" />
        </svg>
        {chapters.map((c, i) => {
          const p = placed[i];
          if (!p) return null;
          const cls = ["tl-strip-bar", p.flashback ? "back" : p.overlap ? "overlap" : "", current === c.id ? "on" : "", dim?.has(c.id) ? "dim" : ""].filter(Boolean).join(" ");
          return (
            <button
              key={c.id} type="button" className={cls}
              style={{ left: `${x(p.start)}%`, width: `${x(p.end + 1) - x(p.start)}%`, top: i * rowH, height: rowH }}
              aria-label={`${name(c)}, ${spanLabel(p.start, p.end, style)}${p.flashback ? ", a flashback" : p.overlap ? ", goes back in time" : ""}`}
              onClick={() => onPick(c.id)} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            >
              <span />
            </button>
          );
        })}
      </div>
      <div className="tl-strip-axis" aria-hidden>
        <div className="tl-strip-ticks">
          {marks.map((t) => (
            <span key={t.day} className={t.major ? "major" : ""} style={{ left: `${x(t.day)}%` }}>{t.label}</span>
          ))}
        </div>
        {axis.breaks.map((b) => (
          <span key={`b${b.from}`} className="tl-strip-skip" style={{ left: `${((b.x0 + b.x1) / 2) * 100}%` }} title={`${durationLabel(b.to - b.from)} with no chapter, squeezed`}>
            {durationLabel(b.to - b.from).replace(/ (\w)\w*$/, "$1")}
          </span>
        ))}
      </div>
      <p className="tl-strip-readout" aria-hidden>
        {h && hp ? (
          <><b>{name(h)}</b> · {spanLabel(hp.start, hp.end, style)}
            {hp.flashback && <span className="tl-gold"> · flashback</span>}
            {hp.overlap && <span className="tl-sky"> · goes back in time</span>}
            {hp.gap > 1 && <> · {durationLabel(hp.gap)} after the chapter before</>}</>
        ) : h ? (
          <><b>{name(h)}</b> · no dates</>
        ) : (
          <>
            {spanLabel(time.min, time.max, style)} · {durationLabel(span)} of story time
            {backs > 0 && <> · <span className="tl-gold">{backs} {backs === 1 ? "flashback" : "flashbacks"}</span></>}
            {overlaps > 0 && <> · <span className="tl-sky">{overlaps} {overlaps === 1 ? "chapter goes" : "chapters go"} back in time</span></>}
            {longest && longest.gap > 1 && <> · longest gap {durationLabel(longest.gap)}, before chapter {chapters[longest.i].label}</>}
            {undated > 0 && <> · {undated} undated</>}
          </>
        )}
      </p>
    </section>
  );
});
