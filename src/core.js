/* ===== Core logic: music theory, phrase library, FSRS, pitch detection, grading ===== */
const CORE = (() => {
  const LETTERS = 'CDEFGAB';
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const LOW = 55, HIGH = 96; // G3..C7, treble English concertina

  function parseNote(s) {
    const m = /^([A-G])(#|b)?(\d)$/.exec(s);
    if (!m) throw new Error('bad note ' + s);
    const letter = LETTERS.indexOf(m[1]);
    const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    const oct = +m[3];
    return { letter, acc, oct, midi: 12 * (oct + 1) + LETTER_PC[letter] + acc, dia: oct * 7 + letter };
  }
  const midiName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  // ----- keys -----
  // sig: accidentals by letter; chords: scale degrees (0 = tonic) with optional alterations {deg:acc}
  const KEYS = {
    C:   { label: 'C major', vf: 'C', tonic: 'C4', sig: {}, chords: { I: [0, 2, 4], IV: [3, 5, 7], V: [4, 6, 8], V7: [4, 6, 8, 10], vi: [5, 7, 9], ii: [1, 3, 5] },
           progs: [['I', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['ii', 'V', 'I']] },
    G:   { label: 'G major', vf: 'G', tonic: 'G3', sig: { F: 1 }, chords: { I: [0, 2, 4], IV: [3, 5, 7], V: [4, 6, 8], V7: [4, 6, 8, 10], vi: [5, 7, 9], ii: [1, 3, 5] },
           progs: [['I', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['ii', 'V', 'I']] },
    D:   { label: 'D major', vf: 'D', tonic: 'D4', sig: { F: 1, C: 1 }, chords: { I: [0, 2, 4], IV: [3, 5, 7], V: [4, 6, 8], V7: [4, 6, 8, 10], vi: [5, 7, 9], ii: [1, 3, 5] },
           progs: [['I', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['ii', 'V', 'I']] },
    Am:  { label: 'A minor', vf: 'Am', tonic: 'A3', sig: {}, chords: { i: [0, 2, 4], iv: [3, 5, 7], v: [4, 6, 8], V: [4, 6, 8], VII: [6, 8, 10], III: [2, 4, 6] }, alt: { V: { 6: 1 } },
           progs: [['i', 'VII', 'i'], ['i', 'iv', 'V', 'i'], ['i', 'III', 'VII', 'i'], ['i', 'v', 'i'], ['iv', 'V', 'i'], ['i', 'VII', 'III', 'v']] },
    Em:  { label: 'E minor', vf: 'Em', tonic: 'E4', sig: { F: 1 }, chords: { i: [0, 2, 4], iv: [3, 5, 7], v: [4, 6, 8], V: [4, 6, 8], VII: [6, 8, 10], III: [2, 4, 6] }, alt: { V: { 6: 1 } },
           progs: [['i', 'VII', 'i'], ['i', 'iv', 'V', 'i'], ['i', 'III', 'VII', 'i'], ['i', 'v', 'i'], ['iv', 'V', 'i'], ['i', 'VII', 'III', 'v']] },
    Ddor:{ label: 'D Dorian', vf: 'C', tonic: 'D4', sig: {}, chords: { i: [0, 2, 4], IV: [3, 5, 7], VII: [6, 8, 10], v: [4, 6, 8], III: [2, 4, 6] },
           progs: [['i', 'VII', 'i'], ['i', 'IV', 'i'], ['i', 'IV', 'VII', 'i'], ['i', 'v', 'VII', 'i'], ['III', 'VII', 'i'], ['i', 'VII', 'IV', 'i']] },
    F:   { label: 'F major', vf: 'F', tonic: 'F4', sig: { B: -1 }, chords: { I: [0, 2, 4], IV: [3, 5, 7], V: [4, 6, 8], V7: [4, 6, 8, 10], vi: [5, 7, 9], ii: [1, 3, 5] },
           progs: [['I', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['ii', 'V', 'I']] },
    Dm:  { label: 'D minor', vf: 'Dm', tonic: 'D4', sig: { B: -1 }, chords: { i: [0, 2, 4], iv: [3, 5, 7], v: [4, 6, 8], V: [4, 6, 8], VII: [6, 8, 10], III: [2, 4, 6] }, alt: { V: { 6: 1 } },
           progs: [['i', 'VII', 'i'], ['i', 'iv', 'V', 'i'], ['i', 'III', 'VII', 'i'], ['i', 'v', 'i'], ['iv', 'V', 'i'], ['i', 'VII', 'III', 'v']] },
    Bb:  { label: 'B♭ major', vf: 'Bb', tonic: 'Bb3', sig: { B: -1, E: -1 }, chords: { I: [0, 2, 4], IV: [3, 5, 7], V: [4, 6, 8], V7: [4, 6, 8, 10], vi: [5, 7, 9], ii: [1, 3, 5] },
           progs: [['I', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['IV', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['ii', 'V', 'I']] },
    Gm:  { label: 'G minor', vf: 'Gm', tonic: 'G3', sig: { B: -1, E: -1 }, chords: { i: [0, 2, 4], iv: [3, 5, 7], v: [4, 6, 8], V: [4, 6, 8], VII: [6, 8, 10], III: [2, 4, 6] }, alt: { V: { 6: 1 } },
           progs: [['i', 'VII', 'i'], ['i', 'iv', 'V', 'i'], ['i', 'III', 'VII', 'i'], ['i', 'v', 'i'], ['iv', 'V', 'i'], ['i', 'VII', 'III', 'v']] },
  };
  // new keys are appended so existing phrases keep their ids
  const KEY_ORDER = ['C', 'G', 'Am', 'D', 'Em', 'Ddor', 'F', 'Dm', 'Bb', 'Gm'];
  // key signatures, from two flats to two sharps
  const SIGS = [
    { id: 'bb', label: '2 flats', keys: ['Bb', 'Gm'] },
    { id: 'b', label: '1 flat', keys: ['F', 'Dm'] },
    { id: 'n', label: 'no sharps or flats', keys: ['C', 'Am', 'Ddor'] },
    { id: 's', label: '1 sharp', keys: ['G', 'Em'] },
    { id: 'ss', label: '2 sharps', keys: ['D'] },
  ];
  const sigOf = k => SIGS.find(s => s.keys.includes(k)).id;

  // scale degree -> note string, given a tonic note (incl. octave shift) and alterations
  function degNote(key, deg, octShift = 0, altAcc = 0) {
    const t = parseNote(key.tonic);
    const dia = t.dia + deg + octShift * 7;
    const letter = LETTERS[((dia % 7) + 7) % 7];
    const oct = Math.floor(dia / 7);
    const acc = (key.sig[letter] || 0) + altAcc;
    return letter + (acc > 0 ? '#' : acc < 0 ? 'b' : '') + oct;
  }

  // ----- seeded RNG -----
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

  // ----- figures over a chord: entries are chord-tone indices (c0..) or scale steps relative (s+n) -----
  // Each figure returns degrees given chord tones [r,t,f,(s)]
  const FIG = {
    up: c => [c[0], c[1], c[2]],
    down: c => [c[2], c[1], c[0]],
    up4: c => [c[0], c[1], c[2], c[0] + 7],
    down4: c => [c[0] + 7, c[2], c[1], c[0]],
    broken: c => [c[0], c[2], c[1], c[2]],
    reel: c => [c[2], c[1], c[0], c[1]],
    jig: c => [c[0], c[1], c[2]],
    runUp: c => [c[0], c[0] + 1, c[0] + 2],
    runDown: c => [c[2], c[2] - 1, c[2] - 2],
    nbr: c => [c[1], c[1] + 1, c[1]],
    lnbr: c => [c[0], c[0] - 1, c[0]],
    turn: c => [c[1], c[1] + 1, c[1], c[1] - 1],
    pass: c => [c[0], c[0] + 1, c[1], c[2]],
    roll: c => [c[1], c[1] - 1, c[0], c[0] + 1],
  };
  const FIG_NAMES = Object.keys(FIG);

  function inRange(notes, lo = LOW, hi = HIGH) { return notes.every(n => { const m = parseNote(n).midi; return m >= lo && m <= hi; }); }

  // Choose an octave shift so the phrase fits the requested register
  function place(key, degs, alts, reg) {
    const targets = { mid: [62, 79], high: [72, 93], low: [55, 67] }[reg];
    for (const sh of [0, 1, -1, 2]) {
      const notes = degs.map((d, i) => degNote(key, d, sh, alts[i] || 0));
      if (inRange(notes, targets[0], targets[1])) return notes;
    }
    return null;
  }

  function chordTones(key, name) {
    const degs = key.chords[name];
    const alt = (key.alt && key.alt[name]) || {};
    return { degs, alts: degs.map(d => alt[((d % 7) + 7) % 7] || 0) };
  }
  function altFor(key, chordName, deg) {
    const alt = (key.alt && key.alt[chordName]) || {};
    return alt[((deg % 7) + 7) % 7] || 0;
  }

  // ----- real tunes (traditional / public domain), bars separated by | -----
  const TUNES = [
    { name: 'Twinkle, Twinkle', key: 'C', bars: 'C4 C4 G4 G4|A4 A4 G4|F4 F4 E4 E4|D4 D4 C4' },
    { name: 'Frère Jacques', key: 'C', bars: 'C4 D4 E4 C4|C4 D4 E4 C4|E4 F4 G4|E4 F4 G4' },
    { name: 'Amazing Grace', key: 'G', bars: 'D4 G4 B4 G4|B4 A4 G4 E4|D4 D4 G4 B4 G4|B4 A4 D5' },
    { name: 'Auld Lang Syne', key: 'G', bars: 'D4 G4 G4 G4 B4|A4 G4 A4 B4|G4 G4 B4 D5|E5' },
    { name: 'The Kesh', key: 'G', bars: 'G4 G4 G4 G4 A4 B4|A4 A4 A4 A4 B4 D5|E5 D5 D5 G5 D5 D5|E5 D5 B4 D5 B4 A4' },
    { name: 'Ode to Joy', key: 'D', bars: 'F#4 F#4 G4 A4|A4 G4 F#4 E4|D4 D4 E4 F#4|F#4 E4 E4' },
    { name: 'God Rest Ye Merry', key: 'Am', bars: 'A4 A4 E5 E5|D5 C5 B4 A4|G4 A4 B4 C5|D5 E5' },
    { name: 'Greensleeves', key: 'Am', bars: 'A4 C5 D5|E5 F5 E5|D5 B4 G4 A4 B4|C5 A4 A4 G#4 A4|B4 G#4 E4' },
    { name: 'Swallowtail Jig', key: 'Em', bars: 'G4 E4 E4 B4 E4 E4|G4 E4 E4 B4 A4 G4|F#4 D4 D4 A4 D4 D4|D5 C5 D5 A4 G4 F#4' },
    { name: "Cooley's Reel", key: 'Em', bars: 'E4 B4 B4 A4 B4 E4 B4|B4 A4 B4 D5 B4 A4 G4|F#4 D4 A4 D4 B4 D4 A4 D4|F#4 D4 A4 D4 D5 A4 F#4 D4' },
    { name: 'Scarborough Fair', key: 'Ddor', bars: 'D4 D4 A4 A4|E4 F4 E4 D4|A4 C5 D5 C5|A4 B4 G4 A4' },
    { name: 'Drunken Sailor', key: 'Ddor', bars: 'A4 A4 A4 A4 A4 D4 F4 A4|G4 G4 G4 G4 G4 C4 E4 G4|A4 A4 A4 A4 A4 B4 C5 D5|C5 A4 G4 E4 D4 D4' },
  ];

  // ----- build the phrase library -----
  // card: {id, key, level, clef, notes:[...], bars:[index where a bar line follows], src}
  function buildLibrary() {
    const cards = [], seen = new Set();
    const add = (keyId, level, clef, notes, src, bars = []) => {
      if (!notes || !inRange(notes)) return false;
      const sig = JSON.stringify(KEYS[keyId].sig);
      const sigKey = clef + '|' + sig + '|' + notes.join(' ') + '|' + bars.join(',');
      if (seen.has(sigKey)) return false;
      seen.add(sigKey);
      cards.push({ id: keyId + '.' + level + '.' + hash(sigKey), key: keyId, level, clef, notes, bars, src });
      return true;
    };
    for (const k of KEY_ORDER) {
      const key = KEYS[k], r = rng(1000 + KEY_ORDER.indexOf(k) * 7919);
      const chordNames = Object.keys(key.chords);
      // L1: single scale notes, middle register (treble)
      for (let d = 0; d <= 9; d++) { const n = degNote(key, d, 0); if (parseNote(n).midi >= 60 && parseNote(n).midi <= 79) add(k, 1, 'treble', [n], 'Single note'); }
      // L3: single notes, low register in bass clef; L4: high single notes and low notes in treble
      for (let d = -7; d <= 14; d++) {
        const n = degNote(key, d, 0), m = parseNote(n).midi;
        if (m >= LOW && m <= 64) add(k, 3, 'bass', [n], 'Single note, bass clef');
        if (m >= LOW && m < 60) add(k, 4, 'treble', [n], 'Single note, low');
        if (m > 79 && m <= 93) add(k, 4, 'treble', [n], 'Single note, high');
      }
      const gen = (level, count, reg, clef, build, src) => {
        let tries = 0, made = 0;
        while (made < count && tries++ < count * 40) {
          const out = build();
          if (!out) continue;
          const notes = place(key, out.degs, out.alts, reg);
          if (notes && add(k, level, clef, notes, src)) made++;
        }
      };
      // L2: two notes – chord-tone pairs and steps
      gen(2, 10, 'mid', 'treble', () => {
        const chName = pick(r, chordNames), c = key.chords[chName];
        const i = Math.floor(r() * c.length), j = Math.floor(r() * c.length);
        let degs;
        if (r() < 0.35) { const d = c[i]; degs = [d, d + (r() < 0.5 ? 1 : -1)]; }
        else if (i === j) degs = [c[i], c[i] + 7];
        else degs = [c[i], c[j]];
        return { degs, alts: degs.map(d => altFor(key, chName, d)) };
      }, 'Interval');
      // L3: 3–4 notes, one chord figure
      const figPhrase = (chName, figName) => {
        const degs = FIG[figName](key.chords[chName]);
        return { degs, alts: degs.map(d => altFor(key, chName, d)) };
      };
      gen(3, 10, 'mid', 'treble', () => figPhrase(pick(r, chordNames), pick(r, ['up', 'down', 'runUp', 'runDown', 'nbr', 'lnbr', 'jig'])), 'Chord figure');
      gen(3, 5, 'low', 'bass', () => figPhrase(pick(r, chordNames), pick(r, ['up', 'down', 'runUp', 'runDown', 'nbr'])), 'Chord figure, bass clef');
      // L4: two-chord phrases (5–7 notes)
      const progPhrase = (len) => {
        const prog = pick(r, key.progs).slice(-len);
        let degs = [], alts = [];
        prog.forEach((ch, idx) => {
          const f = idx === prog.length - 1 ? [key.chords[ch][0]] : FIG[pick(r, FIG_NAMES)](key.chords[ch]);
          f.forEach(d => { degs.push(d); alts.push(altFor(key, ch, d)); });
        });
        // smooth leaps over an octave by shifting later notes
        for (let i = 1; i < degs.length; i++) { while (degs[i] - degs[i - 1] > 5) degs[i] -= 7; while (degs[i - 1] - degs[i] > 5) degs[i] += 7; }
        return { degs, alts };
      };
      gen(4, 10, 'mid', 'treble', () => progPhrase(2), 'Cadence figure');
      gen(4, 4, 'low', 'bass', () => progPhrase(2), 'Cadence figure, bass clef');
      // L5: three-chord phrases (~1 bar of quavers)
      gen(5, 10, 'mid', 'treble', () => progPhrase(3), 'Chord progression');
      gen(5, 5, 'high', 'treble', () => progPhrase(3), 'Chord progression, high');
      // L6: four-chord phrases (~2 bars)
      gen(6, 8, 'mid', 'treble', () => progPhrase(4), 'Chord progression');
      gen(6, 5, 'high', 'treble', () => progPhrase(4), 'Chord progression, high');
    }
    // Tunes: single bars (L5) and pairs of bars (L7)
    for (const t of TUNES) {
      const bars = t.bars.split('|').map(b => b.trim().split(/\s+/));
      bars.forEach((b, i) => add(t.key, 5, 'treble', b, t.name + ', bar ' + (i + 1)));
      for (let i = 0; i + 1 < bars.length; i += 1) add(t.key, 7, 'treble', bars[i].concat(bars[i + 1]), t.name + ', bars ' + (i + 1) + '–' + (i + 2), [bars[i].length - 1]);
    }
    return cards;
  }

  // ----- FSRS-5 -----
  const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  const DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9, DAY = 86400000;
  const clampD = d => Math.min(10, Math.max(1, d));
  const initD = g => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
  const retr = (t, s) => Math.pow(1 + FACTOR * t / s, DECAY);
  const interval = s => s / FACTOR * (Math.pow(RETENTION, 1 / DECAY) - 1);
  // state: {s, d, last, due, reps, lapses}; g: 1 Again, 2 Hard, 3 Good, 4 Easy
  function schedule(state, g, now) {
    let s, d, lapses = state ? state.lapses : 0;
    if (!state) { s = W[g - 1]; d = initD(g); }
    else {
      const t = Math.max(0, (now - state.last) / DAY);
      const R = retr(t, state.s);
      const dd = -W[6] * (g - 3);
      d = clampD(W[7] * initD(4) + (1 - W[7]) * (state.d + dd * (10 - state.d) / 9));
      if (t < 1) s = state.s * Math.exp(W[17] * (g - 3 + W[18]));
      else if (g === 1) { s = Math.min(state.s, W[11] * Math.pow(state.d, -W[12]) * (Math.pow(state.s + 1, W[13]) - 1) * Math.exp((1 - R) * W[14])); lapses++; }
      else s = state.s * (1 + Math.exp(W[8]) * (11 - state.d) * Math.pow(state.s, -W[9]) * (Math.exp((1 - R) * W[10]) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
    }
    s = Math.max(0.01, s);
    let ivl = g === 1 ? 10 / 1440 : Math.max(interval(s), g === 2 ? 0.5 : 1);
    ivl = Math.min(ivl, 365);
    return { s, d, last: now, due: now + ivl * DAY, reps: (state ? state.reps : 0) + 1, lapses };
  }

  // ----- grading from performance -----
  // res: {n, firstTry, errors, rt (s to first note), total (s to finish), skipped}
  function grade(res, opt = {}) {
    const fast = opt.fast || 1.5, slow = opt.slow || 4;
    if (res.skipped) return 1;
    const acc = res.firstTry / res.n;
    if (res.errors > 0) return (acc >= 0.75 && res.n >= 3) ? 2 : 1;
    const pace = res.n > 1 ? (res.total - res.rt) / (res.n - 1) : 0;
    if (res.rt > slow || pace > 2) return 2;
    if (res.rt <= fast && pace <= 0.75) return 4;
    return 3;
  }

  // ----- YIN pitch detection -----
  function yin(buf, sr, opt = {}) {
    const minF = opt.minF || 170, maxF = opt.maxF || 2300, thr = opt.thr || 0.15;
    const maxTau = Math.min(Math.floor(sr / minF), Math.floor(buf.length / 2));
    const minTau = Math.max(2, Math.floor(sr / maxF));
    const W2 = buf.length - maxTau;
    let rms = 0; for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / buf.length);
    const d = new Float32Array(maxTau + 1);
    for (let tau = 1; tau <= maxTau; tau++) { let sum = 0; for (let i = 0; i < W2; i++) { const x = buf[i] - buf[i + tau]; sum += x * x; } d[tau] = sum; }
    const c = new Float32Array(maxTau + 1); c[0] = 1; let run = 0;
    for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; c[tau] = run ? d[tau] * tau / run : 1; }
    let tau = -1;
    for (let t = minTau; t < maxTau; t++) {
      if (c[t] < thr) { while (t + 1 < maxTau && c[t + 1] < c[t]) t++; tau = t; break; }
    }
    if (tau < 0) return { f: 0, clarity: 0, rms };
    let better = tau;
    if (tau > 1 && tau < maxTau) { const a = c[tau - 1], b = c[tau], e = c[tau + 1]; const den = a + e - 2 * b; if (den) better = tau + (a - e) / (2 * den); }
    return { f: sr / better, clarity: 1 - c[tau], rms };
  }
  const freqToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);

  // ----- note onset tracker -----
  // feed({f, clarity, rms}, tMs) -> returns {midi, t} when a new note is confirmed
  function makeTracker(opt = {}) {
    const st = { cur: null, since: 0, emitted: null, silentSince: null };
    const stableMs = opt.stableMs || 60, gate = () => opt.gate || 0.008, a4 = () => opt.a4 || 440;
    return {
      opt,
      reset() { st.cur = null; st.emitted = null; st.silentSince = null; },
      feed(fr, t) {
        const voiced = fr.f > 0 && fr.clarity > 0.8 && fr.rms > gate();
        if (!voiced) {
          if (st.silentSince == null) st.silentSince = t;
          if (t - st.silentSince > 50) st.emitted = null;
          st.cur = null; return null;
        }
        st.silentSince = null;
        const mf = freqToMidi(fr.f, a4());
        // hysteresis: stay on the current note unless clearly (>65 cents) away from it
        const m = (st.cur != null && Math.abs(mf - st.cur) < 0.65) ? st.cur : Math.round(mf);
        if (m !== st.cur) { st.cur = m; st.since = t; return null; }
        if (t - st.since >= stableMs && st.emitted !== m) { st.emitted = m; return { midi: m, t: st.since }; }
        return null;
      },
    };
  }

  // ----- phrase attempt matcher -----
  function makeAttempt(card, start) {
    const target = card.notes.map(n => parseNote(n).midi);
    const a = { target, i: 0, status: target.map(() => 'todo'), errors: 0, firstTry: 0, rt: null, end: null, start, wrong: null };
    a.onNote = (m, t) => {
      if (a.i >= target.length) return 'done';
      if (a.rt == null) a.rt = (t - a.start) / 1000;
      if (m === target[a.i]) {
        if (a.status[a.i] === 'todo') { a.status[a.i] = 'ok'; a.firstTry++; } else a.status[a.i] = 'fixed';
        a.i++; a.wrong = null;
        if (a.i === target.length) { a.end = (t - a.start) / 1000; return 'done'; }
        return 'ok';
      }
      if (a.i > 0 && m === target[a.i - 1]) return 'ignore'; // lingering previous note
      a.status[a.i] = 'miss'; a.errors++; a.wrong = m;
      return 'miss';
    };
    a.result = (skipped = false) => ({ n: target.length, firstTry: a.firstTry, errors: a.errors, rt: a.rt ?? 0, total: a.end ?? 0, skipped });
    return a;
  }

  return { LOW, HIGH, KEYS, KEY_ORDER, SIGS, sigOf, TUNES, parseNote, midiName, degNote, buildLibrary, schedule, grade, yin, freqToMidi, makeTracker, makeAttempt, retr, DAY, hash };
})();
if (typeof module !== 'undefined') module.exports = CORE;
