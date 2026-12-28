{
const C = CORE;
const $ = s => document.querySelector(s);
const LIB = C.buildLibrary();
const BY_ID = Object.fromEntries(LIB.map(c => [c.id, c]));
const ORDER = new Map(LIB.map((c, i) => [c.id, i]));
const LS = 'concertina-trainer.v1';
// iPadOS Safari calls itself a Mac, so tell an iPad by its touch screen.
const IPAD = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const DEVICE = IPAD ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Mac/.test(navigator.platform) ? 'Mac' : 'computer';
const GATE = IPAD ? 1 : 8; // the iPad's microphone is much quieter, so it starts at full sensitivity
const DEF = { countdown: 20, newPerDay: 25, minLevel: 1, keys: C.KEY_ORDER.slice(), a4: 440, gate: GATE, stableMs: 70, fast: 1.5, slow: 4 };
const GRADE = ['', 'Again', 'Hard', 'Good', 'Easy'];

// ---------- state & storage ----------
let S = { v: 1, cards: {}, days: {}, settings: { ...DEF, sv: 4 }, sigLast: {}, updated: 0 };
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const set = () => ({ ...DEF, ...S.settings });
function adopt(x) {
  if (!x || typeof x !== 'object' || !x.cards) return false;
  S = { v: 1, cards: x.cards || {}, days: x.days || {}, settings: { ...DEF, ...(x.settings || {}), keys: ((x.settings || {}).keys || DEF.keys).slice() }, updated: x.updated || 0 };
  const sv = S.settings.sv || 1;
  if (sv < 2 && S.settings.newPerDay === 10) S.settings.newPerDay = 25;
  if (sv < 3) { for (const k of ['F', 'Dm', 'Bb', 'Gm']) if (!S.settings.keys.includes(k)) S.settings.keys.push(k); }
  if (sv < 4 && IPAD && S.settings.gate === 8) S.settings.gate = GATE; // still on the old default
  S.settings.sv = 4;
  S.sigLast = x.sigLast || {};
  if (x.reset) S.reset = x.reset;
  return true;
}
try { const raw = localStorage.getItem(LS); if (raw) adopt(JSON.parse(raw)); } catch (e) {}
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
// Merge progress from another device: per phrase, the most recently practised record wins;
// per day, the busier record wins (the same session saved on both devices isn't double counted).
function merge(x) {
  if (!x || typeof x !== 'object' || !x.cards) return null;
  let added = 0, newer = 0;
  const wasEmpty = !Object.keys(S.cards).length && !S.reset;
  for (const [id, c] of Object.entries(x.cards)) {
    const mine = S.cards[id];
    if (!mine) { S.cards[id] = c; added++; }
    else if ((c.last || 0) > (mine.last || 0)) { S.cards[id] = c; newer++; }
  }
  for (const [d, r] of Object.entries(x.days || {})) { const mine = S.days[d]; if (!mine || (r.n || 0) > (mine.n || 0)) S.days[d] = r; }
  for (const [g, t] of Object.entries(x.sigLast || {})) if (!(S.sigLast ||= {})[g] || t > S.sigLast[g]) S.sigLast[g] = t;
  // a device with no progress of its own also takes the other device's settings (keys, pace, tuning), but not its microphone sensitivity
  if (wasEmpty && x.settings) adopt(JSON.parse(JSON.stringify({ ...S, settings: { ...x.settings, gate: set().gate } })));
  return { added, newer };
}

let db = null, docRef = null, writing = false, again = false, dbReady = false;
function save() {
  S.updated = Date.now();
  try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {}
  if (docRef && dbReady) flush();
  syncSoon();
}
async function flush() {
  if (writing) { again = true; return; }
  writing = true;
  try { await docRef.set(JSON.parse(JSON.stringify(S))); $('#storeMsg').textContent = 'Progress is saved to your Claude account and this device.'; }
  catch (e) { $('#storeMsg').textContent = 'Could not save to your Claude account (' + (e.code || 'error') + '); progress is kept on this device.'; }
  writing = false;
  if (again) { again = false; flush(); }
}
(async () => {
  if (!window.claude || !claude.use) { $('#storeMsg').textContent = 'Progress is kept on this device only.'; return; }
  try {
    const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
    const id = u && await u.id();
    if (!d || !id) { $('#storeMsg').textContent = 'Progress is kept on this device only.'; return; }
    db = d; docRef = db.doc('data/users/' + id + '/progress');
    const timer = setTimeout(() => { $('#storeMsg').textContent = 'Your saved progress can’t be reached yet; carrying on with this device’s copy.'; }, 10000);
    const snap = await docRef.get();
    clearTimeout(timer);
    if (snap.exists) {
      const remote = snap.data();
      if ((remote.updated || 0) > (S.updated || 0)) { adopt(JSON.parse(JSON.stringify(remote))); try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} applySettings(); refresh(); if (!running) showIntro(); }
    }
    dbReady = true;
    $('#storeMsg').textContent = 'Progress is saved to your Claude account and this device.';
    if (!snap.exists || (snap.data().updated || 0) < S.updated) flush();
  } catch (e) { $('#storeMsg').textContent = 'Progress is kept on this device only.'; }
})();

// ---------- queue ----------
let queue = [], current = null, attempt = null, showNames = false, cardShownAt = 0, sessionExtra = 0, aheadMode = false;
let running = false, sessionSig = null, countTimer = 0;
const keyOn = c => set().keys.includes(c.key);
const enabled = c => keyOn(c) && (!sessionSig || C.sigOf(c.key) === sessionSig);
const flatSig = () => { const g = sessionSig || (current && C.sigOf(current.key)); return g === 'b' || g === 'bb'; };
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = m => flatSig() ? FLATS[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1) : C.midiName(m).replace('#', '♯');
const withArticle = n => (/^[AEF]/.test(n) ? 'an ' : 'a ') + n;
function sigStats(id) {
  const now = Date.now(), inSig = LIB.filter(c => keyOn(c) && C.sigOf(c.key) === id);
  return { due: inSig.filter(c => S.cards[c.id] && S.cards[c.id].due <= now).length, fresh: inSig.filter(c => !S.cards[c.id] && c.level >= set().minLevel).length };
}
function sigLabel(id) { const g = C.SIGS.find(x => x.id === id); return g.label + ' (' + g.keys.filter(k => set().keys.includes(k)).map(k => C.KEYS[k].label).join(', ') + ')'; }
function autoSig() {
  const opts = C.SIGS.filter(g => g.keys.some(k => set().keys.includes(k))).map(g => ({ id: g.id, ...sigStats(g.id), last: (S.sigLast || {})[g.id] || 0 }));
  if (!opts.length) return 'n';
  const withWork = opts.filter(o => o.due || o.fresh);
  const pool = withWork.length ? withWork : opts;
  // most reviews due first; otherwise the key signature practised longest ago
  const rank = id => ['n', 's', 'b', 'ss', 'bb'].indexOf(id);
  pool.sort((a, b) => (b.due >= 5 || a.due >= 5 ? b.due - a.due : 0) || a.last - b.last || b.due - a.due || rank(a.id) - rank(b.id));
  return pool[0].id;
}
function fillSigSelect() {
  const sel = $('#sigSel'), v = sel.value || 'auto', a = autoSig();
  sel.innerHTML = '<option value="auto">Auto: ' + sigLabel(a) + '</option>' + C.SIGS.filter(g => g.keys.some(k => set().keys.includes(k))).map(g => { const st = sigStats(g.id); return '<option value="' + g.id + '">' + sigLabel(g.id) + ' · ' + st.due + ' due</option>'; }).join('');
  sel.value = [...sel.options].some(o => o.value === v) ? v : 'auto';
}
const chosenSig = () => $('#sigSel').value === 'auto' ? autoSig() : $('#sigSel').value;
function showIntro() {
  current = null; attempt = null; fb('', '');
  fillSigSelect();
  const id = chosenSig(), st = sigStats(id);
  $('#mKey').textContent = 'Key signature: ' + sigLabel(id);
  $('#mSrc').textContent = '';
  const el = $('#staff'); el.innerHTML = '';
  const box = document.createElement('div'); box.style.textAlign = 'center';
  const p = document.createElement('p'); p.style.fontSize = '20px'; p.style.margin = '0 0 6px';
  p.textContent = 'Press Start when you’re ready.';
  const q = document.createElement('p'); q.className = 'small'; q.style.color = '#6b5f64';
  q.textContent = st.due + ' due for review and up to ' + Math.min(st.fresh, newLeft()) + ' new phrases in this key signature. After a ' + set().countdown + ' second countdown the first phrase appears.';
  box.append(p, q); el.append(box);
  $('#manual').hidden = true;
  refresh();
}
function startSession() {
  if (running) { stopSession(); return; }
  running = true; sessionSig = chosenSig(); aheadMode = false; queue = [];
  (S.sigLast ||= {})[sessionSig] = Date.now(); save();
  $('#bMic').textContent = 'Stop'; $('#sigSel').disabled = true;
  ensureAudio();
  startMic(); keepAwake(true); sync();
  countdown(set().countdown);
}
function countdown(sec) {
  clearInterval(countTimer);
  const end = performance.now() + sec * 1000;
  $('#mKey').textContent = 'Key signature: ' + sigLabel(sessionSig); $('#mSrc').textContent = '';
  const el = $('#staff'); el.innerHTML = '';
  const box = document.createElement('div'); box.style.textAlign = 'center';
  const n = document.createElement('div'); n.style.cssText = 'font-size:96px;font-weight:700;line-height:1;color:#6e1630;font-variant-numeric:tabular-nums';
  const lab = document.createElement('p'); lab.style.margin = '8px 0 12px'; lab.textContent = 'Get ready. Find your starting position.';
  const go = document.createElement('button'); go.className = 'btn'; go.textContent = 'Begin now';
  box.append(n, lab, go); el.append(box);
  const tick = () => {
    if (!running) { clearInterval(countTimer); return; }
    const left = Math.ceil((end - performance.now()) / 1000);
    if (left <= 0) { clearInterval(countTimer); nextCard(); return; }
    n.textContent = left;
  };
  go.onclick = () => { clearInterval(countTimer); if (running) nextCard(); };
  if (sec <= 0) { nextCard(); return; }
  tick(); countTimer = setInterval(tick, 200);
}
function stopSession() {
  running = false; clearInterval(countTimer); clearTimeout(finish.t);
  stopMic(); keepAwake(false); sessionSig = null; queue = []; aheadMode = false;
  $('#bMic').textContent = 'Start'; $('#sigSel').disabled = false;
  showIntro(); sync();
}
const dayRec = () => (S.days[today()] ||= { n: 0, clean: 0, rt: 0, rtn: 0, fresh: 0 });
const newLeft = () => Math.max(0, set().newPerDay + sessionExtra - ((S.days[today()] || {}).fresh || 0));
function freshCards() {
  const st = set(), counters = {};
  return LIB.filter(c => enabled(c) && !S.cards[c.id] && c.level >= st.minLevel)
    .map(c => { const k = c.key + c.level; counters[k] = (counters[k] || 0) + 1; return { c, r: counters[k] }; })
    .sort((a, b) => a.c.level - b.c.level || a.r - b.r || C.KEY_ORDER.indexOf(a.c.key) - C.KEY_ORDER.indexOf(b.c.key))
    .map(x => x.c);
}
function dueCards(now = Date.now()) { return LIB.filter(c => enabled(c) && S.cards[c.id] && S.cards[c.id].due <= now).sort((a, b) => S.cards[a.id].due - S.cards[b.id].due); }
function buildQueue() {
  const due = dueCards(), fresh = freshCards().slice(0, newLeft());
  queue = [];
  while (due.length || fresh.length) { if (due.length) queue.push(due.shift()); if (due.length) queue.push(due.shift()); if (fresh.length) queue.push(fresh.shift()); }
  if (!queue.length && aheadMode) queue = LIB.filter(c => enabled(c) && S.cards[c.id]).sort((a, b) => S.cards[a.id].due - S.cards[b.id].due).slice(0, 10);
}

// ---------- notation ----------
const COL = { todo: '#1d1719', cur: '#0a6cff', ok: '#1d7f4a', fixed: '#c27a00', miss: '#d1322a' };
function vfKey(n) { const p = C.parseNote(n); return 'cdefgab'[p.letter] + (p.acc > 0 ? '#' : p.acc < 0 ? 'b' : '') + '/' + p.oct; }
function draw() {
  const el = $('#staff');
  if (!window.Vex) { el.textContent = 'The notation engine didn’t load. Check your connection and reopen the page.'; return; }
  if (!current || !attempt) return;
  el.innerHTML = '';
  const VF = Vex.Flow, n = current.notes.length;
  const W = Math.max(300, 150 + n * 62), H = 170;
  const r = new VF.Renderer(el, VF.Renderer.Backends.SVG);
  r.resize(W, H);
  const ctx = r.getContext();
  const stave = new VF.Stave(8, 28, W - 16);
  stave.addClef(current.clef).addKeySignature(C.KEYS[current.key].vf).setContext(ctx).draw();
  const ticks = [];
  const notes = current.notes.map((nm, i) => {
    const sn = new VF.StaveNote({ keys: [vfKey(nm)], duration: 'q', clef: current.clef, auto_stem: true });
    const st = attempt ? attempt.status[i] : 'todo';
    const col = st === 'todo' ? (attempt && i === attempt.i ? COL.cur : COL.todo) : (st === 'miss' && attempt.i === i ? COL.miss : COL[st] || COL.todo);
    sn.setStyle({ fillStyle: col, strokeStyle: col });
    if (showNames) sn.addModifier(new VF.Annotation(nm.replace(/\d/, '')).setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM).setFont('Arial', 11), 0);
    ticks.push(sn);
    if (current.bars.includes(i)) ticks.push(new VF.BarNote());
    return sn;
  });
  const voice = new VF.Voice({ num_beats: n, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT);
  voice.addTickables(ticks);
  VF.Accidental.applyAccidentals([voice], C.KEYS[current.key].vf);
  new VF.Formatter().joinVoices([voice]).format([voice], W - stave.getNoteStartX() - 30);
  voice.draw(ctx, stave);
  const svg = el.querySelector('svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.removeAttribute('width'); svg.removeAttribute('height'); svg.removeAttribute('style');
  svg.style.maxWidth = Math.min(W * 2.6, 1200) + 'px';
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', current.notes.length + ' note phrase in ' + current.clef + ' clef');
}

function describeCard(c) {
  $('#mKey').textContent = C.KEYS[c.key].label + ' · level ' + c.level + ' · ' + c.clef + ' clef · ' + c.notes.length + (c.notes.length === 1 ? ' note' : ' notes');
  const st = S.cards[c.id];
  $('#mSrc').textContent = c.src + (st ? '' : ' · new');
}

function nextCard() {
  if (!queue.length) buildQueue();
  current = queue.shift() || null;
  attempt = null;
  fb('', '');
  if (!current) { showDone(); refresh(); return; }
  $('#manual').hidden = !!mic || !running;
  describeCard(current);
  cardShownAt = performance.now();
  holdUntil = cardShownAt + 250;
  attempt = C.makeAttempt(current, cardShownAt);
  draw(); refresh();
}
function showDone() {
  $('#mKey').textContent = 'All caught up in ' + sigLabel(sessionSig);
  $('#mSrc').textContent = '';
  const fresh = freshCards().length;
  const el = $('#staff'); el.innerHTML = '';
  const box = document.createElement('div'); box.style.textAlign = 'center';
  const p = document.createElement('p'); p.style.fontSize = '20px';
  const next = LIB.filter(c => enabled(c) && S.cards[c.id]).map(c => S.cards[c.id].due).sort((a, b) => a - b)[0];
  p.textContent = 'Nothing more is due in this key signature.' + (next ? ' Its next review is ' + when(next) + '.' : '');
  box.append(p);
  const btns = document.createElement('div'); btns.className = 'btns'; btns.style.justifyContent = 'center';
  if (fresh) { const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = 'Learn 10 more in this key'; b.onclick = () => { sessionExtra += 10; aheadMode = false; nextCard(); }; btns.append(b); }
  if (LIB.some(c => enabled(c) && S.cards[c.id])) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Practise ahead (10 soonest due)'; b.onclick = () => { aheadMode = true; nextCard(); }; btns.append(b); }
  { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Change key'; b.onclick = stopSession; btns.append(b); }
  box.append(btns); el.append(box);
}
function when(t) {
  const m = (t - Date.now()) / 60000;
  if (m < 1) return 'now';
  if (m < 60) return 'in ' + Math.round(m) + ' min';
  if (m < 60 * 24) return 'in ' + Math.round(m / 60) + ' h';
  const d = Math.round(m / 1440); return 'in ' + d + (d === 1 ? ' day' : ' days');
}
function fb(text, cls) { const e = $('#fb'); e.textContent = text; e.className = 'feedback ' + cls; }

function finish(g, res) {
  const c = current, now = Date.now();
  const prev = S.cards[c.id];
  const st = C.schedule(prev, g, now);
  S.cards[c.id] = { s: +st.s.toFixed(4), d: +st.d.toFixed(3), last: st.last, due: Math.round(st.due), reps: st.reps, lapses: st.lapses, g };
  const dr = dayRec(); dr.n++; if (g >= 3) dr.clean++; if (!prev) dr.fresh++;
  if (res && !res.skipped && res.rt > 0) { dr.rt += res.rt; dr.rtn++; }
  save();
  if (g === 1) queue.splice(Math.min(3, queue.length), 0, c); // see it again shortly
  const txt = (res && !res.skipped ? (res.errors ? res.errors + (res.errors === 1 ? ' wrong note' : ' wrong notes') : 'Clean') + ' · started in ' + res.rt.toFixed(1) + ' s · ' : '') + GRADE[g] + ' · next ' + (g === 1 ? 'again shortly' : when(S.cards[c.id].due));
  fb(txt, g >= 3 ? 'good' : 'bad');
  attempt.i = attempt.target.length;
  draw(); refresh();
  clearTimeout(finish.t);
  finish.t = setTimeout(nextCard, g === 1 ? 2200 : 1400);
}

// ---------- microphone ----------
let ac = null, micAc = null, rebuilt = false, mic = null, analyser = null, buf = null, raf = 0, holdUntil = 0, silentSince = 0, wake = null;
// iOS only lets audio start from a tap, and only synchronously within it, so call this first thing in tap handlers.
function ensureAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
  if (!ac || ac.state === 'closed') ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    else if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch (e) {}
}
function pauseListening(msg) {
  if (!running && !calib) return;
  cancelAnimationFrame(raf);
  $('#resumeMsg').textContent = msg; $('#resumeBox').hidden = false;
  $('#tInfo').textContent = 'Listening paused.';
}
async function resumeListening() {
  ensureAudio();
  $('#resumeBox').hidden = true;
  if (mic && micAc && micAc.state !== 'closed' && mic.getTracks().every(t => t.readyState === 'live')) { await micAc.resume().catch(() => {}); silentSince = performance.now(); tracker.reset(); cancelAnimationFrame(raf); loop(); $('#tInfo').textContent = 'Listening, tuned to A4 = ' + set().a4 + ' Hz. Play the notes in order.'; }
  else { releaseMic(); rebuilt = false; await startMic(); }
  if (attempt && attempt.i < attempt.target.length) { attempt.start = performance.now(); holdUntil = attempt.start + 300; }
  keepAwake(true);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !running || !mic) return;
  const dead = mic.getTracks().some(t => t.readyState !== 'live') || (micAc && micAc.state !== 'running');
  if (dead) pauseListening('The iPad stopped the microphone while the trainer was in the background.');
  else keepAwake(true);
});
const tracker = C.makeTracker({});
function syncTracker() { const s = set(); tracker.opt.gate = s.gate / 1000; tracker.opt.a4 = s.a4; tracker.opt.stableMs = s.stableMs; }
async function startMic() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('unsupported');
    if (!window.isSecureContext && location.protocol !== 'file:') throw Object.assign(new Error('insecure'), { name: 'InsecureContext' });
    ensureAudio(); // unlocks playback (Hear it) while we still have the tap
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (!running && !calib && !calibPending) { stream.getTracks().forEach(t => t.stop()); return; }
    releaseMic();
    // Listen through a context made after capture starts, at the mic's own sample rate: Safari can deliver
    // silence to a context created earlier or running at a different rate. Capture also lifts autoplay limits.
    const rate = (stream.getAudioTracks()[0].getSettings() || {}).sampleRate;
    const AC = window.AudioContext || window.webkitAudioContext;
    try { micAc = rate ? new AC({ sampleRate: rate }) : new AC(); } catch (e) { micAc = new AC(); }
    await Promise.race([micAc.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
    for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => { if (mic === stream) pauseListening('The microphone was interrupted (perhaps by another app or a call).'); });
    const myAc = micAc;
    myAc.onstatechange = () => { if (micAc === myAc && mic && running && myAc.state === 'interrupted' && document.visibilityState === 'visible') pauseListening('Audio was interrupted.'); };
    const src = micAc.createMediaStreamSource(stream);
    const hp = micAc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140;
    const lp = micAc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
    analyser = micAc.createAnalyser(); analyser.fftSize = 2048;
    const mute = micAc.createGain(); mute.gain.value = 0; // keeps the graph pulled in browsers that skip unconnected nodes
    src.connect(hp); hp.connect(lp); lp.connect(analyser); analyser.connect(mute); mute.connect(micAc.destination);
    buf = new Float32Array(analyser.fftSize);
    mic = stream; syncTracker(); tracker.reset(); silentSince = performance.now();
    $('#resumeBox').hidden = true;
    if (micAc.state !== 'running') { pauseListening('Tap to let the trainer start listening.'); return; }
    $('#bMic').classList.add('live');
    $('#micNote').hidden = true; $('#manual').hidden = true;
    $('#tInfo').textContent = 'Listening, tuned to A4 = ' + set().a4 + ' Hz. Play the notes in order.';
    loop();
  } catch (e) { micFailed(e); }
}
function releaseMic() {
  cancelAnimationFrame(raf);
  if (mic) mic.getTracks().forEach(t => t.stop());
  mic = null;
  if (micAc) { const m = micAc; micAc = null; m.close().catch(() => {}); }
}
function stopMic() {
  $('#resumeBox').hidden = true; rebuilt = false;
  releaseMic();
  $('#bMic').classList.remove('live');
  $('#tInfo').textContent = 'Microphone off.'; $('#tNote').textContent = '–'; $('#tLevel').style.width = '0';
  $('#manual').hidden = true;
}
function micFailed(e) {
  const box = $('#micNote'); box.hidden = false;
  const ios = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  box.textContent = window.claude
    ? 'Claude doesn’t let pages use the microphone, so listening only works in the downloaded file or web version of this trainer. Meanwhile you can play along here and mark yourself below.'
    : e && e.name === 'InsecureContext'
    ? 'The microphone only works when this page is opened from its https:// web address (or as a file on a Mac). Meanwhile you can mark yourself below.'
    : 'The browser didn’t allow the microphone (' + (e && e.name || 'error') + '). ' + (ios
      ? 'On iPad, tap the aA (or page settings) button in the address bar, choose Website Settings and set Microphone to Allow; for the Home Screen app, check Settings › Apps › Safari › Microphone. Then press Stop and Start again.'
      : 'Allow it for this page in your browser’s settings, then press Stop and Start again.') + ' Meanwhile you can mark yourself below.';
  $('#manual').hidden = !current || !running;
  console.warn('mic', e);
}
function loop() {
  raf = requestAnimationFrame(loop);
  analyser.getFloatTimeDomainData(buf);
  const t = performance.now();
  const fr = C.yin(buf, micAc.sampleRate);
  if (fr.rms > 1e-7) silentSince = t;
  else if (t - silentSince > 3000 && (running || calib)) {
    cancelAnimationFrame(raf);
    if (!rebuilt) { rebuilt = true; $('#tInfo').textContent = 'The microphone went quiet; reconnecting…'; releaseMic(); startMic(); return; }
    pauseListening('The microphone is sending silence. Check that the right microphone is chosen (on a Mac: System Settings › Sound › Input, and that its input level isn’t at zero), then tap Resume.');
    return;
  }
  $('#tLevel').style.width = Math.min(100, fr.rms * 400) + '%';
  const voiced = fr.f > 0 && fr.clarity > 0.8 && fr.rms > tracker.opt.gate;
  if (voiced) {
    const mf = C.freqToMidi(fr.f, set().a4), m = Math.round(mf), cents = Math.round((mf - m) * 100);
    $('#tNote').textContent = noteName(m);
    $('#tCents').textContent = (cents > 0 ? '+' : '') + cents + ' cents';
    $('#tCentsBar').style.left = (50 + cents) + '%';
  } else { $('#tNote').textContent = '–'; $('#tCents').textContent = ''; }
  if (calib) { calibFrame(fr, t); return; }
  const ev = tracker.feed(fr, t);
  if (!ev || t < holdUntil || !attempt || attempt.i >= attempt.target.length) return;
  const r = attempt.onNote(ev.midi, ev.t);
  if (r === 'miss') {
    fb('That was ' + withArticle(noteName(ev.midi)), 'bad');
    draw();
  } else if (r === 'ok') { fb('', ''); draw(); }
  else if (r === 'done') { const res = attempt.result(); finish(C.grade(res, set()), res); }
}


// ---------- tuning calibration ----------
let calib = null, calibPending = false;
async function startCalib() {
  ensureAudio();
  if (!mic) { calibPending = true; await startMic(); calibPending = false; if (!mic) return; }
  calib = { cents: [], until: performance.now() + 5000 };
  $('#bCal').disabled = true;
  $('#tInfo').textContent = 'Calibrating: play and hold a few different notes, any notes, for 5 seconds…';
}
function calibFrame(fr, t) {
  if (fr.f > 0 && fr.clarity > 0.85 && fr.rms > tracker.opt.gate) {
    const mf = C.freqToMidi(fr.f, 440); calib.cents.push((mf - Math.round(mf)) * 100);
  }
  $('#tInfo').textContent = 'Calibrating: play and hold a few different notes… ' + Math.max(0, Math.ceil((calib.until - t) / 1000)) + ' s';
  if (t < calib.until) return;
  const cs = calib.cents.sort((a, b) => a - b); calib = null; $('#bCal').disabled = false;
  if (cs.length < 30) { $('#tInfo').textContent = 'Didn’t hear enough steady notes to calibrate. Try again, holding each note for a second or so.'; return; }
  const med = cs[Math.floor(cs.length / 2)];
  const spread = cs[Math.floor(cs.length * 0.9)] - cs[Math.floor(cs.length * 0.1)];
  const a4 = Math.round(440 * Math.pow(2, med / 1200) * 10) / 10;
  S.settings = { ...set(), a4 }; save(); applySettings(); tracker.reset();
  $('#tInfo').textContent = 'Tuned to your concertina: A4 = ' + a4 + ' Hz (' + (med > 0 ? '+' : '') + Math.round(med) + ' cents from 440).' + (spread > 40 ? ' Some notes differ from each other by up to ' + Math.round(spread) + ' cents, which is fine; the trainer allows for that.' : '');
  if (attempt && attempt.i < attempt.target.length) { attempt.start = performance.now(); holdUntil = attempt.start + 300; }
}
$('#bCal').addEventListener('click', startCalib);

// ---------- reference playback ----------
function hear() {
  if (!current) return;
  ensureAudio();
  let t = ac.currentTime + 0.05;
  const a4 = set().a4;
  for (const n of current.notes) {
    const f = a4 * Math.pow(2, (C.parseNote(n).midi - 69) / 12);
    const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = f * 4;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.03); g.gain.setValueAtTime(0.18, t + 0.36); g.gain.linearRampToValueAtTime(0, t + 0.42);
    o.connect(lp); lp.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.45);
    t += 0.45;
  }
  holdUntil = performance.now() + (t - ac.currentTime) * 1000 + 300; // don't grade our own playback
}

// ---------- header, progress ----------
function refresh() {
  $('#cDue').textContent = dueCards().length;
  $('#cNew').textContent = Math.min(newLeft(), freshCards().length);
  $('#cToday').textContent = (S.days[today()] || {}).n || 0;
}
function rows(el, items) {
  el.innerHTML = items.map(x => '<div class="row"><span>' + x.label + '</span><div class="bar"><i class="seen" style="width:' + x.seen + '%"></i><i style="width:' + x.secure + '%"></i></div><span class="small">' + x.note + '</span></div>').join('');
}
function renderProgress() {
  const now = Date.now(), seen = LIB.filter(c => S.cards[c.id]);
  const isSecure = c => S.cards[c.id] && S.cards[c.id].reps >= 2 && S.cards[c.id].s >= 7;
  const secure = seen.filter(isSecure);
  const days = Object.entries(S.days).filter(([d]) => d >= isoDaysAgo(13));
  const tot = days.reduce((a, [, r]) => ({ n: a.n + r.n, clean: a.clean + r.clean, rt: a.rt + r.rt, rtn: a.rtn + r.rtn }), { n: 0, clean: 0, rt: 0, rtn: 0 });
  const stats = [
    [seen.length + ' / ' + LIB.length, 'phrases started'],
    [secure.length, 'secure phrases'],
    [tot.n ? Math.round(100 * tot.clean / tot.n) + '%' : '–', 'clean first time, 14 days'],
    [tot.rtn ? (tot.rt / tot.rtn).toFixed(1) + ' s' : '–', 'average time to first note'],
  ];
  $('#stats').innerHTML = stats.map(([b, s]) => '<div class="panel stat"><b>' + b + '</b><span>' + s + '</span></div>').join('');
  const ds = [], labs = [];
  for (let i = 13; i >= 0; i--) { const k = isoDaysAgo(i); ds.push(S.days[k] || { n: 0, clean: 0 }); labs.push(k.slice(8)); }
  const max = Math.max(5, ...ds.map(d => d.n));
  $('#days').innerHTML = ds.map(d => '<div title="' + d.n + ' played, ' + d.clean + ' clean" style="height:' + (100 * d.n / max) + '%"><i style="height:' + (d.n ? 100 * d.clean / d.n : 0) + '%"></i></div>').join('');
  $('#dlab').innerHTML = labs.map(l => '<span>' + l + '</span>').join('');
  const grp = (f, lab) => { const all = LIB.filter(f), s = all.filter(c => S.cards[c.id]), sec = s.filter(isSecure); return { label: lab, seen: 100 * s.length / all.length, secure: 100 * sec.length / all.length, note: s.length + '/' + all.length }; };
  rows($('#keyRows'), C.KEY_ORDER.map(k => grp(c => c.key === k, C.KEYS[k].label)));
  rows($('#lvlRows'), [1, 2, 3, 4, 5, 6, 7].map(l => grp(c => c.level === l, 'Level ' + l)));
  const hard = seen.filter(c => S.cards[c.id].lapses > 0 || S.cards[c.id].d > 7).sort((a, b) => S.cards[b.id].lapses - S.cards[a.id].lapses || S.cards[b.id].d - S.cards[a.id].d).slice(0, 8);
  $('#hard').innerHTML = hard.length ? hard.map(c => '<div class="row"><span>' + C.KEYS[c.key].label + '</span><span>' + c.notes.join(' ') + '</span><span class="small">' + S.cards[c.id].lapses + ' lapses</span></div>').join('') : '<p class="small">None yet.</p>';
}
function isoDaysAgo(i) { const d = new Date(); d.setDate(d.getDate() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

// ---------- settings ----------
function applySettings() {
  const s = set();
  $('#sCount').value = s.countdown; $('#sNew').value = s.newPerDay; $('#sLevel').value = s.minLevel; $('#sA4').value = s.a4; $('#sGate').value = s.gate;
  $('#sStable').value = s.stableMs; $('#sFast').value = s.fast; $('#sSlow').value = s.slow;
  $('#sKeys').innerHTML = C.KEY_ORDER.map(k => '<label><input type="checkbox" value="' + k + '"' + (s.keys.includes(k) ? ' checked' : '') + '>' + C.KEYS[k].label + '</label>').join('');
  syncTracker();
}
$('#setForm').addEventListener('submit', e => {
  e.preventDefault();
  const num = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  const keys = [...document.querySelectorAll('#sKeys input:checked')].map(i => i.value);
  S.settings = { sv: 4, countdown: Math.max(0, num('#sCount', 20)), newPerDay: num('#sNew', DEF.newPerDay), minLevel: num('#sLevel', 1), a4: num('#sA4', 440), gate: num('#sGate', GATE), stableMs: num('#sStable', 70), fast: num('#sFast', 1.5), slow: num('#sSlow', 4), keys: keys.length ? keys : DEF.keys.slice() };
  save(); applySettings(); queue = []; refresh(); if (!running) showIntro();
  $('#sSaved').textContent = 'Saved.';
  setTimeout(() => $('#sSaved').textContent = '', 2000);
});
$('#sGate').addEventListener('input', () => { tracker.opt.gate = $('#sGate').value / 1000; });
$('#sGate').addEventListener('change', () => { S.settings = { ...set(), gate: +$('#sGate').value }; save(); }); // kept without pressing Save settings
const fileName = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return 'concertina-progress-' + DEVICE + '-' + today() + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json'; };
const progressBlob = () => new Blob([JSON.stringify(S)], { type: 'application/json' });
$('#bSave').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(progressBlob()); a.download = fileName();
  const name = a.download;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  $('#dataMsg').textContent = 'Saved ' + name + ' to your Downloads' + (/Mac|iP/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 ? ' (in the Files app)' : '') + '.';
});
try {
  const probe = new File(['{}'], 'x.json', { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [probe] })) $('#bShare').hidden = false;
} catch (e) {}
$('#bShare').addEventListener('click', async () => {
  try { await navigator.share({ files: [new File([progressBlob()], fileName(), { type: 'application/json' })], title: 'Concertina progress' }); $('#dataMsg').textContent = 'Shared. Open the file on your other device with Open progress file.'; }
  catch (e) { if (e.name !== 'AbortError') $('#dataMsg').textContent = 'Couldn’t share (' + e.name + '). Try Save progress file instead.'; }
});
function mergeText(txt) {
  let r = null; try { r = merge(JSON.parse(txt)); } catch (e) {}
  if (!r) { $('#dataMsg').textContent = 'That doesn’t look like a concertina progress file.'; return; }
  save(); applySettings(); queue = []; if (running) stopSession(); else showIntro();
  $('#dataMsg').textContent = 'Merged: ' + r.added + (r.added === 1 ? ' phrase' : ' phrases') + ' new to this device, ' + r.newer + ' updated with more recent practice.';
}
$('#bOpen').addEventListener('click', () => $('#fOpen').click());
$('#fOpen').addEventListener('change', async () => { const f = $('#fOpen').files[0]; if (f) mergeText(await f.text()); $('#fOpen').value = ''; });
$('#bCopy').addEventListener('click', async () => {
  const txt = JSON.stringify(S);
  $('#tData').value = txt;
  try { await navigator.clipboard.writeText(txt); $('#dataMsg').textContent = 'Copied. Keep it somewhere safe.'; } catch (e) { $('#dataMsg').textContent = 'Select the text above and copy it.'; }
});
$('#bLoad').addEventListener('click', () => mergeText($('#tData').value));
let resetArmed = false;
$('#bReset').addEventListener('click', () => {
  if (!resetArmed) { resetArmed = true; $('#bReset').textContent = 'Press again to erase all progress'; setTimeout(() => { resetArmed = false; $('#bReset').textContent = 'Reset all progress'; }, 4000); return; }
  resetArmed = false; $('#bReset').textContent = 'Reset all progress';
  S.cards = {}; S.days = {}; S.reset = Date.now(); save(); sync(); if (running) stopSession(); else showIntro(); $('#dataMsg').textContent = 'Progress erased.';
});

// ---------- automatic sync through a private GitHub repository ----------
// The access token lives under its own key so that it never ends up in a progress file.
const SYNC_LS = 'concertina-trainer.sync', SYNC_REPO = 'concertina-progress', SYNC_FILE = 'progress.json';
let syncCfg = null, syncing = false, syncAgain = false, syncTimer = 0;
try { syncCfg = JSON.parse(localStorage.getItem(SYNC_LS)); } catch (e) {}
const syncSay = (t, bad) => { $('#syncMsg').textContent = t; $('#syncChip').hidden = !syncCfg; $('#syncChip').textContent = bad ? 'Sync problem: see Settings' : 'Sync on'; };
const syncUI = () => { $('#syncOff').hidden = !!syncCfg; $('#syncOn').hidden = !syncCfg; $('#syncChip').hidden = !syncCfg; };
async function gh(token, path, opt = {}) {
  let res;
  try { res = await fetch('https://api.github.com' + path, { cache: 'no-store', ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token } }); }
  catch (e) { throw Object.assign(new Error('Offline, or GitHub can’t be reached. Progress is safe on this device and will sync later.'), { offline: true }); }
  if (res.ok) return res.json();
  if (res.status === 401) throw Object.assign(new Error('GitHub didn’t accept the access token. It may have expired or been mistyped. If sync was already on, press Stop syncing and paste a new token.'), { status: 401 });
  throw Object.assign(new Error('GitHub refused the request (error ' + res.status + '). Check that the token has Contents set to Read and write.'), { status: res.status });
}
const toB64 = str => { let b = ''; for (const c of new TextEncoder().encode(str)) b += String.fromCharCode(c); return btoa(b); };
const fromB64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// "Reset all progress" has to reach the other device too: drop whatever the not-yet-reset side practised before it.
function dropBefore(x, reset) {
  for (const [id, c] of Object.entries(x.cards)) if ((c.last || 0) < reset) delete x.cards[id];
  for (const d of Object.keys(x.days || {})) if (d <= dayOf(reset)) delete x.days[d];
}
// Order-independent text of what sync cares about. Settings are left out because each device keeps its own.
const stable = v => v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + stable(v[k])).join() + '}' : String(v);
const fingerprint = x => stable({ c: x.cards, d: x.days || {}, g: x.sigLast || {}, r: x.reset || 0 });
async function syncOnce() {
  const path = '/repos/' + syncCfg.repo + '/contents/' + SYNC_FILE;
  let file = null;
  try { file = await gh(syncCfg.token, path); } catch (e) { if (e.status !== 404) throw e; }
  let remote = null;
  if (file) {
    try { remote = JSON.parse(fromB64(file.content)); } catch (e) {}
    if (!remote || typeof remote !== 'object' || !remote.cards) throw new Error('The shared progress file can’t be read, so it has been left alone.');
  }
  const remoteWas = remote && fingerprint(remote), mineWas = fingerprint(S);
  if (remote) {
    const a = S.reset || 0, b = remote.reset || 0;
    if (a > b) dropBefore(remote, a); else if (b > a) { dropBefore(S, b); S.reset = b; }
    merge(remote);
  }
  if (fingerprint(S) !== mineWas) {
    S.updated = Date.now();
    try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {}
    applySettings(); refresh();
    if (!running) showIntro();
    if (!$('#v-progress').hidden) renderProgress();
  }
  if (fingerprint(S) !== remoteWas) await gh(syncCfg.token, path, { method: 'PUT', body: JSON.stringify({ message: 'Practice on ' + DEVICE, content: toB64(JSON.stringify(S)), ...(file ? { sha: file.sha } : {}) }) });
}
async function sync() {
  if (!syncCfg) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; clearTimeout(syncTimer); syncTimer = 0;
  try {
    for (let i = 0; ; i++) {
      // 409/422: the other device saved in between, so read its version and merge again
      try { await syncOnce(); break; } catch (e) { if (![409, 422].includes(e.status) || i >= 2) throw e; }
      if (!syncCfg) break;
    }
    if (syncCfg) syncSay('Syncing with ' + syncCfg.repo + '. Last synced at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '.');
  } catch (e) { if (syncCfg) syncSay(e.message, !e.offline); }
  syncing = false;
  if (syncAgain) { syncAgain = false; sync(); }
}
// During a session, sync at most once a minute.
function syncSoon() { if (syncCfg && !syncTimer) syncTimer = setTimeout(sync, 60000); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' || syncTimer) sync(); });
window.addEventListener('online', () => sync());
$('#bSyncOn').addEventListener('click', async () => {
  const token = $('#syncToken').value.trim(), say = t => { $('#syncSetupMsg').textContent = t; };
  if (!token) { say('Paste the access token first.'); return; }
  $('#bSyncOn').disabled = true; say('Connecting…');
  try {
    const { login } = await gh(token, '/user');
    let repo;
    try { repo = await gh(token, '/repos/' + login + '/' + SYNC_REPO); }
    catch (e) { if (e.status === 404) throw new Error('The token works, but it can’t see a repository called ' + SYNC_REPO + '. Check that the repository exists and that the token was given access to it.'); throw e; }
    if (!repo.private) throw new Error(repo.full_name + ' is public. Make it private first, so your practice record isn’t visible to everyone.');
    syncCfg = { token, repo: repo.full_name };
    try { localStorage.setItem(SYNC_LS, JSON.stringify(syncCfg)); } catch (e) {}
    $('#syncToken').value = ''; say(''); syncUI(); syncSay('Syncing…'); sync();
  } catch (e) { say(e.message); }
  $('#bSyncOn').disabled = false;
});
$('#bSyncNow').addEventListener('click', () => { syncSay('Syncing…'); sync(); });
$('#bSyncStop').addEventListener('click', () => { syncCfg = null; clearTimeout(syncTimer); syncTimer = 0; try { localStorage.removeItem(SYNC_LS); } catch (e) {} syncUI(); $('#syncSetupMsg').textContent = 'Syncing stopped on this device. Its progress is still here.'; });

// ---------- tabs & controls ----------
function show(v) {
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-selected', b.dataset.v === v);
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + v;
  if (v === 'progress') renderProgress();
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { show(b.dataset.v); history.replaceState(null, '', b.dataset.v === 'practise' ? location.pathname : '#' + b.dataset.v); });
const route = () => { const h = location.hash.slice(1); show(['progress', 'settings'].includes(h) ? h : 'practise'); };
window.addEventListener('hashchange', route);
const skip = () => { if (attempt && attempt.i < attempt.target.length) finish(1, attempt.result(true)); };
$('#bMic').addEventListener('click', startSession);
$('#bResume').addEventListener('click', resumeListening);
$('#sigSel').addEventListener('change', () => { if (!running) showIntro(); });
$('#bSkip').addEventListener('click', skip);
$('#bHear').addEventListener('click', hear);
$('#bNames').addEventListener('click', () => { showNames = !showNames; $('#bNames').textContent = showNames ? 'Hide names' : 'Names'; draw(); });
for (const b of document.querySelectorAll('#manual button')) b.addEventListener('click', () => { if (attempt && attempt.i < attempt.target.length) finish(+b.dataset.g, null); });
document.addEventListener('keydown', e => {
  if (e.target.closest('input,select,textarea') || e.metaKey || e.ctrlKey) return;
  if ($('#v-practise').hidden) return;
  if (e.key === ' ') { e.preventDefault(); startSession(); }
  else if (e.key === 's') skip(); else if (e.key === 'h') hear(); else if (e.key === 'n') $('#bNames').click();
});
let rz; new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(draw, 80); }).observe($('#staff'));

// ---------- desktop app icon ----------
(async () => {
  try {
    const d = window.claude && await claude.use('desktop');
    if (!d || !d.app) return;
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    g.fillStyle = '#6e1630'; g.beginPath();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(128 + 120 * Math.cos(a), 128 + 120 * Math.sin(a)); }
    g.fill(); g.fillStyle = '#fff4f6';
    for (const [x, y] of [[88, 80], [128, 80], [168, 80], [68, 128], [108, 128], [148, 128], [188, 128], [88, 176], [128, 176], [168, 176]]) { g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); }
    d.app.dock.setIcon(cv.toDataURL('image/png')).catch(() => {});
  } catch (e) {}
})();

applySettings();
route();
showIntro();
if (window.claude) $('#syncBox').hidden = true; else { syncUI(); sync(); }
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
}
