# Football Clip Analyser

A free, open-source tool for coding football matches: load a match video, press code buttons to cut clips, tag them with labels and players, count them in a matrix, build playlists and export video clips and Sportscode-style XML.

This is version 0.1, the first working MVP (P0 in the [feature spec](https://claude.ai/artifact/84vPJfa8HwqN1eXf2mZhdm)).

## Start it (Mac)

You need two free tools, installed once:

1. **Node.js** (LTS) from https://nodejs.org
2. **FFmpeg**, for exporting video clips. With [Homebrew](https://brew.sh): `brew install ffmpeg`

### Make it a Mac app (recommended)

Double-click **`Install Mac App.command`** in this folder (the first time, right-click → Open). It builds **Football Clip Analyser** into Applications with its own icon. From then on open it from Launchpad, Finder or the Dock like any other app: it starts everything itself and opens in its own window (in Chrome, Edge or Brave if you have one, otherwise your default browser). To keep it in the Dock, right-click its Dock icon → Options → Keep in Dock. Quit it from the Dock to stop it. The first start installs packages and takes about a minute. If something goes wrong, details are in `~/Library/Logs/Football Clip Analyser.log`. If you move this folder, run the installer again.

### Or start it by hand

Either double-click **`start.command`** in this folder (the first time, right-click → Open, because macOS blocks unsigned scripts), or run in Terminal:

```bash
cd football-clip-analyser
npm install      # first time only
npm start
```

The app opens in your browser at http://localhost:5174. Keep the Terminal window open while you use it; press Ctrl+C there to stop it. Windows and Linux work the same way.

Exported videos go to `~/Movies/Football Clip Analyser/`.

## How to code a match

1. **Open video** and pick the match file. MP4 (H.264) plays best.
2. Press code buttons (or their hotkeys) as the action happens.
   - **One-press buttons** (●) cut a clip from *lead* seconds before the press to *lag* seconds after.
   - **Toggle buttons** (◆) start recording on the first press and stop on the second. Several can run at once; **Enter** stops them all.
   - Buttons in the same **exclusive group** stop each other (e.g. Our possession / Their possession).
   - Buttons can **also start** or **also stop** other buttons (e.g. Ball won starts Our possession).
3. Press **label** buttons (Outcome, Zone…) and **player** buttons to tag the clip. Labels go to every recording toggle, otherwise to the selected clip. A label in the same group replaces the old one; press it again to remove it.
4. Use the **Timeline** to review: click a bar to select it, double-click to play, drag its edges to trim, I/O to set in/out at the playhead.
5. The **Matrix** counts clips per code and label. Click any number to play those clips; right-click to add them to a playlist.
6. **Playlists**: add clips, drag to reorder, add notes, then export as one video or separate clips.
7. **Export XML / CSV** for other tools, or **Import XML** from a Sportscode-style file.
8. **Save project** writes everything to a `.fca.json` file. Work is also autosaved in the browser.

### Pitch calibration and locations

1. Pause on a frame where the pitch lines are clear and click **Pitch → Calibrate**.
2. Pick a landmark on the small pitch diagram (a box corner, the penalty spot, the centre spot…), then click the same spot on the video. Repeat for 4 or more points spread across the picture. With 6 or more, wide-angle lens bend is corrected too. Drag a point on the video to fine-tune it.
3. The calibrated pitch lines are drawn over the video so you can check the fit, and the panel shows the average error in metres. Set the pitch length and width if you know them; box sizes are fixed by the Laws of the Game.
4. **Save calibration.** On a fixed camera (Veo-style) one calibration covers the whole match. If the camera pans or zooms, recalibrate on the frame you are analysing.
5. Choose the **Location** tool and click where an event happened, or drag from start to end for a pass. It is saved on the selected clip and drawn on the grass when you pause on it.
6. The **Pitch map** tab shows every located clip. Filter by code, double-click a dot to play it, or place a clip by hand with **Place selected clip** when there is no calibration.

Locations are stored in metres and exported in the CSV on a 0–100 scale along (X) and across (Y) the pitch.

Click **Edit buttons** to change names, colours, hotkeys, lead/lag, groups and links, or load one of the starter templates (Team analysis, Individual player, Set pieces).

### Keyboard

| Key | Action |
|---|---|
| Space | Play / pause |
| J / K / L | Back 5 s / pause / play (press L again to speed up) |
| ← / → (Shift for 10 s) | Jump 2 s |
| , / . | Previous / next frame |
| Enter | Stop all recording buttons |
| I / O | Set the selected clip's in / out to the playhead |
| Delete | Delete the selected clip |
| Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z | Undo / redo |
| Cmd/Ctrl+S | Save project |
| Any other key | The code or label button it is assigned to |

## What's in v0.1 and what's next

Included: video player, code window builder, toggle and one-press buttons with lead/lag, exclusive groups and links, label and player tagging, squads, timeline with trimming and flags, matrix with half splits, playlists, drawings on paused frames, MP4 export through FFmpeg, Sportscode-style XML import/export, CSV export, templates, undo.

Since v0.1: click-to-calibrate pitch mapping with lens correction, pitch lines over the video, location tagging on the grass and a pitch map.

Next: burning drawings into exported video, heatmaps and pass maps (P1), automatic player detection and tracking (P2), a desktop installer (Tauri), and SQLite storage for multi-match search.

## Development

```bash
npm run dev     # UI with hot reload on :5173 (run `npm run serve` alongside for the API)
npm test        # core logic tests
npm run build   # type-check and build
```

- `src/core/` holds the coding engine, matrix, XML/CSV and templates as plain TypeScript with tests in `tests/`.
- `server/index.mjs` is a dependency-free Node server bound to 127.0.0.1. It streams the video, opens the native file picker and runs FFmpeg as a separate process.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE), [CONTRIBUTING.md](CONTRIBUTING.md) and [CLA.md](CLA.md). FFmpeg is not bundled; the app calls the copy installed on your computer.

This project is built clean-room from public documentation. It is not affiliated with, and contains no code or assets from, Hudl, Sportscode, Nacsport, Once Sport, Metrica Sports or Wyscout.
