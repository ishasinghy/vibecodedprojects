/* LOOPHOLE core — a recorder for a looping clock.
   Strokes and glyphs are stored against loop phase (T mod L) and replayed forever.
   Works in the browser (window.Loop) and in Node (module.exports) for headless tests. */
(function (root) {
'use strict';

const mod = (a, n) => ((a % n) + n) % n;
const MAX_PTS = 700, MAX_STROKES = 40, MAX_GLYPHS = 80, HEAD_SLACK = 0.12, MAX_GAP = 0.3;

class Loop {
  constructor(L = 8) { this.L = L; this.strokes = []; this.glyphs = []; this.cur = null; this.nextId = 0; }

  phase(T) { return mod(T, this.L); }

  begin(T, x, y, style = {}) {
    const s = { id: this.nextId++, t0: T, start: this.phase(T), rt: [0], x: [x], y: [y], style };
    this.strokes.push(s);
    if (this.strokes.length > MAX_STROKES) this.strokes.shift();
    this.cur = s;
    return s;
  }

  /* returns false when the stroke is full (caller should end it) */
  add(T, x, y) {
    const s = this.cur; if (!s) return false;
    if (s.x.length >= MAX_PTS) return false;
    s.rt.push(T - s.t0); s.x.push(x); s.y.push(y);
    return true;
  }

  end() { const s = this.cur; this.cur = null; if (s && s.x.length < 2) this.strokes.splice(this.strokes.indexOf(s), 1); }

  /* calls cb(ax, ay, bx, by, age) for every visible segment; returns the head [x, y, age] or null.
     age = seconds since the pen passed that point on the loop; the head is the youngest visible point. */
  forEachSegment(s, T, tail, cb, dir = 1) {
    const { L } = this, X = s.x, Y = s.y, R = s.rt;
    let head = null, hage = Infinity;
    for (let i = 1; i < X.length; i++) {
      if (Math.abs(R[i] - R[i - 1]) > MAX_GAP) continue;
      let a = mod(dir * (T - (s.start + R[i])), L);
      if (a > L - HEAD_SLACK) a = 0;          // the pen is exactly here right now
      if (a >= tail) continue;
      cb(X[i - 1], Y[i - 1], X[i], Y[i], a);
      if (a < hage) { hage = a; head = [X[i], Y[i], a]; }
    }
    return head;
  }

  addGlyph(T, ch, x, y, style = {}) {
    const g = { id: this.nextId++, ch, x, y, phase: this.phase(T), style };
    this.glyphs.push(g);
    if (this.glyphs.length > MAX_GLYPHS) this.glyphs.shift();
    return g;
  }

  glyphAge(g, T, dir = 1) { return mod(dir * (T - g.phase), this.L); }

  undo() {
    if (this.cur) this.end();
    const lastS = this.strokes[this.strokes.length - 1], lastG = this.glyphs[this.glyphs.length - 1];
    if (!lastS && !lastG) return false;
    // ids are shared, so undo removes whichever was made last
    if (lastS && (!lastG || lastS.id > lastG.id)) this.strokes.pop(); else this.glyphs.pop();
    return true;
  }

  clear() { this.strokes.length = 0; this.glyphs.length = 0; this.cur = null; }

  /* change loop length, keeping every shape; speeds of recorded motion scale with it */
  setLength(newL) {
    const k = newL / this.L;
    for (const s of this.strokes) { s.start *= k; s.t0 *= k; for (let i = 0; i < s.rt.length; i++) s.rt[i] *= k; }
    for (const g of this.glyphs) g.phase *= k;
    this.L = newL;
    return k;
  }
}

root.Loop = Loop; root.mod = mod;
if (typeof module !== 'undefined' && module.exports) module.exports = { Loop, mod };
})(typeof window !== 'undefined' ? window : globalThis);
