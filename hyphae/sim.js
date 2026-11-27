/* HYPHAE simulation core — a Physarum-style slime mind.
   Agents sense a chemical trail (plus food, minus poison), steer toward it, and deposit more.
   Works in the browser (window.Sim) and in Node (module.exports) so it can be tested headlessly. */
(function (root) {
'use strict';

const TAU = Math.PI * 2;

const PRESETS = {
  veins: { sa: 0.39, ra: 0.78, so: 9,  speed: 1.0, dep: 0.10, decay: 0.93, diff: 0.50 },
  coral: { sa: 0.60, ra: 0.40, so: 12, speed: 0.9, dep: 0.08, decay: 0.96, diff: 0.35 },
  lace:  { sa: 1.00, ra: 0.50, so: 6,  speed: 1.2, dep: 0.09, decay: 0.92, diff: 0.60 },
  cells: { sa: 1.30, ra: 1.00, so: 5,  speed: 1.0, dep: 0.12, decay: 0.90, diff: 0.70 },
  storm: { sa: 0.25, ra: 0.20, so: 20, speed: 1.8, dep: 0.06, decay: 0.95, diff: 0.40 },
};

class Sim {
  constructor(W, H, maxN) {
    this.W = W; this.H = H; this.maxN = maxN; this.n = maxN;
    const S = W * H;
    this.trail = new Float32Array(S);
    this.tmp = new Float32Array(S);
    this.food = new Float32Array(S);
    this.poison = new Float32Array(S);
    this.x = new Float32Array(maxN);
    this.y = new Float32Array(maxN);
    this.a = new Float32Array(maxN);
    this.p = { foodW: 2.5, poisonW: 4, jitter: 0.05, eat: 0.003 };
    this.swirl = null; // { x, y, r, k }
    this.setPreset('veins');
    this.reseed();
  }

  setPreset(name) {
    Object.assign(this.p, PRESETS[name]);
    this.csa = Math.cos(this.p.sa); this.ssa = Math.sin(this.p.sa);
    this.cra = Math.cos(this.p.ra); this.sra = Math.sin(this.p.ra);
  }

  /* agents start on a ring, facing inward, so the first seconds are a collapse into structure */
  reseed() {
    const { W, H, maxN } = this;
    const R = Math.min(W, H) * 0.42;
    for (let i = 0; i < maxN; i++) {
      const t = Math.random() * TAU, r = R * (0.8 + Math.random() * 0.2);
      this.x[i] = W / 2 + Math.cos(t) * r;
      this.y[i] = H / 2 + Math.sin(t) * r;
      this.a[i] = (t + Math.PI + (Math.random() - 0.5) * 0.6 + TAU) % TAU;
    }
    this.trail.fill(0);
  }

  clearFields() { this.food.fill(0); this.poison.fill(0); }

  _s(px, py) {
    const W = this.W, H = this.H;
    if (px < 0) px += W; else if (px >= W) px -= W;
    if (py < 0) py += H; else if (py >= H) py -= H;
    const i = (py | 0) * W + (px | 0);
    return this.trail[i] + this.food[i] * this.p.foodW - this.poison[i] * this.p.poisonW;
  }

  step() {
    const { W, H, trail, food, poison, x, y, a, p, n, csa, ssa, cra, sra } = this;
    const so = p.so, sp = p.speed, dep = p.dep, jit = p.jitter, eat = p.eat, sw = this.swirl;
    for (let i = 0; i < n; i++) {
      const px = x[i], py = y[i];
      let ang = a[i];
      let ca = Math.cos(ang), sa = Math.sin(ang);

      const fc = this._s(px + ca * so, py + sa * so);
      const fl = this._s(px + (ca * csa + sa * ssa) * so, py + (sa * csa - ca * ssa) * so);
      const fr = this._s(px + (ca * csa - sa * ssa) * so, py + (sa * csa + ca * ssa) * so);

      let turn = 0;
      if (fc > fl && fc > fr) turn = 0;
      else if (fc < fl && fc < fr) turn = Math.random() < 0.5 ? -1 : 1;
      else if (fl < fr) turn = 1;
      else if (fr < fl) turn = -1;

      if (turn !== 0) {
        const s = turn * sra, c = cra;
        const nca = ca * c - sa * s, nsa = sa * c + ca * s;
        ca = nca; sa = nsa;
        ang += turn * p.ra;
      }
      ang += (Math.random() - 0.5) * jit;
      if (ang >= TAU) ang -= TAU; else if (ang < 0) ang += TAU;

      let nx = px + ca * sp, ny = py + sa * sp;

      if (sw) {
        const dx = nx - sw.x, dy = ny - sw.y, d2 = dx * dx + dy * dy;
        if (d2 < sw.r * sw.r) {
          const d = Math.sqrt(d2) + 1e-3, f = (1 - d / sw.r) * sw.k;
          nx += (-dy / d) * f - (dx / d) * f * 0.3;
          ny += (dx / d) * f - (dy / d) * f * 0.3;
        }
      }
      if (nx < 0) nx += W; else if (nx >= W) nx -= W;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;

      const idx = (ny | 0) * W + (nx | 0);
      if (poison[idx] > 0.45) { a[i] = Math.random() * TAU; continue; }

      x[i] = nx; y[i] = ny; a[i] = ang;
      let d = dep;
      const f = food[idx];
      if (f > 0) { d += dep * 2 * (f > 1 ? 1 : f); food[idx] = f > eat ? f - eat : 0; }
      trail[idx] += d;
    }
  }

  /* 3x3 box blur (wrapping), blended with the original, then decay */
  diffuse() {
    const { W, H, trail, tmp, poison, p } = this;
    const diff = p.diff, keep = 1 - diff, dec = p.decay;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      tmp[row] = (trail[row + W - 1] + trail[row] + trail[row + 1]) / 3;
      for (let x = 1; x < W - 1; x++) tmp[row + x] = (trail[row + x - 1] + trail[row + x] + trail[row + x + 1]) / 3;
      tmp[row + W - 1] = (trail[row + W - 2] + trail[row + W - 1] + trail[row]) / 3;
    }
    for (let y = 0; y < H; y++) {
      const row = y * W, up = (y ? y - 1 : H - 1) * W, dn = (y < H - 1 ? y + 1 : 0) * W;
      for (let x = 0; x < W; x++) {
        const b = (tmp[up + x] + tmp[row + x] + tmp[dn + x]) / 3;
        trail[row + x] = (trail[row + x] * keep + b * diff) * dec;
      }
    }
    for (let i = 0, S = W * H; i < S; i++) {
      const v = poison[i];
      if (v > 0) poison[i] = v < 0.002 ? 0 : v * 0.998;
    }
  }

  /* soft round brush; negative amt erases */
  paint(field, cx, cy, r, amt, cap = 1.2) {
    const { W, H } = this;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= r) continue;
      const i = y * W + x, v = field[i] + amt * (1 - d / r);
      field[i] = v < 0 ? 0 : v > cap ? cap : v;
    }
  }

  /* teleport some agents into a burst at (cx, cy) */
  spawn(cx, cy, r, count) {
    for (let k = 0; k < count; k++) {
      const i = (Math.random() * this.n) | 0, t = Math.random() * TAU, rr = Math.random() * r;
      this.x[i] = Math.min(this.W - 1, Math.max(0, cx + Math.cos(t) * rr));
      this.y[i] = Math.min(this.H - 1, Math.max(0, cy + Math.sin(t) * rr));
      this.a[i] = t;
    }
  }

  stats() {
    const t = this.trail, S = t.length;
    let sum = 0, sq = 0;
    for (let i = 0; i < S; i++) { sum += t[i]; sq += t[i] * t[i]; }
    const mean = sum / S, sd = Math.sqrt(Math.max(0, sq / S - mean * mean));
    return { mean, sd, cv: mean > 0 ? sd / mean : 0, finite: Number.isFinite(sum) };
  }
}

root.Sim = Sim; root.PRESETS = PRESETS;
if (typeof module !== 'undefined' && module.exports) module.exports = { Sim, PRESETS };
})(typeof window !== 'undefined' ? window : globalThis);
