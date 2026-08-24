#!/usr/bin/env python3
"""Portable HaploViz launcher for Windows and Linux.

This file deliberately stays small.  It loads the maintained implementation
from ``src/haploviz`` so the command can be run from a source checkout without
installing the package or setting PYTHONPATH.
"""

from __future__ import annotations

import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent
SOURCE_ROOT = PROJECT_ROOT / "src"

if not SOURCE_ROOT.is_dir():
    raise SystemExit(
        f"HaploViz source directory was not found: {SOURCE_ROOT}"
    )

sys.path.insert(0, str(SOURCE_ROOT))

from haploviz.cli import main_direct  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    try:
        return main_direct(argv, prog=Path(__file__).name)
    except (FileNotFoundError, ValueError) as error:
        print(f"HaploViz error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
