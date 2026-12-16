"use client";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { ProjectProvider, useStudio } from "@/components/studio/ProjectContext";
import { Mark } from "@/components/Mark";
import { BookReaderProvider, ReaderStatus } from "@/components/studio/ai/BookReader";
import { issuesOf } from "@/lib/continuity";
import "../studio.css";

const NAV: { href: string; label: string; count?: (p: ReturnType<typeof useStudio>["project"]) => number | string }[] = [
  { href: "", label: "Overview" },
  { href: "manuscript", label: "Manuscript", count: (p) => p.chapters.length },
  { href: "characters", label: "Characters", count: (p) => p.characters.length },
  { href: "places", label: "Places", count: (p) => p.places.length },
  { href: "relationships", label: "Relationships", count: (p) => p.relationships.length },
  { href: "timeline", label: "Timeline", count: (p) => p.events.length },
  { href: "threads", label: "Plot threads", count: (p) => (p.threads || []).filter((t) => !t.resolved && !t.leaveOpen).length },
  { href: "lore", label: "Lore", count: (p) => p.lore.length },
  { href: "map", label: "Story map" },
  { href: "continuity", label: "Continuity", count: (p) => issuesOf(p, p.dismissed).filter((i) => i.level !== "info").length || "" },
  { href: "ask", label: "Ask the bible" },
  { href: "publish", label: "Publish" },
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
  return (
    <nav className="sidebar" aria-label="Story bible">
      <Link className="side-home" href="/studio/" aria-label="All your stories"><Mark /> <span>Studio</span></Link>
      <div className="side-title" title={project.title}>{project.title || "Untitled"}</div>
      {project.demoOf && <div className="side-demo">Demo from the classics</div>}
      <ul>
        {NAV.map((n) => {
          const c = n.count?.(project);
          return (
            <li key={n.href}>
              <Link href={`${base}${n.href ? n.href + "/" : ""}`} className={section === n.href ? "on" : ""} aria-current={section === n.href ? "page" : undefined}>
                <span>{n.label}</span>
                {c !== undefined && c !== "" && <span className={`side-count${n.href === "continuity" ? " warn" : ""}`}>{c}</span>}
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
