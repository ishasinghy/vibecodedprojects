(() => {
  const canvas = document.getElementById('gl');
  const ringEl = document.getElementById('ring');
  const typedEl = document.getElementById('typed');
  const speciesEl = document.getElementById('species');
  const hintEl = document.getElementById('hint');
  const failEl = document.getElementById('fail');

  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  const fail = () => { failEl.style.display = 'flex'; };
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) {
    fail(); return;
  }

  // ---------- shaders ----------
  const VS = `#version 300 es
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const HEAD = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 o;`;

  // Gray-Scott reaction diffusion + brush
  const FS_STEP = HEAD + `
  uniform sampler2D uS; uniform vec2 uPx; uniform float uF, uK, uAsp; uniform vec4 uBrush;
  void main() {
    vec2 c = texture(uS, vUv).rg;
    vec2 lap = -c;
    lap += 0.2  * (texture(uS, vUv + vec2( uPx.x, 0.)).rg + texture(uS, vUv + vec2(-uPx.x, 0.)).rg
                 + texture(uS, vUv + vec2(0.,  uPx.y)).rg + texture(uS, vUv + vec2(0., -uPx.y)).rg);
    lap += 0.05 * (texture(uS, vUv + uPx).rg + texture(uS, vUv - uPx).rg
                 + texture(uS, vUv + vec2( uPx.x, -uPx.y)).rg + texture(uS, vUv + vec2(-uPx.x, uPx.y)).rg);
    float A = c.r, B = c.g, r = A * B * B;
    A += 1.0 * lap.r - r + uF * (1.0 - A);
    B += 0.5 * lap.g + r - (uK + uF) * B;
    if (uBrush.w > 0.5) {
      float d = length((vUv - uBrush.xy) * vec2(uAsp, 1.0));
      float m = smoothstep(uBrush.z, 0.0, d);
      B = max(B, m * 0.9); A *= 1.0 - m * 0.5;
    }
    o = vec4(clamp(A, 0., 1.), clamp(B, 0., 1.), 0., 1.);
  }`;

  // plant text into the field
  const FS_SEED = HEAD + `
  uniform sampler2D uS, uT;
  void main() {
    vec2 c = texture(uS, vUv).rg;
    float t = texture(uT, vUv).a;
    o = vec4(mix(c.r, 0.0, t), max(c.g, t), 0., 1.);
  }`;

  // oil-slick display
  const FS_SHOW = HEAD + `
  uniform sampler2D uS; uniform vec2 uPx; uniform float uTime;
  vec3 pal(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }
  float V(vec2 uv) { return texture(uS, uv).g; }
  void main() {
    vec2 uv = vUv;
    vec2 s = texture(uS, uv).rg;
    float b = s.g, a = s.r;
    vec2 e = uPx * 1.5;
    float dx = V(uv + vec2(e.x, 0.)) - V(uv - vec2(e.x, 0.));
    float dy = V(uv + vec2(0., e.y)) - V(uv - vec2(0., e.y));
    vec3 n = normalize(vec3(-dx * 7.0, -dy * 7.0, 1.0));
    float light = dot(n, normalize(vec3(0.35, 0.55, 0.75)));
    float edge = length(vec2(dx, dy));

    float hue = b * 1.1 + (1.0 - a) * 0.4 + uv.x * 0.25 - uv.y * 0.15 + uTime * 0.04;
    vec3 body = pal(hue);
    vec3 bg = mix(vec3(0.028, 0.012, 0.06), vec3(0.09, 0.02, 0.12), uv.y)
            + 0.05 * pal(a * 2.0 + uTime * 0.05) * (1.0 - a + 0.1);
    vec3 col = mix(bg, body, smoothstep(0.02, 0.32, b));
    col *= 0.45 + 0.95 * max(light, 0.0);
    col += pow(max(light, 0.0), 28.0) * 0.55;
    col += edge * 5.0 * pal(uTime * 0.07 + 0.55);

    // chromatic fringe
    float r = V(uv + vec2(2.5, 0.) * uPx), bl = V(uv - vec2(2.5, 0.) * uPx);
    col.r += (r - b) * 1.2; col.b += (bl - b) * 1.2;

    float vig = smoothstep(1.25, 0.25, length(uv - 0.5) * 1.5);
    o = vec4(col * vig, 1.0);
  }`;

  function prog(fs) {
    const mk = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }

  let PS, PSEED, PSHOW;
  try { PS = prog(FS_STEP); PSEED = prog(FS_SEED); PSHOW = prog(FS_SHOW); }
  catch (e) { console.error(e); fail(); return; }

  // ---------- simulation targets ----------
  let SW, SH, tex = [], fbo = [], cur = 0, textTex;
  const txtCanvas = document.createElement('canvas');
  const tctx = txtCanvas.getContext('2d');

  function mkTarget() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, SW, SH, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fbo');
    gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return [t, f];
  }

  function build() {
    const w = innerWidth, h = innerHeight;
    canvas.width = w; canvas.height = h;
    const s = Math.min(0.62, 1100 / Math.max(w, h));
    SW = Math.max(64, Math.round(w * s)); SH = Math.max(64, Math.round(h * s));
    tex.forEach(t => gl.deleteTexture(t)); fbo.forEach(f => gl.deleteFramebuffer(f));
    tex = []; fbo = [];
    for (let i = 0; i < 2; i++) { const [t, f] = mkTarget(); tex.push(t); fbo.push(f); }
    cur = 0;
    txtCanvas.width = SW; txtCanvas.height = SH;
    if (!textTex) {
      textTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }

  function pass(P, setup) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1 - cur]);
    gl.viewport(0, 0, SW, SH);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
    gl.uniform1i(P.u.uS, 0);
    if (setup) setup(P.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    cur = 1 - cur;
  }

  // ---------- species ----------
  const SPECIES = [
    { name: 'Coral',    F: 0.0545, K: 0.0620 },
    { name: 'Mitosis',  F: 0.0367, K: 0.0649 },
    { name: 'Maze',     F: 0.0290, K: 0.0570 },
    { name: 'Worms',    F: 0.0780, K: 0.0610 },
    { name: 'Solitons', F: 0.0300, K: 0.0600 },
  ];
  let sp = 0;
  function setSpecies(i) {
    sp = (i + SPECIES.length) % SPECIES.length;
    speciesEl.textContent = SPECIES[sp].name;
  }

  // ---------- planting text ----------
  const WORDS = ['drift', 'spore', 'hum', 'bloom', 'moss', 'echo', 'tide', 'fern', 'dream', 'glow', 'root', 'silk', 'hush', 'ember'];
  const FONT = 'italic 900 {S}px Fraunces, Georgia, serif';

  function plant(text, ux, uy) {
    text = text.trim();
    if (!text) return;
    tctx.clearRect(0, 0, SW, SH);
    tctx.fillStyle = '#fff';
    tctx.textAlign = 'center'; tctx.textBaseline = 'middle';
    let size = SH * 0.3;
    tctx.font = FONT.replace('{S}', size);
    const wd = tctx.measureText(text).width;
    if (wd > SW * 0.8) { size *= SW * 0.8 / wd; tctx.font = FONT.replace('{S}', size); }
    const half = tctx.measureText(text).width / 2;
    const x = Math.min(Math.max(ux * SW, half + 6), SW - half - 6);
    const y = Math.min(Math.max((1 - uy) * SH, size * 0.6), SH - size * 0.6);
    tctx.fillText(text, x, y);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, txtCanvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    pass(PSEED, u => { gl.uniform1i(u.uT, 1); });
    gl.activeTexture(gl.TEXTURE0);
  }

  // ---------- input ----------
  let buf = '';
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
  let brush = 0.02;
  let lastInput = performance.now();
  const touch = () => { lastInput = performance.now(); hintEl.classList.add('gone'); };

  function showTyped() { typedEl.textContent = buf; }
  function updateRing() {
    const d = brush * innerHeight * 2;
    ringEl.style.width = ringEl.style.height = d + 'px';
    ringEl.style.left = mouse.x + 'px'; ringEl.style.top = mouse.y + 'px';
    ringEl.classList.toggle('down', mouse.down);
  }

  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; updateRing(); });
  addEventListener('pointerdown', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.down = true; touch(); updateRing(); });
  addEventListener('pointerup', () => { mouse.down = false; updateRing(); });
  addEventListener('wheel', e => {
    brush = Math.min(0.1, Math.max(0.006, brush * (e.deltaY < 0 ? 1.12 : 0.89)));
    updateRing();
  }, { passive: true });

  function commit(text) {
    plant(text, mouse.x / innerWidth, 1 - mouse.y / innerHeight);
    typedEl.classList.remove('flash'); void typedEl.offsetWidth; typedEl.classList.add('flash');
    setTimeout(() => { buf = ''; showTyped(); typedEl.classList.remove('flash'); }, 450);
  }

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    touch();
    if (e.key === 'Tab') { e.preventDefault(); setSpecies(sp + (e.shiftKey ? -1 : 1)); }
    else if (e.key === 'Escape') { build(); }
    else if (e.key === 'Enter') { commit(buf || WORDS[(Math.random() * WORDS.length) | 0]); }
    else if (e.key === 'Backspace') { buf = buf.slice(0, -1); showTyped(); }
    else if (e.key.length === 1) {
      if (e.key === ' ') e.preventDefault();
      if (buf.length < 16) { buf += e.key; showTyped(); }
    }
  });

  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); updateRing(); }, 200); });

  // idle: the garden plants itself
  setInterval(() => {
    if (performance.now() - lastInput > 7000) {
      plant(WORDS[(Math.random() * WORDS.length) | 0], 0.15 + Math.random() * 0.7, 0.15 + Math.random() * 0.7);
      if (Math.random() < 0.4) setSpecies(sp + 1);
      lastInput = performance.now() - 3500;
    }
  }, 1000);

  // ---------- loop ----------
  const STEPS = 10;
  const t0 = performance.now();
  function frame(now) {
    const bx = mouse.x / innerWidth, by = 1 - mouse.y / innerHeight;
    const { F, K } = SPECIES[sp];
    for (let i = 0; i < STEPS; i++) {
      pass(PS, u => {
        gl.uniform2f(u.uPx, 1 / SW, 1 / SH);
        gl.uniform1f(u.uF, F); gl.uniform1f(u.uK, K); gl.uniform1f(u.uAsp, SW / SH);
        gl.uniform4f(u.uBrush, bx, by, brush, mouse.down ? 1 : 0);
      });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(PSHOW.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
    gl.uniform1i(PSHOW.u.uS, 0);
    gl.uniform2f(PSHOW.u.uPx, 1 / SW, 1 / SH);
    gl.uniform1f(PSHOW.u.uTime, (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }

  // ---------- start ----------
  build();
  setSpecies(0);
  updateRing();
  const ready = (document.fonts && document.fonts.load)
    ? document.fonts.load('italic 900 64px Fraunces').catch(() => {})
    : Promise.resolve();
  ready.then(() => {
    plant('grow', 0.5, 0.5);
    requestAnimationFrame(frame);
  });
})();
