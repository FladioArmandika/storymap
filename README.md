# Storymap

**Spoiler-free maps of classic novels, chapter by chapter.** Tell it the last chapter you finished and it shows where everyone is, who knows whom and what has happened so far, and nothing after that.

**[storymap-iota.vercel.app](https://storymap-iota.vercel.app/)** · 11 novels · 301 chapters

[![Storymap at chapter I of The Call of the Wild: a map of Buck's journey north, a graph of who he has met, and the chapter's events](web/preview/viewer-1440.jpg)](https://storymap-iota.vercel.app/call-of-the-wild/1/)

## Why it's interesting

- **Spoiler safety is designed in.** Claude reads each book one chapter at a time and only ever sees what came before, so the data for chapter 12 holds what a first-time reader knows after chapter 12. Identity twists ("the stranger was the Count") fold in only from the chapter that reveals them. A short name appears only once the book has used it, and a twist villain is never coloured as the villain.
- **It's checked, not trusted.** A browser test turns through every chapter of every book and fails if anything from a later chapter is on screen. That includes a character label the book hasn't used yet. A comparison tool measures the automatic extraction against *Dracula*, which was checked by hand.
- **Every claim has a source.** Each event on the page opens the passage of the novel it comes from.
- **Small and fast.** The site is plain static HTML, CSS and one D3 script. There's no framework, no bundler and no requests to other sites, and the recap pages read without JavaScript. The map projection adapts to each book: a regional conic for Dartmoor, the whole globe for *Around the World in Eighty Days*.

## How it's built

```
Project Gutenberg text ─► fetch.py ─► chapters ─► extract.py (Claude, one chapter at a time)
     ─► per-chapter JSON (people, places, movements, relationships, events, reveals)
     ─► build.py (merge, validate, pick the cast) ─► sitegen.py ─► web/ (static site)
```

Python (standard library only) for the pipeline, D3 and TopoJSON for the viewer, Playwright for the browser tests, GitHub Actions for CI and Vercel for hosting. Extracting a whole novel costs a few dollars of Claude usage.

Found a mistake in a book? Every chapter has a "Spotted a mistake?" link that opens an issue here.

**Licences:** code MIT (`LICENSE`), story data CC BY 4.0, novels public domain; see `DATA-LICENSE.md`.

---

The rest of this file is for working on Storymap.

## The site

`scripts/build.py` writes the whole site into `web/`, as static HTML from `templates/`:

- `/`: the library. `/about/`: how it works, how the data is made, its limits, credits.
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
- Node 18 or newer only for the browser test.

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

`web/` is the whole site: static files, no server code and no build step beyond `build.py`. Fill in `site.json`, run `python3 scripts/build.py` and `--check` (or let CI), and upload `web/` to any static host. Pages link to each other relatively, so the site works from a subfolder too; only `404.html` uses the address in `site.json`. Most hosts serve `404.html` for missing pages on their own.

- Everything the page loads is in `web/vendor`: D3, TopoJSON, the world map and the fonts. `web/vendor/NOTICE.md` lists their versions, sources and licenses. The page asks no other site for anything, and the Content-Security-Policy in every page holds it to that.
- If the host lets you set headers, send the same policy as a `Content-Security-Policy` header, which also covers what a `<meta>` tag can't (`frame-ancestors 'none'`).
- `web/vendor/` files carry their version in the name, so they can be cached for a long time. Everything else keeps its name between releases, so give it a short cache or revalidation.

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
