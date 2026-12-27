// Every hat and scarf on every capybara: no console errors, no skin or ears poking through, no growth when switching.
//   NODE_PATH=$(npm root -g) node tests/cosmetics.cjs [contact-sheet.png]     (needs the vite dev server; BASE=http://127.0.0.1:5173)
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5173', LIMIT_MM = 4;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errors = []; let bad = 0;
  const open = async (q, w, h) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver Message/.test(m.text()))) errors.push(m.text().slice(0, 400)); }); p.on('pageerror', e => errors.push(String(e))); await p.goto(`${BASE}/dev/capy.html?${q}`, { timeout: 60000 }); await p.waitForFunction('window.READY===true', null, { timeout: 420000 }); return p; };
  try {
    const p = await open('check=1&t=0.1&shells=3&view=full&nosled=1', 240, 180), r = await p.evaluate('window.REPORT'); await p.close();
    if (!r.rows) throw new Error('no report: ' + JSON.stringify(r).slice(0, 300));
    for (const x of r.rows) { const fail = (x.worstMm > LIMIT_MM && x.poked > 2) || x.missed > Math.max(3, x.tested * .05) || x.tested < 10 || !x.control; if (fail) bad++; if (fail || process.env.V) console.log(`${fail ? 'FAIL' : 'ok  '} ${x.capy.padEnd(7)} ${x.item.padEnd(14)} ${x.poked}/${x.tested} points outside, worst ${x.worstMm} mm, ${x.missed} not covered, control ${x.control}`); }
    console.log(`${r.combos} combinations rendered, ${r.rows.length} fit checks, worst ${Math.max(...r.rows.map(x => x.worstMm))} mm; NaN frames ${r.nan}; geometries ${r.geometriesAfterAll} -> ${r.geometriesAfterSwitching}, textures +${r.texturesGrowth}`);
    if (r.nan || r.texturesGrowth > 0 || r.geometriesAfterSwitching > r.geometriesAfterAll + 2) bad++;
    if (process.argv[2]) { const s = await open('view=hats&t=0.1&shells=7&nosled=1', 1440, 1350); await s.screenshot({ path: process.argv[2], timeout: 60000 }); await s.close(); }
  } catch (e) { console.log('FAIL', e.message); bad++; }
  await b.close(); for (const e of new Set(errors)) console.log('console:', e); if (errors.length || bad) { console.log(`FAILED: ${bad} fit problems, ${errors.length} console messages`); process.exit(1); } console.log('PASSED');
})();
