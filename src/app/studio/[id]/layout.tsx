"use client";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { ProjectProvider, useStudio } from "@/components/studio/ProjectContext";
import { Monogram } from "@/components/Wordmark";
import { BookReaderProvider, ReaderStatus } from "@/components/studio/ai/BookReader";
import { issuesOf } from "@/lib/continuity";
import "../studio.css";

const NAV: { href: string; label: string; count?: (p: ReturnType<typeof useStudio>["project"]) => number | string }[] = [
  { href: "", label: "Overview" },
  { href: "manuscript", label: "Manuscript", count: (p) => p.chapters.length },
  { href: "outline", label: "Outline" },
  { href: "characters", label: "Characters", count: (p) => p.characters.length },
  { href: "appearances", label: "Appearances" },
  { href: "places", label: "Places", count: (p) => p.places.length },
  { href: "relationships", label: "Relationships", count: (p) => p.relationships.length },
  { href: "timeline", label: "Timeline", count: (p) => p.events.length },
  { href: "threads", label: "Plot threads", count: (p) => (p.threads || []).length },
  { href: "lore", label: "Lore", count: (p) => p.lore.length },
  { href: "map", label: "Story map" },
  { href: "continuity", label: "Continuity", count: (p) => issuesOf(p, p.dismissed).filter((i) => i.level !== "info").length || "" },
  { href: "ask", label: "Ask the bible" },
  { href: "publish", label: "Publish" },
  { href: "export", label: "Export" },
  { href: "settings", label: "Settings" },
];

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return (
    <ProjectProvider id={id} fallback={<div className="studio-loading">Opening your story…</div>}>
      <BookReaderProvider id={id}>
        <div className="studio">
          <Sidebar id={id} />
          <main className="studio-main">{children}</main>
        </div>
      </BookReaderProvider>
    </ProjectProvider>
  );
}

function Sidebar({ id }: { id: string }) {
  const { project } = useStudio();
  const path = usePathname();
  const base = `/studio/${id}/`;
  const section = path.startsWith(base) ? path.slice(base.length).split("/")[0] : "";
  const list = useRef<HTMLUListElement>(null);
  useSlidingHighlight(list, section);
  return (
    <nav className="sidebar" aria-label="Story bible">
      <Link className="side-home" href="/studio/" aria-label="All your stories"><Monogram size={20} /> <span>Studio</span></Link>
      <div className="side-title" title={project.title}>{project.title || "Untitled"}</div>
      {project.demoOf && <div className="side-demo">Demo from the classics</div>}
      <ul ref={list}>
        <li className="side-ind" aria-hidden="true" role="presentation" />
        {NAV.map((n) => {
          const c = n.count?.(project);
          return (
            <li key={n.href}>
              <Link href={`${base}${n.href ? n.href + "/" : ""}`} className={section === n.href ? "on" : ""} aria-current={section === n.href ? "page" : undefined}>
                <span>{n.label}</span>
                {c !== undefined && c !== "" && <Count value={c} warn={n.href === "continuity"} />}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="side-foot">
        <ReaderStatus id={id} />
        <span className="faint">Saved in this browser</span>
        {project.publication && <a href={project.publication.url} target="_blank" rel="noopener">Published ↗</a>}
      </div>
    </nav>
  );
}

/** a count that flashes when it changes after the first render, so the bible visibly fills as Claude reads */
function Count({ value, warn }: { value: number | string; warn?: boolean }) {
  const [prev, setPrev] = useState(value);
  const [bumps, setBumps] = useState(0);
  if (prev !== value) { setPrev(value); setBumps((b) => b + 1); }
  return <span key={bumps} className={`side-count${warn ? " warn" : ""}${bumps ? " bump" : ""}`}>{value}</span>;
}

/** one highlight that slides to the open section, instead of the old one vanishing and a new one appearing */
function useSlidingHighlight(list: React.RefObject<HTMLUListElement | null>, section: string) {
  const placed = useRef(false);
  useLayoutEffect(() => {
    const ul = list.current;
    const ind = ul?.querySelector<HTMLElement>(".side-ind");
    if (!ul || !ind) return;
    let at = "";
    const place = (animate: boolean) => {
      const a = ul.querySelector<HTMLElement>("a.on");
      if (!a) { ind.classList.remove("ready"); at = ""; return; }
      const r = a.getBoundingClientRect(), u = ul.getBoundingClientRect();
      const box = [r.left - u.left + ul.scrollLeft, r.top - u.top + ul.scrollTop, r.width, r.height];
      const next = box.join();
      if (next === at) return;
      at = next;
      ind.classList.toggle("moves", animate);
      (["--x", "--y", "--w", "--h"] as const).forEach((k, i) => ind.style.setProperty(k, `${box[i]}px`));
      ind.classList.add("ready");
      ul.classList.add("has-ind");
    };
    place(placed.current);
    // on a phone the sections scroll sideways: bring the open one into view
    const a = ul.querySelector<HTMLElement>("a.on");
    if (a && ul.scrollWidth > ul.clientWidth) {
      const left = a.offsetLeft - (ul.clientWidth - a.offsetWidth) / 2;
      ul.scrollTo({ left, behavior: placed.current && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    }
    placed.current = true;
    // the layout shifts under it (the phone layout, a count growing): follow, without the slide
    const ro = new ResizeObserver(() => place(false));
    ro.observe(ul);
    ul.querySelectorAll("a").forEach((a) => ro.observe(a));
    return () => ro.disconnect();
  }, [list, section]);
}
