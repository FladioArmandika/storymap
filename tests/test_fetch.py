import unittest

import support  # noqa: F401  (puts scripts/ on the path)
from fetch import HEADING, roman_to_int, split_chapters, strip_gutenberg, strip_illustrations

BOOK = """Title: A Test Book
Author: Some One

*** START OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***

CONTENTS

CHAPTER I. The start
CHAPTER II. The middle
CHAPTER III. The end


CHAPTER I. The start

It began on a quiet morning, and went on for a while.
More of the first chapter, long enough to be the real thing.

CHAPTER II. The middle

Things happened in the middle, as they do.
Several lines of the second chapter.

CHAPTER III. The end

And then it was over.

THE END

Other books from this publisher, now available in fine bindings.

*** END OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***
Licence text follows.
"""


class SplitChapters(unittest.TestCase):
    def test_skips_contents_and_trims_the_end(self):
        body, meta = strip_gutenberg(BOOK)
        self.assertEqual(meta, {"title": "A Test Book", "author": "Some One"})
        self.assertNotIn("Licence", body)
        chapters = split_chapters(body, HEADING)
        self.assertEqual(len(chapters), 3)
        self.assertTrue(chapters[0].startswith("CHAPTER I. The start\n\nIt began"))
        self.assertTrue(chapters[1].startswith("CHAPTER II. The middle"))
        self.assertNotIn("publisher", chapters[2])
        self.assertNotIn("THE END", chapters[2])
        self.assertTrue(all(c.endswith("\n") and not c.endswith("\n\n") for c in chapters))

    def test_arabic_numerals(self):
        body = "Chapter 1\n\nOne.\n\nChapter 2\n\nTwo.\n\nChapter 3\n\nThree.\n"
        chapters = split_chapters(body, HEADING)
        self.assertEqual([c.split("\n")[0] for c in chapters], ["Chapter 1", "Chapter 2", "Chapter 3"])

    def test_no_headings_exits_with_a_hint(self):
        with self.assertRaises(SystemExit) as e:
            split_chapters("no headings here\n", HEADING)
        self.assertIn("--pattern", str(e.exception))

    def test_all_headings_follows_numbering_that_restarts(self):
        # a novel in Books whose chapter numbers restart; the contents are indented, the headings aren't
        body = ("CONTENTS\n\n  BOOK ONE\n  I. Arrival\n  II. Night\n  BOOK TWO\n  I. Morning\n\n"
                "BOOK ONE\nTHE COMING\n\n\nI.\nArrival\n\nThey came.\n\nII.\nNight\n\nIt was dark.\n\n"
                "BOOK TWO\nTHE GOING\n\n\nI.\nMorning\n\nThey left.\n")
        pattern = r"^(?:BOOK \w+\n.+\n+)?[IVX]+\.$"
        chapters = split_chapters(body, pattern, all_headings=True)
        self.assertEqual([c.split("\n")[0] for c in chapters], ["BOOK ONE", "II.", "BOOK TWO"])
        self.assertTrue(chapters[0].startswith("BOOK ONE\nTHE COMING\n\n\nI.\nArrival\n\nThey came."))
        self.assertTrue(chapters[1].endswith("It was dark.\n"))
        self.assertNotIn("CONTENTS", "".join(chapters))
        # the default keeps one run of numbers, so it would lose a Book
        self.assertEqual(len(split_chapters(body, r"^([IVX]+)\.$")), 2)

    def test_all_headings_without_numbers(self):
        body = (" Contents\n\n STORY OF THE DOOR\n SEARCH FOR MR. HYDE\n\n"
                "STORY OF THE DOOR\n\nMr. Utterson walked.\n\nSEARCH FOR MR. HYDE\n\nThat evening.\n")
        chapters = split_chapters(body, r"^[A-Z][A-Z .]*[A-Z]$", all_headings=True)
        self.assertEqual(chapters, ["STORY OF THE DOOR\n\nMr. Utterson walked.\n", "SEARCH FOR MR. HYDE\n\nThat evening.\n"])
        with self.assertRaises(SystemExit) as e:
            split_chapters(body, r"^[A-Z][A-Z .]*[A-Z]$")
        self.assertIn("--all-headings", str(e.exception))

    def test_strip_illustrations(self):
        # an illustrated edition: the first heading is part of a picture, plates carry nested [captions],
        # and THE END is a picture followed by the printer's colophon
        body = ("[Illustration: ·A TEST BOOK·\n\n\n\nChapter I.]\n\n\nIt began.\n\n"
                "[Illustration: Mr. & Mrs. Bennet\n\n[_Copyright 1894._]]\n\nIt went on.\n\n"
                "[Illustration:\n\n“A line from chapter two”\n\n[_Copyright 1894._]]\n\n\n\n\n"
                "CHAPTER II.\n\n\n[Illustration]\n\nAnd then it was over.\n\n"
                "                [Illustration:\n\n        THE\n        END\n         ]\n\n\n\n"
                "     CHISWICK PRESS.\n")
        body = strip_illustrations(body, HEADING)
        self.assertNotIn("Illustration", body)
        chapters = split_chapters(body, HEADING)
        self.assertEqual(chapters, ["Chapter I.\n\nIt began.\n\nIt went on.\n", "CHAPTER II.\n\n\nAnd then it was over.\n"])

    def test_roman_numerals(self):
        for s, n in [("I", 1), ("IV", 4), ("IX", 9), ("XIV", 14), ("XL", 40), ("XC", 90), ("XXXVII", 37), ("12", 12)]:
            self.assertEqual(roman_to_int(s), n, s)


if __name__ == "__main__":
    unittest.main()
