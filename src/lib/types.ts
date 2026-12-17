// A Storymap project: the story bible of one book, as the studio keeps it in the browser.
// Ids are short random strings, except in projects imported from the classics, which keep the classics' ids.

export type Id = string;

export type MapMode = "world" | "image";

export interface MapImage {
  /** data: URL of the writer's own map picture, for an invented world */
  src: string;
  width: number;
  height: number;
}

export interface Chapter {
  id: Id;
  /** how the book numbers it, when not 1..N ("Prologue", "II.3") */
  label?: string;
  title: string;
  text: string;
  /** one sentence: what happens */
  summary: string;
  /** whose point of view the chapter is told from */
  pov: Id[];
  /** story time the chapter covers, as the writer writes dates ("1893-05-03", "Year 3, spring") */
  dateStart?: string;
  dateEnd?: string;
  /** readers see it once the story is published */
  published: boolean;
  /** what the writer means the chapter to do, one beat a line: written before the chapter, or beside it. Private */
  plan?: string;
  /** Claude's reading of the draft against the plan */
  planCheck?: PlanCheck;
  /** in a series, the book it belongs to; a book's chapters are always together, in the books' order */
  book?: Id;
}

/** one book of a series: the series shares one bible, and its chapters run on from book to book */
export interface Book {
  id: Id;
  title: string;
}

export interface PlanCheck {
  at: number;
  /** the draft's length and the plan as they were when checked: a change to either makes the check out of date */
  textLength: number;
  plan: string;
  beats: { beat: string; status: "done" | "partly" | "missing"; note: string; quote?: string }[];
  /** what the draft does that matters and the plan doesn't mention */
  extra: string[];
}

export type Role = "protagonist" | "antagonist" | "main" | "supporting" | "minor";

export interface Character {
  id: Id;
  name: string;
  aliases: string[];
  role: Role;
  /** colour on the map and graph; principal characters get one */
  color?: string;
  /** short label for the map and graph ("Holmes") */
  short?: string;
  /** what readers may know: shown in the published map */
  description: string;
  /** private: never published */
  notes: string;
  tags: string[];
  /** the chapter readers learn an alias in ("the bearded man in the cab", chapter 14); an alias not listed here is
   *  shown from the character's first chapter */
  aliasFrom?: Record<string, Id>;
  /** what readers call them, when that changes: "Miss Stapleton" from chapter 7, "Beryl Stapleton" from 14.
   *  Without it, readers see `name` throughout */
  names?: { chapter: Id; name: string }[];
}

export type PlaceKind = "region" | "city" | "town" | "building" | "landmark" | "vessel" | "other";

export interface Place {
  id: Id;
  name: string;
  kind: PlaceKind;
  description: string;
  notes: string;
  /** on the world map */
  lat?: number;
  lon?: number;
  /** on the writer's map image, 0..1 from the left and top */
  x?: number;
  y?: number;
}

export type RelType = "love" | "engaged" | "married" | "suitor" | "family" | "friend" | "ally" | "mentor" | "colleague" | "servant" | "rival" | "enemy" | "prey";

export interface Relationship {
  id: Id;
  a: Id;
  b: Id;
  type: RelType;
  note: string;
  /** chapter where readers learn of it */
  since: Id;
  /** chapter where it ends, if it does */
  until?: Id;
}

export interface StoryEvent {
  id: Id;
  chapter: Id;
  order: number;
  text: string;
  date?: string;
  place?: Id;
  characters: Id[];
  /** 1 minor, 2 notable, 3 turning point */
  weight: 1 | 2 | 3;
  /** a line from the manuscript it comes from */
  quote?: string;
}

/** where a character is during a chapter; in order, these draw their trail on the map */
export interface Presence {
  id: Id;
  character: Id;
  chapter: Id;
  place: Id;
  order: number;
  date?: string;
}

export interface StateChange {
  id: Id;
  character: Id;
  chapter: Id;
  /** a word from the project's states vocabulary: alive, injured, captive, missing, dead... */
  state: string;
  note: string;
}

/** "the stranger was Holmes all along": from this chapter, `from` is shown as `to` */
export interface Reveal {
  id: Id;
  chapter: Id;
  from: Id;
  to: Id;
  text: string;
}

export interface LoreEntry {
  id: Id;
  title: string;
  category: string;
  body: string;
  tags: string[];
}

/**
 * a lasting detail about a character, as the manuscript states it: eyes "grey", a scar "on the left cheek", age "34".
 * It holds from its chapter until another detail with the same label; a different value later is a slip unless the
 * writer marks it as a change in the story (a new scar, a birthday, dyed hair). Private: never published.
 */
export interface Fact {
  id: Id;
  character: Id;
  /** what it's about: "Eyes", "Scar", "Age", "Occupation" */
  label: string;
  value: string;
  /** the chapter that states it */
  chapter: Id;
  /** the line of the manuscript that states it */
  quote?: string;
  /** the story changes it here, so it differing from the earlier value is meant */
  change?: boolean;
}

export type ThreadKind = "mystery" | "subplot" | "setup" | "arc";

/** a question the book asks or a promise it makes: where it opens, moves on, and is paid off. Private: never published */
export interface Thread {
  id: Id;
  title: string;
  kind: ThreadKind;
  /** what it is: the question readers want answered, the promise made */
  description: string;
  notes: string;
  characters: Id[];
  /** the chapter it opens in */
  opened: Id;
  /** where it moves on */
  beats: { id: Id; chapter: Id; text: string; quote?: string }[];
  /** the chapter that pays it off, and how */
  resolved?: Id;
  resolution?: string;
  /** the writer means it to stay open: a sequel hook, a deliberate ambiguity */
  leaveOpen?: boolean;
}

/** how each state is drawn: normal, marked (outlined), or gone (greyed, with a dagger) */
export type StateStyle = "normal" | "marked" | "gone";

export interface Project {
  id: Id;
  title: string;
  author: string;
  logline: string;
  genre: string;
  createdAt: number;
  updatedAt: number;
  mapMode: MapMode;
  mapImage?: MapImage;
  states: Record<string, StateStyle>;
  chapters: Chapter[];
  /** a series: two or more books, in order. Absent for a single book */
  books?: Book[];
  characters: Character[];
  places: Place[];
  relationships: Relationship[];
  events: StoryEvent[];
  presence: Presence[];
  stateChanges: StateChange[];
  reveals: Reveal[];
  lore: LoreEntry[];
  /** plot threads; projects made before threads existed have none */
  threads?: Thread[];
  /** lasting details about characters; projects made before details existed have none */
  facts?: Fact[];
  /** chapters Claude has read into the bible, so reading the whole book skips them */
  aiReads?: { chapter: Id; at: number; textLength: number }[];
  /** set once published: where, and the secret that lets this browser update it */
  publication?: {
    id: string; token: string; url: string; publishedAt: number;
    /** when it was last sent, and a fingerprint of what was sent, so the studio can tell there are changes to publish */
    updatedAt?: number; fingerprint?: string;
  };
  /** which classic this demo was made from */
  demoOf?: string;
  /** continuity issues the writer has said are fine */
  dismissed?: string[];
  /** AI suggestions waiting for the writer's review */
  suggestions?: Suggestion[];
  /** Claude's continuity reads, one per chapter checked */
  aiChecks?: AiCheck[];
}

export interface AiCheck {
  chapter: Id;
  at: number;
  /** the chapter text was this long when checked: a changed chapter can be checked again */
  textLength: number;
  issues: { level: "error" | "warning" | "info"; kind: string; message: string; quote: string }[];
}

/** something Claude proposes adding to or changing in the bible; nothing changes until the writer accepts it */
export interface Suggestion {
  id: Id;
  chapter: Id;
  kind: "character" | "place" | "relationship" | "event" | "presence" | "state" | "reveal" | "summary" | "thread" | "fact";
  /** what would be added: the shape of the matching Project list item, without its id where one is made on accept */
  data: Record<string, unknown>;
  /** why Claude suggests it, or the passage it rests on */
  reason?: string;
  createdAt: number;
}

export const DEFAULT_STATES: Record<string, StateStyle> = {
  alive: "normal",
  injured: "marked",
  captive: "marked",
  missing: "marked",
  dead: "gone",
};

export const REL_TYPES: RelType[] = ["love", "engaged", "married", "suitor", "family", "friend", "ally", "mentor", "colleague", "servant", "rival", "enemy", "prey"];
export const ROLES: Role[] = ["protagonist", "antagonist", "main", "supporting", "minor"];
export const THREAD_KINDS: { kind: ThreadKind; label: string; line: string }[] = [
  { kind: "mystery", label: "Mystery", line: "A question readers want answered: who, why, what really happened." },
  { kind: "subplot", label: "Subplot", line: "A story running beside the main one, with its own turns and ending." },
  { kind: "setup", label: "Set-up", line: "Something planted that must pay off: a gun on the wall, a prophecy, a promise." },
  { kind: "arc", label: "Character arc", line: "How someone changes: what they want, what it costs, who they become." },
];
export const PLACE_KINDS: PlaceKind[] = ["region", "city", "town", "building", "landmark", "vessel", "other"];

/** the palette principal characters are given, in order */
export const PALETTE = ["#d4a55a", "#c8323c", "#8fa8d8", "#7fb8a4", "#e7a1b0", "#b48ad6", "#a9c46c", "#e08a4c", "#6cc4c4", "#d6c06c"];

// ---------- the viewer's format (web/stories/<book>.json), what the classics and published stories use ----------

export interface ViewerStory {
  slug: string;
  title: string;
  author?: string;
  year?: number | string;
  blurb?: string;
  checked?: boolean;
  cast: { id: string; color: string; short?: string }[];
  states: Record<string, StateStyle>;
  map?: { mode: MapMode; image?: MapImage };
  chapters: ViewerChapter[];
  reveals: { chapter: number; from: string; into: string; text: string }[];
}

export interface ViewerChapter {
  chapter: number;
  label?: string;
  title?: string | null;
  narrators: string[];
  dateStart?: string | null;
  dateEnd?: string | null;
  summary?: string;
  characters: { id: string; name: string; aliases?: string[]; blurb?: string; onPage?: boolean }[];
  places: { id: string; name: string; lat?: number; lon?: number; x?: number; y?: number; kind?: string }[];
  movements: { character: string; place: string; date?: string | null; order: number }[];
  relationships: { a: string; b: string; type: string; note?: string; status?: string }[];
  events: { date?: string | null; place?: string | null; characters: string[]; text: string; weight?: number; quote?: string }[];
  states: { character: string; state: string; note?: string }[];
}
