#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if command -v python3 >/dev/null 2>&1; then
  exec python3 start_web.py "$@"
fi
if command -v python >/dev/null 2>&1; then
  exec python start_web.py "$@"
fi

echo "HaploViz requires Python 3.10 or newer." >&2
exit 1
