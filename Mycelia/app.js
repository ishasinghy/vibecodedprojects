// MYCELIA - 50,000 slime-mold agents in two competing species. You are the food.
(() => {
  const N = 50000;
  const GW = 640;
  let GH = Math.max(200, Math.round(GW * innerHeight / innerWidth));

  const glc = document.getElementById('gl');
  const gl = glc.getContext('webgl', { antialias: false });
  const ring = document.getElementById('ring');
  const toast = document.getElementById('toast');
  const hud = document.getElementById('hud');
  const intro = document.getElementById('intro');
  const stats = document.getElementById('stats');
  if (!gl) { document.body.innerHTML = '<p style="color:#fff;font:20px sans-serif;padding:40px">WebGL not available.</p>'; return; }

  const PALETTES = [
    { name: 'bioluminescence', a: [.10, .85, 1.0], a2: [.75, 1.0, .95], b: [1.0, .12, .55], b2: [1.0, .70, .85] },
    { name: 'ember',           a: [1.0, .40, .04], a2: [1.0, .95, .45], b: [.40, .18, 1.0], b2: [.80, .75, 1.0] },
    { name: 'toxic bloom',     a: [.55, 1.0, .10], a2: [1.0, 1.0, .65], b: [1.0, .08, .22], b2: [1.0, .65, .30] },
    { name: 'glacier',         a: [.18, .45, 1.0], a2: [.80, .95, 1.0], b: [.10, 1.0, .65], b2: [.88, 1.0, .88] },
  ];
  let pal = 0;

  // ---------------------------------------------------------------- state
  let tA, tB, tmpA, tmpB;
  const ax = new Float32Array(N), ay = new Float32Array(N), aa = new Float32Array(N);
  const SP = [
    { sd: 9, sa: .55, turn: .32, speed: 1.0, dep: .11 },   // A: wide, lazy, long veins
    { sd: 5, sa: .75, turn: .50, speed: 1.35, dep: .11 },  // B: tight, fast, lacy
  ];
  let scale = 1;
  const DECAY = .945, DIFF = .38, REPEL = .65;

  function allocGrid() {
    GH = Math.max(200, Math.round(GW * innerHeight / innerWidth));
    tA = new Float32Array(GW * GH); tB = new Float32Array(GW * GH);
    tmpA = new Float32Array(GW * GH); tmpB = new Float32Array(GW * GH);
  }
  function seed() {
    for (let i = 0; i < N; i++) {
      // two interleaved colonies: A in a central disc, B in a surrounding ring
      const t = Math.random() * 6.2832;
      const isB = i & 1;
      const r = isB ? (.28 + Math.random() * .12) : Math.random() * .22;
      ax[i] = GW * .5 + Math.cos(t) * r * GH; ay[i] = GH * .5 + Math.sin(t) * r * GH;
      aa[i] = t + 3.14159 + (Math.random() - .5);
    }
  }
  allocGrid(); seed();

  // ---------------------------------------------------------------- simulation
  const rnd = Math.random;
  function stepAgents() {
    const w = GW, h = GH;
    for (let i = 0; i < N; i++) {
      const s = i & 1;
      const P = SP[s];
      const own = s ? tB : tA, oth = s ? tA : tB;
      let x = ax[i], y = ay[i], a = aa[i];
      const sd = P.sd * scale, sa = P.sa;

      let px, py, idx;
      px = x + Math.cos(a - sa) * sd; py = y + Math.sin(a - sa) * sd;
      px = px < 0 ? px + w : px >= w ? px - w : px; py = py < 0 ? py + h : py >= h ? py - h : py;
      idx = (py | 0) * w + (px | 0);
      const fl = own[idx] - REPEL * oth[idx];

      px = x + Math.cos(a) * sd; py = y + Math.sin(a) * sd;
      px = px < 0 ? px + w : px >= w ? px - w : px; py = py < 0 ? py + h : py >= h ? py - h : py;
      idx = (py | 0) * w + (px | 0);
      const f = own[idx] - REPEL * oth[idx];

      px = x + Math.cos(a + sa) * sd; py = y + Math.sin(a + sa) * sd;
      px = px < 0 ? px + w : px >= w ? px - w : px; py = py < 0 ? py + h : py >= h ? py - h : py;
      idx = (py | 0) * w + (px | 0);
      const fr = own[idx] - REPEL * oth[idx];

      if (f > fl && f > fr) { /* straight ahead */ }
      else if (f < fl && f < fr) a += (rnd() - .5) * 2 * P.turn;
      else if (fl > fr) a -= P.turn * rnd();
      else if (fr > fl) a += P.turn * rnd();
      a += (rnd() - .5) * .08;

      x += Math.cos(a) * P.speed; y += Math.sin(a) * P.speed;
      x = x < 0 ? x + w : x >= w ? x - w : x; y = y < 0 ? y + h : y >= h ? y - h : y;
      ax[i] = x; ay[i] = y; aa[i] = a;
      idx = (y | 0) * w + (x | 0);
      own[idx] += P.dep;
    }
  }

  function diffuse() {
    const w = GW, h = GH;
    for (let y = 0; y < h; y++) {
      const r0 = ((y === 0 ? h - 1 : y - 1)) * w, r1 = y * w, r2 = ((y === h - 1 ? 0 : y + 1)) * w;
      for (let x = 0; x < w; x++) {
        const xm = x === 0 ? w - 1 : x - 1, xp = x === w - 1 ? 0 : x + 1;
        const a = (tA[r0 + xm] + tA[r0 + x] + tA[r0 + xp] + tA[r1 + xm] + tA[r1 + xp] + tA[r2 + xm] + tA[r2 + x] + tA[r2 + xp]) * .125;
        const b = (tB[r0 + xm] + tB[r0 + x] + tB[r0 + xp] + tB[r1 + xm] + tB[r1 + xp] + tB[r2 + xm] + tB[r2 + x] + tB[r2 + xp]) * .125;
        const i = r1 + x;
        let va = (tA[i] + (a - tA[i]) * DIFF) * DECAY;
        let vb = (tB[i] + (b - tB[i]) * DIFF) * DECAY;
        tmpA[i] = va > 1.6 ? 1.6 : va; tmpB[i] = vb > 1.6 ? 1.6 : vb;
      }
    }
    let t = tA; tA = tmpA; tmpA = t;
    t = tB; tB = tmpB; tmpB = t;
  }

  function feed(gx, gy, which, amt, rad) {
    const arr = which ? tB : tA;
    const r2 = rad * rad;
    for (let y = Math.max(0, (gy - rad) | 0); y < Math.min(GH, gy + rad); y++) {
      for (let x = Math.max(0, (gx - rad) | 0); x < Math.min(GW, gx + rad); x++) {
        const d = (x - gx) * (x - gx) + (y - gy) * (y - gy);
        if (d < r2) arr[y * GW + x] = Math.min(1.6, arr[y * GW + x] + amt * (1 - d / r2));
      }
    }
  }

  function shockwave(gx, gy, rad) {
    const r2 = rad * rad;
    for (let i = 0; i < N; i++) {
      const dx = ax[i] - gx, dy = ay[i] - gy, d = dx * dx + dy * dy;
      if (d < r2) aa[i] = Math.atan2(dy, dx) + (rnd() - .5) * .3;
    }
    for (let y = Math.max(0, (gy - rad) | 0); y < Math.min(GH, gy + rad); y++) {
      for (let x = Math.max(0, (gx - rad) | 0); x < Math.min(GW, gx + rad); x++) {
        const d = (x - gx) * (x - gx) + (y - gy) * (y - gy);
        if (d < r2) { const k = .15 + .85 * d / r2; tA[y * GW + x] *= k; tB[y * GW + x] *= k; }
      }
    }
  }

  // ---------------------------------------------------------------- WebGL display
  const VERT = 'attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
  const FRAG = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D uT;
    uniform vec2 uTexel, uRes;
    uniform vec3 uA, uA2, uB, uB2;
    uniform float uTime, uBeat;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 cc = uv - .5;
      float ab = .0006 + .0016 * dot(cc, cc) + uBeat * .002;
      vec2 v = vec2(texture2D(uT, uv + cc * ab).r, 0.);
      v.y = texture2D(uT, uv - cc * ab).g;
      vec2 bl = vec2(0.);
      for (int i = 0; i < 8; i++){
        float an = float(i) * .785398;
        vec2 o = vec2(cos(an), sin(an)) * uTexel;
        bl += texture2D(uT, uv + o * 4.).rg + texture2D(uT, uv + o * 11.).rg * .8;
      }
      bl /= 14.4;
      float a = clamp(v.x, 0., 1.), b = clamp(v.y, 0., 1.);
      vec3 ca = mix(uA, uA2, smoothstep(.35, 1., a)) * pow(a, .85);
      vec3 cb = mix(uB, uB2, smoothstep(.35, 1., b)) * pow(b, .85);
      vec3 col = (ca + cb) * 1.5 + (uA * bl.x + uB * bl.y) * 1.1;
      col += vec3(min(a, b)) * .55;
      col = 1. - exp(-col * 1.35);
      // faint living background
      col += (.5 + .5 * cos(6.28318 * (uv.xyx * .6 + vec3(0., .33, .67) + uTime * .02))) * .012;
      col *= mix(.55, 1., smoothstep(1.05, .2, length(cc * vec2(uRes.x / uRes.y, 1.))));
      col += (hash(uv * uRes + uTime) - .5) * .03;
      gl_FragColor = vec4(col, 1.);
    }`;
  function sh(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = {};
  ['uT', 'uTexel', 'uRes', 'uA', 'uA2', 'uB', 'uB2', 'uTime', 'uBeat'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let pix = new Uint8Array(GW * GH * 4);

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    glc.width = Math.floor(innerWidth * dpr); glc.height = Math.floor(innerHeight * dpr);
    const oh = GH; allocGrid();
    if (GH !== oh) pix = new Uint8Array(GW * GH * 4);
    gl.viewport(0, 0, glc.width, glc.height);
    seed();
  }
  addEventListener('resize', resize);
  glc.width = Math.floor(innerWidth * Math.min(devicePixelRatio || 1, 1.5));
  glc.height = Math.floor(innerHeight * Math.min(devicePixelRatio || 1, 1.5));
  gl.viewport(0, 0, glc.width, glc.height);

  function upload() {
    const n = GW * GH;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const a = tA[i], b = tB[i];
      pix[j] = a >= 1 ? 255 : (a * 255) | 0;
      pix[j + 1] = b >= 1 ? 255 : (b * 255) | 0;
      pix[j + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, pix);
  }

  // ---------------------------------------------------------------- audio
  let AC = null, master, lp, oSub, oFifth, oPad, oPad2, gSub, gPad, delay;
  function initAudio() {
    if (AC) return;
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = .0;
    master.gain.linearRampToValueAtTime(.55, AC.currentTime + 3);
    lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 5;
    gSub = AC.createGain(); gSub.gain.value = .5;
    gPad = AC.createGain(); gPad.gain.value = .05;
    oSub = AC.createOscillator(); oSub.type = 'sine'; oSub.frequency.value = 55;
    oFifth = AC.createOscillator(); oFifth.type = 'triangle'; oFifth.frequency.value = 82.41;
    oPad = AC.createOscillator(); oPad.type = 'sawtooth'; oPad.frequency.value = 110.3;
    oPad2 = AC.createOscillator(); oPad2.type = 'sawtooth'; oPad2.frequency.value = 109.6;
    oSub.connect(gSub); oFifth.connect(gSub);
    oPad.connect(gPad); oPad2.connect(gPad);
    gSub.connect(lp); gPad.connect(lp); lp.connect(master);
    delay = AC.createDelay(1.5); delay.delayTime.value = .47;
    const fb = AC.createGain(); fb.gain.value = .5;
    const dl = AC.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 1800;
    master.connect(AC.destination);
    master.connect(delay); delay.connect(dl); dl.connect(fb); fb.connect(delay); dl.connect(AC.destination);
    [oSub, oFifth, oPad, oPad2].forEach(o => o.start());
  }
  const PENTA = [0, 3, 5, 7, 10];
  function blip(which, big) {
    if (!AC) return;
    const t = AC.currentTime;
    const semi = PENTA[Math.floor(Math.random() * 5)] + (which ? 24 : 12);
    const f = 110 * Math.pow(2, semi / 12);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = which ? 'triangle' : 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(big ? .25 : .12, t + .02);
    g.gain.exponentialRampToValueAtTime(.0001, t + (big ? 2.5 : 1.3));
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 2.7);
  }
  function thud() {
    if (!AC) return;
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(28, t + .9);
    g.gain.setValueAtTime(.7, t); g.gain.exponentialRampToValueAtTime(.001, t + 1);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.1);
  }
  let actA = 0, actB = 0;
  function updateAudio() {
    if (!AC) return;
    const t = AC.currentTime;
    lp.frequency.setTargetAtTime(160 + actA * 5200, t, .25);
    gPad.gain.setTargetAtTime(.02 + actB * .5, t, .3);
    // B colony slowly bends the pad's pitch, A colony pulls the sub
    oPad.frequency.setTargetAtTime(110.3 * Math.pow(2, actB * .35), t, .6);
    oPad2.frequency.setTargetAtTime(109.6 * Math.pow(2, actB * .35), t, .6);
    oSub.frequency.setTargetAtTime(55 * Math.pow(2, actA * .2), t, .8);
  }

  // ---------------------------------------------------------------- input
  const M = { x: .5, y: .5, gx: GW / 2, gy: GH / 2, l: false, r: false, last: performance.now(), idle: false };
  function say(msg) {
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('show'), 1800);
  }
  function wake() {
    M.last = performance.now(); M.idle = false;
    if (intro && !intro.classList.contains('gone')) intro.classList.add('gone');
    initAudio(); if (AC && AC.state === 'suspended') AC.resume();
  }
  function setPos(cx, cy) {
    M.x = cx / innerWidth; M.y = cy / innerHeight;
    M.gx = M.x * GW; M.gy = M.y * GH;
    ring.style.transform = `translate(${cx}px,${cy}px)`;
  }
  addEventListener('mousemove', e => { wake(); setPos(e.clientX, e.clientY); });
  addEventListener('mousedown', e => {
    wake(); setPos(e.clientX, e.clientY);
    if (e.button === 2) { M.r = true; blip(1, true); } else { M.l = true; blip(0, true); }
    ring.classList.add('on');
  });
  addEventListener('mouseup', e => {
    if (e.button === 2) M.r = false; else M.l = false;
    if (!M.l && !M.r) ring.classList.remove('on');
  });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => {
    wake();
    scale = Math.max(.4, Math.min(2.4, scale * (e.deltaY > 0 ? 1.06 : .94)));
    say('vein scale ' + scale.toFixed(2));
  }, { passive: true });
  let beat = 0;
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    wake();
    if (e.code === 'Space') { shockwave(M.gx, M.gy, 70); thud(); beat = 1; e.preventDefault(); }
    else if (e.key === 'Tab') { pal = (pal + 1) % PALETTES.length; say(PALETTES[pal].name); e.preventDefault(); }
    else if (e.key === 'r' || e.key === 'R') { seed(); say('reseeded'); }
    else if (e.key === 'Escape') { tA.fill(0); tB.fill(0); say('wiped'); }
  });

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  let frameN = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    frameN++;

    if (!M.idle && now - M.last > 8000) { M.idle = true; }
    if (M.idle) {
      // two wandering food sources keep the organism alive when you walk away
      feed(GW * (.5 + Math.sin(t * .31) * .38), GH * (.5 + Math.cos(t * .23) * .36), 0, .35, 7);
      feed(GW * (.5 + Math.cos(t * .27 + 2) * .38), GH * (.5 + Math.sin(t * .35 + 1) * .36), 1, .35, 7);
      if (Math.floor(t * .2) !== Math.floor((t - dt) * .2)) { blip(Math.random() < .5 ? 0 : 1, false); }
    }
    if (M.l) feed(M.gx, M.gy, 0, .5, 8);
    if (M.r) feed(M.gx, M.gy, 1, .5, 8);

    stepAgents();
    diffuse();

    // activity for the audio (sparse sample of the grid)
    if (frameN % 4 === 0) {
      let sa = 0, sb = 0, c = 0;
      for (let i = 0; i < GW * GH; i += 37) { sa += tA[i]; sb += tB[i]; c++; }
      actA += (Math.min(1, sa / c * 2.2) - actA) * .3;
      actB += (Math.min(1, sb / c * 2.2) - actB) * .3;
      updateAudio();
      if (frameN % 20 === 0) stats.textContent = `A ${(actA * 100) | 0}%  ·  B ${(actB * 100) | 0}%`;
    }
    beat = Math.max(0, beat - dt * 1.5);

    upload();
    const P = PALETTES[pal];
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(U.uT, 0);
    gl.uniform2f(U.uTexel, 1 / GW, 1 / GH);
    gl.uniform2f(U.uRes, glc.width, glc.height);
    gl.uniform3fv(U.uA, P.a); gl.uniform3fv(U.uA2, P.a2); gl.uniform3fv(U.uB, P.b); gl.uniform3fv(U.uB2, P.b2);
    gl.uniform1f(U.uTime, t); gl.uniform1f(U.uBeat, beat);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(frame);
  setTimeout(() => hud.classList.add('hide'), 7000);
  window.__mycelia = { feed, shockwave, M };
})();
