# Storymap (working name)

Turn any story into an explorable, spoiler-safe world: drag through the chapters and watch characters meet, travel and change.

First prototype: Bram Stoker's *Dracula* (public domain, Project Gutenberg #345).

## Run it

```sh
python3 scripts/build.py          # merge data/extract/*.json into web/story.json
python3 scripts/serve.py          # serves web/ without browser caching, so edits show on reload
# open http://localhost:8765  (arrow keys or drag to scrub, space to play, #ch=12 to deep-link)
```

## How it works

- `source/chapters/NN.txt`: the book split by chapter.
- `data/SCHEMA.md`: what gets extracted per chapter (characters + aliases, places with coordinates, movements, relationships, events, state changes). Each chapter is read on its own, so nothing from later chapters leaks in.
- `data/reveals.json`: identity reveals ("the driver was the Count"). From that chapter on, the two characters merge, retroactively.
- `scripts/build.py`: merges extracts, reconciles ids coined differently by different passes, widens each chapter's dates to the story time it narrates, validates references.
- `web/`: static viewer (D3). Map auto-frames each chapter, trails fade with age, the relationship graph keeps only the principal cast plus whoever is active in the last few chapters.
