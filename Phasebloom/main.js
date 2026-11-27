(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const titleEl = document.getElementById('title');
  const whisperEl = document.getElementById('whisper');
  const hudEl = document.getElementById('hud');
  const symEl = document.getElementById('sym');
  const introEl = document.getElementById('intro');

  const TAU = Math.PI * 2;
  const N = 1600;
  const BUCKETS = 6;
  let W, H, DPR, CX, CY;

  const MODES = [
    { name: 'DRIFT',    line: 'the field remembers your hand' },
    { name: 'ORBIT',    line: 'everything falls toward something' },
    { name: 'WEAVE',    line: 'two frequencies, one thread' },
    { name: 'COLLAPSE', line: 'order is only a slow chaos' },
  ];

  let mode = 0, sym = 6, mirror = true, palette = 0;
  let time = 0, slow = 1, slowTarget = 1;
  let kick = 0;
  const mouse = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0 };
  const rings = [];

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    CX = W / 2; CY = H / 2;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#05030f';
    ctx.fillRect(0, 0, W, H);
  }
  addEventListener('resize', resize);
  resize();

  const R = () => Math.min(W, H) * 0.5;

  // ---------- particles ----------
  const P = [];
  for (let i = 0; i < N; i++) {
    P.push({ x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, u: 0, v: 0, s: Math.random() * TAU, life: 0 });
  }
  function spawn(p) {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R() * 1.1;
    p.x = p.px = Math.cos(a) * r; p.y = p.py = Math.sin(a) * r;
    p.vx = p.vy = 0;
    p.u = (Math.random() - .5) * 3; p.v = (Math.random() - .5) * 3;
    p.life = 120 + Math.random() * 400;
  }
  P.forEach(spawn);

  // ---------- update per mode ----------
  function field(x, y, t) {
    return (Math.sin(x * .0045 + t) + Math.sin(y * .0039 - t * .7) +
            Math.sin((x + y) * .0021 + t * .3) + Math.sin((x - y) * .003 - t * .5)) * 1.1;
  }

  function step(dt) {
    const t = time, r = R();
    const mx = mouse.x - CX, my = mouse.y - CY;
    const mspeed = Math.min(Math.hypot(mouse.vx, mouse.vy), 40);

    for (let i = 0; i < N; i++) {
      const p = P[i];
      p.px = p.x; p.py = p.y;
      if (--p.life < 0) spawn(p);

      if (mode === 0) { // DRIFT: flow field + swirling cursor
        const a = field(p.x, p.y, t * .4);
        p.vx += Math.cos(a) * .22 * dt;
        p.vy += Math.sin(a) * .22 * dt;
        const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy + 900;
        const f = (9000 + mspeed * 900) / d2;
        p.vx += (-dy * f * .02 - dx * f * .004) * dt;
        p.vy += ( dx * f * .02 - dy * f * .004) * dt;
        p.vx *= .955; p.vy *= .955;
        p.x += p.vx * dt * 2.2; p.y += p.vy * dt * 2.2;
      } else if (mode === 1) { // ORBIT: gravity wells around cursor and centre
        const wells = [[mx, my, 1.0], [0, 0, .35]];
        for (const [wx, wy, m] of wells) {
          const dx = wx - p.x, dy = wy - p.y, d2 = dx * dx + dy * dy + 1600, d = Math.sqrt(d2);
          const g = (260 * m) / d2 * 60;
          p.vx += dx / d * g * dt * .1 + (-dy / d) * g * dt * .03;
          p.vy += dy / d * g * dt * .1 + ( dx / d) * g * dt * .03;
        }
        p.vx *= .992; p.vy *= .992;
        p.x += p.vx * dt; p.y += p.vy * dt;
      } else if (mode === 2) { // WEAVE: lissajous threads, cursor tunes the ratio
        p.s += dt * .004 * (1 + mspeed * .02);
        const fx = 2 + Math.round((mx / W + .5) * 4), fy = 3 + Math.round((my / H + .5) * 4);
        const k = i / N * TAU;
        const A = r * (.8 + .15 * Math.sin(t + k * 3));
        p.x = A * Math.sin(fx * (t * .3 + k) + p.s) * Math.cos(k * 2 + t * .1);
        p.y = A * Math.sin(fy * (t * .3 + k) + p.s * 1.3);
        p.life = 999;
      } else { // COLLAPSE: clifford attractor, cursor bends the parameters
        const a = -1.4 + (mx / W) * 1.6 + kick * .5 + Math.sin(t * .05) * .1;
        const b = 1.6 + (my / H) * 1.4 + Math.cos(t * .04) * .1;
        const c = 1.0 + Math.sin(t * .07) * .3, d = 0.7 + Math.cos(t * .06) * .3;
        const nu = Math.sin(a * p.v) + c * Math.cos(a * p.u);
        const nv = Math.sin(b * p.u) + d * Math.cos(b * p.v);
        p.u = nu; p.v = nv;
        p.x = nu * r * .42; p.y = nv * r * .42;
        p.px = p.x; p.py = p.y;
      }

      // soft containment
      const d = Math.hypot(p.x, p.y);
      if (d > r * 1.35) spawn(p);
    }
  }

  // ---------- drawing ----------
  function hueFor(b) {
    const base = [time * 14, 180 + time * 8, 300 - time * 10, 40 + time * 20][palette];
    return (base + b * [60, 40, 90, 25][palette]) % 360;
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = mode === 3 ? 'rgba(5,3,15,.22)' : 'rgba(5,3,15,.07)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = mode === 3 ? 1.1 : 1.3;
    ctx.lineCap = 'round';

    const copies = [];
    for (let k = 0; k < sym; k++) {
      const a = k / sym * TAU, c = Math.cos(a) * DPR, s = Math.sin(a) * DPR;
      copies.push([c, s, -s, c]);
      if (mirror) copies.push([c, s, s, -c]);
    }

    for (let b = 0; b < BUCKETS; b++) {
      ctx.strokeStyle = `hsla(${hueFor(b)},95%,${58 + b * 3}%,.55)`;
      for (const m of copies) {
        ctx.setTransform(m[0], m[1], m[2], m[3], CX * DPR, CY * DPR);
        ctx.beginPath();
        for (let i = b; i < N; i += BUCKETS) {
          const p = P[i];
          if (mode === 3) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + .7, p.y + .3); }
          else if (Math.abs(p.x - p.px) + Math.abs(p.y - p.py) < 220) { ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); }
        }
        ctx.stroke();
      }
    }

    // bloom rings (screen space)
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.lineWidth = 1.5;
    for (let i = rings.length - 1; i >= 0; i--) {
      const g = rings[i];
      g.r += 6 + g.r * .035; g.a -= .012;
      if (g.a <= 0) { rings.splice(i, 1); continue; }
      ctx.strokeStyle = `hsla(${hueFor(i)},100%,70%,${g.a})`;
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU); ctx.stroke();
    }

    // cursor halo
    ctx.fillStyle = `hsla(${hueFor(2)},100%,70%,.5)`;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 2.5, 0, TAU); ctx.fill();
  }

  // ---------- text scramble ----------
  const GLYPHS = '▒░█▓<>/\\|+*=#%&01';
  let scrambleId = 0;
  function scramble(el, text, speed = 1) {
    const id = ++scrambleId;
    let frame = 0;
    const total = 24 / speed;
    (function tick() {
      if (id !== scrambleId) return;
      let out = '';
      for (let i = 0; i < text.length; i++) {
        out += frame / total > i / text.length + .15 ? text[i]
             : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
      if (frame++ < total * 1.4) requestAnimationFrame(tick); else el.textContent = text;
    })();
  }

  function setMode(m) {
    if (m === mode) return;
    mode = m;
    // map existing positions into attractor space when entering collapse
    if (m === 3) P.forEach(p => { p.u = p.x / (R() * .42); p.v = p.y / (R() * .42); });
    if (m !== 3 && m !== 2) P.forEach(p => { p.vx = p.vy = 0; });
    scramble(titleEl, MODES[m].name);
    whisperEl.style.opacity = 0;
    setTimeout(() => { whisperEl.textContent = MODES[m].line; whisperEl.style.opacity = 1; }, 500);
  }

  // ---------- sound ----------
  let ac, osc1, osc2, filt, gain;
  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    osc1 = ac.createOscillator(); osc2 = ac.createOscillator();
    osc1.type = 'sawtooth'; osc2.type = 'sine';
    filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 8;
    gain = ac.createGain(); gain.gain.value = 0;
    osc1.connect(filt); osc2.connect(filt); filt.connect(gain); gain.connect(ac.destination);
    osc1.start(); osc2.start();
  }
  const SCALE = [0, 2, 3, 7, 8, 12, 14, 15, 19, 20, 24];
  function updateAudio() {
    if (!ac) return;
    const deg = SCALE[Math.min(SCALE.length - 1, Math.floor(mouse.x / W * SCALE.length))] || 0;
    const f = 110 * Math.pow(2, deg / 12);
    const now = ac.currentTime;
    osc1.frequency.setTargetAtTime(f, now, .08);
    osc2.frequency.setTargetAtTime(f * 1.5 * (1 + Math.sin(time) * .003), now, .1);
    filt.frequency.setTargetAtTime(200 + (1 - mouse.y / H) * 3500, now, .1);
    const sp = Math.min(Math.hypot(mouse.vx, mouse.vy) / 30, 1);
    gain.gain.setTargetAtTime(.03 + sp * .07, now, .1);
  }
  function chime() {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * Math.pow(2, SCALE[(Math.random() * SCALE.length) | 0] / 12);
    g.gain.setValueAtTime(.12, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + 1.6);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 1.7);
  }

  // ---------- input ----------
  mouse.x = mouse.px = CX; mouse.y = mouse.py = CY;
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });

  addEventListener('pointerdown', e => {
    if (!introEl.classList.contains('gone')) {
      introEl.classList.add('gone');
      scramble(titleEl, MODES[mode].name, .6);
    }
    startAudio(); chime();
    rings.push({ x: e.clientX, y: e.clientY, r: 4, a: 1 });
    rings.push({ x: e.clientX, y: e.clientY, r: 0, a: .6 });
    kick = 3;
    const bx = e.clientX - CX, by = e.clientY - CY;
    for (const p of P) {
      const dx = p.x - bx, dy = p.y - by, d = Math.hypot(dx, dy) + 1;
      const f = Math.max(0, 1 - d / (R() * .9)) * 14;
      p.vx += dx / d * f; p.vy += dy / d * f;
    }
  });

  addEventListener('wheel', e => {
    sym = Math.max(1, Math.min(16, sym + (e.deltaY < 0 ? 1 : -1)));
    symEl.textContent = sym;
  }, { passive: true });

  addEventListener('keydown', e => {
    if (e.code === 'Space') { slowTarget = .12; titleEl.classList.add('melt'); e.preventDefault(); }
    const k = e.key.toLowerCase();
    if ('1234'.includes(k) && k) setMode(+k - 1);
    if (k === 'm') mirror = !mirror;
    if (k === 'c') palette = (palette + 1) % 4;
    if (k === 'h') hudEl.classList.toggle('off');
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space') { slowTarget = 1; titleEl.classList.remove('melt'); }
  });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const real = Math.min((now - last) / 16.67, 3); last = now;
    slow += (slowTarget - slow) * .08;
    const dt = real * slow;
    time += .016 * dt;
    kick *= .94;
    mouse.vx = mouse.x - mouse.px; mouse.vy = mouse.y - mouse.py;
    mouse.px = mouse.x; mouse.py = mouse.y;

    step(dt);
    draw();
    updateAudio();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
