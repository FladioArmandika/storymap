import contextlib
import io
import json
import unittest

from support import build, chapter, char, place, sitegen, temp_books

BOOK = {"title": "Tiny", "author": "Anon", "year": 1900, "blurb": "A <small> tale."}
TINY = [
    chapter(1, title="Arrival", summary="Ann reaches town and meets a cloaked stranger.",
            characters=[char("ann", "Ann", blurb="A traveller"), char("stranger", "The cloaked stranger", blurb="Hooded figure")],
            places=[place("town", 50.0, 1.0)],
            movements=[{"character": "ann", "place": "town", "date": None, "order": 1}],
            events=[{"date": None, "place": "town", "characters": ["ann"], "text": "Ann arrives", "weight": 2,
                     "quote": "Ann came into the town at dusk."}]),
    chapter(2, title="Unmasked", summary="The stranger is Count Zed; Ann falls ill.",
            characters=[char("ann", "Ann"), char("count-zed", "Count Zed", ["Zed"], blurb="A <b>sinister</b> nobleman")],
            states=[{"character": "ann", "state": "injured", "note": "fever"}],
            reveals=[{"from": "stranger", "into": "count-zed", "text": "The stranger was Count Zed."}]),
]


def quietly(fn, *args):
    with contextlib.redirect_stdout(io.StringIO()):
        return fn(*args)


class Pages(unittest.TestCase):
    def built(self, books, site=None):
        """Build books into a temp web/ and return (root, {path: text})."""
        stack = contextlib.ExitStack()
        root = stack.enter_context(temp_books(books))
        self.addCleanup(stack.close)
        if site is not None:
            (root / "site.json").write_text(json.dumps(site))
        for slug in books:
            quietly(build.build, slug)
        build.write_site()
        web = root / "web"
        return root, {str(p.relative_to(web)): p.read_text() for p in web.rglob("*") if p.is_file() and p.suffix in (".html", ".txt", ".xml")}

    def test_shelf_order_ignores_leading_articles(self):
        titles = ["The War of the Worlds", "A Tale of Two Cities", "Dracula", "The Great Gatsby", "Frankenstein"]
        self.assertEqual(sorted(titles, key=sitegen.shelf_order),
                         ["Dracula", "Frankenstein", "The Great Gatsby", "A Tale of Two Cities", "The War of the Worlds"])

    def test_every_page_exists(self):
        _, pages = self.built({"tiny": (BOOK, TINY)})
        for path in ("index.html", "about/index.html", "404.html", "robots.txt", "tiny/index.html", "tiny/1/index.html", "tiny/2/index.html"):
            self.assertIn(path, pages)
        self.assertNotIn("sitemap.xml", pages)  # no address for the site yet

    def test_a_chapter_page_holds_nothing_from_later_chapters(self):
        _, pages = self.built({"tiny": (BOOK, TINY)})
        one = pages["tiny/1/index.html"]
        self.assertIn("The cloaked stranger", one)
        for later in ("Zed", "Unmasked", "fever", "injured"):
            self.assertNotIn(later, one)
        two = pages["tiny/2/index.html"]
        # after the reveal the stranger is listed once, under the true name, and the reveal is shown
        self.assertIn('<span class="ww-name">Count Zed</span>', two)
        self.assertNotIn('<span class="ww-name">The cloaked stranger</span>', two)
        self.assertIn("The stranger was Count Zed.", two)
        self.assertIn('data-style="marked">injured</span>', two)

    def test_story_text_is_escaped(self):
        _, pages = self.built({"tiny": (BOOK, TINY)})
        self.assertIn("A &lt;b&gt;sinister&lt;/b&gt; nobleman", pages["tiny/2/index.html"])
        self.assertIn("A &lt;small&gt; tale.", pages["tiny/index.html"])
        self.assertNotIn("<b>sinister", pages["tiny/2/index.html"])

    def test_quotes_and_recap(self):
        _, pages = self.built({"tiny": (BOOK, TINY)})
        two = pages["tiny/2/index.html"]
        self.assertEqual(two.count('<span class="sf-num">'), 2)
        self.assertIn('<li class="now"><span class="sf-num">II</span>', two)
        self.assertIn('<q class="ev-quote">Ann came into the town at dusk.</q>', pages["tiny/1/index.html"])

    def test_chapter_labels(self):
        book = dict(BOOK, chapterLabels=["L1", "1"])
        _, pages = self.built({"tiny": (book, TINY)})
        self.assertIn('<span class="ch-num" id="chNum">L1</span>', pages["tiny/1/index.html"])
        self.assertIn('aria-label="Chapter L1">L1</a>', pages["tiny/index.html"])

    def test_wrong_number_of_labels_is_a_problem(self):
        with temp_books({"tiny": (dict(BOOK, chapterLabels=["L1"]), TINY)}):
            _, problems = build.assemble("tiny")
        self.assertIn("chapterLabels has 1 labels for 2 chapters", problems)

    def test_a_slug_the_site_uses_is_a_problem(self):
        with temp_books({"about": (BOOK, TINY)}):
            _, problems = build.assemble("about")
        self.assertTrue(any("taken by the site's own pages" in p for p in problems))

    def test_site_address_and_feedback(self):
        site = {"url": "https://example.org/maps", "feedback": "https://example.org/report?title={title}&body={body}"}
        _, pages = self.built({"tiny": (BOOK, TINY)}, site)
        self.assertIn('<link rel="canonical" href="https://example.org/maps/tiny/2/">', pages["tiny/2/index.html"])
        self.assertIn("<loc>https://example.org/maps/tiny/2/</loc>", pages["sitemap.xml"])
        self.assertIn("Sitemap: https://example.org/maps/sitemap.xml", pages["robots.txt"])
        self.assertIn('href="https://example.org/report?title=Tiny%2C%20chapter%20II', pages["tiny/2/index.html"])
        self.assertIn('href="/maps/"', pages["404.html"])  # served at any address, so it links from the site's root
        self.assertIn('og:image" content="https://example.org/maps/social.png"', pages["tiny/2/index.html"])

    def test_a_book_with_its_own_card_uses_it(self):
        root, _ = self.built({"tiny": (BOOK, TINY)}, {"url": "https://example.org/"})
        (root / "web" / "tiny" / "social.png").write_bytes(b"png")
        build.write_site()
        for page in ("tiny/index.html", "tiny/1/index.html"):
            self.assertIn('og:image" content="https://example.org/tiny/social.png"', (root / "web" / page).read_text())
        self.assertIn('og:image" content="https://example.org/social.png"', (root / "web" / "index.html").read_text())
        self.assertEqual(sitegen.stale(build.built_stories()), [])

    def test_pictures_of_the_viewer_show_up_once_taken(self):
        root, pages = self.built({"tiny": (BOOK, TINY)})
        self.assertNotIn("book-shot", pages["tiny/index.html"])
        self.assertNotIn('class="shot"', pages["index.html"])
        (root / "web" / "tiny" / "preview.jpg").write_bytes(b"jpg")
        (root / "web" / "preview").mkdir()
        (root / "web" / "preview" / "viewer-1440.jpg").write_bytes(b"jpg")
        build.write_site()
        self.assertIn('<img src="preview.jpg"', (root / "web" / "tiny" / "index.html").read_text())
        self.assertIn('src="preview/viewer-1440.jpg"', (root / "web" / "index.html").read_text())
        self.assertEqual(sitegen.stale(build.built_stories()), [])

    def test_a_chapter_with_nobody_in_it(self):
        _, pages = self.built({"fog": ({"title": "Fog"}, [chapter(1, title="The period", summary="An age of extremes.")])})
        self.assertIn('<li class="ww-none">No one has come on stage yet.</li>', pages["fog/1/index.html"])

    def test_no_feedback_address_hides_the_link(self):
        _, pages = self.built({"tiny": (BOOK, TINY)})
        self.assertIn('<p class="report" id="report" hidden>', pages["tiny/1/index.html"])

    def test_a_removed_book_loses_its_pages(self):
        root, _ = self.built({"tiny": (BOOK, TINY)})
        (root / "web" / "tiny" / "social.png").write_bytes(b"png")
        (root / "web" / "tiny" / "preview.jpg").write_bytes(b"jpg")
        (root / "web" / "stories" / "tiny.json").unlink()
        self.assertIn("tiny/1/index.html", sitegen.stale({}))
        self.assertIn("tiny/social.png", sitegen.stale({}))
        self.assertIn("tiny/preview.jpg", sitegen.stale({}))
        build.write_site()
        self.assertFalse((root / "web" / "tiny").exists())
        self.assertEqual(sitegen.stale({}), [])


if __name__ == "__main__":
    unittest.main()
