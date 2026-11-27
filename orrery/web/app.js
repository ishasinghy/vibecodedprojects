"use strict";

/* ORRERY — a gravity music box.
   A central sun pulls planets. A rotating beam sweeps like a clock hand;
   each time it crosses a planet, that planet rings. Pitch = orbital radius
   (inner = high, outer = low) quantised to a scale. Sling planets to compose. */

/* ---------- canvas ---------- */
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1, CX = 0, CY = 0, SCALE_PX = 1;

function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  CX = W / 2; CY = H / 2;
  SCALE_PX = Math.min(W, H) / 2;
  ctx.fillStyle = "#060709"; ctx.fillRect(0, 0, W, H);
}
addEventListener("resize", resize);

/* ---------- music ---------- */
const SCALES = [
  { name: "pentatonic", steps: [0, 2, 4, 7, 9] },
  { name: "dorian",     steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: "hirajoshi",  steps: [0, 2, 3, 7, 8] },
  { name: "whole tone", steps: [0, 2, 4, 6, 8, 10] },
];
const ROOT = 98; // G2
function freqFor(radius, scale) {
  // radius in 0..1 of screen half-size; inner = high pitch
  const steps = scale.steps;
  const total = steps.length * 4;                          // four octaves
  const idx = Math.max(0, Math.min(total - 1, Math.floor((1 - Math.min(radius, 1)) * total)));
  const semis = steps[idx % steps.length] + 12 * Math.floor(idx / steps.length);
  return ROOT * Math.pow(2, semis / 12);
}

/* ---------- audio ---------- */
let ac = null, master = null, muted = false;
function initAudio() {
  if (ac) return;
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = .55;
  const d = ac.createDelay(2); d.delayTime.value = .55;
  const fb = ac.createGain(); fb.gain.value = .42;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
  d.connect(fb); fb.connect(lp); lp.connect(d);
  const wet = ac.createGain(); wet.gain.value = .5;
  master.connect(ac.destination); master.connect(d); d.connect(wet); wet.connect(ac.destination);
}
// bell: inharmonic partials with independent decays
function bell(freq, vel, pan) {
  if (!ac || muted) return;
  const t = ac.currentTime;
  const out = ac.createGain(); out.gain.value = vel;
  let node = out;
  if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; out.connect(p); node = p; }
  node.connect(master);
  [[1, 1, 2.6], [2.76, .35, 1.6], [5.4, .16, .9], [8.93, .08, .5]].forEach(([m, a, dec]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .004);
    g.gain.exponentialRampToValueAtTime(.0004, t + dec);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + .05);
  });
}
function thud(vel) {
  if (!ac || muted) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(30, t + .5);
  g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(.0005, t + .6);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + .65);
}

/* ---------- state ---------- */
const S = {
  planets: [], sunMass: 1, tempo: 1, scale: 0, trails: true, paused: false, started: false,
  beam: -Math.PI / 2, sling: null, sel: null, time: 0, shakes: 0,
};
const HUES = [345, 28, 48, 150, 190, 230, 275, 310];
let hueIdx = 0;
const G = 1;                       // in screen-half-size units: v_circ(r) = sqrt(G*M/r)
const rnd = (a, b) => a + Math.random() * (b - a);

function mkPlanet(x, y, vx, vy) {
  const hue = HUES[hueIdx++ % HUES.length];
  return {
    x, y, vx, vy, hue, size: rnd(3.5, 7), flash: 0,
    ring: 0,
  };
}
// positions in normalised units: (0,0)=sun, 1 = SCALE_PX
function circular(r, ang, dir = 1) {
  const v = Math.sqrt(G * S.sunMass / r) * dir;
  return mkPlanet(Math.cos(ang) * r, Math.sin(ang) * r, -Math.sin(ang) * v, Math.cos(ang) * v);
}
function newSystem(kind) {
  S.planets = []; hueIdx = 0;
  const radii = kind === 0 ? [.18, .3, .42, .56, .7, .84]
              : kind === 1 ? [.25, .27, .5, .52, .75, .77]
              :              [.2, .35, .5, .65, .8, .9];
  radii.forEach((r, i) => {
    const p = circular(r, rnd(0, 6.283), kind === 2 && i % 2 ? -1 : 1);
    if (kind === 1) { p.vx *= rnd(.85, 1.1); p.vy *= rnd(.85, 1.1); }
    S.planets.push(p);
  });
}

/* ---------- toast / hud ---------- */
const toastEl = document.getElementById("toast"), infoEl = document.getElementById("info");
function toast(t) {
  toastEl.textContent = t; toastEl.classList.remove("show"); void toastEl.offsetWidth; toastEl.classList.add("show");
}
function hud() {
  infoEl.textContent = `${SCALES[S.scale].name} · tempo ${S.tempo.toFixed(2)} · sun ${S.sunMass.toFixed(2)} · ${S.planets.length} bodies`;
}

/* ---------- input ---------- */
const toNorm = (x, y) => [(x - CX) / SCALE_PX, (y - CY) / SCALE_PX];
function pickPlanet(nx, ny) {
  let best = null, bd = 28 / SCALE_PX;
  for (const p of S.planets) { const d = Math.hypot(p.x - nx, p.y - ny); if (d < bd) { bd = d; best = p; } }
  return best;
}
function begin() {
  if (S.started) return;
  S.started = true;
  document.getElementById("intro").classList.add("gone");
  initAudio();
}
addEventListener("pointerdown", e => {
  begin(); if (ac && ac.state === "suspended") ac.resume();
  const [nx, ny] = toNorm(e.clientX, e.clientY);
  const hit = pickPlanet(nx, ny);
  if (hit) { S.sel = hit; hit.ring = 1; return; }
  S.sel = null;
  S.sling = { x0: nx, y0: ny, x1: nx, y1: ny };
});
addEventListener("pointermove", e => {
  if (S.sling) { const [nx, ny] = toNorm(e.clientX, e.clientY); S.sling.x1 = nx; S.sling.y1 = ny; }
});
addEventListener("pointerup", () => {
  const s = S.sling; S.sling = null;
  if (!s) return;
  const dx = s.x0 - s.x1, dy = s.y0 - s.y1;           // pull back = launch forward
  if (Math.hypot(dx, dy) < .02) return;
  if (Math.hypot(s.x0, s.y0) < .06) return;           // too close to the sun
  const p = mkPlanet(s.x0, s.y0, dx * .9, dy * .9);
  S.planets.push(p); S.sel = p;
  if (S.planets.length > 24) S.planets.shift();
  hud(); thud(.25);
});
addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k >= "1" && k <= "4") { S.scale = +k - 1; toast(SCALES[S.scale].name); hud(); }
  else if (k === "arrowup")    { S.tempo = Math.min(3, S.tempo * 1.15); hud(); }
  else if (k === "arrowdown")  { S.tempo = Math.max(.25, S.tempo / 1.15); hud(); }
  else if (k === "arrowright") { S.sunMass = Math.min(4, S.sunMass * 1.15); hud(); }
  else if (k === "arrowleft")  { S.sunMass = Math.max(.25, S.sunMass / 1.15); hud(); }
  else if (k === "t") { S.trails = !S.trails; toast(S.trails ? "trails" : "clean"); }
  else if (k === "r") { begin(); newSystem(S.shakes++ % 3); toast(["orbits", "pairs", "retrograde"][(S.shakes - 1) % 3]); hud(); }
  else if (k === " ") { e.preventDefault(); S.paused = !S.paused; toast(S.paused ? "stillness" : "motion"); }
  else if (k === "m") { muted = !muted; toast(muted ? "silence" : "sound"); }
  else if (k === "h") document.body.classList.toggle("hide");
  else if (k === "delete" || k === "backspace") {
    if (S.sel) { S.planets = S.planets.filter(p => p !== S.sel); S.sel = null; hud(); }
  }
});

/* ---------- physics ---------- */
const SUB = 6;
function step(dt) {
  const h = dt / SUB;
  const soft = .0025;
  for (let s = 0; s < SUB; s++) {
    for (const p of S.planets) {
      const r2 = p.x * p.x + p.y * p.y + soft;
      const inv = G * S.sunMass / (r2 * Math.sqrt(r2));
      p.vx -= p.x * inv * h; p.vy -= p.y * inv * h;
    }
    // light planet-planet attraction so close passes bend each other
    for (let i = 0; i < S.planets.length; i++) for (let j = i + 1; j < S.planets.length; j++) {
      const a = S.planets[i], b = S.planets[j];
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy + .002, inv = .004 / (d2 * Math.sqrt(d2));
      a.vx += dx * inv * h; a.vy += dy * inv * h; b.vx -= dx * inv * h; b.vy -= dy * inv * h;
    }
    for (const p of S.planets) { p.x += p.vx * h; p.y += p.vy * h; }
  }
  // sun swallows near planets; far escapees get removed
  for (let i = S.planets.length - 1; i >= 0; i--) {
    const p = S.planets[i], r = Math.hypot(p.x, p.y);
    if (r < .035) { thud(.5); if (S.sel === p) S.sel = null; S.planets.splice(i, 1); sunFlash = 1; hud(); }
    else if (r > 3.2) { if (S.sel === p) S.sel = null; S.planets.splice(i, 1); hud(); }
  }
}
let sunFlash = 0;

function sweep(dt) {
  const TAU = Math.PI * 2;
  const delta = dt * S.tempo * 1.1;                    // ~5.7s per revolution at tempo 1
  const prev = S.beam;
  S.beam += delta;
  for (const p of S.planets) {
    // crossed if the planet sits within the arc the beam just swept
    const ahead = ((Math.atan2(p.y, p.x) - prev) % TAU + TAU) % TAU;
    if (ahead < delta) {
      const r = Math.hypot(p.x, p.y);
      bell(freqFor(r, SCALES[S.scale]), Math.min(.5, .15 + p.size * .04), Math.max(-1, Math.min(1, p.x / 1.2)));
      p.flash = 1;
    }
  }
}

/* ---------- render ---------- */
function toPx(x, y) { return [CX + x * SCALE_PX, CY + y * SCALE_PX]; }

function render() {
  // trail persistence
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = S.trails ? "rgba(6,7,9,.14)" : "rgba(6,7,9,1)";
  ctx.fillRect(0, 0, W, H);

  // scale rings: one per scale degree band
  ctx.lineWidth = 1;
  const bands = SCALES[S.scale].steps.length * 4;
  for (let i = 1; i < bands; i++) {
    const r = (1 - i / bands) * SCALE_PX;
    ctx.strokeStyle = `rgba(232,226,208,${i % SCALES[S.scale].steps.length === 0 ? .1 : .035})`;
    ctx.beginPath(); ctx.arc(CX, CY, r, 0, 6.283); ctx.stroke();
  }

  // beam: a fading wedge behind the leading edge
  const R = Math.max(W, H);
  for (let i = 0; i < 18; i++) {
    const a = S.beam - i * .035;
    ctx.strokeStyle = `rgba(255,236,190,${.28 * (1 - i / 18)})`;
    ctx.lineWidth = i === 0 ? 1.6 : 1.2;
    ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R); ctx.stroke();
  }

  // sun
  sunFlash *= .93;
  const pulse = 1 + .06 * Math.sin(S.time * 3);
  const sr = (12 + S.sunMass * 5) * pulse;
  const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, sr * 5);
  g.addColorStop(0, `rgba(255,240,200,${.9 + sunFlash * .1})`);
  g.addColorStop(.18, "rgba(255,190,90,.5)"); g.addColorStop(1, "rgba(255,120,40,0)");
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, sr * 5 * (1 + sunFlash * .6), 0, 6.283); ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#fff6dd"; ctx.beginPath(); ctx.arc(CX, CY, sr * .55, 0, 6.283); ctx.fill();

  // planets
  for (const p of S.planets) {
    const [x, y] = toPx(p.x, p.y);
    p.flash *= .92; p.ring *= .94;
    const spd = Math.hypot(p.vx, p.vy);
    const col = `hsl(${p.hue} 85% ${58 + p.flash * 25}%)`;
    ctx.globalCompositeOperation = "lighter";
    // ring pulse when it sounds
    if (p.flash > .05) {
      ctx.strokeStyle = `hsla(${p.hue} 90% 70% / ${p.flash * .7})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, p.size + (1 - p.flash) * 38, 0, 6.283); ctx.stroke();
    }
    const gr = ctx.createRadialGradient(x, y, 0, x, y, p.size * 4 + p.flash * 14);
    gr.addColorStop(0, `hsla(${p.hue} 90% 65% / ${.55 + p.flash * .4})`); gr.addColorStop(1, `hsla(${p.hue} 90% 50% / 0)`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, p.size * 4 + p.flash * 14, 0, 6.283); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, p.size * (1 + p.flash * .35), 0, 6.283); ctx.fill();
    if (p === S.sel || p.ring > .05) {
      ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(x, y, p.size + 9, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // sling: rubber band + predicted path
  if (S.sling) {
    const s = S.sling, [x0, y0] = toPx(s.x0, s.y0), [x1, y1] = toPx(s.x1, s.y1);
    ctx.strokeStyle = "rgba(232,226,208,.6)"; ctx.lineWidth = 1.2; ctx.setLineDash([2, 5]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#e8e2d0"; ctx.beginPath(); ctx.arc(x0, y0, 4, 0, 6.283); ctx.fill();
    // predict
    let px = s.x0, py = s.y0, vx = (s.x0 - s.x1) * .9, vy = (s.y0 - s.y1) * .9;
    ctx.strokeStyle = "rgba(255,236,190,.45)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0);
    for (let i = 0; i < 260; i++) {
      const r2 = px * px + py * py + .0025, inv = G * S.sunMass / (r2 * Math.sqrt(r2));
      vx -= px * inv * .012; vy -= py * inv * .012; px += vx * .012; py += vy * .012;
      if (r2 < .0012) break;
      const [qx, qy] = toPx(px, py); ctx.lineTo(qx, qy);
    }
    ctx.stroke();
  }
}

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, .05); last = now;
  if (!S.paused) {
    S.time += dt;
    step(dt * S.tempo * .35);
    sweep(dt);
  }
  render();
  requestAnimationFrame(frame);
}

resize();
newSystem(0);
hud();
requestAnimationFrame(frame);
