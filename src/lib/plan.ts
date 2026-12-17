// A chapter's plan: the beats the writer means it to have, one a line, and how the draft measures up.
import type { Chapter, PlanCheck } from "./types";

/** the plan's beats: one a line, with list markers ("-", "*", "1.") taken off */
export function planBeats(plan: string | undefined): string[] {
  return (plan || "").split("\n").map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "").trim()).filter(Boolean);
}

/** where a chapter stands: only planned, drafted, or both */
export function chapterStage(c: Chapter): "empty" | "planned" | "drafted" {
  return c.text.trim() ? "drafted" : planBeats(c.plan).length || c.summary.trim() ? "planned" : "empty";
}

/** a check is out of date once the draft or the plan has changed since */
export function planCheckStale(c: Chapter, check: PlanCheck | undefined = c.planCheck): boolean {
  return !!check && (check.textLength !== c.text.length || planBeats(check.plan).join("\n") !== planBeats(c.plan).join("\n"));
}

export function planTally(check: PlanCheck): { done: number; partly: number; missing: number } {
  const n = (s: string) => check.beats.filter((b) => b.status === s).length;
  return { done: n("done"), partly: n("partly"), missing: n("missing") };
}
