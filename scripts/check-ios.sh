#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
stage="$(mktemp -d "${TMPDIR:-/tmp}/jarv-ios.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
xcodebuild -quiet -project companions/JarvHealth/JarvHealth.xcodeproj \
  -scheme JarvHealth -configuration Release -derivedDataPath "$stage" \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO build
/usr/libexec/PlistBuddy -c 'Print :NSHealthShareUsageDescription' \
  "$stage/Build/Products/Release-iphonesimulator/JarvHealth.app/Info.plist"
