"use strict";

/* ---------- shader ---------- */
const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform vec2  uMouse;     // -1..1 smoothed
uniform float uDepth;
uniform float uMode;
uniform float uFacets;
uniform float uHue;
uniform vec3  uRip[8];    // x, y, birth time
const float PI = 3.14159265;
const float TAU = 6.2831853;

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p+17.17)); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){
  float a=.5, s=0.;
  for(int i=0;i<5;i++){ s+=a*noise(p); p=rot(.5)*p*2.02+3.1; a*=.5; }
  return s;
}
vec3 pal(float t){
  // iq cosine palette, hue shifts the phase
  return .5 + .5*cos(TAU*(t + vec3(0., .33, .67) + uHue));
}
vec2 kaleido(vec2 p, float n){
  float a = atan(p.y,p.x), r = length(p);
  float seg = TAU/n;
  a = mod(a, seg); a = abs(a - seg*.5);
  return r*vec2(cos(a), sin(a));
}

void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / min(uRes.x, uRes.y);
  float t = uTime;

  // ripples displace space
  float ring = 0.;
  for(int i=0;i<8;i++){
    vec3 r = uRip[i];
    float age = t - r.z;
    if(r.z > 0. && age > 0. && age < 6.){
      vec2 d = uv - r.xy;
      float l = length(d);
      float front = age*.45;
      float w = exp(-pow((l-front)*9., 2.)) * exp(-age*.7);
      uv += normalize(d+1e-4) * w * .09 * sin(l*40. - age*10.);
      ring += w;
    }
  }

  // mouse bends gravity
  vec2 m = uMouse*.5;
  vec2 q = uv - m;
  float md = length(q);
  uv += q * (.22 / (md*md*8. + 1.)) ;

  vec3 col = vec3(0.);
  float fall = uDepth;

  if(uMode < .5){
    // 0 · KALEIDO BLOOM
    vec2 p = uv * rot(t*.05 + fall*.3);
    p = kaleido(p, uFacets);
    p *= 1.6 + .5*sin(fall*.5);
    vec2 w = vec2(fbm(p*2.+t*.1), fbm(p*2.+7.-t*.12));
    vec2 z = p + (w-.5)*1.8;
    float f = fbm(z*3. + fall*.4);
    float lines = abs(sin(f*18. + t*.6));
    lines = smoothstep(.0, .35, lines);
    col = pal(f*1.2 + length(p)*.4 - t*.04);
    col *= mix(1.6, .12, lines);
    col += pal(f+.5)*pow(1.-lines,6.)*1.3;
  } else if(uMode < 1.5){
    // 1 · LIQUID MERCURY (thin-film iridescence on a warped height field)
    vec2 p = uv*1.6;
    p = mix(p, kaleido(p, uFacets), .55);
    float h = 0.;
    vec2 w = p;
    for(int i=0;i<4;i++){
      w += .7*vec2(fbm(w*1.3 + t*.08 + fall*.2), fbm(w*1.3 - t*.07 + 5.));
      w = rot(.6) * w;
    }
    h = fbm(w*1.1);
    vec2 e = vec2(.01,0.);
    float hx = fbm((w+e.xy)*1.1) - h;
    float hy = fbm((w+e.yx)*1.1) - h;
    vec3 n = normalize(vec3(-hx*40., -hy*40., 1.));
    float fres = pow(1.-n.z, 1.6);
    vec3 L = normalize(vec3(m*2.-.3, .8));
    float spec = pow(max(dot(reflect(-L,n), vec3(0,0,1)), 0.), 40.);
    col = pal(h*2.5 + fres*1.5 + fall*.1)*(.25+fres*1.4) + spec*vec3(1.);
    col = mix(vec3(.02,.01,.04), col, smoothstep(.1,.5,h+fres*.3));
  } else if(uMode < 2.5){
    // 2 · MOIRE TUNNEL
    vec2 p = uv;
    float r = length(p), a = atan(p.y,p.x);
    float z = 1./(r+.12) + fall*.8 + t*.35;
    float seg = uFacets;
    float k = a/TAU*seg*2. + sin(z*.7)*.6 + t*.1;
    float g1 = abs(sin(z*9.))*abs(sin(k*PI*2.));
    float g2 = abs(sin(z*9.4 + k*3.))*abs(sin(a*seg + z));
    float moire = abs(g1 - g2);
    col = pal(z*.08 + moire*.5) * pow(moire, .6) * 1.8;
    col += pal(z*.05+.3) * smoothstep(.0,.8,.12/(r+.02)) * .55;
    col *= smoothstep(.0, .25, r);
  } else {
    // 3 · VEIN CELLS (animated voronoi with glowing borders)
    vec2 p = uv*(3.2 + .8*sin(fall*.4));
    p = mix(p, kaleido(p, uFacets)*1.2, .35);
    p += .35*vec2(fbm(p+t*.1), fbm(p-t*.1+4.));
    vec2 ip = floor(p), fp = fract(p);
    float d1=8., d2=8.; vec2 id=vec2(0.);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 g = vec2(float(i),float(j));
      vec2 o = hash2(ip+g);
      o = .5 + .5*sin(t*.6 + TAU*o);
      float d = length(g + o - fp);
      if(d<d1){ d2=d1; d1=d; id=ip+g; } else if(d<d2){ d2=d; }
    }
    float edge = d2-d1;
    float vein = 1. - smoothstep(.0,.14,edge);
    col = pal(hash(id)*.6 + t*.02) * (.18 + .9*(1.-d1));
    col += pal(hash(id)+.5) * vein * 2.2;
    col *= .75 + .25*sin(d1*20. - t*2.);
  }

  // ripple glow
  col += pal(ring*2.+t*.1) * ring * .55;
  // chromatic edge, vignette, grain
  float vg = smoothstep(1.35, .25, length((gl_FragCoord.xy-.5*uRes)/uRes.y));
  col *= vg;
  col = pow(col, vec3(.92));
  col += (hash(gl_FragCoord.xy + t) - .5) * .05;
  gl_FragColor = vec4(col, 1.);
}
`;

/* ---------- gl setup ---------- */
const canvas = document.getElementById("gl");
const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "high-performance" });
if (!gl) { document.body.innerHTML = "<p style='padding:40px;font-family:monospace'>WebGL is required.</p>"; throw new Error("no webgl"); }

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
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "p");
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

const U = {};
["uRes", "uTime", "uMouse", "uDepth", "uMode", "uFacets", "uHue", "uRip"].forEach(n => U[n] = gl.getUniformLocation(prog, n));

/* ---------- state ---------- */
const MODES = ["kaleido bloom", "liquid mercury", "moiré tunnel", "vein cells"];
const state = {
  mode: 0, facets: 7, hue: 0, depth: 0, depthTarget: 0,
  mouse: [0, 0], mouseTarget: [0, 0], time: 0, speed: 1, speedTarget: 1,
  started: false, down: false,
};
const ripples = new Float32Array(24);
let ripIdx = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener("resize", resize); resize();

function setMode(i) {
  state.mode = i;
  const el = document.getElementById("mode-name");
  el.textContent = `${i + 1} · ${MODES[i]}`;
  spawnWord(MODES[i], innerWidth / 2, innerHeight / 2, true);
}

/* ---------- floating words ---------- */
const LEXICON = [
  "remember", "undertow", "halcyon", "static", "bloom", "echo", "lucid", "vertigo", "ferrofluid", "tessellate",
  "nowhere", "again", "soft machine", "afterimage", "orbit", "unspool", "tidal", "hum", "oracle", "glass", "∞", "◌", "✦",
  "you were here", "slow down", "fall upward", "listen", "exhale", "prism", "murmur", "wake", "dissolve",
];
const FONTS = [
  "'Unbounded', sans-serif", "'Syne', sans-serif", "'Fraunces', serif", "'Space Mono', monospace",
  "'Monoton', cursive", "'Rubik Glitch', system-ui",
];
const wordsEl = document.getElementById("words");
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

function spawnWord(text, x, y, big = false) {
  const d = document.createElement("div");
  d.className = "word";
  d.textContent = text;
  const f = pick(FONTS);
  d.style.fontFamily = f;
  d.style.fontStyle = f.includes("Fraunces") ? "italic" : "normal";
  d.style.fontWeight = f.includes("Unbounded") ? (Math.random() < .5 ? 200 : 900) : "";
  d.style.fontSize = (big ? rnd(48, 96) : rnd(18, 64)) + "px";
  d.style.left = x + "px"; d.style.top = y + "px";
  d.style.setProperty("--dur", rnd(3.5, 6.5) + "s");
  d.style.setProperty("--dx", rnd(-140, 140) + "px");
  d.style.setProperty("--dy", rnd(-180, -40) + "px");
  d.style.setProperty("--r0", rnd(-14, 14) + "deg");
  d.style.setProperty("--r1", rnd(-30, 30) + "deg");
  d.style.setProperty("--ls", rnd(-.02, .3) + "em");
  wordsEl.appendChild(d);
  d.addEventListener("animationend", () => d.remove());
  while (wordsEl.children.length > 24) wordsEl.firstChild.remove();
}

/* ---------- audio ---------- */
let ac = null, master = null, muted = false, drone = null;
const SCALE = [0, 2, 4, 7, 9]; // pentatonic

function initAudio() {
  if (ac) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ac.createGain(); master.gain.value = .5;
  const delay = ac.createDelay(1.5); delay.delayTime.value = .42;
  const fb = ac.createGain(); fb.gain.value = .45;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2400;
  delay.connect(fb); fb.connect(lp); lp.connect(delay);
  master.connect(ac.destination);
  master.connect(delay); delay.connect(ac.destination);

  // slow drone chord
  drone = ac.createGain(); drone.gain.value = 0; drone.connect(master);
  [55, 82.41, 110.5, 164.8].forEach((f, i) => {
    const o = ac.createOscillator(); o.type = i % 2 ? "sine" : "triangle"; o.frequency.value = f;
    const l = ac.createOscillator(); l.frequency.value = .05 + i * .03;
    const lg = ac.createGain(); lg.gain.value = f * .004;
    l.connect(lg); lg.connect(o.frequency); o.connect(drone); o.start(); l.start();
  });
  drone.gain.linearRampToValueAtTime(.12, ac.currentTime + 4);
}

function note(nx, ny) {
  if (!ac || muted) return;
  const deg = Math.floor(nx * 10);
  const oct = Math.floor(deg / 5);
  const semis = SCALE[deg % 5] + 12 * oct + (state.mode * 2);
  const freq = 220 * Math.pow(2, semis / 12);
  const t = ac.currentTime;
  const o = ac.createOscillator(); o.type = "sine"; o.frequency.value = freq;
  const o2 = ac.createOscillator(); o2.type = "triangle"; o2.frequency.value = freq * 2.003;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(.22, t + .01);
  g.gain.exponentialRampToValueAtTime(.0005, t + 2.4);
  const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  if (pan) { pan.pan.value = nx * 2 - 1; o.connect(g); o2.connect(g); g.connect(pan); pan.connect(master); }
  else { o.connect(g); o2.connect(g); g.connect(master); }
  o.start(t); o2.start(t); o.stop(t + 2.5); o2.stop(t + 2.5);
}

/* ---------- input ---------- */
function toUV(cx, cy) {
  const m = Math.min(innerWidth, innerHeight);
  return [(cx - innerWidth / 2) / m, -(cy - innerHeight / 2) / m];
}
function ripple(cx, cy) {
  const [x, y] = toUV(cx, cy);
  ripples[ripIdx * 3] = x; ripples[ripIdx * 3 + 1] = y; ripples[ripIdx * 3 + 2] = state.time + .001;
  ripIdx = (ripIdx + 1) % 8;
  note(cx / innerWidth, cy / innerHeight);
  if (Math.random() < .6) spawnWord(pick(LEXICON), cx, cy);
}
function start() {
  if (state.started) return;
  state.started = true;
  document.getElementById("intro").classList.add("gone");
  initAudio();
  setMode(0);
}

let lastDrag = 0;
addEventListener("pointermove", e => {
  state.mouseTarget = [(e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)];
  if (state.down && performance.now() - lastDrag > 140) { lastDrag = performance.now(); ripple(e.clientX, e.clientY); }
});
addEventListener("pointerdown", e => { start(); state.down = true; ripple(e.clientX, e.clientY); });
addEventListener("pointerup", () => state.down = false);
addEventListener("wheel", e => { state.depthTarget += e.deltaY * .004; }, { passive: true });
addEventListener("contextmenu", e => e.preventDefault());

addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k >= "1" && k <= "4") { start(); setMode(+k - 1); }
  else if (k === "q") state.facets = Math.max(2, state.facets - 1);
  else if (k === "w") state.facets = Math.min(16, state.facets + 1);
  else if (k === "c") state.hue += .17;
  else if (k === " ") { e.preventDefault(); state.speedTarget = state.speedTarget > .5 ? 0 : 1; }
  else if (k === "m") {
    muted = !muted;
    if (drone) drone.gain.linearRampToValueAtTime(muted ? 0 : .12, ac.currentTime + .5);
    spawnWord(muted ? "silence" : "sound", innerWidth / 2, innerHeight / 2, true);
  }
  else if (k === "h") document.body.classList.toggle("hide");
  else if (k === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
});

/* ---------- loop ---------- */
let last = performance.now();
let autoWord = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, .05); last = now;
  state.speed += (state.speedTarget - state.speed) * Math.min(1, dt * 3);
  state.time += dt * state.speed;
  state.mouse[0] += (state.mouseTarget[0] - state.mouse[0]) * Math.min(1, dt * 4);
  state.mouse[1] += (state.mouseTarget[1] - state.mouse[1]) * Math.min(1, dt * 4);
  state.depthTarget += dt * .08 * state.speed;            // always sinking slowly
  state.depth += (state.depthTarget - state.depth) * Math.min(1, dt * 2);

  if (state.started && (autoWord -= dt) < 0) {            // the dream murmurs on its own
    autoWord = rnd(3, 7);
    spawnWord(pick(LEXICON), rnd(.15, .85) * innerWidth, rnd(.2, .8) * innerHeight);
  }

  gl.uniform2f(U.uRes, canvas.width, canvas.height);
  gl.uniform1f(U.uTime, state.time);
  gl.uniform2f(U.uMouse, state.mouse[0], state.mouse[1]);
  gl.uniform1f(U.uDepth, state.depth);
  gl.uniform1f(U.uMode, state.mode);
  gl.uniform1f(U.uFacets, state.facets);
  gl.uniform1f(U.uHue, state.hue);
  gl.uniform3fv(U.uRip, ripples);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  requestAnimationFrame(frame);
}
document.getElementById("mode-name").textContent = "asleep";
requestAnimationFrame(frame);
