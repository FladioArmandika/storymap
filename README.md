# Storymap

**A story bible for novelists.** Storymap keeps the bible of your book: every character, place, relationship and event, chapter by chapter. Claude reads your chapters and fills it in, then checks the book against itself. When the book is ready, publish a map your readers follow without spoilers.

**[storymap-iota.vercel.app](https://storymap-iota.vercel.app/)** · [open a finished bible](https://storymap-iota.vercel.app/studio/?try=hound-of-the-baskervilles) · [the classics, mapped](https://storymap-iota.vercel.app/classics/)

[![The studio open on The Hound of the Baskervilles: the chapter list, the chapter's text, and what the bible records as happening in it](public/landing/studio-1440.jpg)](https://storymap-iota.vercel.app/studio/?try=hound-of-the-baskervilles)

## What it does

- **The bible:** a manuscript editor that splits a pasted draft or a Word file into chapters, plus characters, places on a real map or your own picture of an invented one, a relationship graph you can scrub through by chapter, a timeline in story time (flashbacks and gaps show), and lore that links to the rest with `[[Name]]`.
- **Claude reads along.** Ask it to read a chapter and it proposes who appears, where they go, what happens and who learns what. Nothing goes in until you tick it, and the bible is saved first so you can undo it. Quotes are kept only if they really are in the chapter.
- **Or the whole book at once.** Paste a draft and let Claude build the bible: it reads every chapter whose bible is still empty, in order, each one knowing what the earlier ones added, and fills in the cast, places, events, relationships and plot threads. It carries on while you work in other sections, stops cleanly at a limit and picks up where it left off, and the whole read can be undone in one step.
- **Plot threads.** The mysteries, subplots, set-ups and character arcs, each with where it opens, moves on and pays off, drawn across the book on one chart. Continuity flags a thread that has gone quiet, one paid off before it opens, and steps outside a thread's span. Claude finds threads as it reads. They're private and never published.
- **Character details.** Eyes, hair, a scar, an age, an occupation: each recorded with the chapter that states it and the line that says so. Claude records them as it reads, and continuity flags a detail that changes when the story doesn't change it ("grey" eyes in chapter 3, "blue" in chapter 12) until the writer marks the change as meant.
- **Appearances.** A chart of who is on the page in every chapter, who only gets named, and who tells it, under a bar for each chapter's length, with each point-of-view character's share of the book. It marks a main character gone from the page for a long stretch.
- **Plan before you write.** An outline of the book, chapter by chapter, where a chapter can be planned before it has any text: a list of the beats it should have, moved around until the order is right, with the plot threads each chapter opens, moves on or pays off. Once a chapter is drafted, Claude reads it against its plan and says which beats are there, which are only partly there and which are missing, and what the draft does that the plan never mentioned. Plans are private.
- **A series, one bible.** Several books in one project: the cast, places and lore carry over, chapters are numbered within their book ("2.3"), and everything that follows the chapters (who knows whom, where everyone is, plot threads, continuity) runs across the whole series. A reader of book 2 never sees a thing from book 3. Start the next book from the overview, import a manuscript as a new book, or bring in another project as the next book: the people and places both know become one, by id or by name.
- **Continuity, two ways.** Rules catch the bible contradicting itself: someone on the map after their death, a relationship that ends before it begins, one person entered twice, the same day told chapters apart in two places, a plot thread left hanging, a character detail that changes. Claude, reading a chapter against everything before it, catches what only a reader would.
- **Ask the bible.** Questions about your own book, answered from the bible and the chapters that match, with links to the chapters it names.
- **Publish without spoilers.** Readers get the same viewer as the classics: the map, who knows whom, and what happened, up to the chapter they've reached. Everything in the published story is placed in the chapter that introduces it. That covers characters, places, the cast's colours, and even the aliases and names a character goes by, so a disguise revealed in chapter 14 stays hidden before then. Private notes, lore and the manuscript are never sent.
- **Word in, Word out.** Import a manuscript from Word (.docx, which Google Docs and Pages save too) or OpenDocument (.odt): it splits at the headings styled in the file, leaves out deleted tracked changes and text boxes, and is read in the browser, with no upload. Export the bible as a Word document with real heading styles, a PDF, or Markdown, with or without your private notes; and the manuscript as Word or plain text, which imports back as it was.
- **Yours.** Projects live in the browser (IndexedDB), with version history and file backups. Nothing leaves the device until you ask Claude or publish.

## Engineering notes

- **Spoiler safety is tested.** A unit test publishes the first chapters of each of the 11 classics and fails if anyone met later is named anywhere in the output, cast list included. The browser tests turn through every chapter of every classic and fail if anything from a later chapter is on screen, then publish a demo and read it as a reader would. Writing these tests found two real leaks in the studio before release: aliases learned late in the book, and colours for characters not yet met.
- **Claude's output is suggestions, never edits.** Structured output (Zod schemas) becomes a reviewable list, and accepting one resolves dependencies: a new character, the place they go and the event they're in, all at once. A refused request falls back to another model on the server side.
- **Example bibles from the classics.** The project began as spoiler-free maps of 11 classic novels (301 chapters), extracted by Claude one chapter at a time so it only ever saw what came before. Each one opens in the studio as a complete example bible.

## How it's built

- **Studio:** Next.js 16 (App Router), React 19 and TypeScript. Dexie for IndexedDB, D3 for the maps, the graph and the timeline. Word files are read and written with a small zip and XML layer on the platform's compression streams, with no library. `src/app/studio/`, `src/lib/`.
- **AI:** one route, `/api/ai`, calling Claude Opus 5.5 through the Anthropic SDK: structured output for chapter reading and continuity, streaming with prompt caching for questions. It uses the writer's own key when they give one (it stays in their browser), otherwise the site's key within an hourly allowance.
- **Publishing:** the reader-safe story goes to a private Vercel Blob, served only through `/read/<id>/` by the classics' viewer. A secret token kept in the writer's browser is the only way to update or unpublish.
- **Classics:** a Python pipeline (standard library only): Project Gutenberg, then `fetch.py`, `extract.py` (Claude), `build.py` and `sitegen.py`, writing a static site served at `/classics/`.
- **Tests:** Vitest (208 unit tests), Playwright for both the studio and the classics, Python unittest for the pipeline. All run in GitHub Actions on every push.

**Licences:** code MIT (`LICENSE`), story data CC BY 4.0, novels public domain; see `DATA-LICENSE.md`.

---

The rest of this file is for working on Storymap.

## The studio

```sh
npm ci
npm run dev        # copies web/ to public/classics/, then next dev on http://localhost:3000
npm run typecheck && npm test
npm run build && npm run test:studio   # the built app in headless Chromium
```

Environment (`.env.local` locally, project settings on Vercel):

- `ANTHROPIC_API_KEY`: the site's own key for Claude. Without it, writers add their own in Settings.
- `AI_REQUESTS_PER_HOUR`: the allowance per visitor on the site's key (default 20).
- `BLOB_READ_WRITE_TOKEN`: the Vercel Blob store for published stories. Without it, outside production, stories are kept in `.data/published/`.
- `STORYMAP_DEV_CLAUDE_CODE=1`: in development only, call Claude through a local `claude -p` (your Claude Code login) instead of the API.
- `NEXT_PUBLIC_SITE_URL`: the public address, for canonical links (default the Vercel one).

`node scripts/studio-shots.mjs http://localhost:3000` retakes the front page's picture of the studio.

## The classics

`scripts/build.py` writes the whole site into `web/`, as static HTML from `templates/`:

- `/` (served at `/classics/`): the library. `/about/`: how it works, how the data is made, its limits, credits.
- `/<book>/`: the book, whether its data has been checked, and "where are you in the book?" as a grid of chapter numbers. Only numbers: chapter titles can give the plot away.
- `/<book>/<n>/`: the map and graph at chapter n, and under them a recap written into the page at build time: every chapter so far in a sentence and who's who as of chapter n. The recap reads without JavaScript (search engines, screen readers) and holds nothing from later chapters.
- The viewer remembers the last chapter read in each book (in the browser, nowhere else), and the library and book pages offer to continue there.
- `404.html`, `robots.txt`, and `sitemap.xml` when `site.json` gives the site's address.

`site.json` at the top of the repo is optional:

```json
{
  "url": "https://example.org/storymap/",
  "feedback": "https://github.com/OWNER/REPO/issues/new?title={title}&body={body}"
}
```

`url` turns on canonical links, link-preview pictures and the sitemap. The pictures are `web/social.png` for the site and `web/<book>/social.png` for each book's pages; `node scripts/social-card.mjs` draws them all, from the title, author and year only, and rebuilds the pages to use them. Run it again after adding a book, along with `node scripts/preview.mjs`, which photographs the viewer: The Call of the Wild at chapter I for the front page, and each book at its first chapter for the book's page. `feedback` is where "Spotted a mistake in this chapter?" goes; `{title}`, `{body}`, `{book}` and `{chapter}` are filled in. Without it the link is hidden.

## Requirements

- Python 3.10 or newer. Building, checking and serving need nothing outside the standard library.
- `pip install -r requirements.txt` only to run `extract.py` against the API.
- Node 20.9 or newer for the studio (Next.js 16) and the browser tests.

## Run it

```sh
python3 scripts/build.py          # books/*/extract/*.json -> web/stories/<book>.json
python3 scripts/serve.py          # serves web/ without browser caching, so edits show on reload
# open http://localhost:8765
```

Drag the scrubber or use the arrow keys to turn chapters (Home and End on the scrubber jump to either end), space to play, Tab to reach the names in the graph and the events, Enter on an event to see its passage, Escape to close a card. `/dracula/12/` is chapter 12; old `#book=dracula&ch=12` links still arrive there.

## Test

```sh
python3 -m unittest discover -s tests -v   # the scripts, on throwaway books
python3 scripts/build.py --check           # web/stories matches the extracts, and the data has no problems
npm ci && npx playwright install chromium-headless-shell   # once, for the browser test
npm run test:e2e                           # every chapter of every book in headless Chromium
```

`--check` writes nothing and exits 1 if a built story or page is out of date, the data has a problem (a movement to an unknown place, a missing chapter...), or `web/stories` holds a story no book builds, such as a draft built by name. The browser test serves `web/` the way a static host would and turns through every chapter, checking that nothing from a later chapter is on screen and that reveals fold in on time. It also checks that each chapter page's built-in recap matches what the viewer shows, and covers the keyboard, quotes, links and remembered places, the library, book and About pages, reading without JavaScript, that story text can't inject markup, the error screen, and that no page makes a request to another site. CI (`.github/workflows/ci.yml`) runs all three on every push.

## Deploy

Vercel builds the Next.js app on every push to `main` (`vercel.json`, `next.config.ts`). `npm run build` first copies `web/` into `public/classics/`, so run `python3 scripts/build.py` and commit `web/` when the classics change. The old addresses (`/dracula/12/`) redirect to `/classics/dracula/12/`.

- The classics keep their strict Content-Security-Policy (no inline scripts, no other sites, no framing); `next.config.ts` sends it as a header for `/classics/`, and the viewer pages for published stories send the same. The studio's own policy allows Next's inline scripts and framing its preview by itself only.
- `web/vendor/` files carry their version in the name and are cached for a year.
- `web/` still works on its own on any static host: pages link to each other relatively.

## Add a book

```sh
python3 scripts/fetch.py 103 --slug eighty-days --year 1872   # download from Gutenberg, split into chapters
python3 scripts/extract.py eighty-days                       # one Claude call per chapter, in reading order
python3 scripts/build.py eighty-days
```

`extract.py` reaches Claude one of two ways, picked automatically:

- **API** (`--backend api`): `pip install -r requirements.txt`, then `ant auth login` or set `ANTHROPIC_API_KEY`.
- **Claude Code** (`--backend claude-code`): runs `claude -p` headless, using your Claude Code login. No API key needed.

It skips chapters that already have an extract, so an interrupted run picks up where it stopped. `--chapters 5-9 --force` redoes some. `--show-prompt` prints exactly what a chapter would be sent. *Eighty Days* (37 chapters) took about 16 minutes with Claude Opus 5.5 at high effort, about $6.50 at API prices.

If `fetch.py` can't find the chapters (headings that aren't "CHAPTER I" / "Chapter 12"), pass `--pattern` with a regex for a heading line, or `--file` for a local text. `--all-headings` starts a chapter at every matching line, for books whose parts each count from 1 or whose headings have no numbers; `--strip-illustrations` drops `[Illustration: ...]` blocks.

Then, in `books/<book>/book.json`, add a `blurb` (a back-cover sentence that gives nothing away), `chapterLabels` if the book numbers its chapters its own way, and `"draft": true` until the extraction has been looked over. Books extracted before quotes were part of the extraction get them with `python3 scripts/quote.py <book>`.

## Check the extraction

*Dracula*'s hand-checked extracts are the yardstick for `extract.py`. Extract a fresh copy and compare:

```sh
python3 scripts/fetch.py --file books/dracula/source.txt --slug dracula-auto --title Dracula --author "Bram Stoker" --year 1897
# in books/dracula-auto/book.json: copy "states" from books/dracula/book.json, so both use the same vocabulary,
# and add "draft": true, so build.py leaves it out of the viewer
python3 scripts/extract.py dracula-auto
python3 scripts/compare.py dracula dracula-auto -o compare.md
```

`compare.py` matches characters across the two runs by their names and aliases, then reports where the new run differs from the reference:
- which characters are missing, extra, merged or split;
- where the cast stands at the end of each chapter;
- places, relationships, dates, narrators, states and reveals.

It flags anyone named, or any relationship established, earlier than in the reference, since that is where spoilers show up. Run it again after changing the prompt to see what moved. A full *Dracula* run takes about 21 minutes, about $8 at API prices.

## How it works

- `books/<book>/chapters/NN.txt`: the book split by chapter. `source.txt` is the original download.
- `books/<book>/extract/NN.json`: what a reader knows after each chapter: characters and aliases, places with coordinates, movements, relationships, events, changes of state, and identity reveals. `scripts/extract_prompt.md` describes the format; it's the instructions Claude gets.
- **Spoiler safety**: each chapter is extracted with only what the earlier chapters established (characters, places, one-line summaries), never anything later, and Claude is told not to use what it knows of the book. Passing the earlier roster along also keeps ids consistent from chapter to chapter.
- **Reveals** ("the driver was the Count"): from that chapter on, the two characters are shown as one. The extraction records them; `books/<book>/reveals.json` can add more by hand.
- `books/<book>/book.json`: title, author, year, and optional overrides:
  - `cast`: the principal characters and their colours. Without it, the build picks the most prominent: on the page in the most chapters and in the biggest events.
  - `aliases`: plain duplicate ids two chapters coined for the same thing.
  - `states`: the book's vocabulary of conditions and how each is drawn. The default is alive, injured, captive, missing and dead; *Dracula* adds bitten, turning, undead and destroyed.
  - `notes`: extra guidance for the extraction prompt.
  - `blurb`: one or two spoiler-free sentences for the library and the book's page.
  - `chapterLabels`: how the book numbers its chapters, one short label per chapter file, when it isn't 1..N: `"L1"` for Frankenstein's letters, `"II.3"` for Book II, chapter 3. The site shows them in place of roman numerals.
  - `checked`: true once a person has checked the data against the text. The site says which books are checked.
  - `draft`: true to keep a book out of the site until it's ready.
- `scripts/build.py`: merges the extracts, applies aliases and reveals, widens each chapter's dates to the story time it narrates, picks the cast, validates references.
- `scripts/sitegen.py` and `templates/`: the site's pages (see "The site").
- `web/`: the static site; `app.js` is the viewer (D3), `site.js` the plain pages' "Continue" links. No framework and no bundler.
  - The map projection fits wherever the book goes: a conic projection for a region, the whole globe for a world tour.
  - Each chapter is framed on its own places, and trails fade with age.
  - The relationship graph keeps the principal cast plus whoever is active in the last few chapters.
  - The title is a book picker when there's more than one book, and the mark beside it leads home.
  - It reads the operating system's reduced-motion setting and then cuts the map and graph animations.
