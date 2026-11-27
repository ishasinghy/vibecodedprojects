(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const modeEl = document.getElementById('mode');
  const countEl = document.getElementById('count');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');

  const TAU = Math.PI * 2;
  const NL = 7;            // wavelengths
  const MAXDEPTH = 14;
  const MODES = ['BEAM', 'FAN', 'BURST'];
  const HUES = [[0, 285], [190, 330], [0, 60], [150, 250]];
  let hueSet = 0, mode = 0, sweep = true, time = 0;
  let W, H, DPR;
  let objs = [];

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
  }
  addEventListener('resize', resize);
  resize();

  // ---------- scene ----------
  const mirror = (x, y, a, h = 130) => ({ t: 'm', x, y, a, h });
  const glass  = (x, y, r = 110) => ({ t: 'g', x, y, r });
  const light  = (x, y, a) => ({ t: 'e', x, y, a, ph: Math.random() * TAU });

  function scene() {
    objs = [
      light(W * .08, H * .5, 0),
      light(W * .92, H * .78, Math.PI * 1.1),
      glass(W * .42, H * .5, Math.min(W, H) * .14),
      glass(W * .66, H * .36, Math.min(W, H) * .09),
      mirror(W * .86, H * .32, -.7, 150),
      mirror(W * .55, H * .86, .35, 160),
      mirror(W * .2, H * .2, .6, 120),
    ];
  }
  scene();

  // ---------- geometry ----------
  function hitMirror(px, py, dx, dy, m) {
    const c = Math.cos(m.a), s = Math.sin(m.a);
    const ax = m.x - c * m.h, ay = m.y - s * m.h, ex = 2 * c * m.h, ey = 2 * s * m.h;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) return -1;
    const qx = ax - px, qy = ay - py;
    const t = (qx * ey - qy * ex) / den;
    const u = (qx * dy - qy * dx) / den;
    return t > 1e-3 && u >= 0 && u <= 1 ? t : -1;
  }
  function hitGlass(px, py, dx, dy, g, inside) {
    const ox = px - g.x, oy = py - g.y;
    const b = ox * dx + oy * dy, cc = ox * ox + oy * oy - g.r * g.r;
    const disc = b * b - cc;
    if (disc < 0) return -1;
    const sq = Math.sqrt(disc);
    const t = inside ? -b + sq : -b - sq;
    return t > 1e-3 ? t : -1;
  }

  function insideGlass(x, y) {
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (o.t === 'g' && (x - o.x) ** 2 + (y - o.y) ** 2 < o.r * o.r) return i;
    }
    return -1;
  }

  function trace(path, px, py, dx, dy, nGlass) {
    let inside = insideGlass(px, py);
    path.moveTo(px, py);
    for (let depth = 0; depth < MAXDEPTH; depth++) {
      let bt = 1e9, bi = -1;
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        let t = -1;
        if (o.t === 'm') t = hitMirror(px, py, dx, dy, o);
        else if (o.t === 'g') {
          if (inside >= 0 && i !== inside) continue;
          t = hitGlass(px, py, dx, dy, o, inside === i);
        }
        if (t > 0 && t < bt) { bt = t; bi = i; }
      }
      if (bi < 0) { path.lineTo(px + dx * 3500, py + dy * 3500); return; }
      px += dx * bt; py += dy * bt;
      path.lineTo(px, py);
      const o = objs[bi];
      if (o.t === 'm') {
        const nx = -Math.sin(o.a), ny = Math.cos(o.a);
        const d = dx * nx + dy * ny;
        dx -= 2 * d * nx; dy -= 2 * d * ny;
      } else {
        let nx = (px - o.x) / o.r, ny = (py - o.y) / o.r;
        const inn = inside === bi;
        if (inn) { nx = -nx; ny = -ny; }
        const eta = inn ? nGlass : 1 / nGlass;
        const ci = -(dx * nx + dy * ny);
        const k = 1 - eta * eta * (1 - ci * ci);
        if (k < 0) { dx += 2 * ci * nx; dy += 2 * ci * ny; }
        else {
          const q = eta * ci - Math.sqrt(k);
          dx = eta * dx + q * nx; dy = eta * dy + q * ny;
          inside = inn ? -1 : bi;
        }
      }
    }
  }

  // ---------- emission ----------
  function emit(e, paths, rays) {
    const a = e.a + (sweep ? Math.sin(time * .35 + e.ph) * .45 : 0);
    const cx = Math.cos(a), sy = Math.sin(a), px = -sy, py = cx;
    const list = [];
    if (mode === 0) {
      for (let i = 0; i < rays; i++) { const o = (i / (rays - 1) - .5) * 100; list.push([e.x + px * o, e.y + py * o, cx, sy]); }
    } else if (mode === 1) {
      for (let i = 0; i < rays; i++) { const f = (i / (rays - 1) - .5) * .9; list.push([e.x + cx * 8, e.y + sy * 8, Math.cos(a + f), Math.sin(a + f)]); }
    } else {
      const n = rays * 2;
      for (let i = 0; i < n; i++) { const f = i / n * TAU + time * .1; list.push([e.x, e.y, Math.cos(f), Math.sin(f)]); }
    }
    for (const r of list) {
      for (let l = 0; l < NL; l++) {
        const nG = 1.38 + 0.2 * (l / (NL - 1));  // dispersion: violet bends most
        trace(paths[l], r[0], r[1], r[2], r[3], nG);
      }
    }
  }

  // ---------- drawing ----------
  function hueOf(l) { const h = HUES[hueSet]; return h[0] + (h[1] - h[0]) * l / (NL - 1); }

  function drawObjs(hover) {
    ctx.globalCompositeOperation = 'source-over';
    objs.forEach((o, i) => {
      const hot = i === hover;
      ctx.lineWidth = 1.4;
      if (o.t === 'g') {
        ctx.fillStyle = hot ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.035)';
        ctx.strokeStyle = hot ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.18)';
        ctx.beginPath(); ctx.arc(o.x - o.r * .3, o.y - o.r * .3, o.r * .55, Math.PI, Math.PI * 1.45); ctx.stroke();
      } else if (o.t === 'm') {
        const c = Math.cos(o.a) * o.h, s = Math.sin(o.a) * o.h;
        ctx.strokeStyle = '#000'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(o.x - c, o.y - s); ctx.lineTo(o.x + c, o.y + s); ctx.stroke();
        ctx.strokeStyle = hot ? '#fff' : 'rgba(235,240,255,.85)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(o.x - c, o.y - s); ctx.lineTo(o.x + c, o.y + s); ctx.stroke();
      } else {
        const a = o.a + (sweep ? Math.sin(time * .35 + o.ph) * .45 : 0);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(o.x, o.y, 6, 0, TAU); ctx.fill();
        ctx.strokeStyle = hot ? '#fff' : 'rgba(255,255,255,.5)';
        ctx.beginPath(); ctx.arc(o.x, o.y, 16, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(o.x + Math.cos(a) * 20, o.y + Math.sin(a) * 20);
        ctx.lineTo(o.x + Math.cos(a) * 34, o.y + Math.sin(a) * 34); ctx.stroke();
      }
    });
  }

  // ---------- interaction ----------
  const ptr = { x: W / 2, y: H / 2 };
  let hover = -1, drag = -1, dox = 0, doy = 0;

  function pick(x, y) {
    for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.t === 'e' && Math.hypot(x - o.x, y - o.y) < 24) return i; }
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i]; if (o.t !== 'm') continue;
      const c = Math.cos(o.a), s = Math.sin(o.a);
      const rx = x - o.x, ry = y - o.y;
      const along = Math.max(-o.h, Math.min(o.h, rx * c + ry * s));
      if (Math.hypot(rx - c * along, ry - s * along) < 18) return i;
    }
    for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.t === 'g' && Math.hypot(x - o.x, y - o.y) < o.r) return i; }
    return -1;
  }

  addEventListener('pointermove', e => {
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (drag >= 0) { objs[drag].x = ptr.x - dox; objs[drag].y = ptr.y - doy; }
    else hover = pick(ptr.x, ptr.y);
  });
  addEventListener('pointerdown', e => {
    introEl.classList.add('gone');
    ptr.x = e.clientX; ptr.y = e.clientY;
    hover = pick(ptr.x, ptr.y);
    if (hover >= 0) { drag = hover; dox = ptr.x - objs[drag].x; doy = ptr.y - objs[drag].y; }
  });
  addEventListener('pointerup', () => { drag = -1; });
  addEventListener('wheel', e => {
    const o = objs[hover]; if (!o) return;
    if (o.t === 'g') o.r = Math.max(24, Math.min(Math.min(W, H) * .4, o.r * Math.pow(1.002, -e.deltaY)));
    else if (e.shiftKey && o.t === 'm') o.h = Math.max(30, Math.min(500, o.h * Math.pow(1.003, -(e.deltaY || e.deltaX))));
    else o.a += (e.deltaY || e.deltaX) * .003;
  }, { passive: true });

  function add(o) {
    if (objs.length >= 14) return;
    objs.push(o); hover = objs.length - 1;
  }
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === '1') add(mirror(ptr.x, ptr.y, Math.random() * TAU));
    else if (k === '2') add(glass(ptr.x, ptr.y, 60 + Math.random() * 50));
    else if (k === '3') add(light(ptr.x, ptr.y, Math.random() * TAU));
    else if (k === 'x' || k === 'backspace') {
      if (hover >= 0 && objs.filter(o => o.t === 'e').length + (objs[hover].t === 'e' ? -1 : 0) > 0) { objs.splice(hover, 1); hover = -1; drag = -1; }
    }
    else if (k === 'f') { mode = (mode + 1) % MODES.length; modeEl.textContent = MODES[mode]; modeEl.style.letterSpacing = '.25em'; setTimeout(() => modeEl.style.letterSpacing = '', 400); }
    else if (k === 's') sweep = !sweep;
    else if (k === 'c') hueSet = (hueSet + 1) % HUES.length;
    else if (k === 'r') { scene(); hover = drag = -1; }
    else if (k === 'h') { keysEl.classList.toggle('off'); countEl.classList.toggle('off'); }
  });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    time += dt;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(4,2,8,.4)'; ctx.fillRect(0, 0, W, H);

    const paths = [];
    for (let l = 0; l < NL; l++) paths.push(new Path2D());
    const rays = mode === 2 ? 18 : 22;
    let ne = 0;
    for (const o of objs) if (o.t === 'e') { emit(o, paths, rays); ne++; }

    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let l = 0; l < NL; l++) {
      const h = hueOf(l);
      ctx.strokeStyle = `hsla(${h},100%,55%,.045)`; ctx.lineWidth = 7; ctx.stroke(paths[l]);
      ctx.strokeStyle = `hsla(${h},100%,68%,.26)`;  ctx.lineWidth = 1.2; ctx.stroke(paths[l]);
    }

    drawObjs(drag >= 0 ? drag : hover);
    countEl.textContent = `${ne} LIGHTS\n${objs.filter(o => o.t === 'm').length} MIRRORS\n${objs.filter(o => o.t === 'g').length} GLASS`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
