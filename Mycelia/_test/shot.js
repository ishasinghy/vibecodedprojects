const puppeteer = require('puppeteer-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 800 });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('file://' + path.resolve(__dirname, '../index.html'), { waitUntil: 'networkidle2' });
  await sleep(800);
  await p.mouse.move(400, 400);
  await p.mouse.down();
  for (let i = 0; i < 40; i++) { await p.mouse.move(400 + i * 8, 400 + Math.sin(i / 4) * 100); await sleep(50); }
  await p.mouse.up();
  await p.mouse.move(900, 500);
  await p.mouse.down({ button: 'right' });
  for (let i = 0; i < 40; i++) { await p.mouse.move(900 - i * 6, 500 - Math.cos(i / 4) * 100); await sleep(50); }
  await p.mouse.up({ button: 'right' });
  await sleep(6000);
  await p.screenshot({ path: path.resolve(__dirname, 'a.png') });
  await p.keyboard.press('Tab');
  await p.keyboard.press('Space');
  await sleep(5000);
  await p.screenshot({ path: path.resolve(__dirname, 'b.png') });
  const fps = await p.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 > 2000) res(n / 2); else requestAnimationFrame(f); })(); }));
  console.log('fps', fps, 'errors:', JSON.stringify(errs));
  await b.close();
})();
