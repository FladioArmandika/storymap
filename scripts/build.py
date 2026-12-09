#!/usr/bin/env python3
"""Merge per-chapter extracts into web/story.json and report data problems."""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXTRACT = ROOT / "data" / "extract"
OUT = ROOT / "web" / "story.json"

STATES = {"alive", "bitten", "turning", "undead", "dead", "destroyed"}
REL_TYPES = {"family", "engaged", "married", "friend", "suitor", "colleague",
             "mentor", "ally", "enemy", "prey", "servant", "rival"}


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


# Different extraction batches sometimes coin different ids for the same thing.
# Only plain duplicates belong here; anything the reader learns later is a reveal (data/reveals.json).
ID_ALIASES = {
    "westenra-tomb": "kingstead-churchyard",
    "jack-smollet": "joseph-smollet",   # ch12 "Jack Smollet, of Dudding's Rents ... Walworth" = ch20 "Mr. Joseph Smollet"
    "mr-billington": "billington",      # ch17 "Mr. Billington" is Samuel F. Billington, the Whitby solicitor
}


def normalize(chapters: list) -> None:
    """Rewrite aliased ids and give every fixed place one set of coordinates (ships keep per-chapter positions)."""
    sub = lambda x: ID_ALIASES.get(x, x)
    coords = {}
    for ch in chapters:
        for p in ch.get("places", []):
            p["id"] = sub(p["id"])
            if p.get("kind") == "ship":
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


def story_span(ch: dict) -> None:
    """Widen dateStart/dateEnd to every dated event and movement in the chapter.

    The extract's dates are the first and last diary headings, but chapters often open by continuing
    the previous entry or recounting "last night", so their events start before the first heading.
    MM-DD strings compare correctly as text.
    """
    dates = [d for d in (ch.get("dateStart"), ch.get("dateEnd")) if d]
    dates += [x["date"] for x in ch.get("events", []) + ch.get("movements", []) if x.get("date")]
    if dates:
        ch["dateStart"], ch["dateEnd"] = min(dates), max(dates)


def main() -> int:
    chapters, problems = [], []
    for f in sorted(EXTRACT.glob("[0-9][0-9].json")):
        try:
            ch = json.loads(f.read_text())
        except json.JSONDecodeError as e:
            problems.append(f"{f.name}: invalid JSON ({e})")
            continue
        n = ch.get("chapter")
        chars = {c["id"] for c in ch.get("characters", [])}
        places = {p["id"] for p in ch.get("places", [])}
        for m in ch.get("movements", []):
            if m["character"] not in chars:
                problems.append(f"ch{n}: movement of unlisted character {m['character']}")
            if m["place"] not in places:
                problems.append(f"ch{n}: movement to unlisted place {m['place']}")
        for r in ch.get("relationships", []):
            if r.get("type") not in REL_TYPES:
                problems.append(f"ch{n}: unknown relationship type {r.get('type')}")
        for s in ch.get("states", []):
            if s.get("state") not in STATES:
                problems.append(f"ch{n}: unknown state {s.get('state')}")
        for e in ch.get("events", []):
            if e.get("place") and e["place"] not in places:
                problems.append(f"ch{n}: event at unlisted place {e['place']}")
        chapters.append(ch)

    chapters.sort(key=lambda c: c["chapter"])
    normalize(chapters)
    for ch in chapters:
        story_span(ch)
    missing = sorted(set(range(1, max(c["chapter"] for c in chapters) + 1)) - {c["chapter"] for c in chapters})
    if missing:
        problems.append(f"missing chapters: {missing}")
    reveals = json.loads((ROOT / "data" / "reveals.json").read_text())
    for rv in reveals:
        for ch in chapters:
            if ch["chapter"] >= rv["chapter"]:
                apply_reveal(ch, rv["from"], rv["into"])
    story = {
        "title": "Dracula",
        "author": "Bram Stoker",
        "year": 1897,
        "chapters": chapters,
        "reveals": reveals,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(story, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {OUT.relative_to(ROOT)}: {len(chapters)} chapters")
    for p in problems:
        print("  warn:", p)
    return 0


if __name__ == "__main__":
    sys.exit(main())
