#!/bin/bash
# Starts and stops Football Clip Analyser for the Mac app made by build-mac-app.sh.
#   launcher.sh start   start the local server if it is not running, then open the app window
#   launcher.sh stop    stop the server this launcher started
# Errors go to stderr as one plain sentence; the Mac app shows them in a dialog.
#
# Copyright (C) 2026 Football Clip Analyser contributors. GPL-3.0-or-later.

set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-5174}"
URL="http://localhost:$PORT"
SUPPORT="$HOME/Library/Application Support/Football Clip Analyser"
PIDFILE="$SUPPORT/server.pid"
LOG="$HOME/Library/Logs/Football Clip Analyser.log"
mkdir -p "$SUPPORT" "$(dirname "$LOG")"

# Apps opened from the Dock do not get the Terminal's PATH, so add the usual places
# Homebrew, the Node.js installer, nvm, Volta and fnm put node, npm and ffmpeg.
PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  for d in "$HOME"/.nvm/versions/node/*/bin "$HOME"/.local/share/fnm/aliases/default/bin; do
    [ -x "$d/node" ] && PATH="$d:$PATH"
  done
fi
export PATH

running() { curl -fs -o /dev/null --max-time 1 "$URL/api/status"; }

open_window() {
  # A Chromium browser in app mode gives a window of its own with no address bar or tabs.
  # It uses the normal browser profile, so autosaved work in that browser is still there.
  for b in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
    if [ -d "/Applications/$b.app" ] || [ -d "$HOME/Applications/$b.app" ]; then
      open -na "$b" --args --app="$URL" && return
    fi
  done
  open "$URL"
}

fail() { echo "$1" >&2; exit 1; }

start() {
  if running; then open_window; exit 0; fi
  command -v node >/dev/null 2>&1 ||
    fail "Node.js is not installed. Install the LTS version from nodejs.org, then open Football Clip Analyser again."
  cd "$REPO" || fail "The app's folder was not found at $REPO. Run 'Install Mac App' again from the new folder."

  (
    echo "=== $(date) starting from $REPO"
    if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
      echo "Installing packages..."
      npm install --no-audit --no-fund || exit 11
    fi
    # Rebuild the screens only when the code changed since the last build.
    if [ ! -f dist/index.html ] || [ -n "$(find src index.html vite.config.ts package.json -newer dist/index.html 2>/dev/null | head -1)" ]; then
      echo "Building..."
      npx vite build || exit 12
    fi
  ) >>"$LOG" 2>&1
  case $? in
    11) fail "Installing the app's packages failed. Check your internet connection and try again. Details are in ~/Library/Logs/Football Clip Analyser.log" ;;
    12) fail "Building the app failed. Details are in ~/Library/Logs/Football Clip Analyser.log" ;;
  esac

  NO_OPEN=1 PORT="$PORT" nohup node server/index.mjs </dev/null >>"$LOG" 2>&1 &
  echo $! >"$PIDFILE"
  for _ in $(seq 1 60); do
    if running; then open_window; exit 0; fi
    kill -0 "$(cat "$PIDFILE")" 2>/dev/null || break
    sleep 0.5
  done
  fail "The app did not start. Details are in ~/Library/Logs/Football Clip Analyser.log"
}

stop() {
  [ -f "$PIDFILE" ] || exit 0
  pid="$(cat "$PIDFILE")"
  # Only stop the process if it is still our server, not a reused process id.
  if ps -p "$pid" -o command= 2>/dev/null | grep -q "server/index.mjs"; then kill "$pid"; fi
  rm -f "$PIDFILE"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  *) fail "Usage: launcher.sh start|stop" ;;
esac
