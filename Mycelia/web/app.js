"use strict";

/* Physarum-style agent simulation: three rival colonies leave trails,
   sense the trails ahead, and steer toward their own / away from rivals.
   Food (click) attracts everyone; poison (right-drag) repels. */

/* ---------- config ---------- */
const PER = 12000;                 // agents per colony
const NS = 3;                      // colonies
const N = PER * NS;

// sa = sensor angle, sd = sensor distance, turn = turn rate, step, decay, diff = blur mix
const PRESETS = [
  { name: "veins",     word: "veins",     sa: 0.60, sd: 12, turn: 0.40, step: 1.2, decay: 0.965, diff: 0.35 },
  { name: "coral",     word: "coral",     sa: 0.35, sd: 6,  turn: 0.25, step: 0.9, decay: 0.970, diff: 0.60 },
  { name: "cells",     word: "cells",     sa: 1.10, sd: 14, turn: 0.60, step: 1.0, decay: 0.950, diff: 0.30 },
  { name: "lightning", word: "volt",      sa: 0.15, sd: 20, turn: 0.12, step: 2.0, decay: 0.930, diff: 0.20 },
  { name: "nebula",    word: "nebula",    sa: 0.80, sd: 25, turn: 0.20, step: 1.6, decay: 0.985, diff: 0.70 },
];
// three colony colours per palette
const PALETTES = [
  [[255, 60, 140], [60, 220, 255], [255, 210, 70]],
  [[120, 255, 120], [40, 140, 255], [255, 255, 255]],
  [[255, 120, 30], [255, 40, 80], [255, 230, 160]],
  [[170, 90, 255], [60, 255, 200], [255, 120, 200]],
  [[230, 240, 255], [120, 160, 255], [60, 80, 200]],
];
const RIVALRY = [0, 0.5, 1.2];     // how much colonies avoid each other's trails
const RIVAL_NAMES = ["harmony", "rivalry", "war"];

/* ---------- canvas & grid ---------- */
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const grid = document.createElement("canvas");
const gctx = grid.getContext("2d");
const bloom = document.createElement("canvas");
const bctx = bloom.getContext("2d");

let W = 0, H = 0, GW = 0, GH = 0, cell = 3;
let T = [], tmp, food, img, img32;

function allocGrid() {
  cell = Math.max(2, Math.round(Math.max(W, H) / 640));
  GW = Math.ceil(W / cell); GH = Math.ceil(H / cell);
  T = []; for (let s = 0; s < NS; s++) T.push(new Float32Array(GW * GH));
  tmp = new Float32Array(GW * GH);
  food = new Float32Array(GW * GH);
  grid.width = GW; grid.height = GH;
  img = gctx.createImageData(GW, GH);
  img32 = new Uint32Array(img.data.buffer);
  bloom.width = Math.max(8, GW >> 2); bloom.height = Math.max(8, GH >> 2);
}

/* ---------- agents ---------- */
const ax = new Float32Array(N), ay = new Float32Array(N), aa = new Float32Array(N);
const rnd = (a, b) => a + Math.random() * (b - a);

function seed(kind) {
  for (let s = 0; s < NS; s++) T[s].fill(0);
  const cx = GW / 2, cy = GH / 2, R = Math.min(GW, GH) * 0.42;
  for (let i = 0; i < N; i++) {
    const s = Math.floor(i / PER);
    if (kind === 0) {                       // scattered
      ax[i] = rnd(0, GW); ay[i] = rnd(0, GH); aa[i] = rnd(0, 6.283);
    } else if (kind === 1) {                // ring, facing in
      const t = rnd(0, 6.283);
      ax[i] = cx + Math.cos(t) * R; ay[i] = cy + Math.sin(t) * R; aa[i] = t + Math.PI;
    } else if (kind === 2) {                // central burst
      const t = rnd(0, 6.283), r = rnd(0, 6);
      ax[i] = cx + Math.cos(t) * r; ay[i] = cy + Math.sin(t) * r; aa[i] = t;
    } else {                                // three separate clusters
      const base = s * 2.094 - 1.57, t = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R * .35;
      ax[i] = cx + Math.cos(base) * R * .6 + Math.cos(t) * r;
      ay[i] = cy + Math.sin(base) * R * .6 + Math.sin(t) * r;
      aa[i] = rnd(0, 6.283);
    }
  }
}

/* ---------- state ---------- */
const S = {
  preset: 0, pal: 0, rival: 1, seedKind: 3, paused: false, started: false,
  mx: -999, my: -999, down: 0,   // down: 0 none, 1 feed, -1 poison
  frame: 0, muted: false,
};

/* ---------- audio ---------- */
let ac = null, master = null, droneGain = [], droneOsc = [];
const PENTA = [0, 2, 4, 7, 9];
function initAudio() {
  if (ac) return;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = .5;
  const d = ac.createDelay(1.5); d.delayTime.value = .48;
  const fb = ac.createGain(); fb.gain.value = .5;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1800;
  d.connect(fb); fb.connect(lp); lp.connect(d);
  master.connect(ac.destination); master.connect(d); d.connect(ac.destination);
  [55, 82.41, 110].forEach((f, s) => {          // one drone voice per colony
    const o = ac.createOscillator(); o.type = s === 1 ? "triangle" : "sine"; o.frequency.value = f;
    const g = ac.createGain(); g.gain.value = 0;
    o.connect(g); g.connect(master); o.start();
    droneOsc.push(o); droneGain.push(g);
  });
}
function chime(nx, ny, dir) {
  if (!ac || S.muted) return;
  const deg = Math.floor(nx * 10), semis = PENTA[deg % 5] + 12 * Math.floor(deg / 5) + (dir < 0 ? -12 : 0);
  const f = (dir < 0 ? 130 : 261.6) * Math.pow(2, semis / 12);
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = dir < 0 ? "sawtooth" : "sine"; o.frequency.setValueAtTime(f, t);
  if (dir < 0) o.frequency.exponentialRampToValueAtTime(f * .5, t + .6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(dir < 0 ? .08 : .2, t + .01);
  g.gain.exponentialRampToValueAtTime(.0005, t + 2.2);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 2.3);
}
const mass = [0, 0, 0];
function updateDrone() {
  if (!ac) return;
  for (let s = 0; s < NS; s++) {
    let sum = 0;
    for (let k = 0; k < 250; k++) sum += T[s][(Math.random() * T[s].length) | 0];
    mass[s] += (sum / 250 - mass[s]) * .2;
    const g = S.muted ? 0 : Math.min(.14, mass[s] * .04);
    droneGain[s].gain.linearRampToValueAtTime(g, ac.currentTime + .3);
    droneOsc[s].frequency.linearRampToValueAtTime([55, 82.41, 110][s] * (1 + S.preset * .06), ac.currentTime + .3);
  }
}

/* ---------- sim step ---------- */
function stepAgents() {
  const P = PRESETS[S.preset], sa = P.sa, sd = P.sd, turn = P.turn, step = P.step;
  const rv = RIVALRY[S.rival];
  const gw = GW, gh = GH;
  for (let s = 0; s < NS; s++) {
    const own = T[s], o1 = T[(s + 1) % NS], o2 = T[(s + 2) % NS];
    const from = s * PER, to = from + PER;
    for (let i = from; i < to; i++) {
      let x = ax[i], y = ay[i], a = aa[i];

      // sense three directions: score = own trail - rival trails + food
      let ix, iy, k;
      ix = (x + Math.cos(a) * sd) | 0; iy = (y + Math.sin(a) * sd) | 0;
      ix = ((ix % gw) + gw) % gw; iy = ((iy % gh) + gh) % gh; k = iy * gw + ix;
      const f = own[k] - (o1[k] + o2[k]) * rv + food[k] * 3;
      ix = (x + Math.cos(a - sa) * sd) | 0; iy = (y + Math.sin(a - sa) * sd) | 0;
      ix = ((ix % gw) + gw) % gw; iy = ((iy % gh) + gh) % gh; k = iy * gw + ix;
      const l = own[k] - (o1[k] + o2[k]) * rv + food[k] * 3;
      ix = (x + Math.cos(a + sa) * sd) | 0; iy = (y + Math.sin(a + sa) * sd) | 0;
      ix = ((ix % gw) + gw) % gw; iy = ((iy % gh) + gh) % gh; k = iy * gw + ix;
      const r = own[k] - (o1[k] + o2[k]) * rv + food[k] * 3;

      if (f > l && f > r) { /* straight on */ }
      else if (f < l && f < r) a += (Math.random() - .5) * 2 * turn;
      else if (l > r) a -= turn;
      else if (r > l) a += turn;
      a += (Math.random() - .5) * .08;

      x += Math.cos(a) * step; y += Math.sin(a) * step;
      if (x < 0) x += gw; else if (x >= gw) x -= gw;
      if (y < 0) y += gh; else if (y >= gh) y -= gh;

      k = (y | 0) * gw + (x | 0);
      const v = own[k] + .6;
      own[k] = v > 12 ? 12 : v;
      if (food[k] > 0) food[k] *= .985;     // colonies slowly eat food
      ax[i] = x; ay[i] = y; aa[i] = a;
    }
  }
}

function diffuse() {
  const P = PRESETS[S.preset], dw = P.diff, dec = P.decay, gw = GW, gh = GH;
  for (let s = 0; s < NS; s++) {
    const a = T[s];
    // horizontal 3-tap into tmp
    for (let y = 0; y < gh; y++) {
      const row = y * gw;
      for (let x = 0; x < gw; x++) {
        const xl = x === 0 ? gw - 1 : x - 1, xr = x === gw - 1 ? 0 : x + 1;
        tmp[row + x] = (a[row + xl] + a[row + x] + a[row + xr]) * (1 / 3);
      }
    }
    // vertical 3-tap, mix with original, decay
    for (let y = 0; y < gh; y++) {
      const yu = (y === 0 ? gh - 1 : y - 1) * gw, yc = y * gw, yd = (y === gh - 1 ? 0 : y + 1) * gw;
      for (let x = 0; x < gw; x++) {
        const b = (tmp[yu + x] + tmp[yc + x] + tmp[yd + x]) * (1 / 3);
        const o = a[yc + x];
        a[yc + x] = (o + (b - o) * dw) * dec;
      }
    }
  }
  if (S.frame % 4 === 0) for (let i = 0; i < food.length; i++) food[i] *= .997;
}

/* ---------- painting food / poison ---------- */
function paint(mx, my, amount, radius) {
  const cx = (mx / cell) | 0, cy = (my / cell) | 0, r = radius;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
    const x = ((cx + dx) % GW + GW) % GW, y = ((cy + dy) % GH + GH) % GH, k = y * GW + x;
    const v = food[k] + amount * (1 - Math.sqrt(d2) / r);
    food[k] = v > 3 ? 3 : v < -3 ? -3 : v;
  }
}

/* ---------- render ---------- */
function render() {
  const pal = PALETTES[S.pal];
  const c0 = pal[0], c1 = pal[1], c2 = pal[2];
  const t0 = T[0], t1 = T[1], t2 = T[2], n = GW * GH;
  for (let i = 0; i < n; i++) {
    const a = t0[i], b = t1[i], c = t2[i];
    const fa = a / (a + 1.2), fb = b / (b + 1.2), fc = c / (c + 1.2);
    let fd = food[i]; fd = fd > 0 ? fd / (fd + 1.5) * .35 : 0;
    let r = fa * c0[0] + fb * c1[0] + fc * c2[0] + fd * 255;
    let g = fa * c0[1] + fb * c1[1] + fc * c2[1] + fd * 255;
    let bl = fa * c0[2] + fb * c1[2] + fc * c2[2] + fd * 255;
    if (r > 255) r = 255; if (g > 255) g = 255; if (bl > 255) bl = 255;
    img32[i] = 0xFF000000 | (bl << 16) | (g << 8) | r;
  }
  gctx.putImageData(img, 0, 0);

  ctx.globalCompositeOperation = "source-over";
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(grid, 0, 0, W, H);
  // cheap bloom: downscale, then stretch back additively
  bctx.imageSmoothingEnabled = true;
  bctx.drawImage(grid, 0, 0, bloom.width, bloom.height);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = .7;
  ctx.drawImage(bloom, 0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  if (S.mx > -900) {                                  // cursor
    ctx.strokeStyle = S.down < 0 ? "rgba(255,60,60,.9)" : "rgba(255,255,255,.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(S.mx, S.my, S.down ? 26 : 10, 0, 6.283); ctx.stroke();
    if (S.down < 0) { ctx.beginPath(); ctx.moveTo(S.mx - 8, S.my - 8); ctx.lineTo(S.mx + 8, S.my + 8); ctx.moveTo(S.mx + 8, S.my - 8); ctx.lineTo(S.mx - 8, S.my + 8); ctx.stroke(); }
  }
}

/* ---------- hud ---------- */
const presetEl = document.getElementById("preset");
const capEl = document.getElementById("caption");
function hud() {
  presetEl.textContent = `${S.preset + 1}/${PRESETS.length} ${PRESETS[S.preset].name} · ${RIVAL_NAMES[S.rival]}`;
}
function caption(text) {
  capEl.textContent = text;
  capEl.classList.remove("show"); void capEl.offsetWidth; capEl.classList.add("show");
}

/* ---------- input ---------- */
function start() {
  if (S.started) return;
  S.started = true;
  document.getElementById("intro").classList.add("gone");
}
function press(e) {
  start(); initAudio(); if (ac && ac.state === "suspended") ac.resume();
  S.down = (e.button === 2 || e.shiftKey) ? -1 : 1;
  S.mx = e.clientX; S.my = e.clientY;
  paint(S.mx, S.my, S.down * 2.5, 14);
  chime(S.mx / W, S.my / H, S.down);
}
addEventListener("pointerdown", press);
addEventListener("pointerup", () => S.down = 0);
addEventListener("pointermove", e => { S.mx = e.clientX; S.my = e.clientY; });
addEventListener("pointerleave", () => { S.mx = S.my = -999; S.down = 0; });
addEventListener("contextmenu", e => e.preventDefault());
addEventListener("resize", () => { resize(); });

addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k >= "1" && k <= "5") { start(); S.preset = +k - 1; hud(); caption(PRESETS[S.preset].word); }
  else if (k === "c") { S.pal = (S.pal + 1) % PALETTES.length; }
  else if (k === "r") { start(); S.seedKind = (S.seedKind + 1) % 4; seed(S.seedKind); caption(["scatter", "ring", "burst", "three"][S.seedKind]); }
  else if (k === "x") { S.rival = (S.rival + 1) % RIVALRY.length; hud(); caption(RIVAL_NAMES[S.rival]); }
  else if (k === " ") { e.preventDefault(); S.paused = !S.paused; caption(S.paused ? "still" : "alive"); }
  else if (k === "m") { S.muted = !S.muted; caption(S.muted ? "silence" : "listen"); }
  else if (k === "h") document.body.classList.toggle("hide");
  else if (k === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
});

/* ---------- loop ---------- */
function resize() {
  W = innerWidth; H = innerHeight;
  canvas.width = W; canvas.height = H;
  allocGrid();
  seed(S.seedKind);
}

function frame() {
  if (!S.paused) {
    if (S.down) paint(S.mx, S.my, S.down * .5, 12);
    stepAgents();
    diffuse();
    S.frame++;
    if (S.frame % 10 === 0) updateDrone();
  }
  render();
  requestAnimationFrame(frame);
}

resize();
hud();
requestAnimationFrame(frame);
