#!/usr/bin/env python3
"""Compare a book's extraction against a reference extraction of the same chapters.

    python3 scripts/compare.py dracula dracula-auto            # report to stdout
    python3 scripts/compare.py dracula dracula-auto -o report.md

Both stories are assembled the way build.py does (aliases, reveals, date widening), so this compares what a
reader would see. Ids differ between runs, so characters are matched chapter by chapter on shared names and
aliases, and places on id, name or coordinates. The report lists where the candidate disagrees with the
reference; whether a difference is a mistake, and in which run, still needs a look at the text.
"""
import argparse
import collections
import datetime
import math
import re
import sys
import unicodedata

from build import assemble, pick_cast
from common import MOVING_KINDS, load_book

SAME_SPOT_KM = 2    # same building or street
SAME_AREA_KM = 25   # same city and its outskirts
SHOW = 15           # items per list before "and N more"


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"^the ", "", s)


def names(c: dict) -> set:
    return {n for n in map(norm, [c["name"], *c.get("aliases", []), c["id"].replace("-", " ")]) if n}


def km(a: tuple, b: tuple) -> float:
    (la1, lo1), (la2, lo2) = map(lambda p: (math.radians(p[0]), math.radians(p[1])), (a, b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(min(1, h)))


def day(mmdd: str | None) -> datetime.date | None:
    return datetime.date(2001, int(mmdd[:2]), int(mmdd[3:])) if mmdd else None


def chapters_str(ns) -> str:
    """[1, 2, 3, 7] -> '1–3, 7'"""
    ns, runs = sorted(set(ns)), []
    for n in ns:
        if runs and n == runs[-1][1] + 1:
            runs[-1][1] = n
        else:
            runs.append([n, n])
    return ", ".join(f"{a}" if a == b else f"{a}–{b}" for a, b in runs)


def capped(lines: list) -> list:
    return lines[:SHOW] + ([f"- …and {len(lines) - SHOW} more"] if len(lines) > SHOW else [])


def pct(a: int, b: int) -> str:
    return f"{100 * a / b:.0f}%" if b else "n/a"


class Story:
    def __init__(self, slug: str):
        story, _ = assemble(slug)
        if story is None:
            sys.exit(f"{slug}: no extracts yet")
        self.slug, self.story = slug, story
        self.chapters = {ch["chapter"]: ch for ch in story["chapters"]}
        self.cast = [c["id"] for c in story["cast"]]
        # importance as in build.pick_cast: on-page chapters plus a third of event weight
        self.score = collections.Counter()
        self.label, self.places = {}, {}
        for ch in story["chapters"]:
            for c in ch.get("characters", []):
                self.label[c["id"]] = c["name"]
                if c.get("onPage"):
                    self.score[c["id"]] += 1
            for e in ch.get("events", []):
                for cid in e.get("characters", []):
                    self.score[cid] += e.get("weight", 1) / 3
            for p in ch.get("places", []):
                self.places.setdefault(p["id"], p)

    def chars(self, n: int) -> dict:
        return {c["id"]: c for c in self.chapters.get(n, {}).get("characters", [])}

    def positions(self, ids: set, upto: int) -> dict:
        """Where the map shows a character at the end of each chapter: their last movement so far."""
        out, last = {}, None
        for n in sorted(self.chapters):
            if n > upto:
                break
            ch = self.chapters[n]
            here = {p["id"]: p for p in ch.get("places", [])}
            for m in sorted(ch.get("movements", []), key=lambda m: m.get("order", 0)):
                if m["character"] in ids and m["place"] in here:
                    p = here[m["place"]]
                    last = (p["id"], p["name"], p["lat"], p["lon"])
            out[n] = last
        return out


def match_characters(ref: Story, cand: Story, chapters: list) -> tuple[dict, collections.defaultdict]:
    """Map each candidate id to the reference id it most often shares names with, chapter by chapter.

    A name both runs give to one character in a chapter is a vote for that pair; a name two characters
    share within a chapter of either run ("the old man") counts for nothing there. The same id is a
    strong vote. Returns {cand id: ref id} and the chapters each pair matched in.
    """
    votes = collections.Counter()
    where = collections.defaultdict(set)
    for n in chapters:
        rc, cc = ref.chars(n), cand.chars(n)
        rn = {i: names(c) for i, c in rc.items()}
        cn = {i: names(c) for i, c in cc.items()}
        count = collections.Counter(x for ns in [*rn.values()] for x in ns)
        count_c = collections.Counter(x for ns in [*cn.values()] for x in ns)
        ambiguous = {x for x, k in count.items() if k > 1} | {x for x, k in count_c.items() if k > 1}
        for a, an in cn.items():
            for r, rnames in rn.items():
                score = len((an & rnames) - ambiguous) + (3 if a == r else 0)
                if score:
                    votes[a, r] += score
                    where[a, r].add(n)
    best = {}
    for (a, r), v in votes.items():
        if a not in best or v > votes[a, best[a]] or (v == votes[a, best[a]] and a == r):
            best[a] = r
    return best, where


def match_places(ref: Story, cand: Story) -> dict:
    """{cand place id: ref place id} on same id, then same name, then a fixed place within 1 km."""
    by_name = collections.defaultdict(list)
    for p in ref.places.values():
        by_name[norm(p["name"])].append(p["id"])
    out = {}
    for pid, p in cand.places.items():
        if pid in ref.places:
            out[pid] = pid
        elif len(by_name.get(norm(p["name"]), [])) == 1:
            out[pid] = by_name[norm(p["name"])][0]
        elif p.get("kind") not in MOVING_KINDS:
            near = [(km((p["lat"], p["lon"]), (q["lat"], q["lon"])), q["id"]) for q in ref.places.values()
                    if q.get("kind") not in MOVING_KINDS]
            near = [x for x in near if x[0] < 1]
            if near:
                out[pid] = min(near)[1]
    return out


def compare(ref: Story, cand: Story) -> str:
    chapters = sorted(set(ref.chapters) & set(cand.chapters))
    if not chapters:
        sys.exit("no chapters in common")
    best, where = match_characters(ref, cand, chapters)
    as_ref = lambda a: best.get(a, f"+{a}")
    rlabel = lambda r: ref.label.get(r, r)
    clabel = lambda a: f"{cand.label.get(a, a)} ({a})"

    out = [f"# {cand.slug} against {ref.slug}", "",
           f"Chapters compared: {chapters_str(chapters)} of {len(ref.chapters)}. "
           f"`{ref.slug}` is the reference; `+id` is a candidate character with no reference counterpart.", ""]
    summary = []

    # ---- characters ----
    autos_of = collections.defaultdict(list)
    for a, r in best.items():
        autos_of[r].append(a)
    voted = collections.defaultdict(set)
    for (a, r) in where:
        voted[r].add(a)
    ref_ids = {i for n in chapters for i in ref.chars(n)}
    cand_ids = {i for n in chapters for i in cand.chars(n)}
    ref_in = {r: {n for n in chapters if r in ref.chars(n)} for r in ref_ids}

    missed, merged, split = [], [], []
    for r in sorted(ref_ids, key=lambda r: -ref.score[r]):
        if autos_of.get(r):
            if len(autos_of[r]) > 1:
                split.append(f"- **{rlabel(r)}** is split across " + ", ".join(
                    f"{clabel(a)} in ch {chapters_str(where[a, r])}" for a in autos_of[r]))
        elif voted.get(r):
            a = max(voted[r], key=lambda a: len(where[a, r]))
            merged.append(f"- **{rlabel(r)}** ({r}, in ch {chapters_str(ref_in[r])}) is folded into "
                          f"{clabel(a)} = {rlabel(best[a])}, in ch {chapters_str(where[a, r])}")
        else:
            missed.append((r, f"- **{rlabel(r)}** ({r}): ch {chapters_str(ref_in[r])}, importance {ref.score[r]:.1f}"))
    extras = sorted((a for a in cand_ids if a not in best), key=lambda a: -cand.score[a])

    on_ref = on_hit = on_cand = on_ok = 0
    w_ref = w_hit = 0.0
    for n in chapters:
        R = {i for i, c in ref.chars(n).items() if c.get("onPage")}
        A = {as_ref(i) for i, c in cand.chars(n).items() if c.get("onPage")}
        on_ref += len(R); on_hit += len(R & A); on_cand += len(A); on_ok += len(A & R)
        w_ref += sum(ref.score[r] for r in R); w_hit += sum(ref.score[r] for r in R & A)
    summary.append(f"- **Characters on the page**: the candidate has {pct(on_hit, on_ref)} of the reference's "
                   f"({pct(w_hit, w_ref)} weighted by importance); {pct(on_ok, on_cand)} of its own are in the reference.")
    summary.append(f"- **Character identity**: {len(missed)} reference characters missing, {len(merged)} folded into "
                   f"someone else, {len(split)} split into several ids; {len(extras)} candidate characters with no counterpart.")

    out += ["## Characters", ""]
    out += ["Folded into another character. Before a reference reveal, this can be a spoiler:", ""]
    out += capped(merged) or ["- none"]
    out += ["", "Split into several ids:", ""] + (capped(split) or ["- none"])
    out += ["", "Missing from the candidate, most important first:", ""]
    out += capped([line for _, line in missed]) or ["- none"]
    out += ["", "In the candidate only, most important first:", ""]
    out += capped([f"- {clabel(a)}: ch {chapters_str(n for n in chapters if a in cand.chars(n))}, "
                   f"importance {cand.score[a]:.1f}" for a in extras]) or ["- none"]

    # first appearances earlier than the reference: possible spoilers, or the reference being late
    early = []
    for r in ref_ids:
        cands = autos_of.get(r, [])
        firsts = [n for n in chapters if any(a in cand.chars(n) for a in cands)]
        if firsts and min(firsts) < min(ref_in[r]):
            f, g = min(firsts), min(ref_in[r])
            as_named = next(cand.chars(f)[a]["name"] for a in cands if a in cand.chars(f))
            early.append(f"- **{rlabel(r)}**: candidate ch {f} as “{as_named}”, reference ch {g} as “{ref.chars(g)[r]['name']}”")
    out += ["", "In the candidate earlier than in the reference (check the name for spoilers):", ""]
    out += capped(sorted(early)) or ["- none"]

    # ---- cast positions ----
    rows, counts = [], collections.Counter()
    last = chapters[-1]
    for r in ref.cast:
        rp = ref.positions({r}, last)
        cp = cand.positions(set(autos_of.get(r, [])), last)
        for n in chapters:
            x, y = rp.get(n), cp.get(n)
            if x is None and y is None:
                continue
            if y is None:
                counts["missing"] += 1
                rows.append((n, f"- ch {n} **{rlabel(r)}**: reference at {x[1]}, candidate has no position"))
                continue
            if x is None:
                counts["extra"] += 1
                continue
            d = km(x[2:], y[2:])
            if d < SAME_SPOT_KM:
                counts["spot"] += 1
            elif d < SAME_AREA_KM:
                counts["area"] += 1
            else:
                counts["far"] += 1
                rows.append((n, f"- ch {n} **{rlabel(r)}**: reference at {x[1]}, candidate at {y[1]} ({d:,.0f} km)"))
    total = sum(counts.values())
    summary.append(f"- **Cast positions at each chapter's end**: same spot {pct(counts['spot'], total)}, same area "
                   f"{pct(counts['area'], total)}, elsewhere {pct(counts['far'], total)}, no position "
                   f"{pct(counts['missing'], total)}, placed where the reference has none {pct(counts['extra'], total)} "
                   f"({total} character-chapters, cast of {len(ref.cast)}).")
    out += ["", f"## Cast positions", "",
            f"Where the map puts each of the reference cast at the end of each chapter. Same spot is under "
            f"{SAME_SPOT_KM} km, same area under {SAME_AREA_KM} km. Elsewhere or missing:", ""]
    out += capped([line for _, line in sorted(rows)]) or ["- none"]

    # ---- places ----
    pmap = match_places(ref, cand)
    off = []
    for a, r in pmap.items():
        p, q = cand.places[a], ref.places[r]
        if p.get("kind") in MOVING_KINDS or q.get("kind") in MOVING_KINDS:
            continue
        d = km((p["lat"], p["lon"]), (q["lat"], q["lon"]))
        if d >= SAME_AREA_KM:
            off.append((d, f"- **{q['name']}**: {d:,.0f} km apart ({q['lat']}, {q['lon']} against {p['lat']}, {p['lon']})"))
    used = lambda s: {m["place"] for n in chapters for m in s.chapters[n].get("movements", [])}
    ref_used, cand_used = used(ref), used(cand)
    found = {pmap[a] for a in cand_used if a in pmap}
    summary.append(f"- **Places**: {len(ref_used & found)} of the {len(ref_used)} places reference characters move to "
                   f"are in the candidate; {len(off)} matched places sit more than {SAME_AREA_KM} km apart.")
    out += ["", "## Places", "", f"Matched places more than {SAME_AREA_KM} km apart:", ""]
    out += capped([line for _, line in sorted(off, reverse=True)]) or ["- none"]
    out += ["", "Places reference characters move to that the candidate lacks:", ""]
    out += capped([f"- {ref.places[r]['name']} ({r})" for r in sorted(ref_used - found)]) or ["- none"]

    # ---- relationships ----
    def pairs(s: Story, mapid) -> dict:
        first, kind = {}, {}
        for n in chapters:
            for rel in s.chapters[n].get("relationships", []):
                a, b = mapid(rel["a"]), mapid(rel["b"])
                if a == b:
                    continue
                k = frozenset((a, b))
                first.setdefault(k, n)
                kind[k] = rel["type"]
        return {k: (first[k], kind[k]) for k in first}
    rp, cp = pairs(ref, lambda x: x), pairs(cand, as_ref)
    shared = rp.keys() & cp.keys()
    same_type = [k for k in shared if rp[k][1] == cp[k][1]]
    cast = set(ref.cast)
    show = lambda k: " – ".join(sorted(rlabel(x) if not x.startswith("+") else x for x in k))
    summary.append(f"- **Relationships by the last chapter**: the candidate has {pct(len(shared), len(rp))} of the "
                   f"reference's pairs, and {pct(len(shared), len(cp))} of its own are in the reference; "
                   f"{pct(len(same_type), len(shared))} of shared pairs have the same type.")
    out += ["", "## Relationships", "", "Reference pairs within the cast that the candidate lacks:", ""]
    out += capped([f"- {show(k)} ({rp[k][1]}, from ch {rp[k][0]})" for k in sorted(rp, key=rp.get)
                   if k not in cp and k <= cast]) or ["- none"]
    out += ["", "Shared pairs with a different type at the end (reference → candidate):", ""]
    out += capped([f"- {show(k)}: {rp[k][1]} → {cp[k][1]}" for k in sorted(shared, key=rp.get)
                   if rp[k][1] != cp[k][1]]) or ["- none"]
    out += ["", "Pairs the candidate establishes earlier than the reference (check for spoilers):", ""]
    out += capped([f"- {show(k)}: candidate ch {cp[k][0]}, reference ch {rp[k][0]}"
                   for k in sorted(shared, key=rp.get) if cp[k][0] < rp[k][0]]) or ["- none"]

    # ---- dates, narrators, titles ----
    date_rows, exact, close, both = [], 0, 0, 0
    narr_rows, title_same = [], 0
    for n in chapters:
        r, c = ref.chapters[n], cand.chapters[n]
        for key in ("dateStart", "dateEnd"):
            x, y = day(r.get(key)), day(c.get(key))
            if x and y:
                both += 1
                diff = (y - x).days
                exact += diff == 0
                close += abs(diff) <= 1
                if diff:
                    date_rows.append(f"- ch {n} {key}: {r[key]} → {c[key]} ({diff:+d} days)")
            elif x or y:
                date_rows.append(f"- ch {n} {key}: {r.get(key)} → {c.get(key)}")
        rn, cn = set(r.get("narrators", [])), {as_ref(x) for x in c.get("narrators", [])}
        if rn != cn:
            narr_rows.append(f"- ch {n}: {', '.join(sorted(map(rlabel, rn))) or 'none'} → "
                             f"{', '.join(sorted(rlabel(x) for x in cn)) or 'none'}")
        title_same += norm(r.get("title", "")) == norm(c.get("title", ""))
    summary.append(f"- **Dates**: {pct(exact, both)} of chapter start and end dates agree exactly, {pct(close, both)} "
                   f"within a day ({both} dated in both).")
    summary.append(f"- **Narrators** agree in {len(chapters) - len(narr_rows)} of {len(chapters)} chapters; "
                   f"titles in {title_same}.")
    out += ["", "## Dates", "", "Reference → candidate:", ""] + (capped(date_rows) or ["- none"])
    out += ["", "## Narrators", "", "Reference → candidate:", ""] + (capped(narr_rows) or ["- none"])

    # ---- states ----
    def timeline(s: Story, mapid) -> dict:
        now, out_ = {}, {}
        for n in chapters:
            for st in s.chapters[n].get("states", []):
                now[mapid(st["character"])] = st["state"]
            out_[n] = dict(now)
        return out_
    rt, ct = timeline(ref, lambda x: x), timeline(cand, as_ref)
    who = {x for n in chapters for x in rt[n]} | {x for n in chapters for x in ct[n] if not x.startswith("+")}
    diffs = collections.defaultdict(list)
    agree = total_s = 0
    for x in who:
        for n in chapters:
            a, b = rt[n].get(x, "alive"), ct[n].get(x, "alive")
            total_s += 1
            agree += a == b
            if a != b:
                diffs[x, a, b].append(n)
    summary.append(f"- **States** (bitten, dead…) agree in {pct(agree, total_s)} of character-chapters for the "
                   f"{len(who)} characters whose state ever changes.")
    out += ["", "## States", "", "Reference → candidate:", ""]
    out += capped([f"- **{rlabel(x)}** ch {chapters_str(ns)}: {a} → {b}"
                   for (x, a, b), ns in sorted(diffs.items(), key=lambda kv: kv[1][0])]) or ["- none"]

    # ---- reveals ----
    rr = {(v["from"], v["into"]): v["chapter"] for v in ref.story["reveals"] if v["chapter"] in chapters}
    cr = {(as_ref(v["from"]), as_ref(v["into"])): v["chapter"] for v in cand.story["reveals"]}
    out += ["", "## Reveals", ""]
    rev_rows = []
    for k, n in rr.items():
        if k in cr:
            rev_rows.append(f"- {rlabel(k[0])} is {rlabel(k[1])}: reference ch {n}, candidate ch {cr[k]}")
        else:
            rev_rows.append(f"- {rlabel(k[0])} is {rlabel(k[1])}: reference ch {n}, **not in the candidate**")
    for k, n in cr.items():
        if k not in rr:
            rev_rows.append(f"- {rlabel(k[0])} is {rlabel(k[1])}: **candidate only**, ch {n}")
    out += rev_rows or ["- none"]
    summary.append(f"- **Reveals**: {len(rr.keys() & cr.keys())} of {len(rr)} reference reveals found, "
                   f"{len(cr.keys() - rr.keys())} candidate-only.")

    return "\n".join(out[:4] + ["## Summary", ""] + summary + [""] + out[4:]) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("reference")
    ap.add_argument("candidate")
    ap.add_argument("-o", "--out", help="write the report here instead of stdout")
    args = ap.parse_args()
    report = compare(Story(args.reference), Story(args.candidate))
    if args.out:
        open(args.out, "w").write(report)
        print(f"wrote {args.out}")
    else:
        sys.stdout.write(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
