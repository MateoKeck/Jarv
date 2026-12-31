#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
stage="$(mktemp -d "${TMPDIR:-/tmp}/jarv-check.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
for file in ui/*.js tests/*.js; do node --check "$file"; done
TZ=America/Los_Angeles node --test tests/*.test.cjs
TZ=America/Guatemala node --test tests/*.test.cjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
if [ "$(uname -s)" = Darwin ]; then
  cc -Wall -Wextra -Werror -std=gnu11 src/Terminal.c tests/terminal.c -o "$stage/terminal"
else
  cc -Wall -Wextra -Werror -std=gnu11 src/Terminal.c tests/terminal.c -lutil -o "$stage/terminal"
fi
"$stage/terminal"
if command -v swiftc >/dev/null; then
  swiftc -parse-as-library -swift-version 5 companions/JarvHealth/Reading.swift tests/ReadingTests.swift -o "$stage/reading"
  "$stage/reading"
else
  echo 'Swift toolchain unavailable. Companion checks skipped.'
fi
