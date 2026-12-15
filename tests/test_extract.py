import unittest

from support import chapter, char, common, extract, place, temp_books

SO_FAR = {
    "chapters": [],
    "characters": [{"id": "mina", "name": "Mina Murray", "aliases": ["Mina"], "blurb": "Schoolmistress", "lastChapter": 1}],
    "places": [place("whitby", 54.49, -0.61, "town")],
}
STATES = ["alive", "dead"]


def answer() -> dict:
    """A plausible model answer for chapter 2 with one of every mistake tidy() should catch."""
    return chapter(
        99,  # wrong number
        dateStart="5-3", dateEnd="05-04",
        narrators=["lucy", "ghost"],
        characters=[char("lucy", "Lucy", ["Lucy", "Miss Lucy"], on_page=False), char("lucy", "Lucy", ["Lucy Westenra"], on_page=True)],
        places=[place("hillingham", 51.59, -0.2, "building")],
        movements=[{"character": "mina", "place": "whitby", "date": "08-01", "order": 5},
                   {"character": "lucy", "place": "atlantis", "date": None, "order": 2},
                   {"character": "lucy", "place": "hillingham", "date": "late August", "order": 3}],
        relationships=[{"a": "lucy", "b": "lucy", "type": "friend", "note": "", "status": "new"},
                       {"a": "lucy", "b": "mina", "type": "friend", "note": "", "status": "ongoing"},
                       {"a": "lucy", "b": "ghost", "type": "enemy", "note": "", "status": "new"}],
        events=[{"date": "08-02", "place": "nowhere", "characters": ["lucy", "lucy", "ghost"], "text": "x", "weight": 7},
                {"date": "bad", "place": "whitby", "characters": ["mina"], "text": "y", "weight": 0}],
        states=[{"character": "lucy", "state": "sparkly", "note": ""}, {"character": "lucy", "state": "dead", "note": ""}],
        reveals=[{"from": "stranger", "into": "lucy", "text": "not from an earlier chapter"},
                 {"from": "mina", "into": "mina", "text": "into itself"},
                 {"from": "mina", "into": "lucy", "text": "fine"}],
    )


class Tidy(unittest.TestCase):
    def setUp(self):
        self.data = answer()
        self.notes = extract.tidy(self.data, 2, SO_FAR, STATES)

    def test_chapter_number_and_dates(self):
        self.assertEqual(self.data["chapter"], 2)
        self.assertIsNone(self.data["dateStart"])
        self.assertEqual(self.data["dateEnd"], "05-04")
        self.assertTrue(any("malformed dateStart" in n for n in self.notes))

    def test_characters_merged_and_roster_ids_copied_in(self):
        chars = {c["id"]: c for c in self.data["characters"]}
        self.assertEqual(set(chars), {"lucy", "mina"})
        self.assertEqual(chars["lucy"]["aliases"], ["Lucy Westenra", "Miss Lucy"])  # name itself removed
        self.assertTrue(chars["lucy"]["onPage"])
        self.assertEqual(chars["mina"]["name"], "Mina Murray")  # from the roster
        self.assertTrue(chars["mina"]["onPage"])  # she moves this chapter
        self.assertEqual(self.data["narrators"], ["lucy"])

    def test_unknown_ids_dropped_and_orders_renumbered(self):
        self.assertEqual([(m["character"], m["place"], m["order"], m["date"]) for m in self.data["movements"]],
                         [("lucy", "hillingham", 1, None), ("mina", "whitby", 2, "08-01")])
        self.assertEqual({p["id"] for p in self.data["places"]}, {"hillingham", "whitby"})
        self.assertEqual([(r["a"], r["b"]) for r in self.data["relationships"]], [("lucy", "mina")])
        e1, e2 = self.data["events"]
        self.assertEqual((e1["characters"], e1["place"], e1["weight"]), (["lucy"], None, 3))
        self.assertEqual((e2["date"], e2["weight"]), (None, 1))
        self.assertEqual(self.data["states"], [{"character": "lucy", "state": "dead", "note": ""}])

    def test_reveals_must_come_from_an_earlier_chapter(self):
        self.assertEqual([(r["from"], r["into"]) for r in self.data["reveals"]], [("mina", "lucy")])
        self.assertTrue(any("stranger is not from an earlier chapter" in n for n in self.notes))


class StorySoFar(unittest.TestCase):
    def test_folds_reveals_and_tracks_where_and_how(self):
        book = {"title": "T", "aliases": {"castle-d": "castle"}}
        chapters = [
            chapter(1, summary="Arrival.", dateStart="05-03",
                    characters=[char("driver", "The driver", ["coachman"]), char("count", "Count Dracula", on_page=False)],
                    places=[place("castle", 47.3, 25.1, "building")],
                    movements=[{"character": "driver", "place": "castle", "date": None, "order": 1}]),
            chapter(2, summary="The truth.",
                    characters=[char("count", "Count Dracula", ["the Count"])],
                    places=[place("castle-d", 47.3, 25.1, "building")],
                    movements=[{"character": "count", "place": "castle-d", "date": None, "order": 1}],
                    states=[{"character": "count", "state": "undead", "note": ""}],
                    reveals=[{"from": "driver", "into": "count", "text": "The driver was the Count."}]),
        ]
        with temp_books({"t": (book, chapters)}):
            self.assertEqual(extract.story_so_far("t", common.load_book("t"), 1)["characters"], [])
            sofar = extract.story_so_far("t", common.load_book("t"), 3)
        roster = {c["id"]: c for c in sofar["characters"]}
        self.assertEqual(set(roster), {"count"})
        self.assertTrue({"The driver", "coachman", "the Count"} <= set(roster["count"]["aliases"]))
        self.assertEqual(roster["count"]["lastSeen"], "castle")
        self.assertEqual(roster["count"]["state"], "undead")
        self.assertEqual(roster["count"]["lastChapter"], 2)
        self.assertEqual([p["id"] for p in sofar["places"]], ["castle"])
        self.assertEqual([c["summary"] for c in sofar["chapters"]], ["Arrival.", "The truth."])


class Schema(unittest.TestCase):
    def test_every_object_is_closed_and_fully_required(self):
        """Structured output requires both: no optional properties and no extra ones."""
        objects = []

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "object":
                    objects.append(node)
                for v in node.values():
                    walk(v)
            elif isinstance(node, list):
                for v in node:
                    walk(v)
        s = extract.schema(STATES)
        walk(s)
        self.assertGreater(len(objects), 5)
        for o in objects:
            self.assertIs(o["additionalProperties"], False)
            self.assertEqual(sorted(o["required"]), sorted(o["properties"]))
        self.assertEqual(s["properties"]["states"]["items"]["properties"]["state"]["enum"], STATES)


class Locate(unittest.TestCase):
    TEXT = ("\u201cI have come,\u201d said he, \u201cto see the _Count_--and\nno one else.\u201d\n\n"
            "The road was long; the night  was cold.\n")

    def test_finds_the_books_own_wording(self):
        # straight quotes, a typed em dash, other case, no italics marks and one space: still the same passage
        got = extract.locate('"to see the count \u2014 and no one else."', self.TEXT)
        self.assertEqual(got, "to see the Count\u2014and no one else.")

    def test_spacing_and_line_breaks_dont_matter(self):
        self.assertEqual(extract.locate("The road was long; the night was cold.", self.TEXT), "The road was long; the night was cold.")

    def test_a_paraphrase_or_a_scrap_is_not_a_quote(self):
        self.assertEqual(extract.locate("The road was long and the night was cold.", self.TEXT), "")
        self.assertEqual(extract.locate("said he", self.TEXT), "")  # too short to point anywhere

    def test_tidy_keeps_found_quotes_and_drops_invented_ones(self):
        data = chapter(2, characters=[char("mina")], events=[
            {"date": None, "place": None, "characters": ["mina"], "text": "a", "weight": 1, "quote": "the night was cold"},
            {"date": None, "place": None, "characters": ["mina"], "text": "b", "weight": 1, "quote": "The moon was bright and full."},
            {"date": None, "place": None, "characters": ["mina"], "text": "c", "weight": 1, "quote": ""}])
        notes = extract.tidy(data, 2, SO_FAR, STATES, self.TEXT)
        self.assertEqual([e["quote"] for e in data["events"]], ["the night was cold.", "", ""])
        self.assertEqual(sum("isn't in the chapter" in n for n in notes), 1)


if __name__ == "__main__":
    unittest.main()
