# Concertina sight-reading

A sight-reading trainer for the English concertina. It shows short phrases in staff notation, listens through the microphone to check each note, and schedules phrases with spaced repetition.

Live site: https://robforsyth.github.io/concertina-trainer/

- `index.html`, `sw.js`, `manifest.webmanifest`, `icons/`: the published site (GitHub Pages, from the root of `main`).
- `src/`: sources. `python3 src/build.py` rebuilds into `src/` (standalone file, artifact version and `src/site/`); copy `src/site/*` to the root to publish.
