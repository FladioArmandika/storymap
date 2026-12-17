// What the studio sends to /api/ai and what comes back. Shared by the browser and the server.
import { z } from "zod";

export const MODEL = "claude-opus-5-5";

const RoleZ = z.enum(["protagonist", "antagonist", "main", "supporting", "minor"]);
const KindZ = z.enum(["region", "city", "town", "building", "landmark", "vessel", "other"]);
const ThreadKindZ = z.enum(["mystery", "subplot", "setup", "arc"]);
const RelZ = z.enum(["love", "engaged", "married", "suitor", "family", "friend", "ally", "mentor", "colleague", "servant", "rival", "enemy", "prey"]);

/** Claude's reading of one chapter: what it adds to the bible */
export const AnalysisZ = z.object({
  title: z.string().nullable().describe("A title of at most 8 words, only if the chapter has none"),
  summary: z.string().describe("One sentence, at most 25 words, about what happens in this chapter"),
  pov: z.array(z.string()).describe("Ids of first-person narrators or point-of-view characters"),
  dateStart: z.string().nullable(),
  dateEnd: z.string().nullable(),
  characters: z.array(z.object({
    id: z.string(), name: z.string(), aliases: z.array(z.string()),
    description: z.string().describe("At most 14 words: who they are as a reader knows them after this chapter"),
    role: RoleZ, isNew: z.boolean(),
  })),
  places: z.array(z.object({
    id: z.string(), name: z.string(), kind: KindZ, description: z.string(),
    lat: z.number().nullable(), lon: z.number().nullable(), isNew: z.boolean(),
  })),
  presence: z.array(z.object({ character: z.string(), place: z.string(), date: z.string().nullable() })),
  relationships: z.array(z.object({ a: z.string(), b: z.string(), type: RelZ, note: z.string() })),
  events: z.array(z.object({
    text: z.string(), characters: z.array(z.string()), place: z.string().nullable(), date: z.string().nullable(),
    weight: z.number().int(), quote: z.string(),
  })),
  states: z.array(z.object({ character: z.string(), state: z.string(), note: z.string() })),
  reveals: z.array(z.object({ from: z.string(), to: z.string(), text: z.string() })),
  facts: z.array(z.object({
    character: z.string(),
    label: z.string().describe("What the detail is about, one or two words: 'Eyes', 'Hair', 'Scar', 'Age', 'Occupation'"),
    value: z.string().describe("At most 8 words, as the chapter states it: 'grey', 'on the left cheek', '34'"),
    change: z.boolean().describe("True when the story changes it in this chapter: a new wound, a birthday, a promotion"),
    quote: z.string(),
  })),
  threads: z.array(z.object({
    id: z.string(), title: z.string().describe("At most 8 words, the question or promise itself"), kind: ThreadKindZ,
    move: z.enum(["opens", "develops", "resolves"]),
    text: z.string().describe("At most 16 words: what this chapter does to the thread"),
    characters: z.array(z.string()), quote: z.string(),
  })),
});
export type Analysis = z.infer<typeof AnalysisZ>;

/** Claude's continuity read of one chapter against the bible */
export const ContinuityZ = z.object({
  issues: z.array(z.object({
    level: z.enum(["error", "warning", "info"]),
    kind: z.string().describe("Two or three words: 'Eye colour', 'Timeline', 'Travel time', 'Knowledge'"),
    message: z.string().describe("One or two sentences a writer can act on"),
    quote: z.string().describe("The sentence of this chapter the issue is about, copied exactly, or ''"),
  })),
});
export type ContinuityResult = z.infer<typeof ContinuityZ>;

/** Claude's reading of a draft against the writer's plan for the chapter */
export const PlanCheckZ = z.object({
  beats: z.array(z.object({
    beat: z.string().describe("The plan's beat, copied as the writer wrote it"),
    status: z.enum(["done", "partly", "missing"]),
    note: z.string().describe("At most 20 words: how the draft delivers it, or what is missing"),
    quote: z.string().describe("A sentence of the draft that delivers it, copied exactly, or ''"),
  })),
  extra: z.array(z.string().describe("At most 16 words: something that matters which the draft does and the plan doesn't mention")),
});
export type PlanCheckResult = z.infer<typeof PlanCheckZ>;

export interface ChapterIn { number: number; label?: string; title: string; text: string }

export interface RosterIn {
  characters: { id: string; name: string; aliases: string[]; description: string; state?: string; lastPlace?: string; details?: string[] }[];
  places: { id: string; name: string; kind: string }[];
  relationships: { a: string; b: string; type: string }[];
  /** threads still open at that point */
  threads?: { id: string; title: string; kind: string; opened: number; last: string }[];
  summaries: { number: number; label?: string; summary: string }[];
  lore?: { title: string; category: string; body: string }[];
}

export type AiRequest =
  | { task: "analyse"; mapMode: "world" | "image"; states: string[]; chapter: ChapterIn; roster: RosterIn; storyTitle: string }
  | { task: "continuity"; chapter: ChapterIn; roster: RosterIn; storyTitle: string }
  | { task: "plan"; chapter: ChapterIn; plan: string[]; roster: RosterIn; storyTitle: string }
  | { task: "ask"; question: string; history: { role: "user" | "assistant"; content: string }[]; bible: string; passages: { chapter: string; text: string }[]; storyTitle: string };

/** what /api/ai accepts, so the server's key can't be spent on anything else */
export const LIMITS = { planChars: 12_000, chapterChars: 80_000, bibleChars: 240_000, passagesChars: 80_000, question: 2_000, history: 12 };
