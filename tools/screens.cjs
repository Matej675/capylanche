// Pictures of the real menu screens in the real game. node tools/screens.cjs <dir> <w> <h> name[=js] ...   names: title pair mode capy sled track trial settings credits offer
const { chromium } = require('playwright'), fs = require('node:fs');
(async () => {
  const [dir, W, H, ...list] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +W, height: +H } }), errs = new Set();
  p.on('console', m => { if (m.type() !== 'log' && !/GPU stall|parallel_shader|vite|preload/i.test(m.text())) errs.add(m.text().slice(0, 300) + ' ' + (m.location().url || '')); }); p.on('pageerror', e => errs.add('PE ' + e.stack.slice(0, 500)));
  await p.goto(`${process.env.URL || 'http://127.0.0.1:5173/'}?debug=1&clean=1&shot=1&q=${process.env.Q || 'medium'}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className), null, { timeout: 90000 });
  await p.evaluate(() => { game.manual = true; });
  const go = { title: 'void 0', pair: 'void 0', mode: 'ui.toMode()', capy: 'ui.toCapy()', sled: 'ui.toSled()', track: "ui.chooseMode('quick'); ui.toTrack()", trial: "ui.chooseMode('trial'); ui.toTrack()", settings: 'ui.toSettings(() => ui.toMode())', credits: 'ui.toCredits()' };
  for (const item of list) {
    const i = item.indexOf('='), n = i < 0 ? item : item.slice(0, i), js = i < 0 ? '' : item.slice(i + 1);
    if (n === 'pair') await p.mouse.click(W / 2, H * 0.6); else await p.evaluate(c => { (0, eval)(c); }, go[n] ?? js);
    if (go[n] && js) { await p.waitForTimeout(500); await p.evaluate(c => { (0, eval)(c); }, js); }
    for (let k = 0; k < 9; k++) { await p.evaluate(last => { const r = game.pipe.render; if (!last) game.pipe.render = () => {}; for (let q = 0; q < (last ? 1 : 10); q++) game.tick(1 / 30); game.pipe.render = r; }, k === 8); await p.waitForTimeout(170); }
    await p.screenshot({ path: `${dir}/${n}.jpg`, type: 'jpeg', quality: 86, timeout: 60000 });
  }
  console.log([...errs].slice(0, 10).join('\n')); await b.close();
})();
