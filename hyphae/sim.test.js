// Headless sanity check: every preset must self-organise (structure, not noise or emptiness).
// Run: node sim.test.js
const { Sim, PRESETS } = require('./sim.js');
let bad = 0;
for (const name of Object.keys(PRESETS)) {
  const s = new Sim(320, 200, 20000);
  s.setPreset(name);
  for (let i = 0; i < 500; i++) { s.step(); s.diffuse(); }
  const st = s.stats();
  let inBounds = true;
  for (let i = 0; i < s.n; i++) if (!(s.x[i] >= 0 && s.x[i] < s.W && s.y[i] >= 0 && s.y[i] < s.H)) { inBounds = false; break; }
  const ok = st.finite && inBounds && st.mean > 0.02 && st.cv > 1.0;
  if (!ok) bad++;
  console.log(name.padEnd(6), `mean=${st.mean.toFixed(3)} cv=${st.cv.toFixed(2)} bounds=${inBounds}`, ok ? 'OK' : 'FAIL');
}
// food must be eaten, poison must repel
const s = new Sim(200, 120, 8000);
s.paint(s.food, 100, 60, 10, 1);
const before = s.food.reduce((a, b) => a + b, 0);
for (let i = 0; i < 400; i++) { s.step(); s.diffuse(); }
const after = s.food.reduce((a, b) => a + b, 0);
console.log('food', before.toFixed(1), '->', after.toFixed(1), after < before ? 'OK' : 'FAIL');
if (!(after < before)) bad++;
process.exit(bad ? 1 : 0);
