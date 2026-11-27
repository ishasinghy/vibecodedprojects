(() => {
'use strict';

/* ───────────── palettes: LUT ramps from empty → dense trail ───────────── */
const PALETTES = [
  { name: 'bioluminescence', bg: [6, 8, 7],     food: [255, 214, 120], poison: [255, 40, 90],
    stops: [[0, [6, 8, 7]], [.12, [8, 40, 60]], [.35, [20, 170, 190]], [.7, [150, 255, 210]], [1, [255, 255, 245]]] },
  { name: 'ember',           bg: [10, 5, 4],    food: [120, 220, 255], poison: [80, 120, 255],
    stops: [[0, [10, 5, 4]], [.15, [70, 12, 8]], [.4, [220, 60, 20]], [.75, [255, 190, 60]], [1, [255, 250, 220]]] },
  { name: 'orchid',          bg: [8, 5, 14],    food: [200, 255, 120], poison: [255, 255, 255],
    stops: [[0, [8, 5, 14]], [.15, [40, 14, 80]], [.4, [190, 50, 200]], [.75, [255, 140, 190]], [1, [255, 240, 250]]] },
  { name: 'acid',            bg: [4, 6, 4],     food: [255, 80, 200], poison: [255, 120, 30],
    stops: [[0, [4, 6, 4]], [.2, [20, 60, 10]], [.5, [120, 230, 20]], [.8, [230, 255, 90]], [1, [255, 255, 230]]] },
  { name: 'ink on paper',    bg: [239, 233, 220], food: [210, 90, 50], poison: [40, 90, 200], paper: true,
    stops: [[0, [239, 233, 220]], [.2, [190, 180, 160]], [.5, [90, 80, 70]], [1, [20, 18, 16]]] },
];

const FONTS = [
  { css: 'italic 400 {s}px "Instrument Serif"', fam: 'Instrument Serif' },
  { css: '900 {s}px "Unbounded"',               fam: 'Unbounded' },
  { css: '400 {s}px "Bagel Fat One"',           fam: 'Bagel Fat One' },
  { css: '400 {s}px "Rubik Mono One"',          fam: 'Rubik Mono One' },
  { css: 'italic 900 {s}px "Fraunces"',         fam: 'Fraunces' },
];

const IDLE_WORDS = ['listen', 'tender', 'roots', 'signal', 'again', 'bloom', 'wander', 'mycelium', 'soft', 'hunger', 'lace', 'ghost', 'moss', 'tide', 'hello'];
const PRESET_NAMES = Object.keys(PRESETS);

/* ───────────── dom ───────────── */
const view = document.getElementById('view');
const vctx = view.getContext('2d');
const off = document.createElement('canvas');
const octx = off.getContext('2d');
const txt = document.createElement('canvas');
const tctx = txt.getContext('2d', { willReadFrequently: true });
const intro = document.getElementById('intro');
const caption = document.getElementById('caption');
const statEl = document.getElementById('stat');
const form = document.getElementById('wordform');
const input = document.getElementById('word');
const toolBtns = [...document.querySelectorAll('#tools button')];

const CELL = 3;
let sim, W, H, img, px32;
let palI = 0, lut = new Uint32Array(256), presetI = 0;
let tool = 'feed', brush = 6, paused = false;
let down = false, last = null, lastInput = performance.now();
let fontI = 0, fed = 0, fedWord = '', fedAt = 0, digestedShown = true;
let fps = 60, frameEMA = 16;

/* ───────────── setup ───────────── */
function buildLUT() {
  const P = PALETTES[palI];
  const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0; while (k < P.stops.length - 2 && t > P.stops[k + 1][0]) k++;
    const [t0, c0] = P.stops[k], [t1, c1] = P.stops[k + 1];
    const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    const r = c0[0] + (c1[0] - c0[0]) * u, g = c0[1] + (c1[1] - c0[1]) * u, b = c0[2] + (c1[2] - c0[2]) * u;
    lut[i] = little ? (255 << 24 | (b | 0) << 16 | (g | 0) << 8 | (r | 0)) >>> 0
                    : ((r | 0) << 24 | (g | 0) << 16 | (b | 0) << 8 | 255) >>> 0;
  }
  document.body.classList.toggle('paper', !!P.paper);
}

function init() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  view.width = Math.floor(innerWidth * dpr); view.height = Math.floor(innerHeight * dpr);
  W = Math.max(120, Math.round(innerWidth / CELL)); H = Math.max(80, Math.round(innerHeight / CELL));
  off.width = txt.width = W; off.height = txt.height = H;
  img = octx.createImageData(W, H); px32 = new Uint32Array(img.data.buffer);
  const maxN = Math.min(140000, Math.floor(W * H * 0.55));
  sim = new Sim(W, H, maxN);
  sim.setPreset(PRESET_NAMES[presetI]);
  buildLUT();
}

/* ───────────── words → food ───────────── */
async function feedWord(word, fi) {
  word = word.trim().toLowerCase(); if (!word) return;
  const f = FONTS[fi % FONTS.length];
  try { await document.fonts.load(f.css.replace('{s}', '64'), word); } catch (_) { /* offline: fallback font */ }
  tctx.clearRect(0, 0, W, H);
  tctx.font = f.css.replace('{s}', '100');
  const m = tctx.measureText(word);
  const size = Math.min(100 * (W * 0.72) / Math.max(1, m.width), H * 0.55);
  tctx.font = f.css.replace('{s}', size.toFixed(1));
  tctx.textAlign = 'center'; tctx.textBaseline = 'middle'; tctx.fillStyle = '#fff';
  tctx.fillText(word, W / 2, H / 2);
  const d = tctx.getImageData(0, 0, W, H).data, food = sim.food;
  for (let i = 0, n = W * H; i < n; i++) { const a = d[i * 4 + 3] / 255; if (a > food[i]) food[i] = a; }
  fed = foodTotal(); fedWord = word; fedAt = performance.now(); digestedShown = false;
  say(word, 'feeding');
  lastInput = performance.now();
}
function foodTotal() { let s = 0; const f = sim.food; for (let i = 0; i < f.length; i++) s += f[i]; return s; }

let capTimer;
function say(big, small) {
  caption.innerHTML = '';
  caption.append(document.createTextNode(big));
  const s = document.createElement('small'); s.textContent = small; caption.append(s);
  caption.classList.add('show'); clearTimeout(capTimer);
  capTimer = setTimeout(() => caption.classList.remove('show'), 4200);
}

/* ───────────── tools ───────────── */
function setTool(t) {
  tool = t; toolBtns.forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  document.body.classList.remove('tool-void', 'tool-swirl'); if (t === 'void' || t === 'swirl') document.body.classList.add('tool-' + t);
}
toolBtns.forEach(b => b.addEventListener('click', () => { setTool(b.dataset.tool); input.blur(); }));

function applyAt(gx, gy) {
  const P = sim;
  if (tool === 'feed') P.paint(P.food, gx, gy, brush, 0.8);
  else if (tool === 'void') P.paint(P.poison, gx, gy, brush + 1, 0.9, 1);
  else if (tool === 'swirl') P.swirl = { x: gx, y: gy, r: brush * 6, k: 2.2 };
  else if (tool === 'burst') { P.spawn(gx, gy, brush, 900); P.paint(P.trail, gx, gy, brush, 0.4, 3); }
}
const toGrid = e => [e.clientX / innerWidth * W, e.clientY / innerHeight * H];

view.addEventListener('pointerdown', e => {
  view.setPointerCapture(e.pointerId); down = true; lastInput = performance.now(); intro.classList.add('gone');
  input.blur();
  const [gx, gy] = toGrid(e); last = [gx, gy];
  applyAt(gx, gy); if (tool === 'burst') sim.spawn(gx, gy, brush * 1.5, 3000);
});
view.addEventListener('pointermove', e => {
  if (!down) return;
  lastInput = performance.now();
  const [gx, gy] = toGrid(e);
  const dist = Math.hypot(gx - last[0], gy - last[1]), steps = Math.max(1, Math.ceil(dist / (brush * 0.5)));
  for (let s = 1; s <= steps; s++) applyAt(last[0] + (gx - last[0]) * s / steps, last[1] + (gy - last[1]) * s / steps);
  last = [gx, gy];
});
const up = () => { down = false; sim.swirl = null; };
view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
view.addEventListener('wheel', e => { brush = Math.min(22, Math.max(2, brush + (e.deltaY < 0 ? 1 : -1))); }, { passive: true });

/* ───────────── keys ───────────── */
form.addEventListener('submit', e => {
  e.preventDefault(); intro.classList.add('gone');
  feedWord(input.value, fontI++); input.value = ''; input.blur();
});
input.addEventListener('keydown', e => { if (e.key === 'Escape') input.blur(); e.stopPropagation(); });

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  lastInput = performance.now();
  if (k === 'enter' || k === '/') { e.preventDefault(); input.focus(); return; }
  if (k >= '1' && k <= '5') { presetI = +k - 1; sim.setPreset(PRESET_NAMES[presetI]); say(PRESET_NAMES[presetI], 'species'); }
  else if (k === 'tab') { e.preventDefault(); palI = (palI + 1) % PALETTES.length; buildLUT(); say(PALETTES[palI].name, 'palette'); }
  else if (k === ' ') { e.preventDefault(); paused = !paused; say(paused ? 'held' : 'alive', 'time'); }
  else if (k === 'x') { sim.clearFields(); say('cleared', 'food & voids'); }
  else if (k === 'n') { sim.reseed(); sim.clearFields(); say('new life', 'reseeded'); }
  else if (k === 'k') save();
  else if (k === 'h') ['hud', 'tools', 'wordform'].forEach(id => document.getElementById(id).classList.toggle('off'));
  else if (k === 'f') setTool('feed');
  else if (k === 'v') setTool('void');
  else if (k === 's') setTool('swirl');
  else if (k === 'b') setTool('burst');
});

function save() {
  view.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `hyphae-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  say('saved', 'a frame of its mind');
}

/* ───────────── render ───────────── */
function render() {
  const { trail, food, poison } = sim, P = PALETTES[palI];
  const fc = P.food, pc = P.poison, paper = !!P.paper;
  const gain = paper ? 1.4 : 1.8;
  for (let i = 0, n = W * H; i < n; i++) {
    let t = trail[i] * gain; t = t / (1 + t);
    let c = lut[(t * 255) | 0];
    const f = food[i], p = poison[i];
    if (f > 0.03 || p > 0.03) {
      let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      if (f > 0.03) { const a = Math.min(1, f) * 0.55; r += (fc[0] - r) * a; g += (fc[1] - g) * a; b += (fc[2] - b) * a; }
      if (p > 0.03) { const a = Math.min(1, p * 1.2) * 0.8; r += (pc[0] - r) * a * 0.5 - r * a * 0.3; g += (pc[1] - g) * a * 0.5 - g * a * 0.3; b += (pc[2] - b) * a * 0.5 - b * a * 0.3; }
      c = (255 << 24 | (b < 0 ? 0 : b > 255 ? 255 : b | 0) << 16 | (g < 0 ? 0 : g > 255 ? 255 : g | 0) << 8 | (r < 0 ? 0 : r > 255 ? 255 : r | 0)) >>> 0;
    }
    px32[i] = c;
  }
  octx.putImageData(img, 0, 0);
  vctx.imageSmoothingEnabled = true; vctx.imageSmoothingQuality = 'high';
  vctx.drawImage(off, 0, 0, view.width, view.height);
}

/* ───────────── loop ───────────── */
let prev = performance.now(), frame = 0;
function loop(now) {
  const dt = now - prev; prev = now;
  frameEMA += (dt - frameEMA) * 0.05; fps = Math.round(1000 / frameEMA);

  if (!paused) {
    sim.step(); sim.diffuse();
  }

  // adapt agent count to the machine
  if (frame % 20 === 0) {
    if (frameEMA > 30 && sim.n > 20000) sim.n = Math.floor(sim.n * 0.9);
    else if (frameEMA < 15 && sim.n < sim.maxN) sim.n = Math.min(sim.maxN, Math.floor(sim.n * 1.06));
  }

  // notice when a word has been fully eaten
  if (frame % 30 === 0 && !digestedShown && fed > 0 && foodTotal() < fed * 0.08) {
    digestedShown = true; say(fedWord, `digested in ${((performance.now() - fedAt) / 1000).toFixed(0)}s — it remembers`);
  }

  // when left alone, it gets hungry and asks for something
  if (now - lastInput > 22000 && now - fedAt > 22000 && !paused) {
    feedWord(IDLE_WORDS[Math.random() * IDLE_WORDS.length | 0], Math.random() * FONTS.length | 0);
    if (Math.random() < 0.3) { palI = (palI + 1) % PALETTES.length; buildLUT(); }
  }

  render();
  if (frame++ % 10 === 0) statEl.textContent = `${PRESET_NAMES[presetI]} · ${PALETTES[palI].name} · ${sim.n.toLocaleString()} agents · ${fps}fps${paused ? ' · held' : ''}`;
  requestAnimationFrame(loop);
}

/* ───────────── go ───────────── */
init();
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(init, 250); });
setTool('feed');
setTimeout(() => feedWord('hyphae', 0), 1400);
setTimeout(() => intro.classList.add('gone'), 5200);
requestAnimationFrame(loop);
})();
