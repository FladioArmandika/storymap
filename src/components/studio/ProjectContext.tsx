"use client";
import { chapterLabelAt } from "@/lib/books";
import { createContext, useCallback, useContext, useMemo } from "react";
import { updateProject, useProject } from "@/lib/db";
import type { Project } from "@/lib/types";

interface Ctx {
  project: Project;
  /** change the project: `fn` gets a copy to mutate, which is then saved */
  update: (fn: (p: Project) => void) => Promise<void>;
}

const ProjectCtx = createContext<Ctx | null>(null);

export function ProjectProvider({ id, children, fallback }: { id: string; children: React.ReactNode; fallback: React.ReactNode }) {
  const project = useProject(id);
  const update = useCallback((fn: (p: Project) => void) => updateProject(id, fn), [id]);
  const value = useMemo(() => (project ? { project, update } : null), [project, update]);
  if (project === undefined) return <>{fallback}</>;
  if (!value) return <NotFound />;
  return <ProjectCtx.Provider value={value}>{children}</ProjectCtx.Provider>;
}

function NotFound() {
  return (
    <div className="empty" style={{ paddingTop: 120 }}>
      <p>This story isn’t in this browser. Projects are saved on the device they were made on.</p>
      <p><a className="btn" href="/studio/">All your stories</a></p>
    </div>
  );
}

export function useStudio(): Ctx {
  const ctx = useContext(ProjectCtx);
  if (!ctx) throw new Error("useStudio outside a project");
  return ctx;
}

/** the chapter's number as the book shows it */
export function chapterLabel(p: Project, chapterId: string | undefined): string {
  const i = p.chapters.findIndex((c) => c.id === chapterId);
  if (i < 0) return "–";
  return chapterLabelAt(p, i);
}

export function chapterIndex(p: Project, chapterId: string | undefined): number {
  return p.chapters.findIndex((c) => c.id === chapterId);
}
