(() => {
'use strict';

/* ───────────── config ───────────── */
const PALS = [
  { name: 'neon night',  dark: true,  bg: '#05040c', hues: [300, 190, 60, 260], s: 100, l: 62 },
  { name: 'sunburn',     dark: true,  bg: '#0c0504', hues: [8, 30, 48, 340],    s: 100, l: 58 },
  { name: 'ultraviolet', dark: true,  bg: '#06030f', hues: [250, 280, 310, 215], s: 95, l: 66 },
  { name: 'chalk',       dark: true,  bg: '#0a0a0a', hues: [0],                 s: 0,   l: 88 },
  { name: 'riso paper',  dark: false, bg: '#efe8da', hues: [350, 215, 45, 160], s: 85, l: 42 },
];
const MODES = ['kaleido', 'canon', 'spiral', 'tunnel'];
const FONTS = [
  { css: '400 {s}px "Monoton", cursive',            },
  { css: '400 {s}px "Bungee Inline", sans-serif',   },
  { css: '400 {s}px "Major Mono Display", monospace' },
  { css: '800 {s}px "Syne", sans-serif',            },
  { css: 'italic 900 {s}px "Fraunces", serif',      },
];
const LENGTHS = [2, 3, 4, 6, 8, 12, 16];
const IDLE_WORDS = ['again', 'echo', 'hello', 'loop', 'return', 'ghost', 'wave', 'still', 'now', 'twice'];
const TAU = Math.PI * 2;
const B = 5;                       // trail brightness buckets

/* ───────────── dom ───────────── */
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const intro = document.getElementById('intro');
const sayEl = document.getElementById('say');
const hintEl = document.getElementById('hint');
const statEl = document.getElementById('stat');

/* ───────────── state ───────────── */
const lp = new Loop(8);
let T = 0, paused = false, reverse = false;
let echoes = 6, mode = 0, palI = 0, tailFrac = 0.5, lenI = 4;
let down = false, lastT = 0, lastP = [0, 0], ptr = [0, 0], ptrOn = false, colorIdx = 0;
let lastInput = performance.now(), auto = null, demoLeft = 1;
let typeFont = 0, lastTypeAt = -9, lastTypeX = 0, lastTypeY = 0;
let W, H, u, cx, cy, dpr = Math.min(devicePixelRatio || 1, 2);
let pal = PALS[0];

function resize() {
  W = innerWidth; H = innerHeight;
  cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  u = Math.min(W, H) / 2 * 0.92; cx = W / 2; cy = H / 2;
  paintBg(1);
}
addEventListener('resize', resize);

function paintBg(a) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = a; ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
}
function setPal(i) {
  palI = (i + PALS.length) % PALS.length; pal = PALS[palI];
  document.body.classList.toggle('paper', !pal.dark);
  paintBg(1);
}

FONTS.forEach(f => document.fonts.load(f.css.replace('{s}', '40'), 'abcdefghijklmnopqrstuvwxyz').catch(() => {}));

/* ───────────── caption ───────────── */
let sayT;
function say(big, small) {
  sayEl.innerHTML = '';
  const s = document.createElement('span'); s.textContent = big;
  const m = document.createElement('small'); m.textContent = small || '';
  sayEl.append(s, m); sayEl.classList.add('show');
  clearTimeout(sayT); sayT = setTimeout(() => sayEl.classList.remove('show'), 2200);
}

/* ───────────── echo geometry ───────────── */
function echoXform(i, n) {
  switch (MODES[mode]) {
    case 'kaleido': return { rot: TAU * i / n, m: i % 2 === 1, s: 1, dt: 0 };
    case 'canon':   return { rot: TAU * i / n, m: false, s: 1, dt: i * lp.L / n };
    case 'spiral':  return { rot: i * 0.42, m: false, s: Math.max(0.25, 1 - 0.07 * i), dt: i * 0.35 };
    default:        return { rot: i * 0.12, m: false, s: Math.pow(0.82, i), dt: i * 0.3 }; // tunnel
  }
}
const col = (h, a) => `hsla(${h},${pal.s}%,${pal.l}%,${a})`;

/* ───────────── drawing ───────────── */
function drawEcho(i, n, dir) {
  const e = echoXform(i, n), Te = T - e.dt, tail = Math.max(0.2, lp.L * tailFrac);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(e.rot); ctx.scale(e.m ? -e.s : e.s, e.s);

  // strokes (drawn in normalised units)
  ctx.save(); ctx.scale(u, u);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const px = 1 / (u * e.s);                      // one css pixel in this space
  const drift = T * 6;
  for (const s of lp.strokes) {
    const paths = [];
    for (let k = 0; k < B; k++) paths.push(new Path2D());
    const head = lp.forEachSegment(s, Te, tail, (ax, ay, bx, by, a) => {
      const k = Math.min(B - 1, (a / tail * B) | 0);
      paths[k].moveTo(ax, ay); paths[k].lineTo(bx, by);
    }, dir);
    if (!head) continue;
    const h = pal.hues[s.style.c % pal.hues.length] + (s.id * 7) % 24 + drift;
    for (let k = 0; k < B; k++) {
      ctx.strokeStyle = col(h, Math.pow(1 - k / B, 1.4));
      ctx.lineWidth = px * (3.4 - 2.2 * k / B);
      ctx.stroke(paths[k]);
    }
    ctx.fillStyle = pal.dark ? 'rgba(255,255,255,.92)' : 'rgba(20,18,14,.85)';
    ctx.beginPath(); ctx.arc(head[0], head[1], 3.2 * px, 0, TAU); ctx.fill();
  }
  if (ptrOn && !down) {
    ctx.strokeStyle = pal.dark ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.4)'; ctx.lineWidth = px;
    ctx.beginPath(); ctx.arc(ptr[0], ptr[1], 7 * px, 0, TAU); ctx.stroke();
  }
  ctx.restore();

  // glyphs: flash each time the loop passes them
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const g of lp.glyphs) {
    const age = lp.glyphAge(g, Te, dir);
    const k = Math.exp(-age * 2.0);
    const size = g.style.size * u * (1 + 0.6 * Math.exp(-age * 5));
    ctx.font = FONTS[g.style.fi % FONTS.length].css.replace('{s}', size.toFixed(1));
    ctx.fillStyle = col(pal.hues[g.id % pal.hues.length] + drift, 0.1 + 0.9 * k);
    ctx.fillText(g.ch, g.x * u, g.y * u);
  }
  ctx.restore();
}

function drawRing(dir) {
  const rx = W / 2, ry = 44, r = 22, ink = pal.dark ? '255,255,255' : '20,18,14';
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${ink},.35)`;
  ctx.beginPath(); ctx.arc(rx, ry, r, 0, TAU); ctx.stroke();
  const ang = p => TAU * p / lp.L - Math.PI / 2;
  ctx.fillStyle = `rgba(${ink},.7)`;
  for (const s of lp.strokes) { const a = ang(s.start); ctx.fillRect(rx + Math.cos(a) * r - 1, ry + Math.sin(a) * r - 1, 2.5, 2.5); }
  for (const g of lp.glyphs) { const a = ang(g.phase); ctx.fillRect(rx + Math.cos(a) * (r - 4) - 0.5, ry + Math.sin(a) * (r - 4) - 0.5, 1.5, 1.5); }
  const a = ang(lp.phase(T) * 1);
  ctx.strokeStyle = `rgba(${ink},.95)`; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r); ctx.stroke();
  if (dir < 0) { ctx.fillStyle = `rgba(${ink},.9)`; ctx.font = '10px "Space Mono", monospace'; ctx.textAlign = 'center'; ctx.fillText('◀ rewind', rx, ry + r + 16); }
}

/* ───────────── auto pen (demo + idle life) ───────────── */
function autoPos(th) {
  const a = auto, r = a.r * (1 + 0.25 * Math.sin(3 * th + a.ph));
  return [r * Math.sin(a.fa * th + a.ph), r * Math.sin(a.fb * th)];
}
function startAuto() {
  const fa = 2 + (Math.random() * 3 | 0);
  auto = { t0: T, dur: lp.L * 0.92, fa, fb: fa + 1 + (Math.random() * 2 | 0), ph: Math.random() * TAU, r: 0.3 + Math.random() * 0.35 };
  const p = autoPos(0); lp.begin(T, p[0], p[1], { c: colorIdx++ });
}
function stopAuto() { if (auto) { lp.end(); auto = null; } }
function autoStep() {
  if (!auto) return;
  const f = (T - auto.t0) / auto.dur;
  if (f >= 1) { lp.end(); auto = null; if (demoLeft > 0) { demoLeft--; startAuto(); } return; }
  const p = autoPos(f * TAU);
  if (!lp.add(T, p[0], p[1])) { lp.end(); auto = null; }
}

/* ───────────── glyphs ───────────── */
function dropGlyph(ch, x, y, dtime = 0) {
  lp.addGlyph(T + dtime, ch, x, y, { fi: typeFont, size: 0.1 + Math.random() * 0.04 });
}
function dropWord(word, x, y) {
  typeFont = (typeFont + 1) % FONTS.length;
  [...word].forEach((ch, i) => dropGlyph(ch, x + (i - (word.length - 1) / 2) * 0.12, y, i * 0.18));
}

/* ───────────── input ───────────── */
const toN = e => [(e.clientX - cx) / u, (e.clientY - cy) / u];
const touch = () => { lastInput = performance.now(); intro.classList.add('gone'); };

cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); stopAuto(); touch();
  down = true; ptr = toN(e); ptrOn = true; lastP = ptr; lastT = T;
  lp.begin(T, ptr[0], ptr[1], { c: colorIdx++ });
});
cv.addEventListener('pointermove', e => {
  ptr = toN(e); ptrOn = true; touch();
  if (!down) return;
  if (Math.hypot(ptr[0] - lastP[0], ptr[1] - lastP[1]) < 0.002) return;
  if (T - lastT > 0.2) lp.add(T - 0.001, lastP[0], lastP[1]);   // keep a held pen from leaving a hole
  if (!lp.add(T, ptr[0], ptr[1])) { lp.end(); lp.begin(T, ptr[0], ptr[1], { c: colorIdx - 1 }); }
  lastP = ptr; lastT = T;
});
const up = () => { if (!down) return; down = false; lp.end(); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => { ptrOn = false; });
cv.addEventListener('wheel', e => {
  tailFrac = Math.min(1, Math.max(0.06, tailFrac * (e.deltaY > 0 ? 0.92 : 1.08)));
  say(`${Math.round(tailFrac * 100)}%`, 'trail length');
}, { passive: true });

function setLength(i) {
  lenI = Math.min(LENGTHS.length - 1, Math.max(0, i));
  stopAuto();
  const k = lp.setLength(LENGTHS[lenI]); T *= k;
  say(`${LENGTHS[lenI]}s`, 'loop length');
}

addEventListener('keydown', e => {
  touch();
  const k = e.key;
  if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (k >= '1' && k <= '4') { mode = +k - 1; say(MODES[mode], 'echo mode'); }
  else if (k === 'ArrowRight') { echoes = Math.min(12, echoes + 1); say(String(echoes), 'echoes'); }
  else if (k === 'ArrowLeft')  { echoes = Math.max(1, echoes - 1);  say(String(echoes), 'echoes'); }
  else if (k === 'ArrowUp')    { e.preventDefault(); setLength(lenI + 1); }
  else if (k === 'ArrowDown')  { e.preventDefault(); setLength(lenI - 1); }
  else if (k === 'Enter')      { reverse = !reverse; say(reverse ? 'rewind' : 'forward', 'time'); }
  else if (k === ' ')          { e.preventDefault(); paused = !paused; say(paused ? 'frozen' : 'flowing', 'time'); }
  else if (k === 'Tab')        { e.preventDefault(); setPal(palI + 1); say(pal.name, 'palette'); }
  else if (k === 'Backspace')  { e.preventDefault(); stopAuto(); lp.undo(); }
  else if (k === 'Escape')     { stopAuto(); lp.clear(); say('empty', 'the loop forgets'); }
  else if (k === '?')          { hintEl.classList.toggle('off'); }
  else if (k.length === 1) {
    const now = performance.now() / 1000;
    let x, y;
    if (now - lastTypeAt < 1.2) { x = lastTypeX + 0.12; y = lastTypeY; }
    else { x = ptr[0]; y = ptr[1]; typeFont = (typeFont + 1) % FONTS.length; }
    dropGlyph(k, x, y);
    lastTypeAt = now; lastTypeX = x; lastTypeY = y;
  }
});

function save() {
  cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `loophole-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  say('saved', 'a frame of the loop');
}

/* ───────────── loop ───────────── */
let prev = performance.now(), frameN = 0, started = false;
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  if (!paused) T += dt;

  if (!started && now > 600) { started = true; startAuto(); setTimeout(() => dropWord('loop', 0, 0.02), 4200); }
  autoStep();
  if (!down && !auto && now - lastInput > 16000) {
    lastInput = now; startAuto();
    if (Math.random() < 0.6) dropWord(IDLE_WORDS[Math.random() * IDLE_WORDS.length | 0], (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9);
    if (Math.random() < 0.3) setPal(palI + 1);
  }

  paintBg(pal.dark ? 0.3 : 0.22);
  ctx.globalCompositeOperation = pal.dark ? 'lighter' : 'multiply';
  const dir = reverse && !down && !auto ? -1 : 1;
  for (let i = 0; i < echoes; i++) drawEcho(i, echoes, dir);
  drawRing(dir);

  if (frameN++ % 6 === 0) statEl.textContent = `${pal.name} · ${MODES[mode]} · ${echoes} echoes · ${lp.L}s loop · t=${T.toFixed(1)}`;
  requestAnimationFrame(frame);
}

resize();
setPal(0);
setTimeout(() => intro.classList.add('gone'), 6500);
requestAnimationFrame(frame);
})();
