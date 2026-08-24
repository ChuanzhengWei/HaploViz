#!/usr/bin/env python3
"""Serve the bundled HaploViz Web editor with the Python standard library."""

from __future__ import annotations

import argparse
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent
WEB_ROOT = ROOT / "web"


class HaploVizHandler(SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Start the bundled HaploViz Web visualization editor."
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=4173, type=int)
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Start the service without opening a browser automatically.",
    )
    args = parser.parse_args()

    index_path = WEB_ROOT / "index.html"
    if not index_path.is_file():
        raise SystemExit(f"Bundled Web editor was not found: {index_path}")

    handler = partial(HaploVizHandler, directory=str(WEB_ROOT))
    try:
        server = ThreadingHTTPServer((args.host, args.port), handler)
    except OSError as error:
        raise SystemExit(
            f"Cannot start HaploViz Web on {args.host}:{args.port}: {error}"
        ) from error

    url = f"http://{args.host}:{args.port}/"
    print(f"HaploViz Web editor: {url}")
    print("Press Ctrl+C to stop the service.")
    if not args.no_browser:
        threading.Timer(0.5, webbrowser.open, args=(url,)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nHaploViz Web service stopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
