#!/usr/bin/env bash
# First-time setup. Run on macOS with Xcode installed.
#
#   1. cp Configs/Secrets.xcconfig.example Configs/Secrets.xcconfig
#   2. Edit Configs/Secrets.xcconfig and paste your Mapy.com API key.
#   3. ./bootstrap.sh         (installs xcodegen if missing, generates .xcodeproj)
#   4. open CgeoIOS.xcodeproj
set -euo pipefail

if ! command -v xcodegen >/dev/null 2>&1; then
  if ! command -v brew >/dev/null 2>&1; then
    echo "Homebrew not found. Install it from https://brew.sh/ first." >&2
    exit 1
  fi
  echo "Installing xcodegen..."
  brew install xcodegen
fi

if [ ! -f Configs/Secrets.xcconfig ]; then
  cp Configs/Secrets.xcconfig.example Configs/Secrets.xcconfig
  echo "Created Configs/Secrets.xcconfig from template. Edit it and add your Mapy.com API key."
fi

xcodegen generate
echo "Done. Open CgeoIOS.xcodeproj in Xcode."
