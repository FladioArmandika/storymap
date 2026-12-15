#!/usr/bin/env python3
"""Turn each chapter of a book into story data with Claude, one chapter at a time, in reading order.

    python3 scripts/extract.py eighty-days                    # every chapter not extracted yet
    python3 scripts/extract.py eighty-days --chapters 5-9 --force
    python3 scripts/extract.py eighty-days --chapters 3 --show-prompt

Each chapter is sent with what a reader knows from the chapters before it (characters, places,
summaries), never anything after it. That keeps ids consistent from chapter to chapter without
leaking later events into earlier ones. Output: books/<slug>/extract/NN.json, which build.py reads.

Two ways to reach Claude (--backend, picked automatically by default):
  api          the Anthropic API via the `anthropic` package. Sign in with `ant auth login`,
               or set ANTHROPIC_API_KEY.
  claude-code  the `claude` command line in headless mode, using your Claude Code login.
"""
import argparse
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time

from common import (BOOKS, MMDD, PLACE_KINDS, REL_TYPES, chapter_numbers, extract_path,
                    load_book)

PROMPT = (pathlib.Path(__file__).parent / "extract_prompt.md").read_text()
MODEL = "claude-opus-5-5"


# ---------- output schema ----------

def schema(states: list[str]) -> dict:
    s = {"type": "string"}
    nullable = lambda t: {"anyOf": [t, {"type": "null"}]}
    enum = lambda values: {"type": "string", "enum": values}
    arr = lambda items: {"type": "array", "items": items}

    def obj(props):
        return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}

    return obj({
        "chapter": {"type": "integer"},
        "title": s,
        "narrators": arr(s),
        "dateStart": nullable(s),
        "dateEnd": nullable(s),
        "summary": s,
        "characters": arr(obj({"id": s, "name": s, "aliases": arr(s), "blurb": s, "onPage": {"type": "boolean"}})),
        "places": arr(obj({"id": s, "name": s, "lat": {"type": "number"}, "lon": {"type": "number"},
                           "kind": enum(PLACE_KINDS)})),
        "movements": arr(obj({"character": s, "place": s, "date": nullable(s), "order": {"type": "integer"}})),
        "relationships": arr(obj({"a": s, "b": s, "type": enum(REL_TYPES), "note": s,
                                  "status": enum(["new", "changed", "ongoing"])})),
        "events": arr(obj({"date": nullable(s), "place": nullable(s), "characters": arr(s), "text": s,
                           "weight": {"type": "integer"}, "quote": s})),
        "states": arr(obj({"character": s, "state": enum(states), "note": s})),
        "reveals": arr(obj({"from": s, "into": s, "text": s})),
    })


# ---------- what the reader knows before chapter n ----------

def story_so_far(slug: str, book: dict, n: int) -> dict:
    """Fold the extracts of chapters 1..n-1 into one roster of characters, places and summaries."""
    aliases = book.get("aliases", {})
    merged = {}  # reveal: old id -> true id
    canon = lambda x: merged.get(aliases.get(x, x), aliases.get(x, x))
    chars, places, chapters = {}, {}, []
    for m in range(1, n):
        f = extract_path(slug, m)
        if not f.exists():
            continue
        ch = json.loads(f.read_text())
        for rv in ch.get("reveals", []):
            merged[rv["from"]] = rv["into"]
            old = chars.pop(rv["from"], None)
            if old and rv["into"] in chars:
                chars[rv["into"]]["aliases"] |= old["aliases"] | {old["name"]}
            elif old:
                chars[rv["into"]] = old
        for c in ch.get("characters", []):
            cid = canon(c["id"])
            k = chars.setdefault(cid, {"name": c["name"], "aliases": set(), "blurb": "", "last": m})
            if cid == c["id"]:
                k["name"] = c["name"]
                k["blurb"] = c.get("blurb") or k["blurb"]
            else:
                k["aliases"].add(c["name"])
            k["aliases"] |= set(c.get("aliases", []))
            if c.get("onPage"):
                k["last"] = m
        for p in ch.get("places", []):
            pid = aliases.get(p["id"], p["id"])
            if pid not in places or p.get("kind") in ("ship", "vehicle"):
                places[pid] = {"id": pid, "name": p["name"], "lat": p["lat"], "lon": p["lon"], "kind": p.get("kind")}
        for mv in sorted(ch.get("movements", []), key=lambda x: x.get("order") or 0):
            cid = canon(mv["character"])
            if cid in chars:
                chars[cid]["lastSeen"] = aliases.get(mv["place"], mv["place"])
        for st in ch.get("states", []):
            cid = canon(st["character"])
            if cid in chars:
                chars[cid]["state"] = st["state"]
        dates = "–".join(dict.fromkeys(d for d in (ch.get("dateStart"), ch.get("dateEnd")) if d))
        chapters.append({"chapter": m, "title": ch.get("title"), "dates": dates or None, "summary": ch.get("summary")})

    roster = []
    for cid, k in sorted(chars.items(), key=lambda kv: (-kv[1]["last"], kv[1]["name"])):
        names = sorted({a for a in k["aliases"] if a and a.lower() != k["name"].lower()}, key=len)
        entry = {"id": cid, "name": k["name"], "aliases": names[:10], "blurb": k["blurb"], "lastChapter": k["last"]}
        for opt in ("state", "lastSeen"):
            if k.get(opt):
                entry[opt] = k[opt]
        roster.append(entry)
    return {"chapters": chapters, "characters": roster, "places": list(places.values())}


def user_message(slug: str, book: dict, n: int) -> str:
    text = (BOOKS / slug / "chapters" / f"{n:02d}.txt").read_text()
    byline = f"{book['title']}" + (f" by {book['author']}" if book.get("author") else "") + (
        f" ({book['year']})" if book.get("year") else "")
    parts = [f"Book: {byline}"]
    if book.get("notes"):
        parts.append(f"Notes on this book: {book['notes']}")
    so_far = story_so_far(slug, book, n)
    parts.append("<story_so_far>\n" + (json.dumps(so_far, ensure_ascii=False) if n > 1 else "This is the first chapter.")
                 + "\n</story_so_far>")
    parts.append("Relationship types: " + ", ".join(REL_TYPES) + "\nCharacter states: " + ", ".join(book["states"]))
    parts.append(f'<chapter number="{n}">\n{text.strip()}\n</chapter>')
    parts.append(f"Record chapter {n}.")
    return "\n\n".join(parts)


# ---------- calling Claude ----------

class ExtractError(Exception):
    pass


NO_CREDENTIALS = ("no API credentials: run `ant auth login` or set ANTHROPIC_API_KEY, "
                  "or use --backend claude-code to go through your Claude Code login")


def call_api(system: str, user: str, fmt: dict, model: str, effort: str) -> tuple[dict, str]:
    try:
        import anthropic
    except ImportError:
        raise ExtractError("the api backend needs the anthropic package: pip install -r requirements.txt")
    client = anthropic.Anthropic()
    try:
        # streaming because a long chapter's output plus thinking can take minutes;
        # fallbacks: if a safety classifier declines (a violent chapter, say), another model finishes the request
        with client.beta.messages.stream(
            model=model,
            max_tokens=64000,
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": fmt}},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        ) as stream:
            msg = stream.get_final_message()
    except TypeError as e:  # raised before any request when no credentials are configured at all
        if "authentication" not in str(e):
            raise
        raise ExtractError(NO_CREDENTIALS)
    except anthropic.AuthenticationError:
        raise ExtractError(NO_CREDENTIALS)
    except anthropic.RateLimitError as e:
        raise ExtractError(f"rate limited after retries: {e.message}")
    except anthropic.APIStatusError as e:
        raise ExtractError(f"API error {e.status_code}: {e.message}")
    except anthropic.APIConnectionError as e:
        raise ExtractError(f"network error: {e}")
    if msg.stop_reason == "refusal":
        raise ExtractError(f"declined: {getattr(msg.stop_details, 'explanation', '') or 'no explanation'}")
    if msg.stop_reason == "max_tokens":
        raise ExtractError("ran out of output tokens")
    text = next((b.text for b in msg.content if b.type == "text"), "")
    u = msg.usage
    return json.loads(text), f"{u.input_tokens:,} in / {u.output_tokens:,} out tokens"


def call_claude_code(system: str, user: str, fmt: dict, model: str, effort: str) -> tuple[dict, str]:
    cmd = ["claude", "-p", "--model", model, "--effort", effort, "--output-format", "json",
           "--json-schema", json.dumps(fmt), "--system-prompt", system, "--tools", "",
           "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config",
           "--setting-sources", "project"]  # skip your user-level hooks and plugins
    try:
        r = subprocess.run(cmd, input=user, capture_output=True, text=True, timeout=1800)
    except subprocess.TimeoutExpired:
        raise ExtractError("claude did not finish within 30 minutes")
    try:
        out = json.loads(r.stdout)
    except json.JSONDecodeError:
        raise ExtractError(f"claude exited {r.returncode}: {(r.stderr or r.stdout).strip()[:500]}")
    if out.get("is_error") or not isinstance(out.get("structured_output"), dict):
        raise ExtractError(f"claude: {out.get('subtype')} {str(out.get('result'))[:500]}")
    return out["structured_output"], f"${out.get('total_cost_usd', 0):.2f} at API prices"


def pick_backend() -> str:
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN") \
            or (pathlib.Path.home() / ".config" / "anthropic").exists():
        return "api"
    return "claude-code" if shutil.which("claude") else "api"


# ---------- checking the answer ----------

# Gutenberg texts and Claude spell punctuation differently: curly or straight quotes, -- or an em dash, _italics_.
FOLD = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2014": "-", "\u2013": "-", "_": None})


def locate(quote: str, text: str) -> str:
    """The passage of text that quote copies, as the book prints it, or "" if the text has no such passage.

    Matching ignores case, spacing and the punctuation spellings above, so a faithful quote is found however
    it was typed. What comes back is the book's own wording, never the model's, so a quote can't misquote.
    """
    def fold(s):
        chars, where = [], []
        for i, ch in enumerate(s):
            for c in ch.translate(FOLD).lower().replace("-", " - "):
                if c.isspace():
                    if chars and chars[-1] != " ":
                        chars.append(" "); where.append(i)
                else:
                    chars.append(c); where.append(i)
        return "".join(chars), where

    # -- and an em dash read the same
    q, _ = fold(quote.replace("--", "\u2014").strip().strip('"\u201c\u201d\'.,;: '))
    q = q.strip()
    if len(q) < 12:
        return ""
    source = text.replace("--", "\u2014")
    t, where = fold(source)
    at = t.find(q)
    if at < 0:
        return ""
    end = where[at + len(q) - 1] + 1
    if end < len(source) and source[end] in ".!?":  # end on the book's own full stop
        end += 1
    return " ".join(source[where[at]:end].replace("_", "").split())


def tidy(data: dict, n: int, so_far: dict, states: list[str], text: str = "") -> list[str]:
    """Fix what can be fixed in place and return a note for everything else.

    The schema guarantees the shape; this checks that ids point somewhere. A reference to someone or
    somewhere from the story so far that the chapter forgot to list is copied in; anything unknown is dropped.
    """
    notes = []
    data["chapter"] = n
    known_chars = {c["id"]: c for c in so_far["characters"]}
    known_places = {p["id"]: p for p in so_far["places"]}
    for k in ("dateStart", "dateEnd"):
        if data.get(k) and not MMDD.match(data[k]):
            notes.append(f"dropped malformed {k} {data[k]!r}")
            data[k] = None

    chars = {}
    for c in data["characters"]:
        if c["id"] in chars:
            chars[c["id"]]["aliases"] += c["aliases"]
            chars[c["id"]]["onPage"] |= c["onPage"]
        else:
            chars[c["id"]] = c
    for c in chars.values():
        c["aliases"] = sorted({a for a in c["aliases"] if a and a != c["name"]})
    places = {}
    for p in data["places"]:
        places.setdefault(p["id"], p)

    def char(cid: str, on_page: bool = False) -> bool:
        if cid in chars:
            chars[cid]["onPage"] |= on_page
            return True
        if cid in known_chars:
            k = known_chars[cid]
            chars[cid] = {"id": cid, "name": k["name"], "aliases": [], "blurb": k["blurb"], "onPage": on_page}
            notes.append(f"listed {cid} (used but not listed)")
            return True
        notes.append(f"dropped a reference to unknown character {cid}")
        return False

    def place(pid: str) -> bool:
        if pid in places:
            return True
        if pid in known_places:
            places[pid] = dict(known_places[pid])
            notes.append(f"listed place {pid} (used but not listed)")
            return True
        notes.append(f"dropped a reference to unknown place {pid}")
        return False

    def date(d):
        return d if d and MMDD.match(d) else None

    data["narrators"] = [x for x in data["narrators"] if char(x)]
    moves = [m for m in data["movements"] if char(m["character"], True) and place(m["place"])]
    moves.sort(key=lambda m: m["order"])
    for i, m in enumerate(moves, 1):
        m["order"], m["date"] = i, date(m["date"])
    data["movements"] = moves
    data["relationships"] = [r for r in data["relationships"] if r["a"] != r["b"] and char(r["a"]) and char(r["b"])]
    for e in data["events"]:
        e["characters"] = [x for x in dict.fromkeys(e["characters"]) if char(x)]
        if e["place"] and not place(e["place"]):
            e["place"] = None
        e["date"] = date(e["date"])
        e["weight"] = min(3, max(1, e["weight"]))
        if e.get("quote"):
            found = locate(e["quote"], text) if text else ""
            if not found:
                notes.append(f"dropped a quote that isn't in the chapter: {e['quote'][:60]!r}")
            e["quote"] = found
    data["states"] = [s for s in data["states"] if s["state"] in states and char(s["character"])]
    reveals = []
    for rv in data["reveals"]:
        if rv["from"] not in known_chars:
            notes.append(f"dropped reveal {rv['from']} -> {rv['into']}: {rv['from']} is not from an earlier chapter")
        elif rv["from"] != rv["into"] and char(rv["into"]):
            reveals.append(rv)
    data["reveals"] = reveals
    data["characters"] = list(chars.values())
    data["places"] = list(places.values())
    return notes


# ---------- main ----------

def parse_chapters(spec: str, available: list[int]) -> list[int]:
    picked = set()
    for part in spec.split(","):
        a, _, b = part.partition("-")
        picked |= set(range(int(a), int(b or a) + 1))
    return [n for n in available if n in picked]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("book", help="folder name under books/")
    ap.add_argument("--chapters", help="e.g. 1-5,8 (default: every chapter without an extract)")
    ap.add_argument("--force", action="store_true", help="redo chapters that already have an extract")
    ap.add_argument("--backend", choices=["api", "claude-code"], help="default: api if you have API credentials, "
                    "else claude-code if the claude command is installed")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--effort", default="high", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--show-prompt", action="store_true", help="print the prompt for the first chosen chapter and stop")
    args = ap.parse_args()

    book = load_book(args.book)
    available = chapter_numbers(args.book)
    if not available:
        sys.exit(f"books/{args.book}/chapters/ is empty: run scripts/fetch.py first")
    todo = parse_chapters(args.chapters, available) if args.chapters else available
    if not args.force:
        todo = [n for n in todo if not extract_path(args.book, n).exists()]
    if not todo:
        print("nothing to do: every chosen chapter is extracted (--force redoes them)")
        return 0
    missing_before = [n for n in available if n < todo[0] and not extract_path(args.book, n).exists()]
    if missing_before and not args.show_prompt:
        sys.exit(f"extract chapters {missing_before} first: chapter {todo[0]} builds on them")

    states = list(book["states"])
    fmt = schema(states)
    if args.show_prompt:
        print(PROMPT, "\n=====\n", user_message(args.book, book, todo[0]), sep="")
        return 0

    backend = args.backend or pick_backend()
    call = call_api if backend == "api" else call_claude_code
    print(f"{book['title']}: chapters {todo[0]}–{todo[-1]} ({len(todo)}) with {args.model} "
          f"at {args.effort} effort via {backend}", flush=True)
    extract_path(args.book, 1).parent.mkdir(exist_ok=True)
    for n in todo:
        if n - 1 in available and not extract_path(args.book, n - 1).exists():
            sys.exit(f"stopping before chapter {n}: chapter {n - 1} has no extract")
        t0 = time.time()
        so_far = story_so_far(args.book, book, n)
        try:
            data, cost = call(PROMPT, user_message(args.book, book, n), fmt, args.model, args.effort)
        except ExtractError as e:
            print(f"ch {n:02d}  failed: {e}", flush=True)
            return 1
        notes = tidy(data, n, so_far, states, (BOOKS / args.book / "chapters" / f"{n:02d}.txt").read_text())
        extract_path(args.book, n).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
        print(f"ch {n:02d}  {len(data['characters'])} characters, {len(data['places'])} places, "
              f"{len(data['events'])} events, {len(data['relationships'])} relationships"
              f"{', ' + str(len(data['reveals'])) + ' reveal(s)' if data['reveals'] else ''}"
              f"  ({time.time() - t0:.0f}s, {cost})", flush=True)
        for note in notes:
            print(f"        {note}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
