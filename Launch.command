#!/bin/bash
# Build entirely from the bundled sources, using the Apple tools already on this Mac.
set -eu
cd "$(dirname "$0")"
mode="${1:---open}"
case "$mode" in
  --open|--build-only|--smoke) ;;
  *) echo 'Use bash Launch.command [--open|--build-only|--smoke]' >&2; exit 2 ;;
esac
if [ "$(uname -s)" != "Darwin" ] || [ "$(sw_vers -productVersion | cut -d . -f 1)" -lt 14 ]; then
  echo 'Jarv needs macOS 14 or later. Open ui/index.html to use the browser version.' >&2
  exit 1
fi
if [ "$mode" = --open ] && [ -x Jarv.app/Contents/MacOS/Jarv ]; then
  exec /usr/bin/open "$PWD/Jarv.app"
fi
if [ "$mode" != --smoke ] && [ -e Jarv.app ]; then
  echo 'Move the existing Jarv.app out of this folder before building again. Your desktop data stays in Application Support.' >&2
  exit 1
fi
if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --find swiftc >/dev/null 2>&1; then
  printf '%s\n' 'Install the Apple Command Line Tools first. In Terminal run xcode-select --install.' \
    'Once the installation finishes, run this file again.' >&2
  exit 1
fi

stage="$(mktemp -d "${TMPDIR:-/tmp}/jarv-build.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
bundle="$stage/Jarv.app"
app="$bundle/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cp src/Info.plist "$app/"
cp src/Jarv.icns src/apple_health.py "$app/Resources/"
cp -R ui "$app/Resources/"
sdk="$(xcrun --sdk macosx --show-sdk-path)"
target="$(uname -m)-apple-macosx14.0"
options=(-parse-as-library -swift-version 5 -target "$target" -sdk "$sdk")
if [ "$mode" = --smoke ]; then
  options+=(-D JARV_SMOKE tests/Smoke.swift)
  cp tests/smoke.js "$app/Resources/"
  cp tests/fixtures/{orange,blue}.mp4 "$app/Resources/"
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier dev.mateokeck.jarv.smoke" "$app/Info.plist"
  /usr/libexec/PlistBuddy -c "Delete :CFBundleURLTypes" "$app/Info.plist"
else
  # Sign the nested shortcuts first. They point back to this exact desktop.
  xcrun swiftc "${options[@]}" -O src/DesktopView.swift launchers/Shortcut.swift -o "$stage/Shortcut"
  shortcut() {
    local dest="$app/Helpers/$2.app"
    mkdir -p "$dest/Contents/MacOS" "$dest/Contents/Resources"
    cp "$stage/Shortcut" "$dest/Contents/MacOS/"
    cp "launchers/$1.icns" "$dest/Contents/Resources/View.icns"
    cat > "$dest/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$2</string>
  <key>CFBundleIdentifier</key><string>dev.mateokeck.jarv.shortcut.$1</string>
  <key>CFBundleExecutable</key><string>Shortcut</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleIconFile</key><string>View.icns</string>
  <key>JarvView</key><string>$1</string>
  <key>LSUIElement</key><true/>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
</dict></plist>
PLIST
    /usr/bin/codesign --sign - "$dest"
  }
  shortcut station 'Coding Station'
  shortcut jarvis 'Jarvis'
  shortcut health 'Jarv Health'
  shortcut markets 'Market Desk'
  shortcut creator 'Creator Studio'
fi
echo 'Building the local Jarv desktop with Apple’s tools…'
xcrun clang -std=gnu11 -Wall -Wextra -Werror -O2 -target "$target" -isysroot "$sdk" -c src/Terminal.c -o "$stage/Terminal.o"
xcrun swiftc "${options[@]}" -O -import-objc-header src/Terminal.h src/*.swift \
  "$stage/Terminal.o" -o "$app/MacOS/Jarv"
/usr/bin/codesign --sign - "$bundle"
/usr/bin/codesign --verify --deep --strict "$bundle"
if [ "$mode" = --smoke ]; then
  "$app/MacOS/Jarv"
  exit $?
fi
mv "$bundle" "$PWD/Jarv.app"
printf 'Built %s/Jarv.app\n' "$PWD"
if [ "$mode" = --open ]; then /usr/bin/open "$PWD/Jarv.app"; fi
