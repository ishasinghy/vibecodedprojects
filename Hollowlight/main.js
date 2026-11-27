(() => {
  const cv = document.getElementById('gl');
  const famEl = document.getElementById('fam');
  const subEl = document.getElementById('sub');
  const readEl = document.getElementById('readout');
  const autoEl = document.getElementById('auto');
  const keysEl = document.getElementById('keys');
  const introEl = document.getElementById('intro');
  const failEl = document.getElementById('fail');

  const gl = cv.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) { failEl.style.display = 'flex'; return; }

  const VS = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const FS = `#version 300 es
  precision highp float;
  out vec4 o;
  uniform vec2 uRes, uCenter, uC;
  uniform float uScale, uTime;
  uniform int uFam, uJul, uIter, uPal;

  vec3 pal(float t, int p) {
    vec3 c = vec3(1.0), d = vec3(0.0, 0.33, 0.67);
    if (p == 1) { c = vec3(1.0, 1.0, 0.5); d = vec3(0.8, 0.9, 0.3); }
    else if (p == 2) { c = vec3(2.0, 1.0, 0.0); d = vec3(0.5, 0.2, 0.25); }
    else if (p == 3) { d = vec3(0.3, 0.2, 0.2); }
    return 0.5 + 0.5 * cos(6.28318 * (c * t + d));
  }

  void main() {
    vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0 * uScale + uCenter;
    vec2 pp = q;
    if (uFam == 1) pp.y = -pp.y;

    vec2 z, c;
    if (uJul == 1) { z = pp; c = uC; } else { z = vec2(0.0); c = pp; }

    float trapC = 1e9, trapX = 1e9;
    bool esc = false; int n = 0;
    float ring = 0.6 + 0.2 * sin(uTime * 0.3);

    for (int i = 0; i < 1000; i++) {
      if (i >= uIter) break;
      if (uFam == 1) z = abs(z);
      else if (uFam == 2) z.y = -z.y;
      if (uFam == 3) z = vec2(z.x*z.x*z.x - 3.0*z.x*z.y*z.y, 3.0*z.x*z.x*z.y - z.y*z.y*z.y) + c;
      else z = vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y) + c;
      trapC = min(trapC, abs(length(z) - ring));
      trapX = min(trapX, min(abs(z.x), abs(z.y)));
      if (dot(z, z) > 256.0) { esc = true; n = i; break; }
    }

    float pw = uFam == 3 ? 3.0 : 2.0;
    vec3 col;
    if (esc) {
      float mu = float(n) + 1.0 - log(log(sqrt(dot(z, z)))) / log(pw);
      col = pal(mu * 0.022 + uTime * 0.03 + trapC * 0.5, uPal);
      col *= 0.35 + 0.65 * smoothstep(0.0, 14.0, mu);
      col += 0.55 * pal(trapX * 0.6 + uTime * 0.05 + 0.4, uPal) * exp(-trapX * 7.0);
    } else {
      col = pal(trapC * 1.6 + trapX + uTime * 0.04, uPal) * exp(-trapC * 2.2) * 0.95;
      col += 0.3 * exp(-trapX * 9.0);
    }

    vec2 uv = gl_FragCoord.xy / uRes - 0.5;
    col *= smoothstep(1.05, 0.2, length(uv) * 1.3);
    o = vec4(pow(col, vec3(0.9)), 1.0);
  }`;

  function sh(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.error(e); failEl.style.display = 'flex'; return; }
  gl.useProgram(prog);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { res: U('uRes'), center: U('uCenter'), c: U('uC'), scale: U('uScale'), time: U('uTime'),
              fam: U('uFam'), jul: U('uJul'), iter: U('uIter'), pal: U('uPal') };

  // ---------- state ----------
  const FAMS = ['Mandelbrot', 'Burning Ship', 'Tricorn', 'Cubic'];
  const HOME = { cx: -0.3, cy: 0, scale: 1.6 };
  const MIN_SCALE = 1.2e-4;
  let fam = 0, julia = true, pal = 0, auto = true;
  let cx = HOME.cx, cy = HOME.cy, scale = HOME.scale, target = HOME.scale;
  let anchorX = 0, anchorY = 0, offX = 0, offY = 0, zoomAnim = false;
  let jc = [-0.7885, 0.1], jt = [-0.7885, 0.1];
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, moved: performance.now() };
  let drag = false, t0 = performance.now();

  function resize() {
    const s = Math.min(devicePixelRatio || 1, 1.5) * 0.8;
    cv.width = Math.round(innerWidth * s); cv.height = Math.round(innerHeight * s);
    gl.viewport(0, 0, cv.width, cv.height);
  }
  addEventListener('resize', resize);
  resize();

  function resetView() { cx = HOME.cx; cy = HOME.cy; target = HOME.scale; zoomAnim = false; scale = HOME.scale; }

  function label() {
    famEl.textContent = FAMS[fam];
    subEl.textContent = julia ? 'julia set' : 'parameter map';
    famEl.style.letterSpacing = '.06em'; setTimeout(() => famEl.style.letterSpacing = '', 500);
  }

  // ---------- audio ----------
  let ac, oscs = [], lp, mg;
  function startAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.value = 800;
    mg = ac.createGain(); mg.gain.value = 0;
    const types = ['sine', 'triangle', 'sine', 'sine'];
    const gains = [.5, .22, .3, 0];
    types.forEach((t, i) => {
      const o = ac.createOscillator(); o.type = t;
      const g = ac.createGain(); g.gain.value = gains[i];
      o.connect(g); g.connect(lp); o.start(); oscs.push({ o, g });
    });
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = .17; lg.gain.value = 260; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    lp.connect(mg); mg.connect(ac.destination);
    mg.gain.setTargetAtTime(.22, ac.currentTime, 1.2);
  }
  function updateAudio(depth) {
    if (!ac) return;
    const t = ac.currentTime;
    const root = 55 * Math.pow(2, ((jc[0] + 1.6) / 3.2) * 1.5 + (julia ? 0 : (cx + 2) * .15));
    oscs[0].o.frequency.setTargetAtTime(root, t, .2);
    oscs[1].o.frequency.setTargetAtTime(root * 1.5, t, .2);
    oscs[2].o.frequency.setTargetAtTime(root * 2 * (1 + jc[1] * .012), t, .2);
    oscs[3].o.frequency.setTargetAtTime(root * 4.01, t, .2);
    oscs[3].g.gain.setTargetAtTime(Math.min(.35, depth / 40), t, .3);
    lp.frequency.setTargetAtTime(500 + Math.min(depth, 14) * 160, t, .3);
  }

  // ---------- input ----------
  addEventListener('pointermove', e => {
    if (drag) {
      const k = 2 * scale / innerHeight;
      cx -= (e.clientX - mouse.x) * k; cy += (e.clientY - mouse.y) * k;
      zoomAnim = false; target = scale;
    }
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = performance.now();
  });
  addEventListener('pointerdown', e => {
    introEl.classList.add('gone'); startAudio();
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.down = true; drag = true; mouse.moved = performance.now();
  });
  addEventListener('pointerup', () => { mouse.down = false; drag = false; });
  addEventListener('dblclick', () => { resetView(); });
  addEventListener('wheel', e => {
    e.preventDefault();
    const h = innerHeight;
    offX = (e.clientX - innerWidth / 2) / h; offY = ((h - e.clientY) - h / 2) / h;
    anchorX = cx + offX * 2 * scale; anchorY = cy + offY * 2 * scale;
    target = Math.min(HOME.scale * 1.6, Math.max(MIN_SCALE, target * Math.exp(e.deltaY * .0016)));
    zoomAnim = true; mouse.moved = performance.now();
  }, { passive: false });

  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if ('1234'.includes(k) && k) { fam = +k - 1; label(); }
    else if (k === 'j') { julia = !julia; label(); }
    else if (k === 'c') pal = (pal + 1) % 4;
    else if (k === 'h') { keysEl.classList.toggle('off'); readEl.classList.toggle('off'); }
    else if (e.code === 'Space') { auto = !auto; autoEl.textContent = auto ? 'on' : 'off'; e.preventDefault(); }
  });

  // ---------- loop ----------
  let frameN = 0;
  function frame(now) {
    const time = (now - t0) / 1000;

    if (zoomAnim) {
      scale += (target - scale) * .14;
      if (Math.abs(target - scale) < scale * 1e-3) { scale = target; zoomAnim = false; }
      cx = anchorX - offX * 2 * scale; cy = anchorY - offY * 2 * scale;
    }

    const idle = now - mouse.moved > 5000;
    if (auto && idle) {
      jt = [.7885 * Math.cos(time * .17) - .05, .7885 * Math.sin(time * .17)];
    } else if (!drag) {
      jt = [(mouse.x / innerWidth - .5) * 3.4, -(mouse.y / innerHeight - .5) * 2.6];
    }
    jc[0] += (jt[0] - jc[0]) * .07; jc[1] += (jt[1] - jc[1]) * .07;

    const depth = Math.log2(HOME.scale / scale);
    const iters = Math.floor(Math.min(900, 140 + 55 * Math.max(0, depth)));

    gl.uniform2f(u.res, cv.width, cv.height);
    gl.uniform2f(u.center, cx, cy);
    gl.uniform2f(u.c, jc[0], jc[1]);
    gl.uniform1f(u.scale, scale);
    gl.uniform1f(u.time, time);
    gl.uniform1i(u.fam, fam); gl.uniform1i(u.jul, julia ? 1 : 0);
    gl.uniform1i(u.iter, iters); gl.uniform1i(u.pal, pal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    updateAudio(Math.max(0, depth));
    if (++frameN % 6 === 0) {
      const f = (v, d = 4) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
      readEl.textContent =
        (julia ? `c  ${f(jc[0])} ${f(jc[1])}i\n` : '') +
        `at ${f(cx, 6)} ${f(cy, 6)}i\n` +
        `depth ×${Math.pow(2, Math.max(0, depth)).toExponential(1).replace('e+', ' e')}\n` +
        (scale <= MIN_SCALE * 1.5 ? 'the floor of 32 bits' : `${iters} iterations`);
    }
    requestAnimationFrame(frame);
  }
  label();
  requestAnimationFrame(frame);
})();
