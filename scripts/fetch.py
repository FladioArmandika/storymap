#!/usr/bin/env python3
"""Download a Project Gutenberg book and split it into chapter files.

    python3 scripts/fetch.py 103 --slug eighty-days --year 1872
    python3 scripts/fetch.py --file my-book.txt --slug my-book --title "My Book" --author "Me"

Writes books/<slug>/source.txt (the file as downloaded, licence included), books/<slug>/chapters/NN.txt
(one file per chapter, heading included, from the text between Gutenberg's START and END markers)
and books/<slug>/book.json.

By default the chapters are the longest run of headings numbered 1, 2, 3..., which skips a table of contents.
--all-headings takes every heading the pattern matches instead, for books whose numbering restarts (a novel in
several Books, letters before Chapter 1) or that have no numbers at all; the pattern must then not match the
contents lines, which usually differ by indentation. --strip-illustrations drops [Illustration: ...] blocks.
"""
import argparse
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOOKS = ROOT / "books"

# A chapter heading on a line of its own: "CHAPTER I", "Chapter 12.", "CHAPTER XXI. IN WHICH ..."
HEADING = r"^[ \t]*(?:CHAPTER|Chapter)[ \t]+([IVXLC]+|\d+)\b.*$"
ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}
# "[Illustration]" or "[Illustration: caption]" on lines of its own; the caption may hold [bracketed] lines
ILLUSTRATION = re.compile(r"^[ \t]*\[Illustration(?::((?:[^\[\]]|\[[^\[\]]*\])*))?\][ \t]*\n?(?:[ \t]*\n)*", re.M)


def roman_to_int(s: str) -> int:
    if s.isdigit():
        return int(s)
    total = 0
    for a, b in zip(s, s[1:] + " "):
        v = ROMAN[a]
        total += -v if b != " " and ROMAN[b] > v else v
    return total


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def download(book_id: int) -> str:
    url = f"https://www.gutenberg.org/cache/epub/{book_id}/pg{book_id}.txt"
    req = urllib.request.Request(url, headers={"User-Agent": "storymap-fetch/0.1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8-sig")


def strip_gutenberg(text: str) -> tuple[str, dict]:
    """Return the book body and the Title/Author fields from the Gutenberg header."""
    meta = {}
    for key in ("Title", "Author"):
        m = re.search(rf"^{key}:\s*(.+)$", text, re.M)
        if m:
            meta[key.lower()] = m.group(1).strip()
    start = re.search(r"^\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG.*$", text, re.M)
    end = re.search(r"^\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG.*$", text, re.M)
    body = text[start.end() if start else 0: end.start() if end else len(text)]
    return body.strip("\n") + "\n", meta


def strip_illustrations(body: str, pattern: str) -> str:
    """Drop [Illustration] blocks and the blank lines after them.

    A chapter heading (a line matching pattern) or THE END printed inside one, as on a decorated first or last
    page, is kept as a line of its own.
    """
    def keep(m):
        caption = m.group(1) or ""
        if re.fullmatch(r"\s*THE\s+END\.?\s*", caption):
            return "THE END\n\n"
        heads = [line.strip() for line in caption.split("\n") if re.match(pattern, line)]
        return "\n".join(heads) + "\n\n" if heads else ""
    return ILLUSTRATION.sub(keep, body)


def best_run(body: str, pattern: str) -> list[tuple[int, int]]:
    """The (position, number) of each heading in the longest, most spread-out run numbered from 1."""
    heads = [(m.start(), roman_to_int(m.group(1))) for m in re.finditer(pattern, body, re.M)]
    runs, run = [], []
    for pos, n in heads:
        if run and n != run[-1][1] + 1:
            runs.append(run)
            run = []
        if run or n == 1:
            run.append((pos, n))
    if run:
        runs.append(run)
    if not runs:
        sys.exit(f"no chapter headings matched {pattern!r}; pass --pattern")

    def spread(r):
        return (r[-1][0] - r[0][0]) / max(len(r) - 1, 1) if len(r) > 1 else len(body) - r[0][0]
    return max(runs, key=lambda r: (len(r), spread(r)))


def split_chapters(body: str, pattern: str, all_headings: bool = False) -> list[str]:
    """Split on chapter headings, skipping the table of contents.

    A contents list repeats every heading a line or two apart, so each time the numbering restarts at 1
    we start a new run, and keep the run whose headings are furthest apart: that's the book itself.
    With all_headings, every match starts a chapter, numbered or not.
    """
    if all_headings:
        starts = [m.start() for m in re.finditer(pattern, body, re.M)]
        if not starts:
            sys.exit(f"no chapter headings matched {pattern!r}; pass --pattern")
    else:
        if re.compile(pattern).groups < 1:
            sys.exit(f"{pattern!r} has no group for the chapter number; add one, or pass --all-headings")
        starts = [pos for pos, _ in best_run(body, pattern)]
    starts.append(len(body))
    chapters = [body[a:b].strip("\n") + "\n" for a, b in zip(starts, starts[1:])]
    # the last chapter often runs on into "THE END" and the publisher's advertisements
    end = re.search(r"^\s*THE END\.?\s*$", chapters[-1], re.M | re.I)
    if end:
        chapters[-1] = chapters[-1][: end.start()].rstrip("\n") + "\n"
    return chapters


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("gutenberg_id", nargs="?", type=int, help="Project Gutenberg ebook number")
    ap.add_argument("--file", type=pathlib.Path, help="use a local plain-text file instead of downloading")
    ap.add_argument("--slug", help="folder name under books/ (default: from the title)")
    ap.add_argument("--title")
    ap.add_argument("--author")
    ap.add_argument("--year", type=int, help="first publication year, shown in the viewer")
    ap.add_argument("--pattern", default=HEADING, help="regex for a chapter heading line; group 1 is the number")
    ap.add_argument("--all-headings", action="store_true",
                    help="every line the pattern matches starts a chapter, even if the numbering restarts or is absent")
    ap.add_argument("--strip-illustrations", action="store_true", help="drop [Illustration: ...] blocks")
    ap.add_argument("--force", action="store_true", help="overwrite existing chapter files")
    args = ap.parse_args()
    if not args.gutenberg_id and not args.file:
        ap.error("give a Gutenberg id or --file")

    raw = args.file.read_text(encoding="utf-8-sig") if args.file else download(args.gutenberg_id)
    raw = raw.replace("\r\n", "\n")
    body, meta = strip_gutenberg(raw)
    title = args.title or meta.get("title") or (args.file.stem if args.file else f"Gutenberg {args.gutenberg_id}")
    slug = args.slug or slugify(title)
    book = BOOKS / slug
    chdir = book / "chapters"
    if chdir.exists() and any(chdir.iterdir()) and not args.force:
        sys.exit(f"{chdir.relative_to(ROOT)} already has chapters; pass --force to overwrite")

    if args.strip_illustrations:
        body = strip_illustrations(body, args.pattern)
    chapters = split_chapters(body, args.pattern, args.all_headings)
    chdir.mkdir(parents=True, exist_ok=True)
    for old in chdir.glob("*.txt"):
        old.unlink()
    (book / "source.txt").write_text(raw)
    for i, text in enumerate(chapters, 1):
        (chdir / f"{i:02d}.txt").write_text(text)

    meta_path = book / "book.json"
    info = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    info.update({k: v for k, v in {
        "title": title, "author": args.author or meta.get("author"), "year": args.year,
        "gutenberg": args.gutenberg_id,
    }.items() if v is not None})
    meta_path.write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n")

    words = [len(t.split()) for t in chapters]
    print(f"{slug}: {len(chapters)} chapters, {sum(words):,} words "
          f"(shortest {min(words):,}, longest {max(words):,}) -> {book.relative_to(ROOT)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
