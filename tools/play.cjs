// Drives the real game page frame by frame and takes pictures. Usage: node tools/play.cjs <outdir> '<query>' '<json steps>' [w h]
// step: {run:seconds} {shot:name} {js:"code"} — time only moves inside run, so slow machines give the same pictures.
const { chromium } = require('playwright');
(async () => {
  const [out, query, steps, w = '960', h = '600'] = process.argv.slice(2); require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } }); const errs = [];
  p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader/i.test(m.text()))) errs.push(m.type() + ': ' + m.text().slice(0, 400)); }); p.on('pageerror', e => errs.push('PAGEERROR ' + (e.stack || e.message).slice(0, 700)));
  const base = process.env.URL || 'http://127.0.0.1:5173/';
  await p.goto(`${base}?debug=1&shot=1&clean=1&seed=7&${query}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className), null, { timeout: 90000 });
  await p.evaluate(() => { game.manual = true; window.advance = (sec, step = 1 / 30, draw = false) => { const n = Math.round(sec / step), g = game; const pipe = g.pipe, r = pipe.render; if (!draw) pipe.render = () => {}; for (let i = 0; i < n; i++) { if (i === n - 1) pipe.render = r; g.tick(step); } pipe.render = r; }; window.go = async o => { ui.stages.clear(); ui.current?.leave?.(); const c = quick(o); await game.startRace(c, () => {}); ui.phase = 'race'; ui.lastConfig = c; ui.layer.replaceChildren(); ui.over.replaceChildren(); ui.screen = null; ui.root.classList.add('racing'); ui.hudView.reset(c); }; });
  const t0 = Date.now();
  for (const s of JSON.parse(steps)) {
    try {
      if (s.start) await p.evaluate(o => go(o), s.start === true ? {} : s.start);
      if (s.js) { const v = await p.evaluate(c => { const r = (0, eval)(c); return typeof r === 'object' ? JSON.stringify(r) : String(r); }, s.js); if (v !== 'undefined') console.log(v.slice(0, 1200)); }
      if (s.run) await p.evaluate(([t, d]) => advance(t, 1 / 30, d), [s.run, !!s.draw]);
      if (s.shot) await p.screenshot({ path: `${out}/${s.shot}.jpg`, type: 'jpeg', quality: 88 });
    } catch (e) { console.log('STEP FAILED', JSON.stringify(s).slice(0, 100), String(e.stack || e).slice(0, 900)); break; }
  }
  console.log('done in', ((Date.now() - t0) / 1000).toFixed(0), 's'); for (const e of [...new Set(errs)].slice(0, 12)) console.log(e);
  await b.close();
})();
