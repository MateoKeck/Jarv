#!/bin/bash
# A stable label for the installed Mac sources, also usable from an unzipped copy.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
arch="$(uname -m)"
inputs=(Launch.command scripts/desktop-id.sh src launchers ui)
# The compiler or copy step could follow a link that a regular-file scan missed.
links="$(find "${inputs[@]}" -type l -print)"
if [ -n "$links" ]; then
  echo 'Desktop sources contain a symbolic link. Use regular files or a fresh source download.' >&2
  exit 1
fi
digest="$(
  find "${inputs[@]}" \
    \( -name '.*' -o -name __pycache__ \) -prune -o \
    -type f -exec shasum -a 256 -b {} + |
  sort | shasum -a 256 | cut -d ' ' -f 1
)"
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
printf '%s %s\n' "$arch" "$digest"
