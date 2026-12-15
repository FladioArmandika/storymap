#!/usr/bin/env python3
"""Merge each book's chapter extracts into web/stories/<slug>.json and report data problems.

    python3 scripts/build.py            # every book under books/ that isn't a draft
    python3 scripts/build.py dracula    # just one
    python3 scripts/build.py --check    # write nothing; exit 1 if web/stories is stale or the data has problems
"""
import argparse
import collections
import json
import sys

import sitegen
from common import BOOKS, MOVING_KINDS, PLACE_KINDS, REL_TYPES, STORIES, load_book

# colours for an automatically picked cast, most prominent character first
PALETTE = ["#d4a55a", "#7fb8a4", "#e7a1b0", "#8fa8d8", "#b48ad6", "#e0884a", "#a9c46c", "#c8323c", "#a39684", "#e05a8a"]


def apply_reveal(ch: dict, old: str, new: str) -> None:
    """From the reveal chapter on, `old` is known to be `new`: rewrite ids and merge aliases."""
    sub = lambda x: new if x == old else x
    chars = ch.get("characters", [])
    olds = [c for c in chars if c["id"] == old]
    if olds:
        target = next((c for c in chars if c["id"] == new), None)
        if target is None:
            target = dict(olds[0], id=new)
            chars.append(target)
        for o in olds:
            target["aliases"] = sorted(set(target.get("aliases", [])) | set(o.get("aliases", [])) | {o["name"]})
            target["onPage"] = target.get("onPage") or o.get("onPage")
        ch["characters"] = [c for c in chars if c["id"] != old]
    ch["narrators"] = [sub(x) for x in ch.get("narrators", [])]
    for m in ch.get("movements", []):
        m["character"] = sub(m["character"])
    for e in ch.get("events", []):
        e["characters"] = list(dict.fromkeys(sub(x) for x in e.get("characters", [])))
    for s in ch.get("states", []):
        s["character"] = sub(s["character"])
    rels = []
    for r in ch.get("relationships", []):
        r["a"], r["b"] = sub(r["a"]), sub(r["b"])
        if r["a"] != r["b"]:
            rels.append(r)
    ch["relationships"] = rels


def normalize(chapters: list, aliases: dict) -> None:
    """Rewrite duplicate ids (book.json "aliases") and give every fixed place one set of coordinates.

    Only plain duplicates belong in aliases: two chapters coining different ids for the same thing.
    Anything the reader learns later ("the driver was the Count") is a reveal instead.
    Ships and vehicles keep their per-chapter positions.
    """
    sub = lambda x: aliases.get(x, x)
    coords = {}
    for ch in chapters:
        for p in ch.get("places", []):
            p["id"] = sub(p["id"])
            if p.get("kind") in MOVING_KINDS:
                continue
            if p["id"] in coords:
                p["lat"], p["lon"] = coords[p["id"]]
            else:
                coords[p["id"]] = (p["lat"], p["lon"])
        seen, places = set(), []
        for p in ch.get("places", []):
            if p["id"] not in seen:
                seen.add(p["id"]); places.append(p)
        ch["places"] = places
        for c in ch.get("characters", []):
            c["id"] = sub(c["id"])
        ch["narrators"] = [sub(x) for x in ch.get("narrators", [])]
        for m in ch.get("movements", []):
            m["character"], m["place"] = sub(m["character"]), sub(m["place"])
        for e in ch.get("events", []):
            if e.get("place"):
                e["place"] = sub(e["place"])
            e["characters"] = [sub(x) for x in e.get("characters", [])]
        for r in ch.get("relationships", []):
            r["a"], r["b"] = sub(r["a"]), sub(r["b"])
        for st in ch.get("states", []):
            st["character"] = sub(st["character"])
        for rv in ch.get("reveals", []):
            rv["from"], rv["into"] = sub(rv["from"]), sub(rv["into"])


def story_span(ch: dict) -> None:
    """Widen dateStart/dateEnd to every dated event and movement in the chapter.

    A chapter's own dates are its first and last diary headings or stated days, but chapters often open
    by continuing the previous entry or recounting "last night", so their events start earlier.
    MM-DD strings compare correctly as text.
    """
    dates = [d for d in (ch.get("dateStart"), ch.get("dateEnd")) if d]
    dates += [x["date"] for x in ch.get("events", []) + ch.get("movements", []) if x.get("date")]
    if dates:
        ch["dateStart"], ch["dateEnd"] = min(dates), max(dates)


def pick_cast(chapters: list, book: dict) -> list:
    """The principal cast gets colours, trails and a permanent place in the graph.

    book.json can name it. Otherwise each character scores one point per chapter they're on the page plus
    a third of the weight of the events they take part in, and the cast is everyone within a tenth of the
    top score. Counting events matters: minor figures who bookend a story (the Reform Club members in
    Eighty Days) appear in as many chapters as a mid-book lead but do far less in them.
    """
    if book.get("cast"):
        return [{"id": cid, **v} for cid, v in book["cast"].items()]
    on_page, score = collections.Counter(), collections.Counter()
    for ch in chapters:
        for c in ch.get("characters", []):
            if c.get("onPage"):
                on_page[c["id"]] += 1
                score[c["id"]] += 1
        for e in ch.get("events", []):
            for cid in e.get("characters", []):
                score[cid] += e.get("weight", 1) / 3
    if not score:
        return []
    top = max(score.values())
    ranked = sorted((cid for cid in on_page if on_page[cid] >= 2 and score[cid] >= top / 10), key=lambda cid: -score[cid])
    return [{"id": cid, "color": PALETTE[i]} for i, cid in enumerate(ranked[:len(PALETTE)])]


def check(ch: dict, states: dict) -> list:
    n = ch.get("chapter")
    problems = []
    chars = {c["id"] for c in ch.get("characters", [])}
    places = {p["id"] for p in ch.get("places", [])}
    for p in ch.get("places", []):
        if p.get("kind") not in PLACE_KINDS:
            problems.append(f"ch{n}: place {p['id']} has unknown kind {p.get('kind')}")
    for m in ch.get("movements", []):
        if m["character"] not in chars:
            problems.append(f"ch{n}: movement of unlisted character {m['character']}")
        if m["place"] not in places:
            problems.append(f"ch{n}: movement to unlisted place {m['place']}")
    for r in ch.get("relationships", []):
        if r.get("type") not in REL_TYPES:
            problems.append(f"ch{n}: unknown relationship type {r.get('type')}")
    for s in ch.get("states", []):
        if s.get("state") not in states:
            problems.append(f"ch{n}: unknown state {s.get('state')}")
    for e in ch.get("events", []):
        if e.get("place") and e["place"] not in places:
            problems.append(f"ch{n}: event at unlisted place {e['place']}")
    return problems


def assemble(slug: str) -> tuple[dict | None, list]:
    """The story for one book as the viewer gets it, plus data problems. None when nothing is extracted yet."""
    book = load_book(slug)
    src = BOOKS / slug / "extract"
    chapters, problems = [], []
    for f in sorted(src.glob("[0-9][0-9].json")):
        try:
            ch = json.loads(f.read_text())
        except json.JSONDecodeError as e:
            problems.append(f"{f.name}: invalid JSON ({e})")
            continue
        problems += check(ch, book["states"])
        chapters.append(ch)
    if not chapters:
        return None, problems

    chapters.sort(key=lambda c: c["chapter"])
    if slug in sitegen.RESERVED:
        problems.append(f"the slug {slug!r} is taken by the site's own pages; rename the book's folder")
    labels = book.get("chapterLabels")
    if labels is not None:
        if len(labels) != len(chapters):
            problems.append(f"chapterLabels has {len(labels)} labels for {len(chapters)} chapters")
        for ch, lab in zip(chapters, labels):
            ch["label"] = lab
    normalize(chapters, book.get("aliases", {}))
    for ch in chapters:
        story_span(ch)
    missing = sorted(set(range(1, chapters[-1]["chapter"] + 1)) - {c["chapter"] for c in chapters})
    if missing:
        problems.append(f"missing chapters: {missing}")

    # identity reveals: hand-written ones in reveals.json plus those the extraction found chapter by chapter
    path = BOOKS / slug / "reveals.json"
    reveals = json.loads(path.read_text()) if path.exists() else []
    for ch in chapters:
        reveals += [dict(rv, chapter=ch["chapter"]) for rv in ch.pop("reveals", [])]
    for rv in reveals:
        for ch in chapters:
            if ch["chapter"] >= rv["chapter"]:
                apply_reveal(ch, rv["from"], rv["into"])

    story = {
        "slug": slug,
        "title": book["title"],
        "author": book.get("author"),
        "year": book.get("year"),
        "blurb": book.get("blurb"),
        "checked": bool(book.get("checked")),
        "cast": pick_cast(chapters, book),
        "states": book["states"],
        "chapters": chapters,
        "reveals": reveals,
    }
    return story, problems


def build(slug: str) -> int:
    story, problems = assemble(slug)
    if story is None:
        print(f"{slug}: no extracts in books/{slug}/extract, skipped")
        return 0
    STORIES.mkdir(parents=True, exist_ok=True)
    out = STORIES / f"{slug}.json"
    out.write_text(json.dumps(story, ensure_ascii=False, separators=(",", ":")))
    print(f"{slug}: wrote {out.relative_to(BOOKS.parent)}, {len(story['chapters'])} chapters, {len(story['reveals'])} reveal(s), "
          f"cast {', '.join(c['id'] for c in story['cast'])}")
    for p in problems:
        print("  warn:", p)
    return len(problems)


def index_entries(stories: dict) -> list:
    """The viewer's book picker: one entry per story, by title."""
    entries = [{"slug": slug, "title": s["title"], "author": s.get("author"), "year": s.get("year"),
                "chapters": len(s["chapters"])} for slug, s in stories.items()]
    entries.sort(key=lambda e: sitegen.shelf_order(e["title"]))
    return entries


def built_stories() -> dict:
    """Every story already in web/stories, by slug."""
    return {f.stem: json.loads(f.read_text()) for f in sorted(STORIES.glob("*.json")) if f.name != "index.json"}


def write_index() -> None:
    """web/stories/index.json lists every built story for the viewer's book picker."""
    STORIES.mkdir(parents=True, exist_ok=True)
    (STORIES / "index.json").write_text(json.dumps(index_entries(built_stories()), ensure_ascii=False, indent=2) + "\n")


def write_site() -> None:
    """The book picker's index and every HTML page, from whatever is in web/stories."""
    write_index()
    sitegen.write(built_stories())


def check_built(slugs: list, every: bool = False) -> int:
    """Rebuild in memory and compare with what's committed in web/stories, so CI catches extracts that
    changed without a rebuild, and data problems that a plain build only prints as warnings. With every,
    a story in web/stories that no book builds (a draft, or a book since removed) is a problem too: the
    viewer would offer it."""
    stale, problems = [], []
    built = built_stories()
    if every:
        problems += [f"{slug}: web/stories/{slug}.json is not built from any book; delete it"
                     for slug in sorted(set(built) - set(slugs))]
    expected = dict(built)
    for slug in slugs:
        story, probs = assemble(slug)
        problems += [f"{slug}: {p}" for p in probs]
        if story is None:
            print(f"{slug}: no extracts in books/{slug}/extract, skipped")
            continue
        expected[slug] = json.loads(json.dumps(story))  # as it would read back from the file
        if built.get(slug) != expected[slug]:
            stale.append(f"web/stories/{slug}.json")
    index = STORIES / "index.json"
    if not index.exists() or json.loads(index.read_text()) != index_entries(expected):
        stale.append("web/stories/index.json")
    stale += [f"web/{f}" for f in sitegen.stale(expected)]
    for f in stale:
        print(f"stale: {f}")
    for p in problems:
        print(f"problem: {p}")
    if stale or problems:
        if stale:
            print("run python3 scripts/build.py to rebuild")
        return 1
    print(f"ok: {len(slugs)} book(s) built and up to date, no data problems")
    return 0


def default_slugs() -> list:
    return sorted(p.name for p in BOOKS.iterdir() if (p / "book.json").exists() and not load_book(p.name).get("draft"))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("books", nargs="*", metavar="book", help="books to build (default: every book that isn't a draft)")
    ap.add_argument("--check", action="store_true",
                    help="write nothing; exit 1 if web/stories is out of date or the data has problems")
    args = ap.parse_args()
    slugs = args.books or default_slugs()
    if args.check:
        return check_built(slugs, every=not args.books)
    for slug in slugs:
        build(slug)
    write_site()
    return 0


if __name__ == "__main__":
    sys.exit(main())
