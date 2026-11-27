(() => {
  const tc = document.getElementById('trail'), tx = tc.getContext('2d');
  const oc = document.getElementById('top'),   ox = oc.getContext('2d');
  const countEl = document.getElementById('count');
  const shapeEl = document.getElementById('shape');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const TAU = Math.PI * 2;
  const M = 512, K = 64, NT = 2 * K + 1;
  const HUES = [0, 150, 255, 35];
  const PENT = [0, 2, 4, 7, 9];

  let W, H, DPR, S, CX, CY;
  let hCount = 18, speed = 1, paused = false, hueSet = 0;
  let t = 0, time = 0, morphT = 1, lastInput = performance.now();

  const mkC = () => ({ re: new Float64Array(NT), im: new Float64Array(NT) });
  let cur = mkC(), from = mkC(), to = mkC();

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    for (const c of [tc, oc]) { c.width = W * DPR; c.height = H * DPR; }
    tx.setTransform(DPR, 0, 0, DPR, 0, 0); ox.setTransform(DPR, 0, 0, DPR, 0, 0);
    tx.fillStyle = '#06040c'; tx.fillRect(0, 0, W, H);
    CX = W / 2; CY = H / 2; S = Math.min(W, H) * .36;
  }
  addEventListener('resize', resize);
  resize();

  // ---------- shape -> coefficients ----------
  function resample(raw) {
    const n = raw.length, cum = [0];
    for (let i = 1; i <= n; i++) {
      const a = raw[i - 1], b = raw[i % n];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const L = cum[n], out = [];
    let seg = 0;
    for (let i = 0; i < M; i++) {
      const d = L * i / M;
      while (cum[seg + 1] < d) seg++;
      const a = raw[seg], b = raw[(seg + 1) % n], f = (d - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1);
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    let mx = 0, my = 0;
    out.forEach(p => { mx += p[0]; my += p[1]; });
    mx /= M; my /= M;
    let r = 1e-6;
    out.forEach(p => { p[0] -= mx; p[1] -= my; r = Math.max(r, Math.hypot(p[0], p[1])); });
    out.forEach(p => { p[0] /= r; p[1] /= r; });
    return out;
  }

  function dft(pts) {
    const c = mkC();
    for (let k = -K; k <= K; k++) {
      let sr = 0, si = 0;
      for (let n = 0; n < M; n++) {
        const a = -TAU * k * n / M, cs = Math.cos(a), sn = Math.sin(a);
        sr += pts[n][0] * cs - pts[n][1] * sn;
        si += pts[n][0] * sn + pts[n][1] * cs;
      }
      c.re[k + K] = sr / M; c.im[k + K] = si / M;
    }
    return c;
  }

  function setTarget(raw, name) {
    from = { re: cur.re.slice(), im: cur.im.slice() };
    to = dft(resample(raw));
    morphT = 0; lastInput = performance.now();
    shapeEl.textContent = name;
  }

  // ---------- presets ----------
  const param = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n * TAU));
  const PRESETS = [
    ['heart',   () => param(400, a => [16 * Math.pow(Math.sin(a), 3), -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))])],
    ['star',    () => param(10, a => { const i = Math.round(a / TAU * 10), r = i % 2 ? .42 : 1, q = i / 10 * TAU - Math.PI / 2; return [Math.cos(q) * r, Math.sin(q) * r]; })],
    ['trefoil', () => param(400, a => [Math.sin(a) + 2 * Math.sin(2 * a), Math.cos(a) - 2 * Math.cos(2 * a)])],
    ['infinity',() => param(400, a => { const d = 1 + Math.sin(a) ** 2; return [Math.cos(a) / d, Math.sin(a) * Math.cos(a) / d]; })],
    ['bloom',   () => param(600, a => { const r = 1 + .38 * Math.cos(7 * a); return [Math.cos(a) * r, Math.sin(a) * r]; })],
  ];
  function preset(i) { setTarget(PRESETS[i][1](), PRESETS[i][0]); presetIdx = i; }
  let presetIdx = 0;

  // ---------- audio ----------
  let ac, voices = [];
  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const master = ac.createGain(); master.gain.value = .6;
    const dl = ac.createDelay(1); dl.delayTime.value = .27;
    const fb = ac.createGain(); fb.gain.value = .35;
    const wet = ac.createGain(); wet.gain.value = .3;
    master.connect(ac.destination); master.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(ac.destination);
    for (let i = 0; i < 8; i++) {
      const o = ac.createOscillator(); o.type = i % 3 ? 'sine' : 'triangle';
      const g = ac.createGain(); g.gain.value = 0;
      const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
      o.connect(g); if (p) { g.connect(p); p.connect(master); } else g.connect(master);
      o.start(); voices.push({ o, g, p });
    }
  }
  function updateAudio(order, amps) {
    if (!ac) return;
    const now = ac.currentTime, top = amps[order[0]] || 1;
    voices.forEach((v, i) => {
      const idx = order[i], active = i < Math.min(hCount, order.length);
      if (idx === undefined || !active) { v.g.gain.setTargetAtTime(0, now, .1); return; }
      const k = Math.abs(idx - K) || 1;
      const deg = PENT[k % 5] + 12 * Math.min(3, Math.floor(k / 5));
      v.o.frequency.setTargetAtTime(110 * Math.pow(2, deg / 12), now, .05);
      v.g.gain.setTargetAtTime(.1 * Math.pow(amps[idx] / top, 1.3), now, .08);
      if (v.p) v.p.pan.setTargetAtTime(idx < K ? -.6 : .6, now, .1);
    });
  }

  // ---------- drawing ----------
  const amps = new Float64Array(NT);
  let order = [];
  function chain(tt, draw) {
    let x = CX, y = CY;
    const n = Math.min(hCount, order.length);
    for (let i = 0; i < n; i++) {
      const idx = order[i], k = idx - K, th = TAU * k * tt;
      const c = Math.cos(th), s = Math.sin(th);
      const nx = x + S * (cur.re[idx] * c - cur.im[idx] * s), ny = y + S * (cur.re[idx] * s + cur.im[idx] * c);
      if (draw) {
        const r = amps[idx] * S;
        if (r > 1.2) {
          ox.strokeStyle = `rgba(255,255,255,${Math.min(.3, .06 + r / 400)})`; ox.lineWidth = 1;
          ox.beginPath(); ox.arc(x, y, r, 0, TAU); ox.stroke();
        }
        ox.strokeStyle = 'rgba(255,255,255,.45)';
        ox.beginPath(); ox.moveTo(x, y); ox.lineTo(nx, ny); ox.stroke();
      }
      x = nx; y = ny;
    }
    return [x, y];
  }

  let prev = null;
  function drawStep(sub, hue) {
    const p = chain(t, sub);
    if (prev && !isNaN(p[0])) {
      tx.globalCompositeOperation = 'lighter'; tx.lineCap = 'round';
      tx.strokeStyle = `hsla(${hue},100%,60%,.16)`; tx.lineWidth = 9;
      tx.beginPath(); tx.moveTo(prev[0], prev[1]); tx.lineTo(p[0], p[1]); tx.stroke();
      tx.strokeStyle = `hsla(${hue},100%,78%,.95)`; tx.lineWidth = 2.2;
      tx.beginPath(); tx.moveTo(prev[0], prev[1]); tx.lineTo(p[0], p[1]); tx.stroke();
    }
    prev = p;
    return p;
  }

  // ---------- input ----------
  let stroke = null;
  addEventListener('pointerdown', e => {
    introEl.classList.add('gone'); startAudio();
    stroke = [[e.clientX, e.clientY]]; lastInput = performance.now();
  });
  addEventListener('pointermove', e => {
    if (!stroke) return;
    const l = stroke[stroke.length - 1];
    if (Math.hypot(e.clientX - l[0], e.clientY - l[1]) > 3) stroke.push([e.clientX, e.clientY]);
    lastInput = performance.now();
  });
  addEventListener('pointerup', () => {
    if (stroke && stroke.length > 12) setTarget(stroke, 'yours');
    stroke = null;
  });
  addEventListener('wheel', e => {
    const step = Math.max(1, Math.round(hCount * .1));
    hCount = Math.max(1, Math.min(NT - 1, hCount + (e.deltaY < 0 ? step : -step)));
    lastInput = performance.now();
  }, { passive: true });
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if ('12345'.includes(k) && k) preset(+k - 1);
    else if (e.key === 'ArrowUp') { speed = Math.min(6, speed * 1.25); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { speed = Math.max(.1, speed / 1.25); e.preventDefault(); }
    else if (e.code === 'Space') { paused = !paused; e.preventDefault(); }
    else if (k === 'c') hueSet = (hueSet + 1) % HUES.length;
    else if (k === 'h') keysEl.classList.toggle('off');
  });

  // ---------- loop ----------
  let last = performance.now(), fr = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    time += dt;

    if (morphT < 1) {
      morphT = Math.min(1, morphT + dt / 1.6);
      const e = morphT * morphT * (3 - 2 * morphT);
      for (let i = 0; i < NT; i++) {
        cur.re[i] = from.re[i] + (to.re[i] - from.re[i]) * e;
        cur.im[i] = from.im[i] + (to.im[i] - from.im[i]) * e;
      }
    }
    order = [];
    for (let i = 0; i < NT; i++) { amps[i] = Math.hypot(cur.re[i], cur.im[i]); if (i !== K) order.push(i); }
    order.sort((a, b) => amps[b] - amps[a]);

    tx.globalCompositeOperation = 'source-over';
    tx.fillStyle = 'rgba(6,4,12,.05)'; tx.fillRect(0, 0, W, H);
    ox.clearRect(0, 0, W, H);
    ox.globalCompositeOperation = 'source-over';

    if (!paused) {
      const sub = 4, inc = dt * speed / 12 / sub;
      for (let i = 0; i < sub; i++) {
        t += inc;
        drawStep(false, (HUES[hueSet] + time * 30 + t * 360) % 360);
      }
    }
    const tip = chain(t, true);
    ox.fillStyle = '#fff';
    ox.beginPath(); ox.arc(tip[0], tip[1], 4, 0, TAU); ox.fill();

    if (stroke) {
      ox.strokeStyle = '#fff'; ox.lineWidth = 2.5; ox.lineJoin = 'round';
      ox.beginPath(); stroke.forEach((p, i) => i ? ox.lineTo(p[0], p[1]) : ox.moveTo(p[0], p[1])); ox.stroke();
    }

    updateAudio(order, amps);
    if (++fr % 4 === 0) countEl.textContent = String(hCount).padStart(2, '0');

    if (introEl.classList.contains('gone') && !stroke && now - lastInput > 14000) {
      preset((presetIdx + 1) % PRESETS.length);
    }
    requestAnimationFrame(frame);
  }

  preset(0);
  cur = { re: to.re.slice(), im: to.im.slice() }; from = { re: to.re.slice(), im: to.im.slice() }; morphT = 1;
  requestAnimationFrame(frame);
})();
