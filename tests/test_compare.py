import unittest

from support import chapter, char, place, temp_books
from compare import Story, compare

CAST = {"count": {"color": "#c00"}, "mina": {"color": "#0c0"}}


def story(count_id: str = "count") -> list:
    """Three chapters; the candidate may call the Count by another id, as a fresh extraction would."""
    def mv(c, p, o):
        return {"character": c, "place": p, "date": None, "order": o}
    return [
        chapter(1, dateStart="05-03", dateEnd="05-04", narrators=["mina"],
                characters=[char(count_id, "Count Dracula", ["the Count"]), char("mina", "Mina Murray", ["Mina"])],
                places=[place("castle", 47.3, 25.1, "building"), place("whitby", 54.49, -0.61, "town")],
                movements=[mv(count_id, "castle", 1), mv("mina", "whitby", 2)],
                relationships=[{"a": "mina", "b": count_id, "type": "enemy", "note": "", "status": "new"}]),
        # a reveal's `from` must appear before the reveal chapter, as tidy() enforces
        chapter(2, dateStart="05-05", dateEnd="05-05",
                characters=[char("mina", "Mina Murray", ["Mina"]), char("dog", "The great dog")],
                places=[place("london", 51.5, -0.12)], movements=[mv("mina", "london", 1)],
                states=[{"character": "mina", "state": "bitten", "note": ""}]),
        chapter(3, characters=[char(count_id, "Count Dracula", ["the Count"]), char("dog", "The great dog")],
                places=[place("london", 51.5, -0.12)], movements=[mv(count_id, "london", 1)],
                reveals=[{"from": "dog", "into": count_id, "text": "The dog was the Count."}]),
    ]


BOOK = {"title": "Tiny Dracula", "states": {"alive": "normal", "bitten": "marked"}}


class Compare(unittest.TestCase):
    def test_a_story_against_itself_agrees_everywhere(self):
        with temp_books({"ref": (dict(BOOK, cast=CAST), story())}):
            report = compare(Story("ref"), Story("ref"))
        for line in ["the candidate has 100% of the reference's (100% weighted by importance); 100% of its own",
                     "0 reference characters missing, 0 folded into someone else, 0 split into several ids; 0 candidate",
                     "same spot 100%",
                     "the candidate has 100% of the reference's pairs, and 100% of its own",
                     "100% of chapter start and end dates agree exactly",
                     "**Narrators** agree in 3 of 3 chapters; titles in 3",
                     "agree in 100% of character-chapters",
                     "1 of 1 reference reveals found, 0 candidate-only"]:
            self.assertIn(line, report)

    def test_characters_are_matched_by_name_across_different_ids(self):
        with temp_books({"ref": (dict(BOOK, cast=CAST), story()),
                         "cand": (BOOK, story("count-dracula"))}):
            report = compare(Story("ref"), Story("cand"))
        self.assertIn("0 reference characters missing", report)
        self.assertIn("0 candidate characters with no counterpart", report)
        self.assertIn("1 of 1 reference reveals found", report)


if __name__ == "__main__":
    unittest.main()
