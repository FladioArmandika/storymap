import contextlib
import io
import json
import unittest

from support import build, chapter, char, place, temp_books


class ApplyReveal(unittest.TestCase):
    def test_folds_the_old_id_into_the_true_one(self):
        ch = chapter(3,
                     characters=[char("driver", "The driver", ["coachman"], on_page=True),
                                 char("count", "Count Dracula", ["the Count"], on_page=False)],
                     narrators=["driver"],
                     movements=[{"character": "driver", "place": "castle", "date": None, "order": 1}],
                     events=[{"date": None, "place": None, "characters": ["driver", "count"], "text": "x", "weight": 1}],
                     relationships=[{"a": "driver", "b": "count", "type": "servant", "note": "", "status": "new"},
                                    {"a": "driver", "b": "jonathan", "type": "enemy", "note": "", "status": "new"}],
                     states=[{"character": "driver", "state": "alive", "note": ""}])
        build.apply_reveal(ch, "driver", "count")
        self.assertEqual([c["id"] for c in ch["characters"]], ["count"])
        count = ch["characters"][0]
        self.assertTrue({"the Count", "coachman", "The driver"} <= set(count["aliases"]))
        self.assertTrue(count["onPage"])
        self.assertEqual(ch["narrators"], ["count"])
        self.assertEqual(ch["movements"][0]["character"], "count")
        self.assertEqual(ch["events"][0]["characters"], ["count"])  # de-duplicated
        self.assertEqual([(r["a"], r["b"]) for r in ch["relationships"]], [("count", "jonathan")])  # self-loop gone
        self.assertEqual(ch["states"][0]["character"], "count")

    def test_true_id_not_listed_yet_takes_the_old_entry(self):
        ch = chapter(5, characters=[char("dog", "The great dog")])
        build.apply_reveal(ch, "dog", "count")
        self.assertEqual([c["id"] for c in ch["characters"]], ["count"])
        self.assertIn("The great dog", ch["characters"][0]["aliases"])


class Normalize(unittest.TestCase):
    def test_aliases_and_one_position_per_fixed_place(self):
        chapters = [
            chapter(1, places=[place("london", 51.5, -0.1), place("demeter", 43.2, 27.9, "ship")],
                    characters=[char("jack-smollet")]),
            chapter(2, places=[place("london", 51.6, -0.2), place("demeter", 54.5, -0.6, "ship"),
                               place("westenra-tomb", 51.56, -0.18), place("kingstead", 51.56, -0.18)],
                    movements=[{"character": "jack-smollet", "place": "westenra-tomb", "date": None, "order": 1}],
                    characters=[char("jack-smollet")],
                    reveals=[{"from": "jack-smollet", "into": "x", "text": ""}]),
        ]
        build.normalize(chapters, {"westenra-tomb": "kingstead", "jack-smollet": "joseph-smollet"})
        london2 = next(p for p in chapters[1]["places"] if p["id"] == "london")
        self.assertEqual((london2["lat"], london2["lon"]), (51.5, -0.1))
        ship2 = next(p for p in chapters[1]["places"] if p["id"] == "demeter")
        self.assertEqual((ship2["lat"], ship2["lon"]), (54.5, -0.6))  # ships move
        self.assertEqual([p["id"] for p in chapters[1]["places"]], ["london", "demeter", "kingstead"])
        self.assertEqual(chapters[1]["movements"][0], {"character": "joseph-smollet", "place": "kingstead", "date": None, "order": 1})
        self.assertEqual(chapters[0]["characters"][0]["id"], "joseph-smollet")
        self.assertEqual(chapters[1]["reveals"][0]["from"], "joseph-smollet")


class StorySpan(unittest.TestCase):
    def test_widens_to_dated_events_and_movements(self):
        ch = chapter(1, dateStart="05-03", dateEnd="05-04",
                     events=[{"date": "05-01", "place": None, "characters": [], "text": "", "weight": 1}],
                     movements=[{"character": "a", "place": "b", "date": "05-06", "order": 1}])
        build.story_span(ch)
        self.assertEqual((ch["dateStart"], ch["dateEnd"]), ("05-01", "05-06"))

    def test_undated_chapter_stays_undated(self):
        ch = chapter(1)
        build.story_span(ch)
        self.assertEqual((ch["dateStart"], ch["dateEnd"]), (None, None))


class PickCast(unittest.TestCase):
    def test_book_json_cast_wins(self):
        cast = build.pick_cast([], {"cast": {"mina": {"color": "#fff", "short": "Mina"}}})
        self.assertEqual(cast, [{"id": "mina", "color": "#fff", "short": "Mina"}])

    def test_automatic_cast(self):
        def ch(n, on_page, events):
            return chapter(n, characters=[char(c) for c in on_page],
                           events=[{"date": None, "place": None, "characters": [c], "text": "", "weight": 3} for c in events])
        chapters = []
        for n in range(1, 16):
            on_page = ["hero"] + (["sidekick"] if n <= 5 else []) + (["walk-on"] if n <= 2 else [])
            events = ["hero"] + (["sidekick"] if n <= 5 else [])
            chapters.append(ch(n, on_page, events))
        # one big chapter for someone who never comes back
        chapters.append(ch(16, ["one-off"], ["one-off"] * 10))
        cast = build.pick_cast(chapters, {})
        # hero 15 + 15, sidekick 5 + 5; walk-on 2 is under a tenth of the top score; one-off is on the page once
        self.assertEqual([c["id"] for c in cast], ["hero", "sidekick"])
        self.assertEqual([c["color"] for c in cast], build.PALETTE[:2])


class Check(unittest.TestCase):
    def test_flags_dangling_ids_and_unknown_vocabulary(self):
        ch = chapter(4, characters=[char("a")], places=[place("p", 0, 0), place("q", 0, 0, kind="castle")],
                     movements=[{"character": "ghost", "place": "nowhere", "date": None, "order": 1}],
                     relationships=[{"a": "a", "b": "a", "type": "frenemy", "note": "", "status": "new"}],
                     states=[{"character": "a", "state": "sparkly", "note": ""}],
                     events=[{"date": None, "place": "elsewhere", "characters": [], "text": "", "weight": 1}])
        problems = build.check(ch, {"alive": "normal"})
        for needle in ["unknown kind castle", "unlisted character ghost", "unlisted place nowhere",
                       "unknown relationship type frenemy", "unknown state sparkly", "event at unlisted place elsewhere"]:
            self.assertTrue(any(needle in p for p in problems), needle)
        self.assertEqual(len(problems), 6)

    def test_clean_chapter_has_no_problems(self):
        ch = chapter(1, characters=[char("a")], places=[place("p", 0, 0)],
                     movements=[{"character": "a", "place": "p", "date": None, "order": 1}])
        self.assertEqual(build.check(ch, {"alive": "normal"}), [])


BOOK = {"title": "Tiny", "author": "Anon", "year": 1900}
TINY = [chapter(1, characters=[char("a")], places=[place("p", 10, 10)],
                movements=[{"character": "a", "place": "p", "date": "01-02", "order": 1}]),
        chapter(2, characters=[char("a")], places=[place("p", 10, 10)])]


class BuildAndCheck(unittest.TestCase):
    def run_quietly(self, fn, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = fn(*args)
        return code, out.getvalue()

    def test_build_then_check_passes_and_tampering_fails(self):
        with temp_books({"tiny": (BOOK, TINY)}) as root:
            stories = root / "web" / "stories"
            code, out = self.run_quietly(build.check_built, ["tiny"])
            self.assertEqual(code, 1)  # nothing built yet
            self.assertIn("stale: web/stories/tiny.json", out)
            self.assertIn("stale: web/stories/index.json", out)

            self.run_quietly(build.build, "tiny")
            build.write_index()
            self.assertEqual(json.loads((stories / "index.json").read_text()),
                             [{"slug": "tiny", "title": "Tiny", "author": "Anon", "year": 1900, "chapters": 2}])
            code, out = self.run_quietly(build.check_built, ["tiny"])
            self.assertEqual(code, 0, out)

            story = json.loads((stories / "tiny.json").read_text())
            story["chapters"][0]["summary"] = "edited by hand"
            (stories / "tiny.json").write_text(json.dumps(story))
            code, out = self.run_quietly(build.check_built, ["tiny"])
            self.assertEqual(code, 1)
            self.assertIn("stale: web/stories/tiny.json", out)
            self.assertNotIn("index.json", out)

    def test_data_problems_fail_the_check(self):
        broken = [chapter(1, characters=[char("a")], movements=[{"character": "a", "place": "nowhere", "date": None, "order": 1}])]
        with temp_books({"broken": (BOOK, broken)}):
            self.run_quietly(build.build, "broken")
            build.write_index()
            code, out = self.run_quietly(build.check_built, ["broken"])
            self.assertEqual(code, 1)
            self.assertIn("problem: broken: ch1: movement to unlisted place nowhere", out)

    def test_missing_chapter_is_a_problem(self):
        with temp_books({"gappy": (BOOK, [TINY[0], chapter(3)])}):
            _, problems = build.assemble("gappy")
            self.assertIn("missing chapters: [2]", problems)

    def test_drafts_are_skipped_by_default(self):
        with temp_books({"tiny": (BOOK, TINY), "tiny-auto": (dict(BOOK, draft=True), TINY)}):
            self.assertEqual(build.default_slugs(), ["tiny"])

    def test_a_built_draft_fails_the_full_check(self):
        # building a draft by name puts it in the viewer's picker; the full check must catch that before a deploy
        with temp_books({"tiny": (BOOK, TINY), "tiny-auto": (dict(BOOK, draft=True), TINY)}):
            self.run_quietly(build.build, "tiny")
            self.run_quietly(build.build, "tiny-auto")
            build.write_index()
            code, out = self.run_quietly(build.check_built, ["tiny"], True)
            self.assertEqual(code, 1)
            self.assertIn("problem: tiny-auto: web/stories/tiny-auto.json is not built from any book", out)
            code, out = self.run_quietly(build.check_built, ["tiny"])  # a check of named books only looks at them
            self.assertEqual(code, 0, out)


if __name__ == "__main__":
    unittest.main()
