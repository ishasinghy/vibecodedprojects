// Headless checks for the loop recorder. Run: node loop.test.js
const { Loop } = require('./loop.js');
let bad = 0;
const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'OK  ' : 'FAIL', name, extra); };

function record(lp, t0, t1, n = 20) {
  lp.begin(t0, 0, 0);
  for (let i = 1; i <= n; i++) lp.add(t0 + (t1 - t0) * i / n, i * 10, 0);
  lp.end();
  return lp.strokes[lp.strokes.length - 1];
}
const segs = (lp, s, T, tail) => { const out = []; const head = lp.forEachSegment(s, T, tail, (ax, ay, bx, by, a) => out.push(a)); return { out, head }; };

// 1. replay one loop later shows the whole stroke when the tail covers it
{
  const lp = new Loop(4), s = record(lp, 1.0, 2.0);
  const r = segs(lp, s, 2.0 + 4 + 0.001, 1.5);
  check('replay after one loop shows all segments', r.out.length === 20, `n=${r.out.length}`);
  check('ages ascend to the start of the stroke', Math.max(...r.out) <= 1.01 && Math.min(...r.out) < 0.06);
}
// 2. short tail only shows the recent part
{
  const lp = new Loop(4), s = record(lp, 1.0, 2.0);
  const r = segs(lp, s, 6.0, 0.5);
  check('short tail shows about half', r.out.length >= 8 && r.out.length <= 11, `n=${r.out.length}`);
}
// 3. a stroke that crosses the loop boundary stays continuous
{
  const lp = new Loop(4), s = record(lp, 3.5, 4.5);
  const r = segs(lp, s, 8.7, 2.0);   // phase 0.7, pen finished at phase 0.5
  check('wrapping stroke keeps every segment', r.out.length === 20, `n=${r.out.length}`);
  check('wrapping stroke ages are within bounds', Math.max(...r.out) < 1.25 && Math.min(...r.out) >= 0);
}
// 4. nothing visible when we are outside the tail window
{
  const lp = new Loop(8), s = record(lp, 0.5, 1.0);
  const r = segs(lp, s, 5.0, 1.0);
  check('hidden when phase is far from stroke', r.out.length === 0 && r.head === null);
}
// 5. the head travels along the stroke as time advances
{
  const lp = new Loop(4), s = record(lp, 0, 2, 40);
  const h1 = segs(lp, s, 4 + 0.5, 0.8).head, h2 = segs(lp, s, 4 + 1.5, 0.8).head;
  check('head moves forward in time', h1 && h2 && h2[0] > h1[0], `x ${h1 && h1[0]} -> ${h2 && h2[0]}`);
}
// 5b. reverse playback: the trail extends to the other side of the head
{
  const lp = new Loop(4), s = record(lp, 1, 2, 40);
  const mean = dir => { const xs = []; lp.forEachSegment(s, 5.5, 0.3, (ax, ay, bx) => xs.push(bx), dir); return xs.reduce((a, b) => a + b, 0) / xs.length; };
  // head sits at x=200 (halfway through a 0..400 stroke)
  check('forward trail lags behind the head', mean(1) < 200, `mean=${mean(1).toFixed(0)}`);
  check('reverse trail leads ahead of the head', mean(-1) > 200, `mean=${mean(-1).toFixed(0)}`);
  const g = lp.addGlyph(1.0, 'a', 0, 0);
  check('glyph age mirrors in reverse', Math.abs(lp.glyphAge(g, 0.5, -1) - 0.5) < 1e-9 && Math.abs(lp.glyphAge(g, 1.5, 1) - 0.5) < 1e-9);
}
// 6. gaps in the pen are not drawn as straight lines
{
  const lp = new Loop(8);
  lp.begin(0, 0, 0); lp.add(0.1, 10, 0); lp.add(2.0, 500, 0); lp.add(2.1, 510, 0); lp.end();
  const r = segs(lp, lp.strokes[0], 2.1, 4);
  check('long gap segment skipped', r.out.length === 2, `n=${r.out.length}`);
}
// 7. glyph ages wrap
{
  const lp = new Loop(4); const g = lp.addGlyph(3.5, 'a', 1, 1);
  check('glyph age wraps', Math.abs(lp.glyphAge(g, 4.5) - 1.0) < 1e-9 && Math.abs(lp.glyphAge(g, 3.0) - 3.5) < 1e-9);
}
// 8. undo + clear + caps
{
  const lp = new Loop(4); record(lp, 0, 1); lp.addGlyph(0, 'x', 0, 0);
  lp.undo(); check('undo pops the most recent item (glyph)', lp.strokes.length === 1 && lp.glyphs.length === 0);
  lp.addGlyph(0, 'y', 0, 0); record(lp, 0, 1);
  lp.undo(); check('undo pops the newer stroke over the older glyph', lp.strokes.length === 1 && lp.glyphs.length === 1);
  lp.undo(); lp.undo(); check('undo drains everything in reverse order', lp.strokes.length === 0 && lp.glyphs.length === 0);
  for (let i = 0; i < 60; i++) record(lp, 0, 1, 3);
  check('stroke cap enforced', lp.strokes.length === 40, `n=${lp.strokes.length}`);
  lp.clear(); check('clear empties', lp.strokes.length === 0 && lp.glyphs.length === 0);
}
// 9. changing loop length preserves the shape
{
  const lp = new Loop(4), s = record(lp, 1, 2);
  const before = segs(lp, s, 2 + 4, 2).out.length;
  lp.setLength(8);
  const after = segs(lp, s, (2 + 4) * 2, 4).out.length;
  check('setLength keeps shape', before === after && before === 20, `${before} vs ${after}`);
}
// 10. too-short strokes are dropped; max points enforced
{
  const lp = new Loop(4); lp.begin(0, 0, 0); lp.end();
  check('single-point stroke dropped', lp.strokes.length === 0);
  lp.begin(0, 0, 0); let ok = true, n = 0; while (ok) { ok = lp.add(n * 0.01, n, 0); n++; if (n > 5000) break; }
  check('point cap enforced', n <= 701, `n=${n}`);
}
process.exit(bad ? 1 : 0);
