(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const beatEl = document.getElementById('beat');
  const layersEl = document.getElementById('layers');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const TAU = Math.PI * 2;
  const TYPES = ['RINGS', 'STRIPES', 'SPOKES', 'GRID', 'SPIRAL'];
  const WAVES = ['sine', 'triangle', 'sine', 'triangle', 'sine'];
  const BLENDS = [
    { op: 'lighter',    bg: '#000' },
    { op: 'difference', bg: '#fff' },
    { op: 'exclusion',  bg: '#000' },
  ];
  const PALETTES = [
    [0, 120, 240, 60, 300, 180],       // pure RGB-ish mixing
    [320, 280, 200, 340, 260, 220],    // violet / rose
    [20, 45, 10, 35, 55, 0],           // ember
    [160, 190, 140, 210, 120, 175],    // lagoon
  ];
  const MAX = 6;

  let W, H, DPR, R;
  let blend = 0, pal = 0, drift = true, time = 0;
  let layers = [], sel = 0, dragging = false;
  const mouse = { x: 0, y: 0 };

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    R = Math.hypot(W, H);
  }
  addEventListener('resize', resize);
  resize();

  // ---------- audio ----------
  let ac, master;
  const freqOf = sp => Math.min(1000, Math.max(70, 5200 / sp));

  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination);
    layers.forEach(attachVoice);
  }
  function attachVoice(L) {
    if (!ac || L.osc) return;
    L.osc = ac.createOscillator(); L.osc.type = WAVES[L.type];
    L.g = ac.createGain(); L.g.gain.value = 0;
    L.pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    L.osc.frequency.value = freqOf(L.sp);
    L.osc.connect(L.g);
    if (L.pan) { L.g.connect(L.pan); L.pan.connect(master); } else L.g.connect(master);
    L.osc.start();
    L.g.gain.setTargetAtTime(.16 / Math.sqrt(layers.length), ac.currentTime, .3);
  }
  function detachVoice(L) {
    if (!L.osc) return;
    const o = L.osc, g = L.g;
    g.gain.setTargetAtTime(0, ac.currentTime, .1);
    setTimeout(() => { try { o.stop(); o.disconnect(); g.disconnect(); } catch (e) {} }, 600);
    L.osc = null;
  }
  function syncAudio() {
    if (!ac) return;
    const t = ac.currentTime;
    for (const L of layers) {
      if (!L.osc) continue;
      L.osc.type = WAVES[L.type];
      L.osc.frequency.setTargetAtTime(freqOf(L.sp), t, .05);
      L.g.gain.setTargetAtTime(.16 / Math.sqrt(layers.length), t, .2);
      if (L.pan) L.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, (L.x / W - .5) * 2)), t, .05);
    }
  }

  // ---------- layers ----------
  function mk(type, x, y, sp, rot) {
    const L = { type, ax: x, ay: y, x, y, sp, rot, ph: Math.random() * 50, hueI: layers.length, seed: Math.random() * 10 };
    layers.push(L); attachVoice(L);
    return L;
  }
  mk(0, W * .38, H * .5, 14, 0);
  mk(0, W * .62, H * .5, 14.6, 0);
  mk(1, W * .5, H * .5, 17, .3);

  // ---------- drawing ----------
  function colour(L) {
    const h = PALETTES[pal][L.hueI % 6];
    return blend === 1 ? `hsl(${h},90%,45%)` : `hsl(${h},100%,${blend === 0 ? 50 : 55}%)`;
  }

  function drawLayer(L) {
    const sp = L.sp, off = L.ph % sp;
    ctx.save();
    ctx.translate(L.x, L.y); ctx.rotate(L.rot);
    const col = colour(L);
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = sp * .46;
    ctx.beginPath();
    switch (L.type) {
      case 0:
        for (let r = off + sp * .5; r < R; r += sp) { ctx.moveTo(r, 0); ctx.arc(0, 0, r, 0, TAU); }
        ctx.stroke(); break;
      case 1:
        for (let y = -R + off; y < R; y += sp) { ctx.moveTo(-R, y); ctx.lineTo(R, y); }
        ctx.stroke(); break;
      case 2: {
        const n = Math.max(8, Math.round(1100 / sp)), w = TAU / n;
        for (let i = 0; i < n; i++) { const a = i * w + L.ph * .002; ctx.moveTo(0, 0); ctx.arc(0, 0, R, a, a + w * .5); ctx.closePath(); }
        ctx.fill(); break;
      }
      case 3:
        for (let v = -R + off; v < R; v += sp) { ctx.moveTo(-R, v); ctx.lineTo(R, v); ctx.moveTo(v, -R); ctx.lineTo(v, R); }
        ctx.lineWidth = sp * .3; ctx.stroke(); break;
      case 4: {
        const k = sp / TAU;
        let th = 0;
        ctx.moveTo(0, 0);
        while (k * th < R) {
          const r = k * th;
          const a = th - L.ph * .02;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          th += Math.min(.2, 3 / (r + 6));
        }
        ctx.stroke(); break;
      }
    }
    ctx.restore();
  }

  function drawHandles() {
    ctx.globalCompositeOperation = 'source-over';
    layers.forEach((L, i) => {
      const s = i === sel, r = s ? 11 : 6;
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.arc(L.x, L.y, r, 0, TAU); ctx.stroke();
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.arc(L.x, L.y, r, 0, TAU); ctx.stroke();
      if (s) {
        ctx.beginPath(); ctx.moveTo(L.x - 18, L.y); ctx.lineTo(L.x + 18, L.y);
        ctx.moveTo(L.x, L.y - 18); ctx.lineTo(L.x, L.y + 18);
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#000'; ctx.stroke();
        ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
      }
    });
  }

  // ---------- readouts ----------
  let hudTick = 0;
  function updateHud() {
    if (++hudTick % 6) return;
    const S = layers[sel];
    if (S) {
      let best = null, bd = 1e9;
      layers.forEach(L => { if (L !== S) { const d = Math.abs(freqOf(L.sp) - freqOf(S.sp)); if (d < bd) { bd = d; best = L; } } });
      beatEl.textContent = best
        ? (bd < .35 ? 'UNISON' : `BEAT ${bd.toFixed(1)} HZ`)
        : `${freqOf(S.sp).toFixed(0)} HZ`;
    }
    layersEl.textContent = layers.map((L, i) =>
      `${i === sel ? '>' : ' '} ${String(i + 1).padStart(2, '0')} ${TYPES[L.type].padEnd(6)} ${freqOf(L.sp).toFixed(1).padStart(6)} hz  ${(((L.rot % TAU) + TAU) % TAU * 57.2958).toFixed(0).padStart(3)}°`
    ).join('\n');
  }

  // ---------- input ----------
  function nearest(x, y) {
    let bi = 0, bd = 1e12;
    layers.forEach((L, i) => { const d = (L.x - x) ** 2 + (L.y - y) ** 2; if (d < bd) { bd = d; bi = i; } });
    return bi;
  }
  addEventListener('pointermove', e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (dragging) { const L = layers[sel]; L.ax = mouse.x; L.ay = mouse.y; L.x = mouse.x; L.y = mouse.y; }
    else sel = nearest(mouse.x, mouse.y);
  });
  addEventListener('pointerdown', e => {
    if (!introEl.classList.contains('gone')) { introEl.classList.add('gone'); }
    startAudio();
    mouse.x = e.clientX; mouse.y = e.clientY;
    sel = nearest(mouse.x, mouse.y);
    dragging = true;
    const L = layers[sel]; L.ax = mouse.x; L.ay = mouse.y; L.x = mouse.x; L.y = mouse.y;
  });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('wheel', e => {
    const L = layers[sel]; if (!L) return;
    if (e.shiftKey) L.rot += (e.deltaY || e.deltaX) * .0012;
    else L.sp = Math.min(90, Math.max(5, L.sp * Math.pow(1.0035, e.deltaY)));
    syncAudio();
  }, { passive: true });

  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { drift = !drift; e.preventDefault(); }
    else if (k === 'n' && layers.length < MAX) {
      const L = mk((Math.random() * TYPES.length) | 0, mouse.x || W / 2, mouse.y || H / 2, 10 + Math.random() * 20, Math.random() * TAU);
      sel = layers.indexOf(L);
    }
    else if ((k === 'x' || k === 'backspace') && layers.length > 1) {
      detachVoice(layers[sel]); layers.splice(sel, 1); sel = Math.min(sel, layers.length - 1);
    }
    else if (k === 't') { const L = layers[sel]; L.type = (L.type + 1) % TYPES.length; }
    else if (k === 'd') blend = (blend + 1) % BLENDS.length;
    else if (k === 'c') pal = (pal + 1) % PALETTES.length;
    else if (k === 'h') { keysEl.classList.toggle('off'); layersEl.classList.toggle('off'); }
    syncAudio();
  });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 16.67, 3); last = now;
    time += dt * .016;

    layers.forEach((L, i) => {
      L.ph += dt * (.25 + i * .05);
      if (drift) {
        L.rot += dt * .0006 * (i % 2 ? -1 : 1) * (i + 1);
        if (!(dragging && i === sel)) {
          L.x = L.ax + Math.sin(time * .5 + L.seed) * 26;
          L.y = L.ay + Math.cos(time * .43 + L.seed * 1.7) * 26;
        }
      }
    });
    if (ac) syncAudio();

    const B = BLENDS[blend];
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = B.bg; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = B.op;
    layers.forEach(drawLayer);
    drawHandles();
    updateHud();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
