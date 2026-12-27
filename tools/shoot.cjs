// node tools/shoot.cjs <page url path> <out dir> '<json list of {name, ...shot options}>' [width] [height]
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [, , url, out, list, w = '1280', h = '800'] = process.argv; fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const kill = setTimeout(() => { console.log('TIMEOUT'); process.exit(1); }, 280000);
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 }); p.setDefaultTimeout(240000);
  p.on('console', m => console.log(m.type() + ':', m.text().slice(0, 1500))); p.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 800)));
  await p.goto('http://127.0.0.1:5173/' + url); await p.waitForFunction(() => window.ready === true, null, { timeout: 200000 });
  for (const s of JSON.parse(list)) { const r = await p.evaluate(o => { const r = window.shot(o); return { r, img: document.querySelector('canvas').toDataURL('image/jpeg', 0.92) }; }, s); fs.writeFileSync(`${out}/${s.name}.jpg`, Buffer.from(r.img.split(',')[1], 'base64')); console.log(s.name, JSON.stringify(r.r)); }
  clearTimeout(kill); await b.close();
})().catch(e => { console.log(String(e).slice(0, 1500)); process.exit(1); });
