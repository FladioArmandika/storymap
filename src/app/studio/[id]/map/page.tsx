"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { toViewerStory } from "@/lib/convert";
import { PublishTabs } from "@/components/studio/PublishTabs";

/** the story as readers will see it: the classics' viewer, framed, fed the project as it is edited */
export default function MapPage() {
  const { project } = useStudio();
  const [onlyPublished, setOnlyPublished] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const base = `/studio/${project.id}/`;

  const story = useMemo(() => toViewerStory(project, { publishedOnly: onlyPublished }), [project, onlyPublished]);
  const json = useMemo(() => JSON.stringify(story), [story]);
  const latest = useRef(story);
  latest.current = story;
  const chapter = useRef<number | undefined>(undefined);

  const unplaced = project.places.filter((p) => (project.mapMode === "image" ? p.x == null || p.y == null : p.lat == null || p.lon == null)).length;
  const published = project.chapters.filter((c) => c.published).length;
  const empty = story.chapters.length === 0 || (project.chapters.length === 1 && !project.characters.length && !project.places.length);

  // the frame asks for the story when it is ready; send what the studio has now
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const w = frame.current?.contentWindow;
      if (e.origin !== location.origin || !w || e.source !== w || e.data?.type !== "kenning:ready") return;
      w.postMessage({ type: "kenning:story", story: latest.current, chapter: chapter.current }, location.origin);
      setLoaded(true);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);

  // after an edit, draw again at the chapter the writer was looking at
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => {
      const w = frame.current?.contentWindow;
      if (!w) return;
      try {
        const m = /ch=(\d+)/.exec(w.location.hash);
        if (m) chapter.current = Math.min(Number(m[1]), latest.current.chapters.length) || undefined;
        w.location.reload();
      } catch { /* the frame is mid-navigation: the next edit redraws it */ }
    }, 600);
    return () => clearTimeout(t);
  }, [json]);

  return (
    <div className="page map-page">
      <div className="page-head">
        <div>
          <h1>Publish</h1>
          <p>Your story as readers will see it, chapter by chapter, nothing ahead of the chapter they’re on. It redraws as you edit the bible.</p>
        </div>
        <div className="page-actions">
          <div className="seg" role="radiogroup" aria-label="Which chapters">
            <button role="radio" aria-checked={!onlyPublished} className={!onlyPublished ? "on" : ""} onClick={() => setOnlyPublished(false)}>Every chapter</button>
            <button role="radio" aria-checked={onlyPublished} className={onlyPublished ? "on" : ""} onClick={() => setOnlyPublished(true)}>Published only <span className="mono faint">{published}</span></button>
          </div>
        </div>
      </div>

      <PublishTabs base={base} at="map" />

      {unplaced > 0 && (
        <p className="notice" style={{ marginBottom: 14 }}>
          {unplaced} place{unplaced === 1 ? " has" : "s have"} no position yet, so {unplaced === 1 ? "it isn’t" : "they aren’t"} drawn. <Link href={`${base}places/`}>Pin {unplaced === 1 ? "it" : "them"} on the map</Link>.
        </p>
      )}

      {empty ? (
        <div className="empty card map-empty">
          {onlyPublished && project.chapters.length > 0 ? (
            <p>No chapter is published yet. Mark chapters published in the <Link href={`${base}manuscript/`}>Manuscript</Link> or on the <Link href={`${base}publish/`}>Publish</Link> page.</p>
          ) : (
            <p>The map draws what the bible holds: characters, where they go, who they know. Add some in <Link href={`${base}characters/`}>Characters</Link> and <Link href={`${base}places/`}>Places</Link>, or let Claude read a chapter in the <Link href={`${base}manuscript/`}>Manuscript</Link>.</p>
          )}
        </div>
      ) : (
        <div className={`map-frame${loaded ? " ready" : ""}`}>
          <iframe ref={frame} src="/studio/preview/" title={`${project.title || "Your story"} as readers see it`} />
        </div>
      )}
    </div>
  );
}
