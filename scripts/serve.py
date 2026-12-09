#!/usr/bin/env python3
"""Serve web/ for local development, telling the browser never to cache.

Plain `python3 -m http.server` sends no Cache-Control header, so browsers keep serving an old
app.js/style.css/story.json after you edit or rebuild them.
"""
import functools
import http.server
import pathlib
import sys

WEB = pathlib.Path(__file__).resolve().parent.parent / "web"


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(NoCache, directory=str(WEB)))
    print(f"serving {WEB} at http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
