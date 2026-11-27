"use strict";

/* Pure optics for SPECTRA (no DOM, so it can be tested in node).
   A white ray entering a prism splits into 7 bands. Band b (0 = violet … 6 = red)
   has refractive index n(b): violet bends most. Mirrors reflect. Crystals absorb
   and light up when hit by a ray of their own band. */

const BANDS = 7;
const BAND_HUES = [275, 225, 190, 140, 55, 28, 0];
const REC_R = 17;
const MAX_DEPTH = 14;
const MAX_RAYS = 500;
const bandIndex = b => 1.30 + 0.15 * (1 - b / (BANDS - 1));

function prismVerts(p) {
  const R = p.size * 0.5774, v = [];
  for (let k = 0; k < 3; k++) {
    const a = p.a + (k * 2 * Math.PI) / 3 - Math.PI / 2;
    v.push({ x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R });
  }
  return v;
}
function mirrorEnds(m) {
  const c = Math.cos(m.a) * m.len / 2, s = Math.sin(m.a) * m.len / 2;
  return [{ x: m.x - c, y: m.y - s }, { x: m.x + c, y: m.y + s }];
}

// n faces the incoming ray; returns refracted unit vector or null on total internal reflection
function refract(dx, dy, nx, ny, n1, n2) {
  const eta = n1 / n2, cosi = -(dx * nx + dy * ny);
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  const t = eta * cosi - Math.sqrt(k);
  const x = eta * dx + t * nx, y = eta * dy + t * ny, l = Math.hypot(x, y);
  return [x / l, y / l];
}

function buildSegments(mirrors, prisms) {
  const segs = [];
  for (const m of mirrors) { const [a, b] = mirrorEnds(m); segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: 0, pi: -1 }); }
  prisms.forEach((p, i) => {
    const v = prismVerts(p);
    for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: 1, pi: i }); }
  });
  return segs;
}

function trace(E, mirrors, prisms, recs) {
  const segs = buildSegments(mirrors, prisms);
  const out = [], lit = recs.map(() => false), sparks = [];
  const ca = Math.cos(E.a), sa = Math.sin(E.a);
  const stack = [{ x: E.x + ca * 22, y: E.y + sa * 22, dx: ca, dy: sa, b: -1, inside: -1, I: 1, depth: 0 }];
  let guard = 0;

  while (stack.length && guard++ < MAX_RAYS) {
    const r = stack.pop();
    let bt = 4000, bs = null, br = -1;

    for (const s of segs) {
      const ex = s.x2 - s.x1, ey = s.y2 - s.y1;
      const den = r.dx * ey - r.dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const qx = s.x1 - r.x, qy = s.y1 - r.y;
      const t = (qx * ey - qy * ex) / den, u = (qx * r.dy - qy * r.dx) / den;
      if (t > 1e-3 && u >= 0 && u <= 1 && t < bt) { bt = t; bs = s; br = -1; }
    }
    for (let i = 0; i < recs.length; i++) {
      const fx = r.x - recs[i].x, fy = r.y - recs[i].y;
      const b = 2 * (fx * r.dx + fy * r.dy), c = fx * fx + fy * fy - REC_R * REC_R;
      const disc = b * b - 4 * c;
      if (disc <= 0) continue;
      const t = (-b - Math.sqrt(disc)) / 2;
      if (t > 1e-3 && t < bt) { bt = t; bs = null; br = i; }
    }

    const hx = r.x + r.dx * bt, hy = r.y + r.dy * bt;
    out.push({ x1: r.x, y1: r.y, x2: hx, y2: hy, b: r.b, I: r.I });

    if (br >= 0) {                                   // crystal: absorb
      if (r.b >= 0 && recs[br].b === r.b) lit[br] = true;
      sparks.push({ x: hx, y: hy, b: r.b });
      continue;
    }
    if (!bs || r.depth >= MAX_DEPTH) continue;

    const ex = bs.x2 - bs.x1, ey = bs.y2 - bs.y1, el = Math.hypot(ex, ey);
    let nx = -ey / el, ny = ex / el;
    if (nx * r.dx + ny * r.dy > 0) { nx = -nx; ny = -ny; }

    const spawn = (dx, dy, b, inside, I) => stack.push({
      x: hx + dx * 0.6, y: hy + dy * 0.6, dx, dy, b, inside, I, depth: r.depth + 1,
    });

    if (bs.kind === 0) {                             // mirror
      const d = r.dx * nx + r.dy * ny;
      spawn(r.dx - 2 * d * nx, r.dy - 2 * d * ny, r.b, r.inside, r.I * 0.97);
    } else if (r.inside === bs.pi) {                 // leaving glass (or total internal reflection)
      const t = refract(r.dx, r.dy, nx, ny, bandIndex(r.b), 1);
      if (t) spawn(t[0], t[1], r.b, -1, r.I);
      else { const d = r.dx * nx + r.dy * ny; spawn(r.dx - 2 * d * nx, r.dy - 2 * d * ny, r.b, r.inside, r.I); }
    } else if (r.b < 0) {                            // white light enters glass: split into the spectrum
      for (let b = 0; b < BANDS; b++) {
        const t = refract(r.dx, r.dy, nx, ny, 1, bandIndex(b));
        if (t) spawn(t[0], t[1], b, bs.pi, r.I * 0.8);
      }
    } else {                                         // coloured light enters glass
      const t = refract(r.dx, r.dy, nx, ny, 1, bandIndex(r.b));
      if (t) spawn(t[0], t[1], r.b, bs.pi, r.I);
    }
  }
  return { out, lit, sparks };
}

if (typeof module !== "undefined") module.exports = { BANDS, BAND_HUES, REC_R, bandIndex, prismVerts, mirrorEnds, refract, trace };
