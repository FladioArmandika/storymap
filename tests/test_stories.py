"""The committed viewer data must be exactly what the committed extracts build to, with no data problems."""
import json
import subprocess
import sys
import unittest

from support import ROOT, build


class CommittedStories(unittest.TestCase):
    def test_every_book_builds_cleanly_and_matches_web_stories(self):
        slugs = build.default_slugs()
        self.assertTrue(slugs)
        for slug in slugs:
            with self.subTest(book=slug):
                story, problems = build.assemble(slug)
                self.assertIsNotNone(story)
                self.assertEqual(problems, [])
                committed = json.loads((ROOT / "web" / "stories" / f"{slug}.json").read_text())
                self.assertEqual(json.loads(json.dumps(story)), committed,
                                 f"web/stories/{slug}.json is stale: run python3 scripts/build.py")

    def test_index_lists_every_book(self):
        index = json.loads((ROOT / "web" / "stories" / "index.json").read_text())
        self.assertEqual(sorted(e["slug"] for e in index), sorted(build.default_slugs()))

    def test_check_command_passes(self):
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py"), "--check"],
                           capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(r.stdout.startswith("ok:"), r.stdout)


if __name__ == "__main__":
    unittest.main()
