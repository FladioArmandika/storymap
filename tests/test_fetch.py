import unittest

import support  # noqa: F401  (puts scripts/ on the path)
from fetch import HEADING, roman_to_int, split_chapters, strip_gutenberg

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

    def test_roman_numerals(self):
        for s, n in [("I", 1), ("IV", 4), ("IX", 9), ("XIV", 14), ("XL", 40), ("XC", 90), ("XXXVII", 37), ("12", 12)]:
            self.assertEqual(roman_to_int(s), n, s)


if __name__ == "__main__":
    unittest.main()
