"use strict";

/* Level generator for SPECTRA (pure, testable in node).
   Strategy: build a SOLUTION first (prisms/mirrors placed so crystals really get lit),
   verify it with the optics tracer, then scramble the pieces. Every level is solvable. */

const WORLD_W = 1600, WORLD_H = 900;
const PRISM_SIZE = 150, MIRROR_LEN = 170;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function levelSpec(L) {
  return {
    prisms: Math.min(1 + Math.floor((L - 1) / 3), 3),
    mirrors: Math.min(L - 1, 4),
    crystals: Math.min(2 + Math.floor((L + 1) / 2), 7),
  };
}

const inBounds = (x, y, m) => x > m && x < WORLD_W - m && y > m && y < WORLD_H - m;

function deadEnds(out) {          // coloured rays that escaped into space
  return out.filter(s => s.b >= 0 && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 3500);
}

function tryBuild(L, seed, O) {
  const rnd = mulberry32(seed), R = (a, b) => a + rnd() * (b - a);
  const spec = levelSpec(L);
  const E = { x: 90, y: R(220, 680), a: R(-0.25, 0.25) };
  const prisms = [], mirrors = [];

  // first prism sits on the emitter's beam
  const d0 = R(380, 560);
  prisms.push({ x: E.x + Math.cos(E.a) * d0, y: E.y + Math.sin(E.a) * d0, a: R(0, 6.283), size: PRISM_SIZE });
  if (!inBounds(prisms[0].x, prisms[0].y, 120)) return null;

  // extra prisms / mirrors are placed ON existing coloured rays so they actually matter
  const placeOnRay = (kind) => {
    const r = O.trace(E, mirrors, prisms, []);
    const rays = r.out.filter(s => s.b >= 0 && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 300);
    if (!rays.length) return false;
    const s = rays[Math.floor(rnd() * rays.length)];
    const len = Math.min(Math.hypot(s.x2 - s.x1, s.y2 - s.y1), 700);
    const t = R(160, Math.max(170, len * .6));
    const ux = (s.x2 - s.x1) / Math.hypot(s.x2 - s.x1, s.y2 - s.y1), uy = (s.y2 - s.y1) / Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const x = s.x1 + ux * t, y = s.y1 + uy * t;
    if (!inBounds(x, y, 130)) return false;
    for (const p of prisms) if (Math.hypot(p.x - x, p.y - y) < 150) return false;
    for (const m of mirrors) if (Math.hypot(m.x - x, m.y - y) < 120) return false;
    if (kind === "prism") prisms.push({ x, y, a: R(0, 6.283), size: PRISM_SIZE });
    else mirrors.push({ x, y, a: Math.atan2(uy, ux) + R(.5, 1.1) * (rnd() < .5 ? 1 : -1) + Math.PI / 2, len: MIRROR_LEN });
    return true;
  };
  for (let i = 1; i < spec.prisms; i++) if (!placeOnRay("prism")) return null;
  for (let i = 0; i < spec.mirrors; i++) if (!placeOnRay("mirror")) return null;

  // choose crystal spots on dead-end coloured rays, one per band
  const r = O.trace(E, mirrors, prisms, []);
  const ends = deadEnds(r.out).sort(() => rnd() - .5);
  const recs = [], used = new Set();
  for (const s of ends) {
    if (recs.length >= spec.crystals) break;
    if (used.has(s.b)) continue;
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const ux = (s.x2 - s.x1) / len, uy = (s.y2 - s.y1) / len;
    for (let k = 0; k < 14; k++) {
      const t = R(140, 900), x = s.x1 + ux * t, y = s.y1 + uy * t;
      if (!inBounds(x, y, 70)) continue;
      if (recs.some(q => Math.hypot(q.x - x, q.y - y) < 80)) continue;
      if (prisms.some(p => Math.hypot(p.x - x, p.y - y) < 110)) continue;
      if (mirrors.some(m => Math.hypot(m.x - x, m.y - y) < 100)) continue;
      recs.push({ x, y, b: s.b }); used.add(s.b); break;
    }
  }
  if (recs.length < Math.min(spec.crystals, 2)) return null;

  // the solution must actually light every crystal
  if (!O.trace(E, mirrors, prisms, recs).lit.every(Boolean)) return null;

  // scramble pieces
  const pieces = [...prisms.map(p => ({ ...p, type: "prism" })), ...mirrors.map(m => ({ ...m, type: "mirror" }))];
  const sol = pieces.map(p => ({ ...p }));
  for (let attempt = 0; attempt < 60; attempt++) {
    const placed = [];
    let ok = true;
    for (const p of pieces) {
      let good = false;
      for (let k = 0; k < 60 && !good; k++) {
        const x = R(260, 1400), y = R(120, 780);
        if (Math.hypot(x - E.x, y - E.y) < 170) continue;
        if (recs.some(q => Math.hypot(q.x - x, q.y - y) < 110)) continue;
        if (placed.some(q => Math.hypot(q.x - x, q.y - y) < 150)) continue;
        p.x = x; p.y = y; p.a = R(0, 6.283); good = true;
      }
      if (!good) { ok = false; break; }
      placed.push(p);
    }
    if (!ok) continue;
    const pr = pieces.filter(p => p.type === "prism"), mi = pieces.filter(p => p.type === "mirror");
    if (O.trace(E, mi, pr, recs).lit.some(l => !l)) return { L, E, recs, pieces, solution: sol };
  }
  return null;
}

function generateLevel(L, O) {
  for (let i = 0; i < 400; i++) {
    const lv = tryBuild(L, L * 7919 + i * 104729 + 13, O);
    if (lv) return lv;
  }
  return null;
}

if (typeof module !== "undefined") module.exports = { generateLevel, levelSpec, WORLD_W, WORLD_H, PRISM_SIZE, MIRROR_LEN };
