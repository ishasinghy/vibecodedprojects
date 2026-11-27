(() => {
'use strict';

/* ───────────── palettes (cosine gradients: a + b*cos(2π(c*t+d))) ───────────── */
const PALETTES = [
  { name: 'nebula',    mood: 'a nebula remembers your name',      a:[.5,.5,.5], b:[.5,.5,.5], c:[1,1,1],     d:[.00,.33,.67] },
  { name: 'ember',     mood: 'the sun is dreaming of you',        a:[.5,.35,.3], b:[.5,.4,.3], c:[1,.9,.7],   d:[.00,.15,.20] },
  { name: 'abyss',     mood: 'deep water hums in blue',           a:[.2,.4,.55], b:[.3,.4,.45], c:[1,1,.8],   d:[.55,.70,.85] },
  { name: 'acid',      mood: 'colors that do not exist yet',      a:[.5,.5,.5], b:[.5,.5,.5], c:[2,1,0],     d:[.50,.20,.25] },
  { name: 'orchid',    mood: 'soft thunder, pink and violet',     a:[.55,.3,.55], b:[.45,.3,.45], c:[1,1,1],   d:[.80,.90,.30] },
  { name: 'glacier',   mood: 'silence, but luminous',             a:[.6,.75,.8], b:[.35,.3,.25], c:[1,1,1],   d:[.10,.25,.45] },
];

const WORDS = [
  'bloom','echo','drift','hum','tide','ember','soft static','yes','almost','listen','again','orbit',
  'petal','void','glow','sway','breathe','dissolve','remember','~','☾','∞','hush','spiral','unfold',
  'tender','signal','afterimage','pulse','weightless','fold','open','here','now','wander','halo'
];

/* ───────────── dom / gl ───────────── */
const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
const wordsEl = document.getElementById('words');
const moodEl = document.getElementById('mood');
const statEl = document.getElementById('stat');
const hudEl = document.getElementById('hud');
const gate = document.getElementById('gate');

const cursor = document.createElement('div');
cursor.id = 'cursor';
document.body.appendChild(cursor);

if (!gl) { document.body.innerHTML = '<p style="padding:2em;font-family:monospace">WebGL is required.</p>'; return; }

const MAXR = 16;
const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;
const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uT;
uniform vec4  uRip[${MAXR}];
uniform vec3  uWell;
uniform float uSym;
uniform float uWarp;
uniform vec3  uAudio;
uniform vec3  uPa, uPb, uPc, uPd;
uniform vec2  uMouse;

const float TAU = 6.28318530718;

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for(int i=0;i<5;i++){ v += a*noise(p); p = rot(.5)*p*2.02 + 7.3; a *= .5; }
  return v;
}
vec3 pal(float t){ return uPa + uPb*cos(TAU*(uPc*t + uPd)); }

void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  vec2 m  = (uMouse - .5*uRes) / uRes.y;
  vec2 p = uv;
  float t = uT;

  // gravity well: lens pull toward the held point
  vec2 wd = p - uWell.xy;
  float wr = length(wd);
  p -= wd * uWell.z * exp(-wr*2.8) * .85;
  float wellGlow = uWell.z * exp(-wr*5.);

  // ripples: each one bends space as it travels
  float rip = 0.;
  for(int i=0;i<${MAXR};i++){
    vec4 r = uRip[i];
    float age = t - r.z;
    if(r.w > 0. && age > 0. && age < 7.){
      vec2 d = p - r.xy;
      float dist = length(d);
      float front = age * .45;
      float band = exp(-pow((dist - front)*7., 2.));
      float w = sin(dist*38. - age*7.) * band * exp(-age*.45) * r.w;
      p += normalize(d + 1e-5) * w * .045;
      rip += w;
    }
  }

  // kaleidoscope
  float seg = TAU / uSym;
  float ang = atan(p.y, p.x) + t*.03;
  float rad = length(p);
  ang = abs(mod(ang, seg) - seg*.5);
  p = rad * vec2(cos(ang), sin(ang));

  // breathing zoom, audio-driven
  p *= 1.25 - uAudio.x*.35;
  p = rot(t*.05 + uWarp*.3) * p;

  // domain-warped fbm
  vec2 q = vec2(fbm(p*1.6 + t*.08), fbm(p*1.6 + vec2(5.2,1.3) - t*.07));
  vec2 r2 = vec2(fbm(p*2. + q*(2.+uWarp*2.) + vec2(1.7,9.2) + t*.1),
                 fbm(p*2. + q*(2.+uWarp*2.) + vec2(8.3,2.8) - t*.09));
  float f = fbm(p*1.8 + r2*(2.4 + uWarp*1.5));

  // iridescent bands
  float bands = sin(f*14. + t*.4 + rip*3. + uAudio.y*6.);
  float idx = f*1.4 + length(q)*.5 + t*.03 + rip*.15 + uAudio.z*.2;
  vec3 col = pal(idx);
  col *= .35 + .75*smoothstep(-1., 1., bands);

  // glowing filaments where bands cross zero
  float line = exp(-abs(bands)*9.);
  col += pal(idx + .3) * line * (.6 + uAudio.y*1.5);

  // ripple shimmer + well corona
  col += pal(idx + .55) * abs(rip) * .9;
  col += pal(.1 + t*.05) * wellGlow * 1.4;

  // soft halo around cursor
  float mh = exp(-length(uv - m)*7.);
  col += pal(idx + .8) * mh * .35;

  // vignette + grain
  col *= 1. - dot(uv,uv)*.9;
  col += (hash(gl_FragCoord.xy + t) - .5) * .05;
  col = pow(max(col, 0.), vec3(.92));

  gl_FragColor = vec4(col, 1.);
}`;

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);

const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const aLoc = gl.getAttribLocation(prog, 'a');
gl.enableVertexAttribArray(aLoc);
gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);

const U = {};
['uRes','uT','uRip','uWell','uSym','uWarp','uAudio','uPa','uPb','uPc','uPd','uMouse']
  .forEach(n => U[n] = gl.getUniformLocation(prog, n));

/* ───────────── state ───────────── */
const state = {
  t: 0, frozen: false, sym: 6, symSmooth: 6, warp: 0.4, warpSmooth: 0.4,
  mouse: { x: innerWidth/2, y: innerHeight/2 }, down: false, downAt: 0,
  well: { x: 0, y: 0, s: 0 },
  rip: new Float32Array(MAXR*4), ripI: 0,
  palI: 0, pal: JSON.parse(JSON.stringify(PALETTES[0])),
  audio: [0,0,0], lastInput: performance.now(), lastRipPos: null, started: false,
};

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener('resize', resize); resize();

const toWorld = (x, y) => [(x - innerWidth/2) / innerHeight, -(y - innerHeight/2) / innerHeight];

function addRipple(px, py, strength = 1) {
  const [x, y] = toWorld(px, py);
  const i = state.ripI++ % MAXR;
  state.rip.set([x, y, state.t, strength], i*4);
}

/* ───────────── audio ───────────── */
const SCALE = [0, 2, 4, 7, 9];            // major pentatonic
let ac, master, analyser, anaData, mic, micAnalyser, micData, drone;

function initAudio() {
  if (ac) return;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = .7;

  // lush feedback-delay "reverb"
  const dry = ac.createGain(); dry.gain.value = .7;
  const wet = ac.createGain(); wet.gain.value = .5;
  const d1 = ac.createDelay(2), d2 = ac.createDelay(2);
  d1.delayTime.value = .37; d2.delayTime.value = .53;
  const fb = ac.createGain(); fb.gain.value = .5;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
  const fx = ac.createGain();
  fx.connect(d1); fx.connect(d2);
  d1.connect(lp); d2.connect(lp); lp.connect(fb); fb.connect(d1); fb.connect(d2);
  lp.connect(wet);
  fx.connect(dry);
  dry.connect(master); wet.connect(master);

  analyser = ac.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = .8;
  anaData = new Uint8Array(analyser.frequencyBinCount);
  master.connect(analyser); master.connect(ac.destination);

  state.fx = fx;

  // evolving drone
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 6;
  const g = ac.createGain(); g.gain.value = .0;
  g.gain.linearRampToValueAtTime(.12, ac.currentTime + 4);
  [55, 55.4, 82.5, 110.3].forEach((fr, i) => {
    const o = ac.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = fr;
    const og = ac.createGain(); og.gain.value = i < 2 ? .5 : .25;
    o.connect(og); og.connect(f); o.start();
  });
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.frequency.value = .07; lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  f.connect(g); g.connect(fx);
  drone = { f };
}

function note(px, py, vel = 1) {
  if (!ac) return;
  const nx = px / innerWidth, ny = 1 - py / innerHeight;
  const step = Math.floor(nx * 10);
  const deg = SCALE[step % 5] + 12 * Math.floor(step / 5);
  const base = 220 * Math.pow(2, (deg + Math.floor(ny * 2) * 12 - 12) / 12);
  const now = ac.currentTime;
  const out = ac.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(.35 * vel, now + .01);
  out.gain.exponentialRampToValueAtTime(.0008, now + 2.4);
  const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  if (pan) { pan.pan.value = nx * 2 - 1; out.connect(pan); pan.connect(state.fx); } else out.connect(state.fx);
  // FM bell
  const car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain();
  car.frequency.value = base; mod.frequency.value = base * 3.01;
  mg.gain.setValueAtTime(base * 2.2, now); mg.gain.exponentialRampToValueAtTime(1, now + 1.6);
  mod.connect(mg); mg.connect(car.frequency); car.connect(out);
  car.start(now); mod.start(now); car.stop(now + 2.6); mod.stop(now + 2.6);
}

function sweep(up) {
  if (!ac) return;
  const now = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(up ? 80 : 900, now);
  o.frequency.exponentialRampToValueAtTime(up ? 900 : 60, now + .9);
  g.gain.setValueAtTime(.0001, now); g.gain.linearRampToValueAtTime(.22, now + .1);
  g.gain.exponentialRampToValueAtTime(.0001, now + 1.2);
  o.connect(g); g.connect(state.fx); o.start(now); o.stop(now + 1.3);
}

async function toggleMic() {
  if (!ac) return;
  if (mic) { mic.getTracks().forEach(t => t.stop()); mic = null; micAnalyser = null; flashStat('mic off'); return; }
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    const src = ac.createMediaStreamSource(mic);
    micAnalyser = ac.createAnalyser(); micAnalyser.fftSize = 512; micAnalyser.smoothingTimeConstant = .75;
    micData = new Uint8Array(micAnalyser.frequencyBinCount);
    src.connect(micAnalyser);   // analysed only, never played back (no feedback)
    flashStat('listening…');
  } catch { flashStat('mic unavailable'); }
}

function readAudio() {
  let tgt = [0, 0, 0];
  const bands = (an, data) => {
    an.getByteFrequencyData(data);
    const n = data.length, avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += data[i]; return s / ((b - a) * 255); };
    return [avg(0, n*.06|0 || 1), avg(n*.06|0, n*.3|0), avg(n*.3|0, n*.8|0)];
  };
  if (analyser) { const a = bands(analyser, anaData); tgt = tgt.map((v, i) => Math.max(v, a[i]*2)); }
  if (micAnalyser) { const a = bands(micAnalyser, micData); tgt = tgt.map((v, i) => Math.max(v, a[i]*3)); }
  for (let i = 0; i < 3; i++) state.audio[i] += (Math.min(tgt[i], 1) - state.audio[i]) * .2;
}

/* ───────────── words ───────────── */
function spawnWord(x, y, text) {
  const el = document.createElement('div');
  el.className = 'word' + (Math.random() < .3 ? ' alt' : Math.random() < .25 ? ' bold' : '');
  el.textContent = text || WORDS[Math.random() * WORDS.length | 0];
  const size = 18 + Math.random() * 64;
  el.style.cssText = `left:${x}px;top:${y}px;font-size:${size}px;--life:${3 + Math.random()*3}s;` +
    `--dx:${(Math.random()-.5)*240}px;--dy:${-60 - Math.random()*200}px;--r0:${(Math.random()-.5)*20}deg;--r1:${(Math.random()-.5)*50}deg`;
  wordsEl.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

/* ───────────── palettes / mood ───────────── */
let moodTimer;
function setPalette(i) {
  state.palI = (i + PALETTES.length) % PALETTES.length;
  moodEl.textContent = PALETTES[state.palI].mood;
  moodEl.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: .85, filter: 'blur(0)' }], { duration: 900, fill: 'forwards' });
  clearTimeout(moodTimer);
}
function lerpPalette(dt) {
  const target = PALETTES[state.palI], k = 1 - Math.exp(-dt * 2.2);
  for (const key of ['a', 'b', 'c', 'd']) for (let i = 0; i < 3; i++) state.pal[key][i] += (target[key][i] - state.pal[key][i]) * k;
}
function flashStat(msg) { statEl.textContent = msg; clearTimeout(flashStat.t); flashStat.t = setTimeout(updateStat, 1800); }
function updateStat() { statEl.textContent = `sym ${state.sym} · ${PALETTES[state.palI].name}${state.frozen ? ' · frozen' : ''}${mic ? ' · mic' : ''}`; }

/* ───────────── input ───────────── */
function wake() { state.lastInput = performance.now(); }

addEventListener('pointermove', e => {
  state.mouse.x = e.clientX; state.mouse.y = e.clientY;
  cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  wake();
  if (state.down) {
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    state.well.x = wx; state.well.y = wy;
  }
  const lp = state.lastRipPos;
  if (!lp || Math.hypot(e.clientX - lp[0], e.clientY - lp[1]) > 70) {
    if (e.buttons || state.down) {
      addRipple(e.clientX, e.clientY, .55);
      if (Math.random() < .35) note(e.clientX, e.clientY, .35);
      if (Math.random() < .07) spawnWord(e.clientX, e.clientY);
    }
    state.lastRipPos = [e.clientX, e.clientY];
  }
});

addEventListener('pointerdown', e => {
  if (gate && !gate.classList.contains('gone')) return;
  state.down = true; state.downAt = performance.now(); cursor.classList.add('down');
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  state.well.x = wx; state.well.y = wy;
  addRipple(e.clientX, e.clientY, 1.3);
  note(e.clientX, e.clientY, 1);
  spawnWord(e.clientX, e.clientY);
  wake();
});
addEventListener('pointerup', e => {
  if (!state.down) return;
  state.down = false; cursor.classList.remove('down');
  const held = (performance.now() - state.downAt) / 1000;
  if (held > .35) {              // release the well as a shockwave
    addRipple(e.clientX, e.clientY, Math.min(2.6, 1 + held));
    sweep(false);
    for (let i = 0; i < 3; i++) setTimeout(() => note(e.clientX + (Math.random()-.5)*300, e.clientY + (Math.random()-.5)*300, .6), i*90);
    spawnWord(e.clientX, e.clientY, WORDS[Math.random()*WORDS.length|0]);
  }
});
addEventListener('wheel', e => {
  state.warp = Math.min(3, Math.max(0, state.warp + e.deltaY * .0015));
  flashStat(`warp ${state.warp.toFixed(2)}`); wake();
}, { passive: true });

addEventListener('keydown', e => {
  if (gate && !gate.classList.contains('gone')) return;
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '6') { setPalette(+k - 1); note(innerWidth*.3 + +k*60, innerHeight*.4, .6); updateStat(); }
  else if (e.key === 'ArrowRight') { state.sym = Math.min(14, state.sym + 1); updateStat(); note(innerWidth*.7, innerHeight*.3, .6); }
  else if (e.key === 'ArrowLeft')  { state.sym = Math.max(1, state.sym - 1); updateStat(); note(innerWidth*.2, innerHeight*.3, .6); }
  else if (k === ' ') { e.preventDefault(); state.frozen = !state.frozen; sweep(!state.frozen); updateStat(); }
  else if (k === 'm') toggleMic();
  else if (k === 'h') hudEl.classList.toggle('off');
  else if (k === 'r') dream();
  else if (k === 's') saveFrame();
  wake();
});

function dream() {
  setPalette(Math.random() * PALETTES.length | 0);
  state.sym = 2 + (Math.random() * 10 | 0);
  state.warp = Math.random() * 2.5;
  for (let i = 0; i < 6; i++) setTimeout(() => {
    const x = Math.random()*innerWidth, y = Math.random()*innerHeight;
    addRipple(x, y, .8 + Math.random()); note(x, y, .7);
    if (i % 2 === 0) spawnWord(x, y);
  }, i * 130);
  sweep(true); updateStat();
}

function saveFrame() {
  canvas.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `echobloom-${Date.now()}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  flashStat('frame saved');
}

document.getElementById('enter').addEventListener('click', () => {
  initAudio(); if (ac.state === 'suspended') ac.resume();
  gate.classList.add('gone'); state.started = true;
  setPalette(0); updateStat();
  setTimeout(dream, 500);
});

/* ───────────── loop ───────────── */
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  readAudio();
  const boost = 1 + state.audio[0] * 1.5;
  if (!state.frozen) state.t += dt * boost;

  // smooth parameters
  state.symSmooth += (state.sym - state.symSmooth) * (1 - Math.exp(-dt * 6));
  state.warpSmooth += (state.warp - state.warpSmooth) * (1 - Math.exp(-dt * 4));
  const wTarget = state.down ? Math.min(1.6, (now - state.downAt) / 700) : 0;
  state.well.s += (wTarget - state.well.s) * (1 - Math.exp(-dt * (state.down ? 3 : 8)));
  lerpPalette(dt);

  // idle life: the bloom sings to itself
  if (state.started && now - state.lastInput > 4000 && Math.random() < dt * .8) {
    const x = Math.random()*innerWidth, y = Math.random()*innerHeight;
    addRipple(x, y, .7); note(x, y, .4);
    if (Math.random() < .4) spawnWord(x, y);
  }

  // drone follows cursor
  if (drone) drone.f.frequency.setTargetAtTime(200 + (1 - state.mouse.y / innerHeight) * 1400, ac.currentTime, .3);

  gl.uniform2f(U.uRes, canvas.width, canvas.height);
  gl.uniform1f(U.uT, state.t);
  gl.uniform4fv(U.uRip, state.rip);
  gl.uniform3f(U.uWell, state.well.x, state.well.y, state.well.s);
  gl.uniform1f(U.uSym, Math.max(1, state.symSmooth));
  gl.uniform1f(U.uWarp, state.warpSmooth);
  gl.uniform3f(U.uAudio, state.audio[0], state.audio[1], state.audio[2]);
  gl.uniform3fv(U.uPa, state.pal.a); gl.uniform3fv(U.uPb, state.pal.b);
  gl.uniform3fv(U.uPc, state.pal.c); gl.uniform3fv(U.uPd, state.pal.d);
  gl.uniform2f(U.uMouse, state.mouse.x * canvas.width / innerWidth, (innerHeight - state.mouse.y) * canvas.height / innerHeight);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  requestAnimationFrame(frame);
}
setPalette(0);
requestAnimationFrame(frame);
})();
