"""Render the site's HTML pages from the built stories. build.py calls this; it isn't run on its own.
(Not site.py: that name is taken by a module Python loads at startup.)

    web/index.html              the library: every book
    web/<book>/index.html       a book: what it is, and "where are you in it?"
    web/<book>/<n>/index.html   the viewer at chapter n, with a recap of chapters 1..n written into the page
    web/about/index.html, web/404.html, web/robots.txt, web/sitemap.xml (when site.json gives the site's address)

Every page is plain HTML that reads without JavaScript, so search engines and screen readers get the recap
and cast list, and nothing on a chapter's page comes from a later chapter. site.json (optional) holds:

    {"url": "https://example.org/kenning/",   the public address: canonical links and the sitemap
     "feedback": "https://.../issues/new?title={title}&body={body}"}   where "Spotted a mistake?" goes
"""
import html
import json
import pathlib
import re
import urllib.parse

from common import ROOT

WEB = ROOT / "web"
TEMPLATES = ROOT / "templates"
SITE_FILE = ROOT / "site.json"
GENERATOR = '<meta name="generator" content="kenning build">'
# names a book's slug can't take: they are the site's own folders and files
RESERVED = {"about", "vendor", "stories", "404", "index", "app", "site", "style", "favicon", "robots", "sitemap"}

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
NUMERALS = [(100, "C"), (90, "XC"), (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]
MINOR = "#887d70"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'")
FONTS = ["spectral-400-latin", "cormorant-garamond-500-latin", "jetbrains-mono-400-latin"]
CHECKED = "Checked against the text by a person."
UNCHECKED = "Extracted by Claude and not yet checked by a person, so it may contain mistakes. Each event links to the passage it comes from."

e = html.escape


def roman(n: int) -> str:
    out = ""
    for v, r in NUMERALS:
        while n >= v:
            out += r
            n -= v
    return out


def shelf_order(title: str) -> str:
    """Titles sort as a bookshop shelves them: "The Great Gatsby" under G, "A Tale of Two Cities" under T."""
    return re.sub(r"^(the|a|an)\s+", "", title.strip(), flags=re.I).lower()


def label(ch: dict) -> str:
    """How the book numbers a chapter: its own label (Frankenstein's letters, "II.3") or a roman numeral."""
    return ch.get("label") or roman(ch["chapter"])


def fmt_date(md: str | None) -> str:
    if not md:
        return ""
    m, d = (int(x) for x in md.split("-"))
    return f"{d} {MONTHS[m - 1]}"


def load_site() -> dict:
    site = json.loads(SITE_FILE.read_text()) if SITE_FILE.exists() else {}
    if site.get("url") and not site["url"].endswith("/"):
        site["url"] += "/"
    return site


def template(name: str, **values) -> str:
    """Fill {{name}} slots. Values are inserted as given, so escape text before passing it."""
    text = (TEMPLATES / name).read_text()
    def fill(m):
        if m.group(1) not in values:
            raise KeyError(f"templates/{name}: no value for {{{{{m.group(1)}}}}}")
        return str(values[m.group(1)])
    return re.sub(r"\{\{(\w+)\}\}", fill, text)


# ---------- what a reader knows after chapter n (mirrors stateAt in web/app.js) ----------

def known_at(story: dict, n: int) -> list:
    """Everyone met in chapters 1..n, under the identity the reader knows by then: principal cast first,
    then the most recently seen."""
    known = {r["from"]: r["into"] for r in story.get("reveals", []) if r["chapter"] <= n}
    chars = {}
    for ch in story["chapters"][:n]:
        for c in ch.get("characters", []):
            cid = known.get(c["id"], c["id"])
            merged = cid != c["id"]
            k = chars.setdefault(cid, {"id": cid, "name": "", "aliases": {}, "blurb": "", "state": "alive", "note": "", "last": 0})
            for a in c.get("aliases", []):
                k["aliases"][a] = True
            if merged:
                k["aliases"][c["name"]] = True
            else:
                k["name"] = c["name"]
                k["blurb"] = c.get("blurb") or k["blurb"]
            if c.get("onPage"):
                k["last"] = ch["chapter"]
        for s in ch.get("states", []):
            k = chars.get(known.get(s["character"], s["character"]))
            if k:
                k["state"], k["note"] = s["state"], s.get("note", "")
    cast = [c["id"] for c in story.get("cast", [])]
    for k in chars.values():
        k["name"] = k["name"] or next(iter(k["aliases"]), k["id"])
    return sorted(chars.values(), key=lambda k: (cast.index(k["id"]) if k["id"] in cast else len(cast), -k["last"], k["name"]))


def chapter_meta(story: dict, ch: dict) -> str:
    """Dates and narrators, as the viewer's header shows them."""
    names = {}
    for c in story["chapters"][:ch["chapter"]]:
        for x in c.get("characters", []):
            names[x["id"]] = x["name"]
    short = {c["id"]: c["short"] for c in story.get("cast", []) if c.get("short")}
    narr = ch.get("narrators", [])
    # the viewer's rule: a short label only once the name it shortens is known
    shorten = lambda i: short.get(i) if short.get(i, "").lower() in names.get(i, "").lower() else None
    told = ", ".join((len(narr) > 2 and shorten(i)) or names.get(i, i) for i in narr)
    start, end = ch.get("dateStart"), ch.get("dateEnd")
    dates = f"{fmt_date(start)} – {fmt_date(end)}" if start and end and end != start else fmt_date(start)
    return "  ·  ".join(x for x in (dates, told and f"told by {told}") if x)


# ---------- pieces ----------

SHOWCASE = "call-of-the-wild/1/"


def card(slug: str) -> str:
    """The link-preview picture for a book's pages: its own once scripts/social-card.mjs has drawn it."""
    return f"{slug}/social.png" if (WEB / slug / "social.png").exists() else "social.png"


def head(site: dict, root: str, path: str, title: str, description: str, image: str = "social.png") -> str:
    lines = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f'<meta http-equiv="Content-Security-Policy" content="{CSP}">',
        '<meta name="referrer" content="no-referrer">',
        GENERATOR,
        f"<title>{e(title)}</title>",
        f'<meta name="description" content="{e(description)}">',
        '<meta name="theme-color" content="#0b0908">',
        '<meta name="color-scheme" content="dark">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Kenning">',
        f'<meta property="og:title" content="{e(title)}">',
        f'<meta property="og:description" content="{e(description)}">',
    ]
    if site.get("url"):
        url = site["url"] + path
        lines += [f'<link rel="canonical" href="{e(url)}">', f'<meta property="og:url" content="{e(url)}">',
                  f'<meta property="og:image" content="{e(site["url"] + image)}">',
                  '<meta name="twitter:card" content="summary_large_image">']
    lines.append(f'<link rel="icon" href="{root}favicon.svg" type="image/svg+xml">')
    lines += [f'<link rel="preload" href="{root}vendor/fonts/{f}.woff2" as="font" type="font/woff2" crossorigin>' for f in FONTS]
    lines += [f'<link rel="stylesheet" href="{root}vendor/fonts.css">', f'<link rel="stylesheet" href="{root}style.css">']
    return "\n".join(lines)


def feedback_href(site: dict, story: dict, ch: dict, page_url: str) -> str:
    tpl = site.get("feedback")
    if not tpl:
        return ""
    title = f"{story['title']}, chapter {label(ch)}: "
    body = f"Page: {page_url}\n\nWhat's wrong, and what does the book say?\n"
    return (tpl.replace("{title}", urllib.parse.quote(title)).replace("{body}", urllib.parse.quote(body))
            .replace("{book}", urllib.parse.quote(story["slug"])).replace("{chapter}", str(ch["chapter"])))


def footer(root: str, site: dict) -> str:
    return (f'<footer class="site-foot"><p>Kenning · maps of the story so far, without spoilers.</p>'
            f'<p><a href="{root}">Books</a> · <a href="{root}about/">About</a> · '
            f'<a href="{root}../">Map your own book</a> · '
            f'Texts from <a href="https://www.gutenberg.org/" rel="noopener">Project Gutenberg</a></p></footer>')


def trust(story: dict) -> str:
    return CHECKED if story.get("checked") else UNCHECKED


def byline(story: dict) -> str:
    return " · ".join(str(x) for x in (story.get("author"), story.get("year")) if x)


# ---------- pages ----------

def chapter_page(site: dict, story: dict, n: int) -> str:
    root, slug = "../../", story["slug"]
    ch = story["chapters"][n - 1]
    last = len(story["chapters"])
    path = f"{slug}/{n}/"
    colors = {c["id"]: c["color"] for c in story.get("cast", [])}
    title = f"{story['title']}, chapter {label(ch)}: {ch.get('title') or ''}".rstrip(": ")

    events = []
    for ev in ch.get("events", []):
        place = next((p["name"] for c in reversed(story["chapters"][:n]) for p in c.get("places", []) if p["id"] == ev.get("place")), "")
        quote = f'<q class="ev-quote">{e(ev["quote"])}</q>' if ev.get("quote") else ""
        events.append(f'<li data-w="{ev.get("weight", 1)}"><span class="ev-date">{e(fmt_date(ev.get("date")))}</span>'
                      f'<span class="ev-text"><span class="ev-body">{e(ev["text"])}</span> <span class="ev-place">{e(place)}</span>{quote}</span></li>')
    reveals = [r for r in story.get("reveals", []) if r["chapter"] == n]
    now = ' class="now"'
    so_far = "".join(
        f'<li{now if c["chapter"] == n else ""}><span class="sf-num">{e(label(c))}</span>'
        f'<span class="sf-text"><span class="sf-title">{e(c.get("title") or "")}</span> {e(c.get("summary") or "")}</span></li>'
        for c in story["chapters"][:n])
    styles = story.get("states") or {}
    people = known_at(story, n)
    rows = []
    for i, k in enumerate(people):
        if k["id"] not in colors and (i == 0 or people[i - 1]["id"] in colors) and i > 0:
            rows.append('<li class="ww-group">Everyone else</li>')
        rows.append(
            f'<li><span class="ww-dot" style="--c:{e(colors.get(k["id"], MINOR))}"></span><span class="ww-text">'
            f'<span class="ww-name">{e(k["name"])}</span>'
            + (f' <span class="ww-state" data-style="{e(styles.get(k["state"], "normal"))}">{e(k["state"])}</span>' if k["state"] != "alive" else "")
            + (f' <span class="ww-blurb">{e(k["blurb"])}</span>' if k["blurb"] else "") + "</span></li>")
    whos = "".join(rows) or '<li class="ww-none">No one has come on stage yet.</li>'
    page_url = (site.get("url") or "") + path
    report = feedback_href(site, story, ch, page_url)
    desc = f"{ch.get('summary') or ''} A spoiler-free map, recap and cast list of {story['title']} up to chapter {label(ch)}.".strip()
    return template(
        "viewer.html",
        head=head(site, root, path, f"{title} · Kenning", desc, card(slug)),
        root=root, slug=e(slug), chapter=n,
        feedback_attr=f' data-feedback="{e(site["feedback"])}"' if site.get("feedback") else "",
        book_title=e(story["title"]), book_meta=e(byline(story)),
        ch_num=e(label(ch)), ch_title=e(ch.get("title") or ""), ch_meta=e(chapter_meta(story, ch)),
        shield=(f'<span class="shield-long">Spoiler-safe · chapter </span>1 of {last}' if n == 1
                else f'<span class="shield-long">Spoiler-safe · chapters </span>1–{n} of {last}'),
        summary=e(ch.get("summary") or ""),
        reveal_hidden="" if reveals else " hidden",
        reveal="<br>".join(f"<span>Revealed</span>{e(r['text'])}" for r in reveals),
        events="".join(events),
        report_hidden="" if report else " hidden", report_href=e(report or "#"),
        recap_title=f"{e(story['title'])}, up to chapter {e(label(ch))}",
        so_far=so_far, whos_who=whos,
        footer=footer(root, site),
    )


def book_page(site: dict, story: dict) -> str:
    root, slug = "../", story["slug"]
    n = len(story["chapters"])
    grid = "".join(f'<li><a href="{c["chapter"]}/" aria-label="Chapter {e(label(c))}">{e(label(c))}</a></li>' for c in story["chapters"])
    first = label(story["chapters"][0])
    shot = (f"""<figure class="book-shot"><a href="1/" aria-label="Open chapter {e(first)}">
    <img src="preview.jpg" width="1440" height="900" alt="{e(story['title'])} on the map at chapter {e(first)}"></a>
    <figcaption>Chapter {e(first)} on the map</figcaption></figure>""" if (WEB / slug / "preview.jpg").exists() else "")
    main = f"""<article class="book-page">
  <div class="book-intro{' with-shot' if shot else ''}"><div>
  <h1 class="display">{e(story["title"])}</h1>
  <p class="byline">{e(byline(story))} · {n} chapters</p>
  {f'<p class="lede">{e(story["blurb"])}</p>' if story.get("blurb") else ""}
  <p class="trust{' checked' if story.get('checked') else ''}">{e(trust(story))}</p>
  </div>{shot}</div>
  <section class="where" aria-labelledby="where">
    <h2 id="where">Where are you in the book?</h2>
    <p>Pick the last chapter you finished. The map, the cast and the recap stop there.</p>
    <p class="continue-row"><a class="button continue" data-continue="{e(slug)}" href="1/" hidden>Continue</a>
       <a class="button quiet" href="1/">Start at the beginning</a></p>
    <ol class="chapter-grid">{grid}</ol>
  </section>
</article>"""
    desc = f"{story.get('blurb') or story['title']} A spoiler-free map, recap and cast list, chapter by chapter."
    return template("page.html", head=head(site, root, f"{slug}/", f"{story['title']}: map, recap and characters, chapter by chapter · Kenning", desc, card(slug)),
                    root=root, main=main, footer=footer(root, site))


def hero_shot() -> str:
    """The front page's picture of the viewer, once scripts/preview.mjs has taken it. It shows chapter I only."""
    if not (WEB / "preview" / "viewer-1440.jpg").exists():
        return ""
    return f"""<figure class="shot">
    <a href="{SHOWCASE}" aria-label="Open The Call of the Wild at chapter I">
      <picture>
        <source media="(max-width: 600px)" srcset="preview/viewer-phone.jpg" width="390" height="600">
        <img src="preview/viewer-1440.jpg" srcset="preview/viewer-1440.jpg 1440w, preview/viewer-2880.jpg 2880w"
             sizes="(max-width: 1080px) 100vw, 1016px" width="1440" height="900" fetchpriority="high"
             alt="Kenning open at chapter I of The Call of the Wild: a map tracing Buck from California to the north, a graph of everyone he has met, and the chapter's events.">
      </picture>
    </a>
    <figcaption>The Call of the Wild at chapter I. Everything on screen comes from chapter I; nothing after it. <a href="{SHOWCASE}">Open it</a></figcaption>
  </figure>"""


def shelf_note(stories: list) -> str:
    """one line under the shelf about who checked the maps, instead of an apology on every book"""
    unchecked = [s for s in stories if not s.get("checked")]
    if not unchecked:
        return ""
    some = "Most of these maps were" if len(unchecked) > len(stories) / 2 else "Some of these maps were"
    return (f'<p class="shelf-note">{some} drawn by Claude and haven’t been checked by a person yet, so they may hold mistakes. '
            'Every event links to the passage it comes from.</p>')


def home_page(site: dict, stories: list) -> str:
    root = ""
    shelf = "".join(f"""<li class="shelf-book">
  <a class="shelf-link" href="{e(s['slug'])}/"><span class="shelf-title">{e(s['title'])}</span>
  <span class="shelf-meta">{e(byline(s))} · {len(s['chapters'])} chapters{' · checked by a person' if s.get('checked') else ''}</span>
  {f'<span class="shelf-blurb">{e(s["blurb"])}</span>' if s.get("blurb") else ""}</a>
  <a class="continue small" data-continue="{e(s['slug'])}" href="{e(s['slug'])}/1/" hidden>Continue</a>
</li>""" for s in stories)
    main = f"""<section class="hero">
  <h1 class="display">The story so far, on a map.</h1>
  <p class="lede">Tell Kenning where you are in a classic novel. It shows where everyone is, who knows whom and what has happened, and stops exactly there.</p>
  {hero_shot()}
  <ol class="how">
    <li><span class="how-n">1</span><strong>Pick your chapter.</strong> Nothing after it is shown.</li>
    <li><span class="how-n">2</span><strong>See the story.</strong> A map of where everyone is and a graph of who knows whom.</li>
    <li><span class="how-n">3</span><strong>Catch up.</strong> Every chapter so far in a sentence, and everyone you have met.</li>
  </ol>
</section>
<section class="library" id="books" aria-labelledby="books-h">
  <h2 id="books-h">The books</h2>
  <ul class="shelf">{shelf}</ul>
  {shelf_note(stories)}
</section>"""
    return template("page.html", head=head(site, root, "", "Kenning: spoiler-free maps and recaps of classic novels",
                                           "Maps, recaps and character guides for classic novels that stop exactly where you stopped reading."),
                    root=root, main=main, footer=footer(root, site))


def about_page(site: dict) -> str:
    root = "../"
    report = ('Use “Spotted a mistake?” under the chapter’s events to report one.' if site.get("feedback")
              else "If you find one, please tell whoever runs this site.")
    return template("page.html", head=head(site, root, "about/", "About Kenning", "How Kenning works, how its data is made, and its limits."),
                    root=root, main=template("about.html", report=report), footer=footer(root, site))


def not_found_page(site: dict) -> str:
    # served at any missing address, so its links can't be relative: they start from the site's root
    root = urllib.parse.urlparse(site["url"]).path if site.get("url") else "/"
    main = f"""<article class="prose">
  <h1>There’s no page here.</h1>
  <p class="lede">The link may be old, or the book may have moved. <a href="{e(root)}">See all the books</a>.</p>
</article>"""
    return template("page.html", head=head(site, root, "404.html", "Page not found · Kenning", "This page doesn't exist."),
                    root=root, main=main, footer=footer(root, site))


def pages(stories: dict) -> dict:
    """Every generated file, as {path under web/: content}."""
    site = load_site()
    ordered = sorted(stories.values(), key=lambda s: shelf_order(s["title"]))
    out = {"index.html": home_page(site, ordered), "about/index.html": about_page(site), "404.html": not_found_page(site)}
    for s in ordered:
        out[f"{s['slug']}/index.html"] = book_page(site, s)
        for c in s["chapters"]:
            out[f"{s['slug']}/{c['chapter']}/index.html"] = chapter_page(site, s, c["chapter"])
    robots = "User-agent: *\nAllow: /\n"
    if site.get("url"):
        urls = [""] + ["about/"] + [p[: -len("index.html")] for p in out if p.endswith("index.html") and p not in ("index.html", "about/index.html")]
        out["sitemap.xml"] = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                              + "".join(f"  <url><loc>{e(site['url'] + u)}</loc></url>\n" for u in urls) + "</urlset>\n")
        robots += f"Sitemap: {site['url']}sitemap.xml\n"
    out["robots.txt"] = robots
    return out


def generated_on_disk() -> set:
    """Pages an earlier build wrote (they carry the generator tag), the sitemap and robots.txt, and books' preview cards."""
    found = {str(p.relative_to(WEB)) for p in WEB.rglob("*.html") if GENERATOR in p.read_text(errors="ignore")}
    found |= {str(p.relative_to(WEB)) for p in WEB.glob("*/social.png")}
    found |= {str(p.relative_to(WEB)) for p in WEB.glob("*/preview.jpg")}
    return found | {f for f in ("sitemap.xml", "robots.txt") if (WEB / f).exists()}


def leftovers(stories: dict, out: dict) -> set:
    """Generated files no build makes any more: a book that is gone, or a chapter that no longer exists."""
    return generated_on_disk() - set(out) - {f"{slug}/{f}" for slug in stories for f in ("social.png", "preview.jpg")}


def write(stories: dict) -> None:
    out = pages(stories)
    for rel in leftovers(stories, out):
        (WEB / rel).unlink()
        for d in (WEB / rel).parents:
            if d == WEB or any(d.iterdir()):
                break
            d.rmdir()
    for rel, text in out.items():
        f = WEB / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        if not f.exists() or f.read_text() != text:
            f.write_text(text)


def stale(stories: dict) -> list:
    """Generated files that a build would change, add or delete."""
    out = pages(stories)
    changed = [rel for rel, text in out.items() if not (WEB / rel).exists() or (WEB / rel).read_text() != text]
    return sorted(changed + sorted(leftovers(stories, out)))
