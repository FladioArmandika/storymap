"use client";
// Projects live in the browser, in IndexedDB. Nothing leaves the device until the writer publishes or asks Claude.
import Dexie, { type Table } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { fromViewerStory } from "./convert";
import { newId } from "./ids";
import { DEFAULT_STATES, type Project, type ViewerStory } from "./types";

export interface Settings {
  key: string;
  value: unknown;
}

class StudioDB extends Dexie {
  projects!: Table<Project, string>;
  settings!: Table<Settings, string>;
  /** earlier versions of a project, for undo across sessions */
  snapshots!: Table<{ id?: number; projectId: string; at: number; label: string; data: Project }, number>;
  constructor() {
    // the app was called Storymap Studio when this database was made; renaming it would lose every writer's work
    super("storymap-studio");
    this.version(1).stores({ projects: "id, updatedAt", settings: "key", snapshots: "++id, projectId, at" });
  }
}

export const db = new StudioDB();

export function blankProject(title = "Untitled story"): Project {
  const now = Date.now();
  return {
    id: newId(), title, author: "", logline: "", genre: "", createdAt: now, updatedAt: now,
    mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: [{ id: newId(), title: "", text: "", summary: "", pov: [], published: false }],
    characters: [], places: [], relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [], threads: [],
  };
}

export async function createProject(p: Project = blankProject()): Promise<string> {
  await db.projects.put(p);
  return p.id;
}

/** applies `change` to a copy of the project and saves it */
export async function updateProject(id: string, change: (p: Project) => void): Promise<void> {
  await db.transaction("rw", db.projects, async () => {
    const p = await db.projects.get(id);
    if (!p) return;
    const draft = structuredClone(p);
    change(draft);
    draft.updatedAt = Date.now();
    await db.projects.put(draft);
  });
}

export async function deleteProject(id: string): Promise<void> {
  await db.transaction("rw", db.projects, db.snapshots, async () => {
    await db.projects.delete(id);
    await db.snapshots.where("projectId").equals(id).delete();
  });
}

export async function duplicateProject(id: string): Promise<string | undefined> {
  const p = await db.projects.get(id);
  if (!p) return;
  const now = Date.now();
  const copy: Project = { ...structuredClone(p), id: newId(), title: `${p.title} (copy)`, createdAt: now, updatedAt: now };
  delete copy.publication;
  return createProject(copy);
}

/** saves the project as it is now, so the writer can go back to it (before an AI change, before a big edit) */
export async function snapshot(id: string, label: string): Promise<number | undefined> {
  const p = await db.projects.get(id);
  if (!p) return;
  const key = await db.snapshots.add({ projectId: id, at: Date.now(), label, data: p });
  // keep the last 30
  const old = await db.snapshots.where("projectId").equals(id).sortBy("at");
  if (old.length > 30) await db.snapshots.bulkDelete(old.slice(0, old.length - 30).map((s) => s.id!));
  return key;
}

export async function restoreSnapshot(snapshotId: number): Promise<void> {
  const s = await db.snapshots.get(snapshotId);
  if (!s) return;
  await snapshot(s.projectId, "Before restoring an earlier version");
  await db.projects.put({ ...s.data, updatedAt: Date.now() });
}

/** a classic, with its chapter texts, as a project to explore and edit */
export async function importClassic(slug: string): Promise<string> {
  const story: ViewerStory = await fetch(`/classics/stories/${encodeURIComponent(slug)}.json`).then((r) => {
    if (!r.ok) throw new Error(`Couldn't load ${slug}`);
    return r.json();
  });
  const texts = await Promise.all(
    story.chapters.map((c) =>
      fetch(`/classics/texts/${slug}/${String(c.chapter).padStart(2, "0")}.txt`).then((r) => (r.ok ? r.text() : "")).catch(() => ""),
    ),
  );
  return createProject(fromViewerStory(story, texts.map((t) => dropHeading(tidyText(t)))));
}

/** a chapter file's own heading ("Chapter 3. The Problem", "Letter 1"): the studio keeps it in the chapter's title */
export function dropHeading(text: string): string {
  const [first, ...rest] = text.split("\n\n");
  return first.length < 90 && /^(chapter|letter|stave|book|part|section|canto)\b|^[ivxlc]+\.?(\s|$)/i.test(first) && rest.length ? rest.join("\n\n") : text;
}

/** Gutenberg chapter files start with the heading and wrap at 70 columns; the editor wants paragraphs */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((para) => para.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

export function exportProject(p: Project): Blob {
  const { publication: _publication, ...rest } = p;
  return new Blob([JSON.stringify({ format: "kenning-project", version: 1, project: rest }, null, 2)], { type: "application/json" });
}

export async function importProjectFile(file: File): Promise<string> {
  const data = JSON.parse(await file.text());
  const p: Project | undefined = data?.format === "kenning-project" || data?.format === "storymap-project" ? data.project : undefined;
  if (!p || !Array.isArray(p.chapters) || !Array.isArray(p.characters)) throw new Error("This file isn't a Kenning project.");
  const now = Date.now();
  // a fresh id, so importing a backup never overwrites the project it came from
  return createProject({ ...blankProject(), ...p, id: newId(), updatedAt: now });
}

export function useProjects() {
  return useLiveQuery(() => db.projects.orderBy("updatedAt").reverse().toArray(), []);
}

export function useProject(id: string) {
  return useLiveQuery(() => db.projects.get(id), [id]);
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  return ((await db.settings.get(key))?.value as T) ?? fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}

export function useSetting<T>(key: string, fallback: T): T {
  return useLiveQuery(async () => ((await db.settings.get(key))?.value as T) ?? fallback, [key]) ?? fallback;
}
