#!/bin/bash
# Double-click this file on a Mac to start Football Clip Analyser.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Get the LTS version from https://nodejs.org and run this again."
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Note: FFmpeg is not installed, so video export is off. Install it with: brew install ffmpeg"
fi
if [ ! -d node_modules ]; then
  echo "First run: installing (takes about a minute)..."
  npm install --no-audit --no-fund || exit 1
fi
npm start
