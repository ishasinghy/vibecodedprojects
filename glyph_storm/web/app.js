"use strict";

/* ---------- config ---------- */
const N = 9000;
const FONTS = [
  { name: "Unbounded",          css: '900 {s}px "Unbounded"' },
  { name: "Rubik Mono One",     css: '400 {s}px "Rubik Mono One"' },
  { name: "Fraunces",           css: 'italic 900 {s}px "Fraunces"' },
  { name: "Bungee Inline",      css: '400 {s}px "Bungee Inline"' },
  { name: "Monoton",            css: '400 {s}px "Monoton"' },
  { name: "Major Mono Display", css: '400 {s}px "Major Mono Display"' },
  { name: "Rubik Glitch",       css: '400 {s}px "Rubik Glitch"' },
  { name: "Bungee Shade",       css: '400 {s}px "Bungee Shade"' },
  { name: "Syne",               css: '800 {s}px "Syne"' },
];
const MODES = ["spring · repel", "magnet · swirl", "galaxy · spin", "gravity · sand", "flow · river"];
// base hue, hue spread, saturation
const PALETTES = [
  [320, 120, 95], [190, 80, 100], [30, 50, 100], [100, 140, 90], [260, 90, 100], [0, 360, 85],
];

/* ---------- canvas ---------- */
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1;
const off = document.createElement("canvas");
const octx = off.getContext("2d", { willReadFrequently: true });

/* ---------- particles ---------- */
const px = new Float32Array(N), py = new Float32Array(N);
const vx = new Float32Array(N), vy = new Float32Array(N);
const tx = new Float32Array(N), ty = new Float32Array(N);

/* ---------- state ---------- */
const S = {
  text: "HELLO", mode: 0, font: 0, pal: 0,
  mx: -999, my: -999, down: false,
  lastChange: 0, time: 0, shocks: [], muted: false, typed: false,
};
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- text -> target points ---------- */
function layout(text, fontCss) {
  const maxW = W * .86, maxH = H * .58;
  const words = text.split(" ").filter(Boolean);
  if (!words.length) return { lines: [], size: 0 };
  for (let size = Math.min(H * .5, 420); size > 14; size -= 6) {
    octx.font = fontCss.replace("{s}", size);
    const lines = [];
    let cur = "";
    let ok = true;
    for (const w of words) {
      const trial = cur ? cur + " " + w : w;
      if (octx.measureText(trial).width <= maxW) cur = trial;
      else {
        if (!cur) { ok = false; break; }   // single word too wide
        lines.push(cur); cur = w;
        if (octx.measureText(cur).width > maxW) { ok = false; break; }
      }
    }
    if (!ok) continue;
    lines.push(cur);
    if (lines.length * size * 1.05 <= maxH) return { lines, size };
  }
  return { lines: [text], size: 14 };
}

function buildTargets() {
  off.width = W; off.height = H;
  octx.clearRect(0, 0, W, H);
  const f = FONTS[S.font];
  const { lines, size } = layout(S.text, f.css);
  if (!lines.length) return false;
  octx.font = f.css.replace("{s}", size);
  octx.fillStyle = "#fff";
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  const lh = size * 1.05;
  const y0 = H / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => octx.fillText(l, W / 2, y0 + i * lh));

  const data = octx.getImageData(0, 0, W, H).data;
  const step = size > 160 ? 3 : size > 80 ? 2 : 1;
  const pts = [];
  for (let y = 0; y < H; y += step)
    for (let x = 0; x < W; x += step)
      if (data[(y * W + x) * 4 + 3] > 128) pts.push(x, y);
  if (!pts.length) return false;
  const n = pts.length / 2;
  for (let i = 0; i < N; i++) {
    const k = Math.floor(Math.random() * n) * 2;
    tx[i] = pts[k] + rnd(-1, 1);
    ty[i] = pts[k + 1] + rnd(-1, 1);
  }
  return true;
}

function setText(t, burst = true) {
  S.text = t;
  S.lastChange = S.time;
  if (!buildTargets()) { // empty text: let everything float
    for (let i = 0; i < N; i++) { tx[i] = rnd(0, W); ty[i] = rnd(0, H); }
  }
  if (burst) for (let i = 0; i < N; i++) { vx[i] += rnd(-6, 6); vy[i] += rnd(-6, 6); }
}

/* ---------- colour ---------- */
let colors = [];
function buildColors() {
  const [h, spread, sat] = PALETTES[S.pal];
  colors = [];
  for (let i = 0; i < 8; i++) colors.push(`hsl(${(h + (i / 8) * spread) % 360} ${sat}% ${55 + (i % 3) * 8}%)`);
}

/* ---------- audio ---------- */
let ac = null, master = null;
const PENTA = [0, 2, 4, 7, 9];
function initAudio() {
  if (ac) return;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = .4;
  const d = ac.createDelay(1); d.delayTime.value = .33;
  const fb = ac.createGain(); fb.gain.value = .4;
  d.connect(fb); fb.connect(d);
  master.connect(ac.destination); master.connect(d); d.connect(ac.destination);
}
function tone(freq, dur, type, vol, slideTo) {
  if (!ac || S.muted) return;
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + .008);
  g.gain.exponentialRampToValueAtTime(.0005, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .05);
}
function keyNote(ch) {
  const c = ch.toUpperCase().charCodeAt(0) || 0;
  const deg = c % 15;
  const semis = PENTA[deg % 5] + 12 * Math.floor(deg / 5) + S.mode * 2;
  const f = 196 * Math.pow(2, semis / 12);
  tone(f, 1.6, "triangle", .2);
  tone(f * 2.005, .9, "sine", .1);
}
function boom() { tone(140, .9, "sine", .5, 38); tone(900, .25, "sawtooth", .05, 120); }

/* ---------- layout / resize ---------- */
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#07040d"; ctx.fillRect(0, 0, W, H);
  buildTargets();
}

/* ---------- hud ---------- */
function hud() {
  document.getElementById("mode").textContent = `${S.mode + 1}/${MODES.length} ${MODES[S.mode]}`;
  const fe = document.getElementById("font");
  fe.textContent = FONTS[S.font].name;
  fe.style.fontFamily = `"${FONTS[S.font].name}", sans-serif`;
}

/* ---------- input ---------- */
function ensureAudio() { initAudio(); if (ac && ac.state === "suspended") ac.resume(); }
function hideHint() { document.getElementById("hint").classList.add("gone"); }

addEventListener("keydown", e => {
  ensureAudio();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === "Tab") { e.preventDefault(); S.font = (S.font + 1) % FONTS.length; hud(); setText(S.text); boom(); return; }
  if (k === "Enter") { e.preventDefault(); S.mode = (S.mode + 1) % MODES.length; hud(); S.lastChange = S.time; boom(); return; }
  if (k === "ArrowUp" || k === "ArrowDown") {
    e.preventDefault();
    S.pal = (S.pal + (k === "ArrowUp" ? 1 : PALETTES.length - 1)) % PALETTES.length; buildColors(); return;
  }
  if (k === "Escape") {
    for (let i = 0; i < N; i++) { const a = rnd(0, 6.283), s = rnd(4, 24); vx[i] += Math.cos(a) * s; vy[i] += Math.sin(a) * s; }
    boom(); return;
  }
  if (k === "F2") { e.preventDefault(); S.muted = !S.muted; return; }
  if (k === "Backspace") { e.preventDefault(); setText(S.text.slice(0, -1)); return; }
  if (k.length === 1) {
    e.preventDefault();
    hideHint();
    const base = S.typed ? S.text : "";
    S.typed = true;
    if (base.length < 40) { setText(base + k); keyNote(k); }
  }
});
addEventListener("pointermove", e => { S.mx = e.clientX; S.my = e.clientY; });
addEventListener("pointerdown", e => {
  ensureAudio(); S.down = true; S.mx = e.clientX; S.my = e.clientY;
  S.shocks.push({ x: e.clientX, y: e.clientY, t0: S.time }); boom();
});
addEventListener("pointerup", () => S.down = false);
addEventListener("pointerleave", () => { S.mx = S.my = -999; });
addEventListener("resize", () => { resize(); });

/* ---------- simulation ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 16.667, 2.5); last = now;
  S.time += dt / 60;
  const t = S.time;
  const mx = S.mx, my = S.my, mode = S.mode;
  const cx = W / 2, cy = H / 2;
  S.shocks = S.shocks.filter(s => t - s.t0 < 1.4);

  // gravity mode: text holds briefly, then collapses
  const assemble = mode === 3 ? Math.max(0, 1 - (t - S.lastChange) / 3.2) : 1;
  const k = [.035, .012, .012, .05 * assemble, .008][mode];
  const damp = [.88, .92, .95, .985, .93][mode];
  const R = 150;

  for (let i = 0; i < N; i++) {
    let x = px[i], y = py[i], ax = (tx[i] - x) * k, ay = (ty[i] - y) * k;

    // pointer
    const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
    if (mode === 1) {
      const rr = R * 2.4;
      if (d2 < rr * rr && d2 > 1) {
        const d = Math.sqrt(d2), f = 1 - d / rr;
        ax += (-dx / d) * f * .9 + (-dy / d) * f * 1.1;
        ay += (-dy / d) * f * .9 + (dx / d) * f * 1.1;
      }
    } else if (d2 < R * R && d2 > 1) {
      const d = Math.sqrt(d2), f = (1 - d / R);
      const s = f * f * (mode === 4 ? 1.6 : 3);
      ax += (dx / d) * s; ay += (dy / d) * s;
    }

    // hold = vortex
    if (S.down) {
      const rr = 280;
      if (d2 < rr * rr && d2 > 1) {
        const d = Math.sqrt(d2), f = 1 - d / rr;
        ax += (-dy / d) * f * 1.6 - (dx / d) * f * .35;
        ay += (dx / d) * f * 1.6 - (dy / d) * f * .35;
      }
    }

    // shockwaves
    for (let s = 0; s < S.shocks.length; s++) {
      const sh = S.shocks[s], age = t - sh.t0;
      const sx = x - sh.x, sy = y - sh.y, sd = Math.sqrt(sx * sx + sy * sy) + .01;
      const ring = age * 700, off2 = Math.abs(sd - ring);
      if (off2 < 70) {
        const f = (1 - off2 / 70) * (1 - age / 1.4) * 5;
        ax += (sx / sd) * f; ay += (sy / sd) * f;
      }
    }

    // mode extras
    if (mode === 2) {
      const gx = x - cx, gy = y - cy, gd = Math.sqrt(gx * gx + gy * gy) + 1;
      ax += (-gy / gd) * .09; ay += (gx / gd) * .09;
    } else if (mode === 3) {
      ay += .3 * (1 - assemble);
    } else if (mode === 4) {
      const a = Math.sin(x * .007 + t * .8) * 3 + Math.cos(y * .009 - t * .6) * 3;
      ax += Math.cos(a) * .22; ay += Math.sin(a) * .22;
    }

    let nvx = (vx[i] + ax * dt) * damp, nvy = (vy[i] + ay * dt) * damp;
    x += nvx * dt; y += nvy * dt;

    if (mode === 3) {
      if (y > H - 2) { y = H - 2; nvy *= -.4; nvx *= .9; }
      if (x < 0) { x = 0; nvx *= -.5; } else if (x > W) { x = W; nvx *= -.5; }
    }
    px[i] = x; py[i] = y; vx[i] = nvx; vy[i] = nvy;
  }

  /* ---- draw ---- */
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(7,4,13,.2)";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  for (let h = 0; h < 8; h++) {
    ctx.fillStyle = colors[h];
    for (let i = h; i < N; i += 8) {
      const sp = Math.abs(vx[i]) + Math.abs(vy[i]);
      const s = 1.4 + (sp > 8 ? 1.6 : sp * .2);
      ctx.fillRect(px[i] - s / 2, py[i] - s / 2, s, s);
    }
  }

  // shock rings + cursor
  ctx.globalCompositeOperation = "source-over";
  for (const sh of S.shocks) {
    const age = t - sh.t0;
    ctx.strokeStyle = `rgba(255,255,255,${.5 * (1 - age / 1.4)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, age * 700, 0, 6.283); ctx.stroke();
  }
  if (S.mx > -900) {
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(S.mx, S.my, S.down ? 22 : 9, 0, 6.283); ctx.stroke();
  }
  requestAnimationFrame(frame);
}

/* ---------- boot ---------- */
async function boot() {
  buildColors();
  hud();
  try {
    await Promise.all(FONTS.map(f => document.fonts.load(f.css.replace("{s}", 100), "Aa")));
  } catch { /* fall back to system fonts */ }
  for (let i = 0; i < N; i++) { px[i] = rnd(0, innerWidth); py[i] = rnd(0, innerHeight); }
  resize();
  setText("HELLO", false);
  requestAnimationFrame(frame);
}
boot();
