(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const typedEl = document.getElementById('typed');
  const stateEl = document.getElementById('state');
  const personaEl = document.getElementById('persona');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const TAU = Math.PI * 2;
  const N = 520;
  const WORDS = ['drift', 'hush', 'swarm', 'lull', 'wing', 'ember', 'echo', 'tide', 'flock', 'dusk', 'hum', 'bloom', 'wander'];
  const ALPHA = 'abcdefghijklmnopqrstuvwxyz';
  const TEMPERS = [
    { name: 'murmuration', sep: 1.25, ali: .085, coh: .006, speed: 2.7, rad: 75 },
    { name: 'swarm',       sep: 1.6,  ali: .04,  coh: .0045, speed: 3.4, rad: 60 },
    { name: 'storm',       sep: 2.4,  ali: .015, coh: .0012, speed: 5.2, rad: 90 },
    { name: 'lullaby',     sep: .9,   ali: .12,  coh: .008, speed: 1.5, rad: 95 },
  ];
  const PALS = [
    (h, t) => `hsl(${(h * 57.3 + t * 22 + 360) % 360},90%,66%)`,
    (h, t) => `hsl(${200 + Math.sin(h * 2) * 60},90%,${60 + Math.sin(t + h) * 12}%)`,
    (h, t) => `hsl(${(20 + Math.cos(h) * 30 + 360) % 360},100%,${58 + Math.sin(h * 3) * 10}%)`,
    (h, t) => `hsl(0,0%,${60 + Math.sin(h * 2 + t) * 35}%)`,
  ];
  const FONT = '"Gasoek One", "Arial Black", sans-serif';

  let W, H, DPR;
  let temper = 0, pal = 0, time = 0;
  let forming = false, formAt = 0, formStep = 10, buf = '';
  let lastInput = performance.now();
  const ptr = { x: -999, y: -999, down: false };
  const A = [];

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#06040a'; ctx.fillRect(0, 0, W, H);
  }
  addEventListener('resize', resize);
  resize();

  for (let i = 0; i < N; i++) {
    const a = Math.random() * TAU;
    A.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: Math.cos(a) * 2, vy: Math.sin(a) * 2,
      ch: ALPHA[(Math.random() * 26) | 0],
      sz: 15 + Math.random() * 12, cur: 20,
      tx: 0, ty: 0, has: false, ang: a, ph: Math.random() * TAU,
    });
  }

  // ---------- forming words ----------
  const off = document.createElement('canvas');
  const octx = off.getContext('2d', { willReadFrequently: true });

  function formWord(word) {
    word = word.trim().toLowerCase().slice(0, 16);
    if (!word) return;
    off.width = W; off.height = H;
    octx.clearRect(0, 0, W, H);
    octx.fillStyle = '#fff'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
    octx.font = `100px ${FONT}`;
    const w100 = octx.measureText(word).width || 100;
    const size = Math.min(H * .42, 100 * (W * .86) / w100);
    octx.font = `${size}px ${FONT}`;
    octx.fillText(word, W / 2, H * .46);
    const data = octx.getImageData(0, 0, W, H).data;

    // choose a grid step that yields roughly N*0.92 sample points
    let total2 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > 128) total2++;
    const step = Math.max(4, Math.round(2 * Math.sqrt(total2 / (N * .92))));
    const pts = [];
    for (let y = step / 2 | 0; y < H; y += step)
      for (let x = step / 2 | 0; x < W; x += step)
        if (data[(y * W + x) * 4 + 3] > 128) pts.push([x, y]);
    for (let i = pts.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pts[i], pts[j]] = [pts[j], pts[i]]; }

    const letters = word.replace(/\s/g, '') || word;
    for (let i = 0; i < N; i++) {
      const a = A[i];
      if (i < pts.length) {
        a.tx = pts[i][0]; a.ty = pts[i][1]; a.has = true;
        a.ch = letters[i % letters.length];
      } else a.has = false;
    }
    formStep = step;
    forming = true; formAt = time;
    stateEl.textContent = 'FORM'; stateEl.style.letterSpacing = '.15em';
    setTimeout(() => stateEl.style.letterSpacing = '', 600);
  }

  function disperse(power = 1) {
    if (!forming && power < 1.5) return;
    forming = false;
    A.forEach(a => {
      a.has = false;
      const ang = Math.random() * TAU, s = (2 + Math.random() * 5) * power;
      a.vx += Math.cos(ang) * s; a.vy += Math.sin(ang) * s;
      if (Math.random() < .5) a.ch = ALPHA[(Math.random() * 26) | 0];
    });
    stateEl.textContent = 'FLOCK';
  }

  // ---------- boids with spatial grid ----------
  const CELL = 100;
  let cols, rows, grid;
  function buildGrid() {
    cols = Math.ceil(W / CELL); rows = Math.ceil(H / CELL);
    grid = Array.from({ length: cols * rows }, () => []);
    for (let i = 0; i < N; i++) {
      const a = A[i];
      const cx = Math.min(cols - 1, Math.max(0, (a.x / CELL) | 0)), cy = Math.min(rows - 1, Math.max(0, (a.y / CELL) | 0));
      grid[cy * cols + cx].push(i);
    }
  }

  function step(dt) {
    const T = TEMPERS[temper];
    buildGrid();
    const r2 = T.rad * T.rad, sepR = 26 * 26;
    for (let i = 0; i < N; i++) {
      const a = A[i];

      if (forming && a.has) {
        const dx = a.tx - a.x, dy = a.ty - a.y;
        a.vx += dx * .014 * dt; a.vy += dy * .014 * dt;
        a.vx *= Math.pow(.86, dt); a.vy *= Math.pow(.86, dt);
        // little shimmer so the word breathes
        a.vx += Math.sin(time * 3 + a.ph) * .03; a.vy += Math.cos(time * 2.6 + a.ph) * .03;
      } else {
        let ax = 0, ay = 0, cxp = 0, cyp = 0, sx = 0, sy = 0, n = 0;
        const gx = Math.min(cols - 1, Math.max(0, (a.x / CELL) | 0)), gy = Math.min(rows - 1, Math.max(0, (a.y / CELL) | 0));
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const x = gx + ox, y = gy + oy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          const cell = grid[y * cols + x];
          for (let k = 0; k < cell.length; k++) {
            const b = A[cell[k]]; if (b === a) continue;
            const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
            if (d2 > r2) continue;
            n++; ax += b.vx; ay += b.vy; cxp += b.x; cyp += b.y;
            if (d2 < sepR) { const inv = 1 / (d2 + 1); sx -= dx * inv; sy -= dy * inv; }
          }
        }
        if (n) {
          a.vx += ((ax / n - a.vx) * T.ali + (cxp / n - a.x) * T.coh + sx * T.sep * 14) * dt;
          a.vy += ((ay / n - a.vy) * T.ali + (cyp / n - a.y) * T.coh + sy * T.sep * 14) * dt;
        }
        // slow turbulence keeps the whole cloud alive
        const na = Math.sin(a.x * .004 + time * .5) + Math.cos(a.y * .005 - time * .4);
        a.vx += Math.cos(na * 2) * .035 * dt; a.vy += Math.sin(na * 2) * .035 * dt;

        const sp = Math.hypot(a.vx, a.vy) || 1;
        const lim = T.speed * (forming ? .8 : 1);
        if (sp > lim) { a.vx *= lim / sp; a.vy *= lim / sp; }
        else if (sp < lim * .45) { a.vx *= (lim * .45) / sp; a.vy *= (lim * .45) / sp; }
      }

      // pointer: repel, or call when held
      const mx = a.x - ptr.x, my = a.y - ptr.y, md2 = mx * mx + my * my;
      if (md2 < 150 * 150) {
        const d = Math.sqrt(md2) + 1, f = (1 - d / 150);
        if (ptr.down) { a.vx -= mx / d * f * .9 * dt; a.vy -= my / d * f * .9 * dt; }
        else { a.vx += mx / d * f * 1.6 * dt; a.vy += my / d * f * 1.6 * dt; }
      }

      a.x += a.vx * dt; a.y += a.vy * dt;
      if (!(forming && a.has)) {
        if (a.x < -30) a.x = W + 30; else if (a.x > W + 30) a.x = -30;
        if (a.y < -30) a.y = H + 30; else if (a.y > H + 30) a.y = -30;
      }

      // orientation + size
      const heading = Math.atan2(a.vy, a.vx);
      let settle = 0;
      if (forming && a.has) { const d = Math.hypot(a.tx - a.x, a.ty - a.y); settle = Math.max(0, 1 - d / 60); }
      let da = heading - a.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
      a.ang += da * .2;
      a.settle = settle;
      const tsz = settle > 0 ? formStep * 1.55 : a.sz;
      a.cur += (tsz - a.cur) * .12;
    }
  }

  // ---------- drawing ----------
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = forming ? 'rgba(6,4,10,.3)' : 'rgba(6,4,10,.16)';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `40px ${FONT}`;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      const a = A[i], s = a.cur / 40;
      const rot = a.ang * (1 - a.settle);
      const c = Math.cos(rot) * s * DPR, sn = Math.sin(rot) * s * DPR;
      ctx.setTransform(c, sn, -sn, c, a.x * DPR, a.y * DPR);
      ctx.fillStyle = a.settle > .85 ? `hsl(${40 + Math.sin(time + a.ph) * 20},100%,${78 + a.settle * 10}%)` : PALS[pal](a.ang, time);
      ctx.globalAlpha = a.settle > .5 ? .95 : .75;
      ctx.fillText(a.ch, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- input ----------
  function activity() { lastInput = performance.now(); }
  addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; activity(); });
  addEventListener('pointerdown', e => {
    introEl.classList.add('gone');
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.down = true; activity();
    // shockwave
    A.forEach(a => {
      const dx = a.x - ptr.x, dy = a.y - ptr.y, d = Math.hypot(dx, dy) + 1;
      const f = Math.max(0, 1 - d / 380) * 11;
      a.vx += dx / d * f; a.vy += dy / d * f;
    });
    if (forming) disperse(.6);
  });
  addEventListener('pointerup', () => { ptr.down = false; });
  addEventListener('pointerleave', () => { ptr.x = ptr.y = -999; });

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    activity();
    if (e.key === 'Tab') { e.preventDefault(); temper = (temper + 1) % TEMPERS.length; personaEl.textContent = TEMPERS[temper].name; }
    else if (e.key === 'Enter') { formWord(buf || WORDS[(Math.random() * WORDS.length) | 0]); buf = ''; typedEl.textContent = ''; }
    else if (e.key === 'Escape') { disperse(1.6); buf = ''; typedEl.textContent = ''; }
    else if (e.key === 'Backspace') { buf = buf.slice(0, -1); typedEl.textContent = buf; }
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      if (k === '1') { pal = (pal + 1) % PALS.length; return; }
      if (k === '2') { keysEl.classList.toggle('off'); return; }
      if (e.key === ' ') e.preventDefault();
      if (buf.length < 16) { buf += e.key; typedEl.textContent = buf; }
    }
  });

  // idle: the flock performs on its own
  setInterval(() => {
    if (introEl.classList.contains('gone') === false) return;
    const idle = performance.now() - lastInput;
    if (!forming && idle > 6000) { formWord(WORDS[(Math.random() * WORDS.length) | 0]); lastInput = performance.now() - 2500; }
    else if (forming && idle > 6500 && time - formAt > 5) { disperse(1); lastInput = performance.now() - 3500; }
  }, 800);

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 16.67, 2.5); last = now;
    time += dt * .016;
    step(dt);
    draw();
    requestAnimationFrame(frame);
  }

  const ready = document.fonts && document.fonts.load ? document.fonts.load('40px "Gasoek One"').catch(() => {}) : Promise.resolve();
  ready.then(() => requestAnimationFrame(frame));
})();
