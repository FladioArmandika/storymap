import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getSetting: async (_: string, fallback: unknown) => fallback }));

import { bibleText, checkPlan, rosterBefore } from "@/lib/ai/client";
import { planUser } from "@/lib/ai/prompts";
import { bibleDocument, runText } from "@/lib/bible-doc";
import { chapterStage, planBeats, planCheckStale, planTally } from "@/lib/plan";
import { DEFAULT_STATES, type Chapter, type PlanCheck, type Project } from "@/lib/types";

const TEXT = "Mara finds a map with no maker's mark. She folds it into her coat.";
function story(): Project {
  return {
    id: "p", title: "The Map", author: "", logline: "", genre: "", createdAt: 0, updatedAt: 0, mapMode: "image", states: { ...DEFAULT_STATES },
    chapters: [
      { id: "c1", title: "The map", text: TEXT, summary: "Mara finds a map.", pov: [], published: false, plan: "- Mara finds the map\n- She burns it\n\n" },
      { id: "c2", title: "The fire", text: "", summary: "", pov: [], published: false, plan: "1. The guest sees her\n2) He says nothing" },
      { id: "c3", title: "", text: "", summary: "", pov: [], published: false },
    ],
    characters: [{ id: "mara", name: "Mara", aliases: [], role: "protagonist", description: "", notes: "", tags: [] }],
    places: [], relationships: [], events: [], presence: [], stateChanges: [], reveals: [], lore: [], facts: [],
  };
}
const check = (c: Chapter, extra: Partial<PlanCheck> = {}): PlanCheck => ({
  at: 1, textLength: c.text.length, plan: c.plan || "", extra: [],
  beats: [{ beat: "Mara finds the map", status: "done", note: "" }, { beat: "She burns it", status: "missing", note: "" }], ...extra,
});

describe("a chapter's plan", () => {
  it("is one beat a line, list markers taken off", () => {
    expect(planBeats("- Mara finds the map\n* She burns it\n• It smokes\n\n  3. The end  ")).toEqual(["Mara finds the map", "She burns it", "It smokes", "The end"]);
    expect(planBeats("1) one\n2) two")).toEqual(["one", "two"]);
    expect(planBeats(undefined)).toEqual([]);
    expect(planBeats("  \n ")).toEqual([]);
    // a number that is part of the beat stays
    expect(planBeats("3 days pass")).toEqual(["3 days pass"]);
  });

  it("tells a drafted chapter from one only planned", () => {
    const p = story();
    expect(p.chapters.map(chapterStage)).toEqual(["drafted", "planned", "empty"]);
    expect(chapterStage({ ...p.chapters[2], summary: "Something happens" })).toBe("planned");
  });

  it("knows when a check is out of date", () => {
    const c = story().chapters[0];
    const k = check(c);
    expect(planCheckStale({ ...c, planCheck: k })).toBe(false);
    expect(planCheckStale({ ...c, planCheck: k, text: c.text + " More." })).toBe(true);
    expect(planCheckStale({ ...c, planCheck: k, plan: c.plan + "\n- A third beat" })).toBe(true);
    // the same beats written differently are the same plan
    expect(planCheckStale({ ...c, planCheck: k, plan: "1. Mara finds the map\n2. She burns it" })).toBe(false);
    expect(planCheckStale(c)).toBe(false);
    expect(planTally(k)).toEqual({ done: 1, partly: 0, missing: 1 });
  });

  it("goes to Claude with the chapter and the beats, and into the bible as the writer's notes", () => {
    const p = story();
    expect(planUser("The Map", rosterBefore(p, 0), { number: "1", title: "The map", text: TEXT } as never, planBeats(p.chapters[0].plan)))
      .toMatch(/# The plan for .*\n\n1\. Mara finds the map\n2\. She burns it\n\n# The draft\n\nMara finds/);
    const text = bibleText(p);
    expect(text).toMatch(/Plan: Mara finds the map \/ She burns it/);
    expect(text).toMatch(/not written yet/);
    const doc = (notes: boolean) => bibleDocument(p, { sections: ["chapters"], notes, date: "" }).map((b) => ("runs" in b ? b.runs.map(runText).join("") : "")).join("\n");
    expect(doc(true)).toMatch(/Plan: The guest sees her \/ He says nothing/);
    expect(doc(false)).not.toMatch(/Plan:/);
  });
});

describe("Claude's check of a draft against its plan", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (result: unknown, status = 200) => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(status === 200 ? { result } : result), { status });
    }));
    return sent;
  };

  it("keeps a quote only when the draft has it, and at most four things the plan missed", async () => {
    const sent = reply({
      beats: [
        { beat: "Mara finds the map", status: "done", note: "First line.", quote: "Mara finds a map with no maker's mark." },
        { beat: "She burns it", status: "missing", note: "She keeps it.", quote: "She burns the map to ash." },
      ],
      extra: ["She keeps the map", " ", "a", "b", "c", "d"],
    });
    const r = await checkPlan(story(), "c1");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ task: "plan", plan: ["Mara finds the map", "She burns it"], storyTitle: "The Map" });
    expect(r.beats[0].quote).toBe("Mara finds a map with no maker's mark.");
    expect(r.beats[1]).not.toHaveProperty("quote");
    expect(r.extra).toEqual(["She keeps the map", "a", "b", "c"]);
    expect(r.textLength).toBe(TEXT.length);
    expect(r.plan).toBe(story().chapters[0].plan);
  });

  it("doesn't ask without a draft or a plan, and passes on why Claude couldn't help", async () => {
    const sent = reply({});
    await expect(checkPlan(story(), "c2")).rejects.toMatchObject({ code: "empty" });
    const p = story();
    delete p.chapters[0].plan;
    await expect(checkPlan(p, "c1")).rejects.toMatchObject({ code: "empty" });
    expect(sent).toHaveLength(0);
    reply({ error: "no-key", message: "Add your Anthropic key in Settings." }, 401);
    await expect(checkPlan(story(), "c1")).rejects.toMatchObject({ code: "no-key", message: /Anthropic key/ });
  });
});
