# Concertina sight-reading

A sight-reading trainer for the English concertina. It shows short phrases in staff notation, listens through the microphone to check each note, and schedules phrases with spaced repetition.

Live site: https://robforsyth.github.io/concertina-trainer/

- `index.html`, `sw.js`, `manifest.webmanifest`, `icons/`: the published site (GitHub Pages, from the root of `main`).
- `src/`: sources. `python3 src/build.py` rebuilds into `src/` (standalone file, artifact version and `src/site/`); copy `src/site/*` to the root to publish.

Sync: each device can sync progress through a private `concertina-progress` repository on the user's own GitHub account, using a token pasted into Settings. The token stays in that browser's storage. Never commit a token or progress data to this public repository.
