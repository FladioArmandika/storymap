# Storymap Studio: plan

Storymap becomes a story-bible studio for writers. A writer builds the bible of their story: manuscript, characters, places, relationships, timeline and lore. Claude helps fill it in and checks continuity. The writer can then publish a spoiler-free story map for readers: the same map, graph and recap viewer the classics use, which stops at the reader's chapter.

The 11 classics stay, under `/classics/`, as showcase examples. Each can also be opened in the studio as a ready-made demo project.

## Decisions

- **Stack:** Next.js (App Router, TypeScript) on Vercel, in the existing project and repo. The classics' static site (`web/`) is copied to `public/classics/` at build time.
- **Local-first:** projects live in the browser (IndexedDB, via Dexie). There are no accounts and nothing to sign up for, and unpublished manuscripts never leave the writer's device. Backups are JSON export and import.
- **AI:** Claude, called from the browser with the writer's own API key (stored only in their browser), or through `/api/ai` when the server has `ANTHROPIC_API_KEY`, with limits. Without a key, the AI features explain how to turn them on; everything else works.
- **Publishing:** `POST /api/publish` stores the reader version of the story in Vercel Blob and returns `/read/<id>` plus a secret edit token, kept in the writer's browser, for updating and unpublishing. A published story holds only the chapters the writer marks as published. The manuscript text is never published, only the map data, summaries and events.
- **Maps:** a real-world map (the existing projection code), or the writer's own map image for invented worlds, with places pinned by x/y.

## Data model (src/lib/types.ts)

Project: id, title, author, logline, genre, settings (mapMode `world` or `image`, mapImage, palette).
- `chapters[]`: id, title, label, text, summary, pov[], dateStart, dateEnd, published, plan (the beats, one a line; private), planCheck (Claude's last reading of the draft against the plan), book (in a series).
- `books[]`: id, title. Two or more make a series; a book's chapters are kept together, in the books' order.
- `characters[]`: id, name, aliases, role, color, short, description, notes, tags.
- `places[]`: id, name, kind, description, lat/lon or x/y.
- `relationships[]`: id, a, b, type, note, since (chapter id), until.
- `events[]`: id, chapter, order, text, date, place, characters[], weight, quote.
- `presence[]`: character, chapter, place, order. This is where someone is in a chapter, and it draws the trails on the map.
- `states[]`: character, chapter, state, note.
- `reveals[]`: chapter, from, to, text.
- `lore[]`: id, title, category, body, tags.
- `facts[]`: id, character, label ("Eyes"), value ("grey"), chapter, quote, change (the story changes it here). Private: never published.
- `threads[]`: id, title, kind (mystery, subplot, setup, arc), description, notes, characters[], opened (chapter id), beats[] (chapter, text, quote), resolved, resolution, leaveOpen. Private: never published.
- `aiReads[]`: the chapters Claude has read into the bible, so reading the whole book skips them.
- `suggestions[]`: AI proposals waiting for review.

`toViewerStory(project)` converts a project to the viewer's per-chapter format (web/stories/*.json). `fromViewerStory(story)` converts the other way, for importing a classic as a demo.

## Phases

1. [x] Next.js app at the repo root: classics under `/classics/` (old URLs redirect), a new landing page, deploy.
2. [x] Studio core: project list, create/import/export, the manuscript editor, characters, places, relationships, events/timeline, lore; open a classic as a demo.
3. [x] Studio views: the map (world and image), the relationship graph and the timeline, each with a chapter slider, and a live reader preview.
4. [x] AI: analyse a chapter and review its suggestions; a continuity check (AI plus rule-based checks: someone on the map after their death, the same day told in two places, a relationship ending before it begins, one person entered twice); ask the bible a question.
5. [x] Publish: Vercel Blob, the `/read/<id>` reader, chapter visibility, update and unpublish.
6. [x] Polish, tests (unit and Playwright), README, deploy.
7. [x] Read the whole book: Claude reads every unread chapter in order, straight into the bible, resumable and undoable in one step.
8. [x] Plot threads: a section with a chart across the book, Claude finding threads as it reads, and continuity checks for threads gone quiet or out of order.
9. [x] Word in and out: import .docx and .odt manuscripts; export the bible as Word, PDF or Markdown and the manuscript as Word or text.
10. [x] Character details and appearances: details (eyes, scars, age) that hold from the chapter that states them, recorded by Claude as it reads and checked by continuity; a chart of who is on the page in each chapter, with chapter lengths, point-of-view shares, and long absences.
11. [x] Plan before you write: an outline where chapters are planned before they are written and reordered by dragging; a plan for each chapter, and Claude checking the draft against it.
12. [x] A series: books in one project sharing one bible, chapters numbered within their book, imports into a new book, another project brought in as the next book, book lines on the charts, and a book exported on its own.
