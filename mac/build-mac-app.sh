#!/bin/bash
# Builds "Football Clip Analyser.app" on this Mac and puts it in Applications, so the app opens
# from Launchpad, Finder or the Dock like any other. Uses only tools that come with macOS
# (osacompile, sips, iconutil). Run it again after moving this folder.
#
# Copyright (C) 2026 Football Clip Analyser contributors. GPL-3.0-or-later.

set -euo pipefail
[ "$(uname)" = "Darwin" ] || { echo "This builds a Mac app, so run it on a Mac."; exit 1; }

REPO="$(cd "$(dirname "$0")/.." && pwd)"
NAME="Football Clip Analyser"
if [ -w /Applications ]; then DEST_DIR=/Applications; else DEST_DIR="$HOME/Applications"; mkdir -p "$DEST_DIR"; fi
APP="$DEST_DIR/$NAME.app"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# AppleScript-escape the folder path (backslashes and double quotes).
REPO_AS="$(printf '%s' "$REPO" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"

# A stay-open AppleScript applet: it shows in the Dock while the app runs, clicking the
# icon again reopens the window, and Quit stops the local server.
cat >"$WORK/app.applescript" <<APPLESCRIPT
property repoPath : "$REPO_AS"

on run
	startApp()
end run

on reopen
	startApp()
end reopen

on startApp()
	try
		do shell script "/bin/bash " & quoted form of (repoPath & "/mac/launcher.sh") & " start"
	on error errMsg
		display dialog errMsg buttons {"OK"} default button 1 with title "$NAME" with icon caution
		quit
	end try
end startApp

on idle
	return 300
end idle

on quit
	try
		do shell script "/bin/bash " & quoted form of (repoPath & "/mac/launcher.sh") & " stop"
	end try
	continue quit
end quit
APPLESCRIPT

echo "Building $NAME.app..."
osacompile -s -o "$WORK/$NAME.app" "$WORK/app.applescript"

# Icon: turn the 1024px PNG into a macOS .icns and swap it in for the default applet icon.
ICONSET="$WORK/icon.iconset"
mkdir "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$REPO/mac/icon.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$REPO/mac/icon.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$WORK/$NAME.app/Contents/Resources/applet.icns"
rm -f "$WORK/$NAME.app/Contents/Resources/Assets.car"

PLIST="$WORK/$NAME.app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName $NAME" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleName string $NAME" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string $NAME" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string org.footballclipanalyser.app" "$PLIST" 2>/dev/null ||
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier org.footballclipanalyser.app" "$PLIST"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :LSApplicationCategoryType string public.app-category.sports" "$PLIST" 2>/dev/null || true

# Sign it for this Mac only (ad hoc), so macOS accepts the changed bundle.
codesign --force --deep --sign - "$WORK/$NAME.app" >/dev/null 2>&1 || true

# Replace any older copy, quitting it first.
osascript -e "tell application \"$NAME\" to quit" >/dev/null 2>&1 || true
rm -rf "$APP"
ditto "$WORK/$NAME.app" "$APP"
touch "$APP"
# Ask Finder, Launchpad and the Dock to pick up the new icon.
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP" >/dev/null 2>&1 || true

echo
echo "Done. $NAME is in $DEST_DIR."
echo "Open it from Launchpad or Applications. To keep it in the Dock: open it, then right-click"
echo "its Dock icon and choose Options > Keep in Dock."
open -R "$APP"
