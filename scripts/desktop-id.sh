#!/bin/bash
# A stable label for the installed Mac sources, also usable from an unzipped copy.
set -euo pipefail
cd "$(dirname "$0")/.."
export LC_ALL=C
arch="$(uname -m)"
digest="$(
  find Launch.command scripts/desktop-id.sh src launchers ui \
    \( -name '.*' -o -name __pycache__ \) -prune -o \
    -type f -exec shasum -a 256 -b {} + |
  sort | shasum -a 256 | cut -d ' ' -f 1
)"
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
printf '%s %s\n' "$arch" "$digest"
