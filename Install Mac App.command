#!/bin/bash
# Double-click to build the Football Clip Analyser Mac app and put it in Applications.
cd "$(dirname "$0")" || exit 1
bash mac/build-mac-app.sh
echo
read -n 1 -s -r -p "Press any key to close this window."
