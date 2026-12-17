// The instructions Claude gets for each studio task. Server-only: the browser sends structured data, never prompts.
import type { ChapterIn, RosterIn } from "./schema";

const chapterName = (c: ChapterIn) => `Chapter ${c.label || c.number}${c.title ? `: ${c.title}` : ""}`;

function rosterText(r: RosterIn): string {
  const parts: string[] = [];
  if (r.summaries.length) parts.push("## Earlier chapters\n" + r.summaries.map((s) => `${s.label || s.number}. ${s.summary}`).join("\n"));
  if (r.characters.length) {
    parts.push("## Characters in the bible\n" + r.characters.map((c) =>
      `- ${c.id}: ${c.name}${c.aliases.length ? ` (also: ${c.aliases.join(", ")})` : ""}${c.description ? `. ${c.description}` : ""}${c.state && c.state !== "alive" ? ` [now ${c.state}]` : ""}${c.lastPlace ? ` [last seen at ${c.lastPlace}]` : ""}${c.details?.length ? `\n  Details: ${c.details.join("; ")}` : ""}`).join("\n"));
  }
  if (r.places.length) parts.push("## Places in the bible\n" + r.places.map((p) => `- ${p.id}: ${p.name} (${p.kind})`).join("\n"));
  if (r.relationships.length) parts.push("## Relationships so far\n" + r.relationships.map((x) => `- ${x.a} / ${x.b}: ${x.type}`).join("\n"));
  if (r.threads?.length) parts.push("## Open plot threads\n" + r.threads.map((t) => `- ${t.id}: ${t.title} (${t.kind}, opened in chapter ${t.opened}). Last: ${t.last}`).join("\n"));
  if (r.lore?.length) parts.push("## Lore\n" + r.lore.map((l) => `### ${l.title} (${l.category})\n${l.body}`).join("\n\n"));
  return parts.join("\n\n") || "The bible is empty: this is the first chapter read.";
}

export function analyseSystem(mapMode: "world" | "image", states: string[]): string {
  return `You help a novelist keep the bible of their book: who is in it, where everyone is, who is connected to whom, what happens and when. You read one chapter of their manuscript and record, as data, what a reader knows by the end of that chapter. The data drives a map and a relationship graph that readers scrub through chapter by chapter, so record only what this chapter and the earlier ones establish.

Ids
- Ids are lowercase kebab-case: "mara-vell", "the-salt-road".
- Reuse the ids from the bible, exactly, for the same person or place. Match on names and aliases. Set isNew false for anyone or anywhere already in the bible, and true only for someone or somewhere new.
- Every character id you use anywhere must be in this chapter's characters list, and every place id in its places list. Copy entries from the bible when you need them.

Fields
- title: only if the chapter has no title of its own, a title of at most 8 words; otherwise null.
- summary: one sentence of at most 25 words, only about what happens in this chapter.
- pov: ids of first-person narrators or the point-of-view characters, if the chapter has a clear one.
- dateStart, dateEnd: story time the chapter covers, written the way the manuscript dates things (an ISO date "1893-05-03" when the text gives a full date, else "Year 3, spring", "Day 2"); null when the text doesn't say.
- characters: everyone who takes part in or matters to this chapter. Leave out walk-ons who only do their job (a waiter, a guard who opens a gate). A group that acts as one can be one character. description: at most 14 words, who they are as the reader knows them after this chapter, with no later twists. role: protagonist, antagonist, main, supporting or minor, as the chapter shows them.
- places: every place presence or an event uses. ${mapMode === "world"
    ? "lat and lon in decimal degrees for real places; for invented places, your best estimate from what the text says, or null if there's nothing to go on."
    : "This story's world is invented and drawn on the writer's own map: set lat and lon to null."} kind: region, city, town, building, landmark, vessel or other.
- presence: where characters physically are during the chapter, in story order: one entry when someone arrives somewhere or is first seen there, including where they are at the start. A journey gets one entry per stop the text names.
- relationships: only bonds this chapter establishes or shows for the first time and that aren't in the bible yet. type: love, family, friend, ally, enemy, rival, servant or colleague. note at most 10 words.
- events: the chapter's plot beats in story order, usually 3 to 8. text at most 14 words. weight 3 for a turning point, 2 notable, 1 minor. quote: one or two sentences of this chapter that show the event, copied word for word, at most 40 words, or "" if no single passage does.
- states: only when a character's condition changes in this chapter, using one of: ${states.join(", ")}. Include a return to alive when someone recovers or turns up again.
- threads: the book's open questions and promises. kind: mystery (a question readers want answered), subplot (a story beside the main one), setup (something planted that must pay off: a weapon shown, a prophecy, a vow), arc (how a main character changes). move: opens when this chapter raises it, develops when it moves on in a way that matters, resolves when it is answered or paid off. Reuse the ids of the open threads in the bible, exactly. Usually 0 to 4 per chapter: a thread spans chapters, so don't make every event a thread, and leave out questions this same chapter answers. text: at most 16 words. quote: one sentence of this chapter that shows it, copied word for word, or "".
- facts: lasting details the chapter states about a character, the kind a continuity editor checks: appearance (eyes, hair, height, build, a scar, a limp), age, occupation or title, a possession they always carry. Only what the text states, not what you infer. Reuse the label the bible already uses for the same detail ("Eyes", not "Eye colour" when the bible says "Eyes"). Leave out details the bible already records with the same value. change: true only when the story changes the detail in this chapter (a new wound, a birthday, a promotion); a value that simply differs from the bible is not a change, so record it as the chapter states it. Usually 0 to 6 per chapter. quote: the sentence that states it, copied word for word, or "".
- reveals: when this chapter shows that someone in the bible is really someone else already in it (the stranger was the brother in disguise), give from (the old id), to (the true id) and one short sentence.

Keep every text field short and plain: they are labels on a map, not prose.`;
}

export function analyseUser(storyTitle: string, roster: RosterIn, chapter: ChapterIn): string {
  return `Book: ${storyTitle || "Untitled"}\n\n${rosterText(roster)}\n\n# ${chapterName(chapter)}\n\n${chapter.text}`;
}

export const continuitySystem = `You are a meticulous continuity editor for a novelist. You read one chapter of their manuscript against the bible of everything established before it, and list the places where the chapter contradicts the bible or itself: a character's appearance, age, or name changing, measured against the details the bible records for them; someone acting after their death, or somewhere they can't be; travel that takes impossible time; a character knowing something they haven't learned yet; dates or seasons that don't add up; objects, injuries or relationships forgotten or reversed; rules of the world (from the lore) broken.

Report only real contradictions you can point to in the text. Don't report style, plot choices, or things that are simply new. If the chapter is consistent, return no issues. level: error for a clear contradiction, warning for a likely one, info for something worth a look. For each issue, quote the sentence of this chapter it is about, copied exactly.`;

export function continuityUser(storyTitle: string, roster: RosterIn, chapter: ChapterIn): string {
  return `Book: ${storyTitle || "Untitled"}\n\n# The bible before this chapter\n\n${rosterText(roster)}\n\n# ${chapterName(chapter)}\n\n${chapter.text}`;
}

export const askSystem = `You answer a novelist's questions about their own book, from its story bible and the manuscript passages provided. Be specific: name chapters ("in chapter 4") and quote briefly when it helps. If the bible and passages don't settle a question, say so plainly and say what's missing, rather than guessing. You may help with brainstorming and craft questions too, grounded in what the book has established. Answer in a few short paragraphs or a short list; no headings.`;

export function askContext(storyTitle: string, bible: string, passages: { chapter: string; text: string }[]): string {
  return `Book: ${storyTitle || "Untitled"}\n\n# Story bible\n\n${bible}${passages.length ? `\n\n# Manuscript passages\n\n${passages.map((p) => `## ${p.chapter}\n\n${p.text}`).join("\n\n")}` : ""}`;
}

export const planSystem = `You help a novelist compare a chapter's draft with the plan they wrote for it. The plan is a list of beats: what they meant the chapter to do. For each beat, in the plan's order, say whether the draft delivers it: done when it happens on the page, partly when it is there but weaker, cut short or different in a way that matters, missing when it doesn't happen. Judge by what happens, not by wording; a beat delivered in other words is done. Copy each beat as written. note: at most 20 words, specific to this draft. quote: one sentence of the draft that delivers the beat, copied exactly, or "".

Then list what the draft does that matters and the plan doesn't mention: a new character, a turn in the plot, a reveal, a decision. At most 4, and none at all if the draft keeps to the plan. Leave out texture, description and dialogue that doesn't change anything.

Don't judge the writing's quality, and don't suggest changes: the writer decides whether the plan or the draft is right.`;

export function planUser(storyTitle: string, roster: RosterIn, chapter: ChapterIn, plan: string[]): string {
  return `Book: ${storyTitle || "Untitled"}\n\n${rosterText(roster)}\n\n# The plan for ${chapterName(chapter)}\n\n${plan.map((b, i) => `${i + 1}. ${b}`).join("\n")}\n\n# The draft\n\n${chapter.text}`;
}
