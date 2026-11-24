#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
export PYTHONPATH="$PWD/src"

if command -v python3 >/dev/null 2>&1; then
  exec python3 -m unittest discover -s tests -v
fi
exec python -m unittest discover -s tests -v
