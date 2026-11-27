"use strict";

/* SPECTRA — drag prisms and mirrors so the white beam splits and lights every crystal.
   A crystal only wakes for its own colour. Physics: optics.js · levels: levels.js */

const O = { trace, mirrorEnds, prismVerts };   // optics.js globals (classic scripts)

const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1, SC = 1, OX = 0, OY = 0;

function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  SC = Math.min(W / WORLD_W, H / WORLD_H);
  OX = (W - WORLD_W * SC) / 2; OY = (H - WORLD_H * SC) / 2;
}
addEventListener("resize", resize);
const toWorld = (px, py) => [(px - OX) / SC, (py - OY) / SC];

/* ---------- audio ---------- */
let ac = null, master = null, muted = false;
const PENTA = [0, 2, 4, 7, 9, 12, 14];                 // one note per colour band
function initAudio() {
  if (ac) return;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = .5;
  const d = ac.createDelay(2); d.delayTime.value = .4;
  const fb = ac.createGain(); fb.gain.value = .38;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
  d.connect(fb); fb.connect(lp); lp.connect(d);
  master.connect(ac.destination); master.connect(d); d.connect(ac.destination);
}
function chime(band, vel = .22, delay = 0) {
  if (!ac || muted) return;
  const f = 261.6 * Math.pow(2, PENTA[Math.max(0, band)] / 12), t = ac.currentTime + delay;
  [[1, 1, 2.2], [2.01, .3, 1.2], [3.99, .12, .7]].forEach(([m, a, dec]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = f * m;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * a, t + .006);
    g.gain.exponentialRampToValueAtTime(.0004, t + dec);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dec + .05);
  });
}

/* ---------- state ---------- */
const S = {
  level: 1, lv: null, pieces: [], recs: [], E: null, started: false,
  sel: null, drag: null, hover: null, prevLit: [], litAll: 0, advancing: false,
  trace: { out: [], lit: [], sparks: [] }, time: 0, flares: [],
};
const toastEl = document.getElementById("toast"), infoEl = document.getElementById("info");
function toast(t) { toastEl.textContent = t; toastEl.classList.remove("show"); void toastEl.offsetWidth; toastEl.classList.add("show"); }
function hud() {
  const n = S.trace.lit.filter(Boolean).length;
  infoEl.textContent = `level ${S.level} · ${n}/${S.recs.length} awake`;
}

function loadLevel(L) {
  let lv = null, n = L;
  while (!lv && n < L + 20) lv = generateLevel(n++, O);
  S.level = L; S.lv = lv;
  S.E = lv.E; S.recs = lv.recs.map(r => ({ ...r }));
  S.pieces = lv.pieces.map(p => ({ ...p }));
  S.sel = null; S.drag = null; S.advancing = false; S.litAll = 0; S.flares = [];
  S.prevLit = S.recs.map(() => false);
  retrace(); hud();
}
function reset() {
  S.pieces = S.lv.pieces.map(p => ({ ...p })); S.sel = null; S.litAll = 0; S.advancing = false;
  S.prevLit = S.recs.map(() => false); retrace(); hud();
}
function retrace() {
  const pr = S.pieces.filter(p => p.type === "prism"), mi = S.pieces.filter(p => p.type === "mirror");
  S.trace = O.trace(S.E, mi, pr, S.recs);
}

/* ---------- input ---------- */
function hit(wx, wy) {
  for (let i = S.pieces.length - 1; i >= 0; i--) {
    const p = S.pieces[i];
    if (p.type === "prism") { if (Math.hypot(p.x - wx, p.y - wy) < p.size * .36) return p; }
    else {
      const [a, b] = O.mirrorEnds(p), ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
      const t = Math.max(0, Math.min(1, ((wx - a.x) * ex + (wy - a.y) * ey) / l2));
      if (Math.hypot(a.x + ex * t - wx, a.y + ey * t - wy) < 18) return p;
    }
  }
  return null;
}
function begin() {
  if (S.started) return;
  S.started = true; document.getElementById("intro").classList.add("gone"); initAudio();
}
let mouse = [0, 0];
addEventListener("pointerdown", e => {
  begin(); if (ac && ac.state === "suspended") ac.resume();
  const [wx, wy] = toWorld(e.clientX, e.clientY), p = hit(wx, wy);
  S.sel = p;
  if (p) {
    S.drag = { p, dx: p.x - wx, dy: p.y - wy };
    S.pieces.splice(S.pieces.indexOf(p), 1); S.pieces.push(p);   // bring to front
  }
});
addEventListener("pointermove", e => {
  mouse = [e.clientX, e.clientY];
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  if (S.drag) {
    S.drag.p.x = Math.max(30, Math.min(WORLD_W - 30, wx + S.drag.dx));
    S.drag.p.y = Math.max(30, Math.min(WORLD_H - 30, wy + S.drag.dy));
    retrace();
  } else S.hover = hit(wx, wy);
});
addEventListener("pointerup", () => S.drag = null);
addEventListener("wheel", e => {
  const p = S.sel || S.hover; if (!p) return;
  p.a += e.deltaY * .003; retrace();
}, { passive: true });
function addPiece(type) {
  if (S.pieces.length >= 9) { toast("full"); return; }
  const [wx, wy] = toWorld(mouse[0] || W / 2, mouse[1] || H / 2);
  const p = type === "prism"
    ? { type, x: wx, y: wy, a: 0, size: PRISM_SIZE }
    : { type, x: wx, y: wy, a: Math.PI / 4, len: MIRROR_LEN };
  S.pieces.push(p); S.sel = p; retrace();
}
addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k === "q" || k === "e") { const p = S.sel || S.hover; if (p) { p.a += (k === "e" ? 1 : -1) * .06; retrace(); } }
  else if (k === "1") { begin(); addPiece("mirror"); }
  else if (k === "2") { begin(); addPiece("prism"); }
  else if (k === "delete" || k === "backspace") { if (S.sel) { S.pieces.splice(S.pieces.indexOf(S.sel), 1); S.sel = null; retrace(); } }
  else if (k === "r") { reset(); toast("reset"); }
  else if (k === "n") { begin(); loadLevel(S.level + 1); toast(`level ${S.level}`); }
  else if (k === "m") { muted = !muted; toast(muted ? "silence" : "sound"); }
  else if (k === "h") document.body.classList.toggle("hide");
  else if (k === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
});

/* ---------- render ---------- */
const hue = b => b < 0 ? null : BAND_HUES[b];
function drawRays() {
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const pass of [0, 1]) {
    for (const s of S.trace.out) {
      const style = s.b < 0
        ? `rgba(255,255,255,${pass ? .95 : .12})`
        : `hsla(${hue(s.b)},100%,${pass ? 70 : 55}%,${(pass ? .95 : .16) * Math.min(1, s.I)})`;
      ctx.strokeStyle = style; ctx.lineWidth = (pass ? 1.8 : 9) / 1;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
}
function drawPrism(p, sel) {
  const v = O.prismVerts(p);
  ctx.beginPath(); ctx.moveTo(v[0].x, v[0].y); ctx.lineTo(v[1].x, v[1].y); ctx.lineTo(v[2].x, v[2].y); ctx.closePath();
  const g = ctx.createLinearGradient(v[0].x, v[0].y, v[2].x, v[2].y);
  g.addColorStop(0, "rgba(200,220,255,.14)"); g.addColorStop(1, "rgba(160,120,255,.06)");
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = sel ? "rgba(255,255,255,.95)" : "rgba(220,230,255,.6)"; ctx.lineWidth = sel ? 2.2 : 1.4; ctx.stroke();
}
function drawMirror(m, sel) {
  const [a, b] = O.mirrorEnds(m);
  ctx.lineCap = "round";
  ctx.strokeStyle = sel ? "rgba(255,255,255,.95)" : "rgba(200,215,255,.8)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.strokeStyle = "rgba(5,6,10,.8)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function drawCrystal(r, lit, i) {
  const pulse = lit ? 1 + .1 * Math.sin(S.time * 5 + i) : 1, R = 17 * pulse;
  const h = BAND_HUES[r.b];
  if (lit) {
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, R * 4.5);
    g.addColorStop(0, `hsla(${h},100%,65%,.85)`); g.addColorStop(1, `hsla(${h},100%,50%,0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(r.x, r.y, R * 4.5, 0, 6.283); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.beginPath();
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; ctx[k ? "lineTo" : "moveTo"](r.x + Math.cos(a) * R, r.y + Math.sin(a) * R); }
  ctx.closePath();
  ctx.fillStyle = lit ? `hsl(${h} 100% 72%)` : `hsla(${h},70%,40%,.25)`;
  ctx.fill();
  ctx.strokeStyle = `hsla(${h},90%,${lit ? 90 : 62}%,${lit ? 1 : .9})`; ctx.lineWidth = 2; ctx.stroke();
  if (!lit) { ctx.fillStyle = `hsla(${h},90%,70%,.7)`; ctx.beginPath(); ctx.arc(r.x, r.y, 3, 0, 6.283); ctx.fill(); }
}
function drawEmitter() {
  const E = S.E;
  ctx.save(); ctx.translate(E.x, E.y); ctx.rotate(E.a);
  ctx.fillStyle = "#0b0d16"; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-18, -16); ctx.lineTo(18, -10); ctx.lineTo(18, 10); ctx.lineTo(-18, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(18, 0, 0, 18, 0, 34);
  g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(18, 0, 34, 0, 6.283); ctx.fill();
  ctx.restore();
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * .7);
  bg.addColorStop(0, "#0b0d18"); bg.addColorStop(1, "#030409");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  ctx.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY);
  // faint playfield
  ctx.strokeStyle = "rgba(255,255,255,.04)"; ctx.lineWidth = 1;
  for (let x = 0; x <= WORLD_W; x += 100) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke(); }
  for (let y = 0; y <= WORLD_H; y += 100) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke(); }

  S.pieces.forEach(p => { if (p.type === "prism") drawPrism(p, p === S.sel); });
  drawRays();
  S.pieces.forEach(p => { if (p.type === "mirror") drawMirror(p, p === S.sel); });
  S.recs.forEach((r, i) => drawCrystal(r, S.trace.lit[i], i));
  drawEmitter();

  // flares on newly woken crystals
  ctx.globalCompositeOperation = "lighter";
  S.flares = S.flares.filter(f => S.time - f.t < 1.2);
  for (const f of S.flares) {
    const k = (S.time - f.t) / 1.2;
    ctx.strokeStyle = `hsla(${BAND_HUES[f.b]},100%,70%,${1 - k})`; ctx.lineWidth = 3 * (1 - k) + .5;
    ctx.beginPath(); ctx.arc(f.x, f.y, 20 + k * 110, 0, 6.283); ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
}

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, .05); last = now; S.time += dt;

  // newly lit crystals ring; all lit for a moment = level complete
  const lit = S.trace.lit;
  let changed = false;
  lit.forEach((l, i) => {
    if (l && !S.prevLit[i]) { chime(S.recs[i].b); S.flares.push({ x: S.recs[i].x, y: S.recs[i].y, b: S.recs[i].b, t: S.time }); changed = true; }
    if (l !== S.prevLit[i]) changed = true;
  });
  S.prevLit = lit.slice();
  if (changed) hud();

  if (lit.length && lit.every(Boolean) && !S.advancing && !S.drag) {
    S.litAll += dt;
    if (S.litAll > .9) {
      S.advancing = true;
      [0, 2, 4, 6].forEach((b, i) => chime(b, .2, i * .12));
      toast("clear");
      setTimeout(() => { loadLevel(S.level + 1); toast(`level ${S.level}`); }, 1700);
    }
  } else if (!lit.every(Boolean)) S.litAll = 0;

  render();
  requestAnimationFrame(frame);
}

resize();
loadLevel(1);
requestAnimationFrame(frame);
