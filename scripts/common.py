"""Paths, vocabularies and book settings shared by the storymap scripts."""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOOKS = ROOT / "books"
STORIES = ROOT / "web" / "stories"

REL_TYPES = ["family", "engaged", "married", "friend", "suitor", "colleague",
             "mentor", "ally", "enemy", "prey", "servant", "rival"]
PLACE_KINDS = ["city", "town", "building", "landmark", "region", "ship", "vehicle"]
MOVING_KINDS = {"ship", "vehicle"}  # their position is per chapter, not fixed

# How the viewer draws a character in each state: normal, marked (a dashed warning ring),
# changed (dark body, red ring) or gone (hollow, with a cross after the name).
DEFAULT_STATES = {"alive": "normal", "injured": "marked", "captive": "marked", "missing": "marked", "dead": "gone"}
STATE_STYLES = {"normal", "marked", "changed", "gone"}

MMDD = re.compile(r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


def book_dir(slug: str) -> pathlib.Path:
    d = BOOKS / slug
    if not (d / "book.json").exists():
        known = ", ".join(sorted(p.name for p in BOOKS.iterdir() if (p / "book.json").exists())) if BOOKS.exists() else ""
        sys.exit(f"no book '{slug}' (books/{slug}/book.json missing). Known: {known or 'none'}")
    return d


def load_book(slug: str) -> dict:
    """book.json plus defaults. Optional keys:

    cast     {id: {"color": "#hex", "short": "Name"}}: principal characters; picked automatically if absent
    aliases  {duplicate-id: id}: ids two chapters coined for the same thing
    states   {state: style}: the condition vocabulary (default DEFAULT_STATES)
    notes    extra guidance for the extraction prompt
    draft    true for a scratch copy (see compare.py): build.py skips it unless named
    """
    book = json.loads((book_dir(slug) / "book.json").read_text())
    book.setdefault("states", DEFAULT_STATES)
    bad = {k: v for k, v in book["states"].items() if v not in STATE_STYLES}
    if bad:
        sys.exit(f"books/{slug}/book.json: unknown state styles {bad}; use {sorted(STATE_STYLES)}")
    return book


def chapter_numbers(slug: str) -> list[int]:
    return sorted(int(p.stem) for p in (BOOKS / slug / "chapters").glob("[0-9][0-9].txt"))


def extract_path(slug: str, n: int) -> pathlib.Path:
    return BOOKS / slug / "extract" / f"{n:02d}.json"
