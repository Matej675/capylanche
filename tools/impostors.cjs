// Bakes the far-away trees: eight views of every tree -> scratch PNG strips. node tools/impostors.cjs <dir>   (dev server must run); then tools/impostors.py <dir>
const { chromium } = require('playwright'), fs = require('node:fs');
(async () => {
  const dir = process.argv[2], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 2560, height: 512 } }); p.on('pageerror', e => console.log('PE', e.message)); p.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await p.goto('http://127.0.0.1:5173/dev/props.html?scene=bake'); await p.waitForFunction(() => window.READY, null, { timeout: 90000 });
  for (const n of ['pine_a', 'pine_b', 'pine_c', 'pine_small', 'pine_dead']) { const o = await p.evaluate(q => window.bake(q), n); o.forEach((d, i) => fs.writeFileSync(`${dir}/${n}_${i}.png`, Buffer.from(d.split(',')[1], 'base64'))); console.log(n); }
  await b.close();
})();
