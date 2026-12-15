#!/usr/bin/env python3
"""Add a source quote to every event of books extracted before extract.py asked for quotes.

    python3 scripts/quote.py dracula                  # every chapter with an event that has no quote yet
    python3 scripts/quote.py dracula --chapters 3-5 --force

Each chapter's text goes to Claude with its events, and Claude picks the passage that shows each one. A quote is
kept only if it is in the chapter (see extract.locate), so it can't invent one. Chapters are independent here,
so several run at once (--jobs). Then run build.py.
"""
import argparse
import concurrent.futures
import json
import sys
import time

from common import BOOKS, chapter_numbers, extract_path
from extract import ExtractError, MODEL, call_api, call_claude_code, locate, parse_chapters, pick_backend

SYSTEM = """You match plot events to the passages of a novel's chapter that show them happening.

For each numbered event, copy the passage of the chapter that best shows it, word for word: one or two sentences, at most 40 words. Readers use it to check the event against the book, so copy it exactly, without changes or ellipses; a quote that isn't in the text is thrown away. Use "" when no single passage shows the event."""

FORMAT = {"type": "object", "additionalProperties": False, "required": ["quotes"], "properties": {
    "quotes": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["event", "quote"],
                                          "properties": {"event": {"type": "integer"}, "quote": {"type": "string"}}}}}}


def message(text: str, events: list) -> str:
    listed = "\n".join(f"{i}. {e['text']}" for i, e in enumerate(events, 1))
    return f"<chapter>\n{text.strip()}\n</chapter>\n\n<events>\n{listed}\n</events>\n\nGive a quote for each of the {len(events)} events."


def quote_chapter(slug: str, n: int, call, model: str, effort: str) -> str:
    path = extract_path(slug, n)
    ch = json.loads(path.read_text())
    events = ch.get("events", [])
    if not events:
        return f"ch {n:02d}  no events"
    text = (BOOKS / slug / "chapters" / f"{n:02d}.txt").read_text()
    t0 = time.time()
    data, cost = call(SYSTEM, message(text, events), FORMAT, model, effort)
    picked = {q["event"]: q["quote"] for q in data["quotes"]}
    found = 0
    for i, e in enumerate(events, 1):
        e["quote"] = locate(picked.get(i, ""), text) if picked.get(i) else ""
        found += bool(e["quote"])
    path.write_text(json.dumps(ch, ensure_ascii=False, indent=2) + "\n")
    return f"ch {n:02d}  {found}/{len(events)} events quoted  ({time.time() - t0:.0f}s, {cost})"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("book")
    ap.add_argument("--chapters", help="e.g. 1-5,8 (default: every chapter with an unquoted event)")
    ap.add_argument("--force", action="store_true", help="redo chapters whose events already have quotes")
    ap.add_argument("--backend", choices=["api", "claude-code"])
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--effort", default="low", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--jobs", type=int, default=4, help="chapters at once (default 4)")
    args = ap.parse_args()

    done = [n for n in chapter_numbers(args.book) if extract_path(args.book, n).exists()]
    todo = parse_chapters(args.chapters, done) if args.chapters else done
    if not args.force:
        todo = [n for n in todo if any("quote" not in e for e in json.loads(extract_path(args.book, n).read_text()).get("events", []))]
    if not todo:
        print("nothing to do: every chosen chapter's events have quotes (--force redoes them)")
        return 0
    backend = args.backend or pick_backend()
    call = call_api if backend == "api" else call_claude_code
    print(f"{args.book}: quoting {len(todo)} chapter(s) with {args.model} at {args.effort} effort via {backend}", flush=True)
    failed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.jobs)) as pool:
        jobs = {pool.submit(quote_chapter, args.book, n, call, args.model, args.effort): n for n in todo}
        for job in concurrent.futures.as_completed(jobs):
            try:
                print(job.result(), flush=True)
            except ExtractError as e:
                failed += 1
                print(f"ch {jobs[job]:02d}  failed: {e}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
