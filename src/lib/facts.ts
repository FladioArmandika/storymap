// Character details that last: eyes, scars, age, a title. Each one holds from its chapter until the next detail with
// the same label, so the bible can say what was true at any point, and notice a detail that changes by mistake.
import type { Fact, Id, Project } from "./types";

/** labels that mean the same thing: "Eye colour" and "Eyes" are one detail */
const SAME_LABEL: Record<string, string> = {
  eye: "eyes", "eye colour": "eyes", "eye color": "eyes", "colour of eyes": "eyes",
  "hair colour": "hair", "hair color": "hair",
  scars: "scar", job: "occupation", profession: "occupation", work: "occupation", trade: "occupation",
  years: "age", "age in years": "age",
};

/** the key a label is compared by */
export function labelKey(label: string): string {
  const k = label.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
  return SAME_LABEL[k] || k;
}

/** the key a value is compared by: case, punctuation, articles and British or American spelling don't count */
export function valueKey(value: string): string {
  return value.toLowerCase()
    .replace(/\bgray\b/g, "grey").replace(/\bcolor\b/g, "colour")
    .replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\b(a|an|the)\b/g, " ").replace(/\s+/g, " ").trim();
}

/** a character's details in story order; details in deleted chapters come last */
export function factsOf(p: Project, character: Id): Fact[] {
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const at = (f: Fact) => idx.get(f.chapter) ?? Infinity;
  return (p.facts || []).filter((f) => f.character === character).sort((a, b) => at(a) - at(b) || labelKey(a.label).localeCompare(labelKey(b.label)));
}

/** each detail of a character as it stands by the end of chapter `index`: the latest value for every label */
export function factsAt(p: Project, character: Id, index: number): Fact[] {
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const now = new Map<string, Fact>();
  for (const f of factsOf(p, character)) {
    const i = idx.get(f.chapter);
    if (i != null && i <= index && f.value.trim()) now.set(labelKey(f.label), f);
  }
  return [...now.values()];
}

export interface Clash { earlier: Fact; later: Fact }

/** details that change without the story changing them: each value against the one before it with the same label */
export function clashes(p: Project): Clash[] {
  const idx = new Map(p.chapters.map((c, i) => [c.id, i]));
  const groups = new Map<string, Fact[]>();
  for (const f of p.facts || []) {
    if (!idx.has(f.chapter) || !f.label.trim() || !f.value.trim()) continue;
    const k = `${f.character}|${labelKey(f.label)}`;
    groups.set(k, [...(groups.get(k) || []), f]);
  }
  const out: Clash[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => idx.get(a.chapter)! - idx.get(b.chapter)!);
    for (let i = 1; i < list.length; i++) {
      if (!list[i].change && valueKey(list[i].value) !== valueKey(list[i - 1].value)) out.push({ earlier: list[i - 1], later: list[i] });
    }
  }
  return out;
}
