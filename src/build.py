#!/usr/bin/env python3
"""Build the concertina trainer.
Outputs, next to this script's sources:
  Concertina sight-reading.html  standalone file for the Mac (VexFlow inlined, works offline)
  index.html                     Claude artifact version (VexFlow from CDN)
  site/                          GitHub Pages site: index.html (= standalone), sw.js, manifest, icons
Usage: python3 build.py [source_dir]
"""
import sys, os, hashlib
d = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
rd = lambda n: open(os.path.join(d, n), encoding='utf-8').read()
head, core, app, vex = rd('head.html'), rd('core.js'), rd('app.js'), rd('vexflow.inline.html')
artifact_line = '<script type="application/json" id="claude-artifacts-manifest">{"permissions": []}</script>\n'
assert artifact_line in head
tail = '<script>\n' + core.rstrip('\n') + '\n</script>\n<script>\n' + app.rstrip('\n') + '\n</script>\n</body>\n</html>\n'
standalone = head.replace(artifact_line, '').rstrip('\n') + '\n' + vex.rstrip('\n') + '\n' + tail
artifact = head.rstrip('\n') + '\n<script src="https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js"></script>\n' + tail
w = lambda n, s: open(os.path.join(d, n), 'w', encoding='utf-8').write(s)
w('Concertina sight-reading.html', standalone)
w('index.html', artifact)
os.makedirs(os.path.join(d, 'site', 'icons'), exist_ok=True)
w('site/index.html', standalone)
build = hashlib.sha1(standalone.encode()).hexdigest()[:10]
w('site/sw.js', rd('sw.template.js').replace('__BUILD__', build))
print('built', build)
