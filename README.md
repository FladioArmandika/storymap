# Storymap (working name)

Turn any story into an explorable, spoiler-safe world: drag through the chapters and watch characters meet, travel and change.

Books so far, both public domain from Project Gutenberg:

- Bram Stoker's *Dracula* (#345). Its chapter data was extracted by hand-run agents, checked against the text, and corrected where `compare.py` turned up spoilers.
- Jules Verne's *Around the World in Eighty Days* (#103). Extracted end to end by `scripts/extract.py`.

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

Drag the scrubber or use the arrow keys to turn chapters (Home and End on the scrubber jump to either end), space to play, Tab to reach the names in the graph and the events, Escape to close a card. `#book=dracula&ch=12` links to a chapter.

## Test

```sh
python3 -m unittest discover -s tests -v   # the scripts, on throwaway books
python3 scripts/build.py --check           # web/stories matches the extracts, and the data has no problems
npm ci && npx playwright install chromium-headless-shell   # once, for the browser test
npm run test:e2e                           # every chapter of every book in headless Chromium
```

`--check` writes nothing and exits 1 if a built story is out of date, the data has a problem (a movement to an unknown place, a missing chapter...), or `web/stories` holds a story no book builds, such as a draft built by name. The browser test serves `web/` the way a static host would and turns through every chapter, checking that nothing from a later chapter is on screen and that reveals fold in on time. It also covers the keyboard, the book picker, links, that story text can't inject markup, the error screen, and that the page makes no request to another site. CI (`.github/workflows/ci.yml`) runs all three on every push.

## Deploy

`web/` is the whole site: static files, no server code and no build step beyond `build.py`. Run `python3 scripts/build.py --check` (or let CI) and upload `web/` to any static host.

- Everything the page loads is in `web/vendor`: D3, TopoJSON, the world map and the fonts. `web/vendor/NOTICE.md` lists their versions, sources and licenses. The page asks no other site for anything, and the Content-Security-Policy in `index.html` holds it to that.
- If the host lets you set headers, send the same policy as a `Content-Security-Policy` header, which also covers what a `<meta>` tag can't (`frame-ancestors 'none'`).
- `web/vendor/` files carry their version in the name, so they can be cached for a long time. `app.js`, `style.css` and `stories/*.json` keep their names between releases, so give them a short cache or revalidation.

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

If `fetch.py` can't find the chapters (headings that aren't "CHAPTER I" / "Chapter 12"), pass `--pattern` with a regex for a heading line, or `--file` for a local text.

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
- `scripts/build.py`: merges the extracts, applies aliases and reveals, widens each chapter's dates to the story time it narrates, picks the cast, validates references.
- `web/`: static viewer (D3), no framework and no bundler.
  - The map projection fits wherever the book goes: a conic projection for a region, the whole globe for a world tour.
  - Each chapter is framed on its own places, and trails fade with age.
  - The relationship graph keeps the principal cast plus whoever is active in the last few chapters.
  - The title is a book picker when there's more than one book.
  - It reads the operating system's reduced-motion setting and then cuts the map and graph animations.
