"""Shared setup for the tests: put scripts/ on the import path and build throwaway books.

The scripts import each other as top-level modules (`from common import ...`), so tests do the same.
"""
import contextlib
import json
import pathlib
import sys
import tempfile
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build  # noqa: E402
import sitegen  # noqa: E402
import common  # noqa: E402
import extract  # noqa: E402


def chapter(n: int, **fields) -> dict:
    """A minimal valid chapter extract; pass fields to fill it in."""
    ch = {"chapter": n, "title": f"Chapter {n}", "narrators": [], "dateStart": None, "dateEnd": None,
          "summary": "", "characters": [], "places": [], "movements": [], "relationships": [],
          "events": [], "states": [], "reveals": []}
    ch.update(fields)
    return ch


def char(cid: str, name: str = "", aliases=(), on_page: bool = True, blurb: str = "") -> dict:
    return {"id": cid, "name": name or cid.replace("-", " ").title(), "aliases": list(aliases),
            "blurb": blurb, "onPage": on_page}


def place(pid: str, lat: float, lon: float, kind: str = "city", name: str = "") -> dict:
    return {"id": pid, "name": name or pid.title(), "lat": lat, "lon": lon, "kind": kind}


@contextlib.contextmanager
def temp_books(books: dict):
    """Write {slug: (book_json, [chapter extracts])} into a temp books/ dir and point every script at it.

    Yields the temp root, which also holds an empty web/stories for build.py.
    """
    with tempfile.TemporaryDirectory() as tmp, contextlib.ExitStack() as stack:
        root = pathlib.Path(tmp)
        books_dir, stories = root / "books", root / "web" / "stories"
        stories.mkdir(parents=True)
        for slug, (book, chapters) in books.items():
            d = books_dir / slug / "extract"
            d.mkdir(parents=True)
            (books_dir / slug / "book.json").write_text(json.dumps(book))
            for ch in chapters:
                (d / f"{ch['chapter']:02d}.json").write_text(json.dumps(ch))
        for module in (common, build, extract):
            stack.enter_context(mock.patch.object(module, "BOOKS", books_dir))
        for module in (common, build):
            stack.enter_context(mock.patch.object(module, "STORIES", stories))
        stack.enter_context(mock.patch.object(sitegen, "WEB", root / "web"))
        stack.enter_context(mock.patch.object(sitegen, "SITE_FILE", root / "site.json"))
        yield root
