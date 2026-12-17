// A series: several books sharing one bible. The cast, places and lore carry over from book to book, and the
// chapters simply run on, so everything chapter-indexed (who knows what, where everyone is, what readers have
// learned) works across the whole series, and a reader of book 2 never sees a thing from book 3.
// A book is a run of chapters: `chapter.book` says which, and a book's chapters are always kept together.
import { newId, slugId } from "./ids";
import type { Book, Chapter, Character, Id, Place, Project } from "./types";

export function isSeries(p: Pick<Project, "books">): boolean {
  return (p.books?.length ?? 0) > 1;
}

/** the book a chapter is in, in a series */
export function bookOf(p: Pick<Project, "books">, c: Chapter | undefined): Book | undefined {
  if (!c || !isSeries(p)) return undefined;
  return p.books!.find((b) => b.id === c.book) ?? p.books![0];
}

/** 1 for the first book */
export function bookNumber(p: Pick<Project, "books">, bookId: Id | undefined): number {
  return (p.books?.findIndex((b) => b.id === bookId) ?? -1) + 1;
}

/** how the studio numbers the chapter at `i`: its own label, or 1..N, or in a series "2.3", book 2's third chapter */
export function chapterLabelAt(p: Pick<Project, "books" | "chapters">, i: number): string {
  const c = p.chapters[i];
  if (!c) return "?";
  if (c.label) return c.label;
  if (!isSeries(p)) return String(i + 1);
  const b = bookOf(p, c)!;
  let n = 1;
  for (let k = i - 1; k >= 0 && bookOf(p, p.chapters[k])!.id === b.id; k--) n++;
  return `${bookNumber(p, b.id)}.${n}`;
}

/** the books with their chapters, in order: one part, without a book, for a single book */
export function bookParts(p: Pick<Project, "books" | "chapters">): { book?: Book; number: number; chapters: { c: Chapter; i: number }[] }[] {
  if (!isSeries(p)) return [{ number: 1, chapters: p.chapters.map((c, i) => ({ c, i })) }];
  return p.books!.map((book, k) => ({ book, number: k + 1, chapters: p.chapters.map((c, i) => ({ c, i })).filter(({ c }) => bookOf(p, c)!.id === book.id) }));
}

/** the index of each book's first chapter, after the first book: where the charts draw a line between books */
export function bookStarts(p: Pick<Project, "books" | "chapters">): Map<number, Book> {
  const out = new Map<number, Book>();
  if (!isSeries(p)) return out;
  p.chapters.forEach((c, i) => {
    const b = bookOf(p, c)!;
    if (i > 0 && bookOf(p, p.chapters[i - 1])!.id !== b.id) out.set(i, b);
  });
  return out;
}

/** puts every chapter in a book and each book's chapters together, in the books' order; a single book stops being a series */
export function tidyBooks(p: Project): void {
  if (!p.books?.length || p.books.length < 2) {
    delete p.books;
    for (const c of p.chapters) delete c.book;
    return;
  }
  const ids = new Set(p.books.map((b) => b.id));
  let last = p.books[0].id;
  for (const c of p.chapters) {
    if (!c.book || !ids.has(c.book)) c.book = last;
    last = c.book;
  }
  const order = new Map(p.books.map((b, i) => [b.id, i]));
  // a stable sort keeps each book's chapters in their order
  p.chapters = p.chapters.map((c, i) => ({ c, i })).sort((a, b) => order.get(a.c.book!)! - order.get(b.c.book!)! || a.i - b.i).map((x) => x.c);
}

const blank = (book?: Id): Chapter => ({ id: newId(), title: "", text: "", summary: "", pov: [], published: false, ...(book ? { book } : {}) });

/** makes a single book the first of a series and starts the second; returns the new book's first chapter's id */
export function startSeries(p: Project, firstTitle: string, nextTitle: string, chapters?: Chapter[]): Id {
  if (!isSeries(p)) {
    const first: Book = { id: newId(), title: firstTitle.trim() || p.title || "Book 1" };
    p.books = [first];
    for (const c of p.chapters) c.book = first.id;
  }
  return addBook(p, nextTitle, chapters);
}

/** adds a book at the end of the series, with these chapters or an empty one; returns its first chapter's id */
export function addBook(p: Project, title: string, chapters?: Chapter[]): Id {
  if (!p.books?.length) return startSeries(p, p.title, title, chapters);
  const book: Book = { id: newId(), title: title.trim() || `Book ${p.books.length + 1}` };
  p.books = [...p.books, book];
  const made = chapters?.length ? chapters : [blank()];
  for (const c of made) c.book = book.id;
  p.chapters.push(...made);
  tidyBooks(p);
  return made[0].id;
}

/** takes a book out of the series; its chapters join the book before it (or after it, for the first) */
export function removeBook(p: Project, bookId: Id): void {
  if (!p.books) return;
  const k = p.books.findIndex((b) => b.id === bookId);
  if (k < 0) return;
  const into = p.books[k - 1] ?? p.books[k + 1];
  for (const c of p.chapters) if (c.book === bookId) c.book = into?.id;
  p.books.splice(k, 1);
  tidyBooks(p);
}

export function moveBook(p: Project, bookId: Id, dir: -1 | 1): void {
  if (!p.books) return;
  const a = p.books.findIndex((b) => b.id === bookId);
  const b = a + dir;
  if (a < 0 || b < 0 || b >= p.books.length) return;
  [p.books[a], p.books[b]] = [p.books[b], p.books[a]];
  tidyBooks(p);
}

/** a new chapter after `afterId` (at the end when it's missing), in that chapter's book, or at the end of `book` */
export function insertChapter(p: Project, afterId?: Id, book?: Id): Chapter {
  const at = afterId ? p.chapters.findIndex((c) => c.id === afterId) : -1;
  const c = blank(isSeries(p) ? (at >= 0 ? bookOf(p, p.chapters[at])!.id : book ?? p.books!.at(-1)!.id) : undefined);
  if (at >= 0) p.chapters.splice(at + 1, 0, c);
  else if (c.book) {
    const lastOfBook = p.chapters.findLastIndex((x) => x.book === c.book);
    p.chapters.splice(lastOfBook + 1 || p.chapters.length, 0, c);
  } else p.chapters.push(c);
  return c;
}

/**
 * moves a chapter one place earlier or later. In a series, a book's first chapter moved earlier becomes the last of
 * the book before (it doesn't change places with that chapter), and a last chapter moved later the first of the next.
 */
export function stepChapter(p: Project, id: Id, dir: -1 | 1): void {
  const a = p.chapters.findIndex((c) => c.id === id);
  const b = a + dir;
  if (a < 0) return;
  const c = p.chapters[a];
  const other = p.chapters[b];
  if (isSeries(p)) {
    const mine = bookOf(p, c)!.id;
    if (!other || bookOf(p, other)!.id !== mine) {
      // across the break: into the neighbouring book, staying where it is in the list
      const k = bookNumber(p, mine) - 1 + dir;
      const next = p.books![k];
      if (next) c.book = next.id;
      tidyBooks(p);
      return;
    }
  }
  if (!other) return;
  [p.chapters[a], p.chapters[b]] = [p.chapters[b], p.chapters[a]];
}

/** moves a chapter next to another, before or after it, into the other's book */
export function placeChapter(p: Project, id: Id, targetId: Id, after: boolean): void {
  if (id === targetId) return;
  const from = p.chapters.findIndex((c) => c.id === id);
  if (from < 0) return;
  const [c] = p.chapters.splice(from, 1);
  const t = p.chapters.findIndex((x) => x.id === targetId);
  if (t < 0) { p.chapters.splice(from, 0, c); return; }
  if (isSeries(p)) c.book = bookOf(p, p.chapters[t])!.id;
  p.chapters.splice(t + (after ? 1 : 0), 0, c);
  tidyBooks(p);
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

export interface MergeReport {
  books: Book[];
  chapters: number;
  /** characters and places of the other project found in this one, by id or by name */
  sameCharacters: number;
  newCharacters: number;
  samePlaces: number;
  newPlaces: number;
  lore: number;
}

/**
 * adds another project's chapters as the next book (or books, when it is a series itself), with its bible: the people
 * and places both projects know become one, by id or by name, and everything else comes in under ids of its own.
 */
export function appendProject(p: Project, other: Project): MergeReport {
  const report: MergeReport = { books: [], chapters: 0, sameCharacters: 0, newCharacters: 0, samePlaces: 0, newPlaces: 0, lore: 0 };
  if (!isSeries(p)) {
    const first: Book = { id: newId(), title: p.title || "Book 1" };
    p.books = [first];
    for (const c of p.chapters) c.book = first.id;
  }

  // the other project's books, or the whole of it as one
  const bookIds = new Map<Id | undefined, Id>();
  const theirs = isSeries(other) ? other.books! : [{ id: "", title: other.title || `Book ${p.books!.length + 1}` }];
  for (const b of theirs) {
    const nb: Book = { id: newId(), title: b.title };
    p.books!.push(nb);
    report.books.push(nb);
    bookIds.set(b.id || undefined, nb.id);
  }
  const fallbackBook = report.books[0].id;

  // the same person by id or by any of their names
  const people = new Map<Id, Id>();
  const byName = new Map<string, Character>();
  for (const c of p.characters) for (const n of [c.name, ...c.aliases]) if (norm(n)) byName.set(norm(n), c);
  for (const c of other.characters) {
    const same = p.characters.find((x) => x.id === c.id && norm(x.name) === norm(c.name)) ?? [c.name, ...c.aliases].map((n) => byName.get(norm(n))).find(Boolean);
    if (same) {
      people.set(c.id, same.id);
      for (const a of [c.name, ...c.aliases]) if (norm(a) && norm(a) !== norm(same.name) && !same.aliases.some((x) => norm(x) === norm(a))) same.aliases.push(a);
      report.sameCharacters++;
    } else {
      const id = p.characters.some((x) => x.id === c.id) ? slugId(c.name, p.characters.map((x) => x.id)) : c.id;
      p.characters.push({ ...c, id, aliases: [...c.aliases] });
      people.set(c.id, id);
      report.newCharacters++;
    }
  }
  const places = new Map<Id, Id>();
  const placeByName = new Map<string, Place>(p.places.map((x) => [norm(x.name), x]));
  for (const x of other.places) {
    const same = p.places.find((y) => y.id === x.id && norm(y.name) === norm(x.name)) ?? placeByName.get(norm(x.name));
    if (same) { places.set(x.id, same.id); report.samePlaces++; }
    else {
      const id = p.places.some((y) => y.id === x.id) ? slugId(x.name, p.places.map((y) => y.id)) : x.id;
      p.places.push({ ...x, id });
      places.set(x.id, id);
      report.newPlaces++;
    }
  }
  const who = (id: Id) => people.get(id) ?? id;
  const where = (id: Id | undefined) => (id ? places.get(id) ?? id : undefined);

  const chapters = new Map<Id, Id>();
  const taken = new Set(p.chapters.map((c) => c.id));
  for (const c of other.chapters) {
    const id = taken.has(c.id) ? newId() : c.id;
    chapters.set(c.id, id);
    // published again only when the writer chooses to: readers of the series reach it in order
    p.chapters.push({ ...c, id, book: bookIds.get(c.book) ?? fallbackBook, pov: c.pov.map(who), published: false });
    report.chapters++;
  }
  const ch = (id: Id) => chapters.get(id) ?? id;

  p.events.push(...other.events.map((e) => ({ ...e, id: newId(), chapter: ch(e.chapter), place: where(e.place), characters: e.characters.map(who) })));
  p.presence.push(...other.presence.map((x) => ({ ...x, id: newId(), chapter: ch(x.chapter), character: who(x.character), place: where(x.place)! })));
  p.stateChanges.push(...other.stateChanges.map((s) => ({ ...s, id: newId(), chapter: ch(s.chapter), character: who(s.character) })));
  p.reveals.push(...other.reveals.map((r) => ({ ...r, id: newId(), chapter: ch(r.chapter), from: who(r.from), to: who(r.to) })));
  const pair = (a: Id, b: Id, t: string) => [a, b].sort().join("|") + "|" + t;
  const known = new Set(p.relationships.map((r) => pair(r.a, r.b, r.type)));
  for (const r of other.relationships) {
    const a = who(r.a), b = who(r.b);
    // book 2 restating that two people are married isn't a second marriage
    if (known.has(pair(a, b, r.type))) continue;
    known.add(pair(a, b, r.type));
    p.relationships.push({ ...r, id: newId(), a, b, since: ch(r.since), ...(r.until ? { until: ch(r.until) } : {}) });
  }
  if (other.facts?.length) p.facts = [...(p.facts || []), ...other.facts.map((f) => ({ ...f, id: newId(), character: who(f.character), chapter: ch(f.chapter) }))];
  if (other.threads?.length) {
    p.threads = [...(p.threads || []), ...other.threads.map((t) => ({
      ...t, id: newId(), characters: t.characters.map(who), opened: ch(t.opened),
      beats: t.beats.map((b) => ({ ...b, id: newId(), chapter: ch(b.chapter) })),
      ...(t.resolved ? { resolved: ch(t.resolved) } : {}),
    }))];
  }
  const titles = new Set(p.lore.map((l) => norm(l.title)));
  for (const l of other.lore) {
    if (titles.has(norm(l.title))) continue;
    p.lore.push({ ...l, id: newId(), tags: [...l.tags] });
    report.lore++;
  }
  for (const [k, v] of Object.entries(other.states)) if (!(k in p.states)) p.states[k] = v;
  if (other.aiReads?.length) p.aiReads = [...(p.aiReads || []), ...other.aiReads.map((r) => ({ ...r, chapter: ch(r.chapter) }))];
  tidyBooks(p);
  return report;
}
