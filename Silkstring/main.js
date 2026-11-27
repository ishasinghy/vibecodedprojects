(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const scaleEl = document.getElementById('scale');
  const symEl = document.getElementById('sym');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const SCALES = [
    { name: 'dorian',     steps: [0, 2, 3, 5, 7, 9, 10] },
    { name: 'pentatonic', steps: [0, 2, 4, 7, 9] },
    { name: 'hirajoshi',  steps: [0, 2, 3, 7, 8] },
    { name: 'whole tone', steps: [0, 2, 4, 6, 8, 10] },
  ];
  const PALS = [
    i => 170 + i * 7,          // aqua -> violet
    i => 330 + i * 4,          // rose -> amber
    i => 40 + i * 9,           // gold -> green
    i => 200 + (i % 2) * 140,  // two-tone
  ];
  const NS = 21;     // strings
  const M = 44;      // points per string
  let W, H, DPR, X0, X1, Y0, Y1;
  let scale = 0, pal = 0, sympathy = true, wind = false, time = 0;

  const S = [];
  for (let i = 0; i < NS; i++) S.push({ u: new Float32Array(M), v: new Float32Array(M), e: 0, x: 0, f: 0 });

  function layout() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    X0 = W * .07; X1 = W * .93; Y0 = H * .2; Y1 = H * .84;
    S.forEach((s, i) => { s.x = X0 + (X1 - X0) * i / (NS - 1); });
    setFreqs();
  }
  function setFreqs() {
    const st = SCALES[scale].steps;
    S.forEach((s, i) => {
      const oct = Math.floor(i / st.length);
      s.f = 98 * Math.pow(2, (st[i % st.length] + 12 * oct) / 12);
    });
  }
  addEventListener('resize', layout);
  layout();

  // ---------- audio ----------
  let ac, master, fbDelay;
  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = .55;
    fbDelay = ac.createDelay(1); fbDelay.delayTime.value = .31;
    const fb = ac.createGain(); fb.gain.value = .38;
    const wet = ac.createGain(); wet.gain.value = .35;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    master.connect(ac.destination);
    master.connect(fbDelay); fbDelay.connect(lp); lp.connect(fb); fb.connect(fbDelay);
    lp.connect(wet); wet.connect(ac.destination);
  }
  function note(f, vel, pan) {
    if (!ac) return;
    const t = ac.currentTime, g = ac.createGain();
    const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900 + vel * 5000, t);
    lp.frequency.exponentialRampToValueAtTime(300, t + 1.4);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.32 * vel, t + .004);
    g.gain.exponentialRampToValueAtTime(.0005, t + 2.6);
    const a = ac.createOscillator(), b = ac.createOscillator();
    a.type = 'triangle'; a.frequency.value = f;
    b.type = 'sine'; b.frequency.value = f * 2.003;
    const bg = ac.createGain(); bg.gain.value = .35;
    a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
    a.start(t); b.start(t); a.stop(t + 2.7); b.stop(t + 2.7);
  }

  // ---------- physics ----------
  function pluck(i, yy, amount, silent) {
    const s = S[i];
    const jc = Math.max(1, Math.min(M - 2, ((yy - Y0) / (Y1 - Y0)) * (M - 1)));
    const dir = amount >= 0 ? 1 : -1, amp = Math.min(Math.abs(amount), 60);
    for (let j = 1; j < M - 1; j++) {
      const w = Math.exp(-((j - jc) * (j - jc)) / 14);
      s.u[j] += dir * amp * .5 * w; s.v[j] += dir * amp * .35 * w;
    }
    s.e = Math.min(1.5, s.e + amp / 30);
    if (!silent) {
      const vel = Math.min(1, .25 + amp / 50);
      note(s.f, vel, (s.x / W - .5) * 1.6);
      if (sympathy) {
        const o = i + SCALES[scale].steps.length;
        [i - SCALES[scale].steps.length, o].forEach(k => {
          if (k >= 0 && k < NS) { S[k].v[(M / 2) | 0] += 3; S[k].e += .3; setTimeout(() => note(S[k].f, vel * .22, (S[k].x / W - .5) * 1.6), 70); }
        });
      }
    }
  }

  function step() {
    const c2 = .34, damp = .0035, kc = sympathy ? .006 : 0;
    for (let i = 0; i < NS; i++) {
      const s = S[i], l = S[i - 1], r = S[i + 1];
      let en = 0;
      for (let j = 1; j < M - 1; j++) {
        let a = c2 * (s.u[j - 1] + s.u[j + 1] - 2 * s.u[j]) - damp * s.v[j] * 10;
        if (kc) {
          if (l) a += kc * (l.u[j] - s.u[j]);
          if (r) a += kc * (r.u[j] - s.u[j]);
        }
        s.v[j] += a;
      }
      for (let j = 1; j < M - 1; j++) { s.u[j] += s.v[j]; s.u[j] *= .9992; en += Math.abs(s.u[j]) + Math.abs(s.v[j]) * 4; }
      s.e = s.e * .985 + (en / M) * .02;
    }
  }

  // ---------- input ----------
  const ptr = { x: 0, y: 0, px: 0, py: 0, down: false, init: false };
  const heldPulled = new Set();

  function crossStrings(x0, y0, x1, y1) {
    if (y1 < Y0 - 30 || y1 > Y1 + 30) return;
    const sp = Math.hypot(x1 - x0, y1 - y0);
    for (let i = 0; i < NS; i++) {
      const sx = S[i].x;
      if ((x0 - sx) * (x1 - sx) < 0) {
        const t = (sx - x0) / (x1 - x0);
        const yy = y0 + (y1 - y0) * t;
        if (yy > Y0 && yy < Y1) pluck(i, yy, Math.sign(x1 - x0) * (6 + sp * .8));
      }
    }
  }

  addEventListener('pointermove', e => {
    ptr.px = ptr.x; ptr.py = ptr.y; ptr.x = e.clientX; ptr.y = e.clientY;
    if (!ptr.init) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.init = true; }
    if (!ptr.down) crossStrings(ptr.px, ptr.py, ptr.x, ptr.y);
  });
  addEventListener('pointerdown', e => {
    if (!introEl.classList.contains('gone')) introEl.classList.add('gone');
    startAudio();
    ptr.x = ptr.px = e.clientX; ptr.y = ptr.py = e.clientY; ptr.init = true; ptr.down = true;
    heldPulled.clear();
  });
  addEventListener('pointerup', () => {
    if (!ptr.down) return;
    ptr.down = false;
    heldPulled.forEach(i => {
      let m = 0; for (let j = 0; j < M; j++) m = Math.max(m, Math.abs(S[i].u[j]));
      if (m > 6) { note(S[i].f, Math.min(1, m / 60 + .3), (S[i].x / W - .5) * 1.6); S[i].e += m / 40; }
    });
    heldPulled.clear();
  });

  function pull() {
    const reach = (X1 - X0) / (NS - 1) * 2.6;
    for (let i = 0; i < NS; i++) {
      const dx = ptr.x - S[i].x;
      if (Math.abs(dx) > reach) continue;
      const gx = Math.exp(-(dx * dx) / (reach * reach * .5));
      heldPulled.add(i);
      for (let j = 1; j < M - 1; j++) {
        const yy = Y0 + (Y1 - Y0) * j / (M - 1), dy = ptr.y - yy;
        const g = gx * Math.exp(-(dy * dy) / (150 * 150));
        S[i].v[j] += (dx - S[i].u[j]) * g * .03;
        S[i].v[j] *= .94;
      }
    }
  }

  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { wind = !wind; e.preventDefault(); }
    else if ('1234'.includes(k) && k) { scale = +k - 1; setFreqs(); scaleEl.textContent = SCALES[scale].name; scaleEl.style.letterSpacing = '.1em'; setTimeout(() => scaleEl.style.letterSpacing = '', 600); }
    else if (k === 'r') { sympathy = !sympathy; symEl.textContent = sympathy ? 'on' : 'off'; }
    else if (k === 'c') pal = (pal + 1) % PALS.length;
    else if (k === 'h') keysEl.classList.toggle('off');
  });

  // ---------- draw ----------
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(5,2,10,.28)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    for (let i = 0; i < NS; i++) {
      const s = S[i], hue = PALS[pal](i) % 360;
      const glow = Math.min(1, s.e * 1.4);
      const path = new Path2D();
      for (let j = 0; j < M; j++) {
        const x = s.x + s.u[j], y = Y0 + (Y1 - Y0) * j / (M - 1);
        j ? path.lineTo(x, y) : path.moveTo(x, y);
      }
      ctx.strokeStyle = `hsla(${hue},100%,60%,${.08 + glow * .35})`;
      ctx.lineWidth = 6 + glow * 16; ctx.stroke(path);
      ctx.strokeStyle = `hsla(${hue},90%,${65 + glow * 25}%,${.55 + glow * .45})`;
      ctx.lineWidth = 1 + glow * 1.8; ctx.stroke(path);
    }

    // anchor beads
    for (let i = 0; i < NS; i++) {
      const hue = PALS[pal](i) % 360;
      ctx.fillStyle = `hsla(${hue},100%,75%,.9)`;
      ctx.beginPath(); ctx.arc(S[i].x, Y0, 2.5, 0, 7); ctx.arc(S[i].x, Y1, 2.5, 0, 7); ctx.fill();
    }

    // cursor
    ctx.fillStyle = ptr.down ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(ptr.x, ptr.y, ptr.down ? 7 : 3, 0, 7); ctx.fill();
  }

  function frame() {
    time += .016;
    if (wind) {
      for (let k = 0; k < 2; k++) {
        const i = (Math.random() * NS) | 0, j = 2 + ((Math.random() * (M - 4)) | 0);
        S[i].v[j] += (Math.random() - .5) * .6;
      }
      if (Math.random() < .015) pluck((Math.random() * NS) | 0, Y0 + Math.random() * (Y1 - Y0), (Math.random() - .5) * 30);
    }
    if (ptr.down) pull();
    step(); step();
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
