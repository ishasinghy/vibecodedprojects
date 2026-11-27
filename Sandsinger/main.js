(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const hzEl = document.getElementById('hz');
  const mnEl = document.getElementById('mn');
  const plateEl = document.getElementById('plate');
  const snapEl = document.getElementById('snap');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const PI = Math.PI, TAU = PI * 2;
  const N = 34000;
  const PLATES = ['SQUARE PLATE', 'ROUND PLATE', 'CRYSTAL PLATE'];
  const PALS = [
    [[48, 90, 78], [330, 95, 62], [215, 90, 55]],
    [[160, 90, 70], [200, 95, 60], [280, 90, 60]],
    [[20, 100, 70], [0, 95, 56], [320, 90, 48]],
    [[0, 0, 96],   [270, 70, 70], [190, 80, 55]],
  ];

  let W, H, DPR, cx, cy, S;
  let n = 3, m = 5, tn = 3, tm = 5;
  let plate = 0, pal = 0, snap = true, shaking = false;
  let energy = .8, kick = 0;

  const X = new Float32Array(N), Y = new Float32Array(N);

  function seed(i) {
    let x, y;
    do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; } while (plate === 1 && x * x + y * y > 1);
    X[i] = x; Y[i] = y;
  }
  for (let i = 0; i < N; i++) seed(i);

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    cx = W / 2; cy = H / 2 + 6;
    S = Math.min(W, H) * .46;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#08050c'; ctx.fillRect(0, 0, W, H);
  }
  addEventListener('resize', resize);
  resize();

  // ---------- the plate's standing-wave field ----------
  const C3 = Math.cos(PI / 3), S3 = Math.sin(PI / 3);
  function field(x, y) {
    if (plate === 0) {
      return Math.cos(n * PI * x) * Math.cos(m * PI * y) - Math.cos(m * PI * x) * Math.cos(n * PI * y);
    }
    if (plate === 1) {
      const r = Math.sqrt(x * x + y * y), th = Math.atan2(y, x);
      const k = Math.round(n);
      return Math.cos(k * th) * Math.cos((m + .5) * PI * r) + .35 * Math.cos((n + 1) * PI * r * r);
    }
    const a = n * PI, b = m * PI;
    return (Math.cos(a * x) + Math.cos(a * (x * C3 + y * S3)) + Math.cos(a * (x * C3 - y * S3))) * .5 +
           (Math.cos(b * y) + Math.cos(b * (y * C3 + x * S3)) + Math.cos(b * (y * C3 - x * S3))) * .5;
  }

  // ---------- audio ----------
  let ac, o1, o2, g, lp;
  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    o1 = ac.createOscillator(); o1.type = 'sine';
    o2 = ac.createOscillator(); o2.type = 'triangle';
    const g2 = ac.createGain(); g2.gain.value = .25;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    g = ac.createGain(); g.gain.value = 0;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(ac.destination);
    o1.start(); o2.start();
  }
  function hzNow() { return 38 * Math.sqrt(n * n + m * m) + 40; }
  function updateAudio(f) {
    if (!ac) return;
    const t = ac.currentTime;
    o1.frequency.setTargetAtTime(f, t, .06);
    o2.frequency.setTargetAtTime(f * .5, t, .06);
    g.gain.setTargetAtTime(.05 + Math.min(energy, 2.4) * .045 + kick * .05, t, .08);
  }

  // ---------- input ----------
  const ptr = { x: W / 2, y: H / 2 };
  function retune() {
    const hi = 11;
    let a = 1 + (ptr.x / W) * hi, b = 1 + (1 - ptr.y / H) * hi;
    if (snap) { a = Math.round(a); b = Math.round(b); if (a === b) b = a < hi ? b + 1 : b - 1; }
    tn = a; tm = b;
  }
  addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; retune(); });
  addEventListener('pointerdown', e => {
    introEl.classList.add('gone'); startAudio();
    ptr.x = e.clientX; ptr.y = e.clientY; retune();
    kick = 1;
    // scatter nearby sand
    const gx = (e.clientX - cx) / S, gy = (e.clientY - cy) / S;
    for (let i = 0; i < N; i++) {
      const dx = X[i] - gx, dy = Y[i] - gy, d2 = dx * dx + dy * dy;
      if (d2 < .09) { const a = Math.random() * TAU, s = (1 - d2 / .09) * .35 * Math.random(); X[i] += Math.cos(a) * s; Y[i] += Math.sin(a) * s; }
    }
  });
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { shaking = true; e.preventDefault(); }
    else if ('123'.includes(k) && k) {
      plate = +k - 1; plateEl.textContent = PLATES[plate];
      for (let i = 0; i < N; i++) if (plate === 1 && X[i] * X[i] + Y[i] * Y[i] > 1) seed(i);
      kick = 1;
    }
    else if (k === 'q') { snap = !snap; snapEl.textContent = snap ? 'on' : 'off'; retune(); }
    else if (k === 'c') pal = (pal + 1) % PALS.length;
    else if (k === 'h') keysEl.classList.toggle('off');
  });
  addEventListener('keyup', e => { if (e.code === 'Space') shaking = false; });

  // ---------- simulation ----------
  function step() {
    const amp = energy * .075;
    const circ = plate === 1;
    const buckets = [[], [], []];
    for (let i = 0; i < N; i++) {
      let x = X[i], y = Y[i];
      const a = Math.abs(field(x, y));
      const s = (a * amp + .0004);
      x += (Math.random() - .5) * 2 * s;
      y += (Math.random() - .5) * 2 * s;
      if (circ) { const r2 = x * x + y * y; if (r2 > 1) { const r = Math.sqrt(r2); x /= r; y /= r; } }
      else { x = x < -1 ? -1 : x > 1 ? 1 : x; y = y < -1 ? -1 : y > 1 ? 1 : y; }
      X[i] = x; Y[i] = y;
      buckets[a < .07 ? 0 : a < .35 ? 1 : 2].push(i);
    }
    return buckets;
  }

  function draw(buckets) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(8,5,12,.34)'; ctx.fillRect(0, 0, W, H);

    // plate outline
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1;
    ctx.beginPath();
    if (plate === 1) ctx.arc(cx, cy, S + 10, 0, TAU); else ctx.rect(cx - S - 10, cy - S - 10, 2 * S + 20, 2 * S + 20);
    ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    const sizes = [1.7, 1.3, 1.0], alphas = [.95, .6, .45];
    for (let b = 0; b < 3; b++) {
      const c = PALS[pal][b];
      ctx.fillStyle = `hsla(${c[0]},${c[1]}%,${c[2]}%,${alphas[b]})`;
      ctx.beginPath();
      const sz = sizes[b], list = buckets[b];
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        ctx.rect(cx + X[i] * S, cy + Y[i] * S, sz, sz);
      }
      ctx.fill();
    }
  }

  // ---------- loop ----------
  let fr = 0;
  function frame() {
    const k = .06;
    n += (tn - n) * k; m += (tm - m) * k;
    kick *= .93;
    const target = (shaking ? 2.4 : .8) + kick * 1.5;
    energy += (target - energy) * .1;

    const f = hzNow();
    updateAudio(f);
    if (++fr % 4 === 0) {
      hzEl.textContent = String(Math.round(f)).padStart(3, '0') + ' HZ';
      mnEl.textContent = `n${n.toFixed(snap ? 0 : 1)} · m${m.toFixed(snap ? 0 : 1)}`;
    }
    draw(step());
    requestAnimationFrame(frame);
  }
  retune();
  requestAnimationFrame(frame);
})();
