// DREAMSPEAK - type words and watch them melt into a kaleidoscopic dream.
(() => {
  const FONTS = [
    ['Monoton', 400], ['Rubik Glitch', 400], ['Bungee Shade', 400], ['Major Mono Display', 400],
    ['Unbounded', 900], ['Fascinate Inline', 400], ['Rubik Wet Paint', 400], ['Vast Shadow', 400],
    ['Shrikhand', 400], ['Syne', 800], ['Faster One', 400], ['Bungee Inline', 400],
  ];
  const SYMMETRY = [0, 3, 5, 6, 8, 12];
  const DREAM_WORDS = ['melt', 'hum', 'drift', 'echo', 'bloom', 'glow', 'dissolve', 'spiral', 'listen', 'float', 'ripple', 'hush', 'sway', 'wake'];

  const glc = document.getElementById('gl');
  const gl = glc.getContext('webgl', { antialias: false });
  const cur = document.getElementById('cursor');
  const hud = document.getElementById('hud');
  const intro = document.getElementById('intro');
  if (!gl) { document.body.innerHTML = '<p style="color:#fff;font:20px sans-serif;padding:40px">WebGL not available.</p>'; return; }

  const txc = document.createElement('canvas');
  const ctx = txc.getContext('2d');

  // ---------------------------------------------------------------- GL setup
  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(frag) {
    const pr = gl.createProgram();
    gl.attachShader(pr, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    const u = {};
    const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(pr, i).name; u[name] = gl.getUniformLocation(pr, name); }
    return { pr, u };
  }
  const PF = program(FRAG_FEEDBACK);
  const PD = program(FRAG_DISPLAY);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function makeTex(w, h) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  let W = 0, H = 0, fbs = [], textTex = null, ping = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.floor(innerWidth * dpr); H = Math.floor(innerHeight * dpr);
    glc.width = txc.width = W; glc.height = txc.height = H;
    fbs.forEach(f => { gl.deleteTexture(f.tex); gl.deleteFramebuffer(f.fb); });
    fbs = [0, 1].map(() => {
      const tex = makeTex(W, H);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fb };
    });
    if (textTex) gl.deleteTexture(textTex);
    textTex = makeTex(W, H);
  }
  addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------- state
  const S = {
    mx: .5, my: .5, tx: .5, ty: .5, vx: 0, vy: 0,   // uv space, y up
    down: false, sym: 3, spin: .0012, spinBase: .0012,
    pulse: 0, lastInput: performance.now(), started: false,
    word: [], anchorX: 0, anchorY: 0, lastKey: 0, stamps: [], ghost: 0, nextGhost: 0,
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const fontStr = (f, px) => `${f[1]} ${px}px "${f[0]}", sans-serif`;

  // ---------------------------------------------------------------- audio
  let AC = null, master = null;
  function initAudio() {
    if (AC) return;
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = .5;
    const delay = AC.createDelay(1); delay.delayTime.value = .33;
    const fb = AC.createGain(); fb.gain.value = .45;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    master.connect(AC.destination);
    master.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(AC.destination);
  }
  const PENTA = [0, 2, 4, 7, 9];
  function note(code, long) {
    if (!AC) return;
    const idx = code % 15;
    const semi = PENTA[idx % 5] + 12 * Math.floor(idx / 5);
    const f = 220 * Math.pow(2, semi / 12);
    const t = AC.currentTime;
    [['sine', 1, .22], ['triangle', 2.005, .08]].forEach(([type, m, g]) => {
      const o = AC.createOscillator(), a = AC.createGain();
      o.type = type; o.frequency.value = f * m;
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + .01);
      a.gain.exponentialRampToValueAtTime(.0001, t + (long ? 2.4 : 1.1));
      o.connect(a); a.connect(master); o.start(t); o.stop(t + 2.6);
    });
  }
  function boom() {
    if (!AC) return;
    const t = AC.currentTime, o = AC.createOscillator(), a = AC.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(30, t + .8);
    a.gain.setValueAtTime(.5, t); a.gain.exponentialRampToValueAtTime(.001, t + .9);
    o.connect(a); a.connect(master); o.start(t); o.stop(t + 1);
  }

  // ---------------------------------------------------------------- text objects
  function say(msg) {
    hud.textContent = msg; hud.classList.remove('hide');
    clearTimeout(say.t); say.t = setTimeout(() => hud.classList.add('hide'), 2200);
  }
  function wake() {
    S.lastInput = performance.now();
    if (!S.started) { S.started = true; intro.classList.add('gone'); }
    initAudio(); if (AC && AC.state === 'suspended') AC.resume();
  }
  const px = () => ({ x: S.mx * W, y: (1 - S.my) * H });

  function addLetter(ch) {
    if (!S.word.length) { const p = px(); S.anchorX = p.x; S.anchorY = p.y; }
    S.word.push({ ch, font: pick(FONTS), hue: rand(0, 360), born: performance.now() / 1000, ph: rand(0, 6), rot: rand(-.12, .12) });
    S.lastKey = performance.now();
    note(ch.charCodeAt(0));
    if (S.pulse === 0) S.pulse = .001;
    if (S.word.length >= 22) flushWord();
  }

  function layoutWord(t) {
    const n = S.word.length;
    let size = Math.min(H * .30, 260 * (W / 1600 + .4));
    const measure = sz => S.word.reduce((s, l) => { ctx.font = fontStr(l.font, sz); return s + ctx.measureText(l.ch).width * 1.04; }, 0);
    let total = measure(size);
    if (total > W * .88) { size *= W * .88 / total; total = measure(size); }
    let x = -total / 2;
    S.word.forEach((l, i) => {
      ctx.font = fontStr(l.font, size);
      const w = ctx.measureText(l.ch).width * 1.04;
      l.px = x + w / 2; x += w; l.size = size; l.py = Math.sin(t * 2.4 + l.ph + i * .6) * size * .06;
    });
    return n;
  }

  function flushWord() {
    if (!S.word.length) return;
    layoutWord(performance.now() / 1000);
    const spread = S.word.length;
    S.word.forEach(l => {
      const dx = l.px, dy = l.py - 20;
      const d = Math.hypot(dx, dy) || 1;
      S.stamps.push({
        ch: l.ch, font: l.font, hue: l.hue, size: l.size,
        x: S.anchorX + l.px, y: S.anchorY + l.py,
        vx: dx / d * rand(40, 160) + rand(-60, 60), vy: dy / d * rand(40, 160) + rand(-120, 20),
        rot: l.rot, vr: rand(-1.4, 1.4), life: rand(1.6, 2.6), max: 0, grow: rand(.15, .55),
      });
      S.stamps[S.stamps.length - 1].max = S.stamps[S.stamps.length - 1].life;
    });
    S.word = [];
    boom();
    S.pulse = S.pulse || .001;
  }

  function burstAt(x, y, text) {
    const chars = (text || 'dream').replace(/\s/g, '') || 'dream';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rand(-.2, .2), sp = rand(120, 420);
      S.stamps.push({
        ch: chars[Math.floor(Math.random() * chars.length)], font: pick(FONTS), hue: rand(0, 360),
        size: rand(60, 160) * (H / 900), x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: rand(-3, 3), vr: rand(-3, 3), life: rand(.9, 1.8), max: 1.8, grow: rand(.3, 1),
      });
    }
  }

  let recent = '';
  function ghostWord() {
    const w = pick(DREAM_WORDS);
    const p = px(); S.anchorX = p.x; S.anchorY = p.y;
    [...w].forEach((c, i) => setTimeout(() => { if (S.ghost) addLetter(c); }, i * 160));
    setTimeout(() => { if (S.ghost) flushWord(); }, w.length * 160 + 1400);
  }

  // ---------------------------------------------------------------- input
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    wake(); S.ghost = 0;
    if (e.key === 'Enter') { flushWord(); e.preventDefault(); }
    else if (e.key === 'Backspace') { S.word.pop(); e.preventDefault(); }
    else if (e.key === 'Escape') {
      fbs.forEach(f => { gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); });
      S.stamps = []; S.word = []; say('wiped');
    } else if (e.key === 'Tab') { cycleSym(); e.preventDefault(); }
    else if (e.key.length === 1) {
      if (e.key === ' ' && !S.word.length) { e.preventDefault(); return; }
      if (e.key === ' ') { flushWord(); e.preventDefault(); return; }
      addLetter(e.key); recent = (recent + e.key).slice(-30); e.preventDefault();
    }
  });
  function cycleSym() {
    const i = (SYMMETRY.indexOf(S.sym) + 1) % SYMMETRY.length;
    S.sym = SYMMETRY[i];
    say(S.sym ? `${S.sym}-fold mirror` : 'no mirror');
  }
  addEventListener('mousemove', e => {
    wake(); S.ghost = 0;
    S.tx = e.clientX / innerWidth; S.ty = 1 - e.clientY / innerHeight;
    cur.style.transform = `translate(${e.clientX}px,${e.clientY}px) scale(${S.down ? 2.2 : 1})`;
  });
  addEventListener('mousedown', e => {
    wake(); S.ghost = 0;
    if (e.button === 2) { cycleSym(); return; }
    S.down = true; S.pulse = .001; boom();
    const p = { x: e.clientX / innerWidth * W, y: e.clientY / innerHeight * H };
    burstAt(p.x, p.y, recent);
    note(Math.floor(rand(0, 15)), true);
  });
  addEventListener('mouseup', () => { S.down = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { wake(); S.spin = Math.max(-.03, Math.min(.03, S.spin + e.deltaY * .00003)); }, { passive: true });

  // ---------------------------------------------------------------- frame
  function drawText(t, dt) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const paint = (ch, font, size, x, y, rot, hue, alpha, scale) => {
      if (alpha <= .002) return;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
      ctx.font = fontStr(font, size);
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.shadowColor = `hsl(${hue},100%,55%)`; ctx.shadowBlur = size * .25;
      ctx.fillStyle = `hsl(${hue},100%,62%)`;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    };

    for (const s of S.stamps) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= .985; s.vy *= .985; s.rot += s.vr * dt; s.life -= dt;
      const k = Math.max(0, s.life / s.max);
      paint(s.ch, s.font, s.size, s.x, s.y, s.rot, s.hue + t * 40, k * .9, 1 + (1 - k) * s.grow);
    }
    S.stamps = S.stamps.filter(s => s.life > 0);

    if (S.word.length) {
      layoutWord(t);
      S.anchorX += (S.mx * W - S.anchorX) * Math.min(1, dt * 2.5);
      S.anchorY += ((1 - S.my) * H - S.anchorY) * Math.min(1, dt * 2.5);
      for (const l of S.word) {
        const a = Math.min(1, (t - l.born) / .35);
        const pop = 1 + Math.sin(a * Math.PI) * .6 * (1 - a) + (a < 1 ? (a - 1) * .6 : 0);
        paint(l.ch, l.font, l.size, S.anchorX + l.px, S.anchorY + l.py, l.rot + Math.sin(t * 1.5 + l.ph) * .05,
          l.hue + t * 60, 1, Math.max(.01, pop));
      }
      if (performance.now() - S.lastKey > 3200) flushWord();
    }
    ctx.globalAlpha = 1;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, txc);
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const t = now / 1000;

    // idle: let the dream drive itself
    if (S.started && now - S.lastInput > 7000 && !S.ghost) { S.ghost = 1; S.nextGhost = now + 600; }
    if (S.ghost) {
      S.tx = .5 + Math.sin(t * .37) * .32 + Math.sin(t * .9) * .08;
      S.ty = .5 + Math.cos(t * .29) * .28 + Math.cos(t * 1.3) * .08;
      if (now > S.nextGhost) { S.nextGhost = now + 5200; ghostWord(); }
    }

    const ox = S.mx, oy = S.my;
    const e = Math.min(1, dt * 9);
    S.mx += (S.tx - S.mx) * e; S.my += (S.ty - S.my) * e;
    S.vx = (S.mx - ox) / Math.max(dt, .001) * .016; S.vy = (S.my - oy) / Math.max(dt, .001) * .016;
    S.spin += (S.spinBase - S.spin) * dt * .6;
    if (S.pulse > 0) { S.pulse += dt * .85; if (S.pulse > 1.4) S.pulse = 0; }
    const speed = Math.hypot(S.vx, S.vy);

    drawText(t, dt);

    const r = ping, w = 1 - ping;
    gl.viewport(0, 0, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[w].fb);
    gl.useProgram(PF.pr);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbs[r].tex);
    gl.uniform1i(PF.u.uPrev, 0); gl.uniform1i(PF.u.uText, 1);
    gl.uniform2f(PF.u.uRes, W, H); gl.uniform2f(PF.u.uMouse, S.mx, S.my); gl.uniform2f(PF.u.uVel, S.vx, S.vy);
    gl.uniform1f(PF.u.uTime, t);
    gl.uniform1f(PF.u.uWarp, 1 + (S.down ? 3 : 0) + speed * 40);
    gl.uniform1f(PF.u.uPulse, S.pulse);
    gl.uniform1f(PF.u.uSpin, S.spin);
    gl.uniform1f(PF.u.uZoom, S.down ? .985 : .9968);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(PD.pr);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbs[w].tex);
    gl.uniform1i(PD.u.uTex, 0); gl.uniform2f(PD.u.uRes, W, H);
    gl.uniform1f(PD.u.uTime, t); gl.uniform1f(PD.u.uK, S.sym);
    gl.uniform1f(PD.u.uAberr, .003 + speed * 6 + (S.pulse > 0 ? .006 : 0));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ping = w;
  }

  hud.textContent = 'type · enter / space = release · tab or right-click = mirror · scroll = spin · esc = wipe';
  const start = () => requestAnimationFrame(frame);
  // load fonts first so the first letters aren't a fallback face
  Promise.all(FONTS.map(f => document.fonts.load(fontStr(f, 48), 'abcXYZ').catch(() => null)))
    .then(start, start);
  setTimeout(() => hud.classList.add('hide'), 6000);
})();
