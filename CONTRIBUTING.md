# Contributing

- **Clean room only.** Build features from public documentation and your own design. Never decompile, scrape behind logins, or copy code, assets, screenshots or branding from commercial tools.
- **Licences.** The app is GPL-3.0-or-later. Only add dependencies under permissive licences (MIT, BSD, Apache 2.0, ISC). No GPL or AGPL libraries inside the app (so no Ultralytics YOLO). FFmpeg is only ever run as a separate program.
- **CLA.** Outside contributors agree to [CLA.md](CLA.md) in their first pull request.
- **Tests.** `npm test` runs the core tests (coding engine, matrix, XML/CSV). Add a test for any change to `src/core`.
