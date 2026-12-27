// Time trial: ride once, is the ghost saved, does it ride along the second time? node tests/ghost.cjs [picture.jpg]   (needs npm run dev)
const { chromium } = require('playwright'); let bad = 0;
const ok = (t, good, more = '') => { console.log(`  ${good ? 'ok  ' : 'FAIL'} ${t}${more ? '  (' + more + ')' : ''}`); if (!good) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.setDefaultTimeout(150000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:5173/?debug=1&clean=1&seed=7&auto=1&intro=0&q=medium'); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  const ride = full => p.evaluate(async full => {
    game.manual = true; const c = quick(); c.mode = 'trial'; ui.root.classList.remove('noscene'); const old = game.session; if (full) await ui.startRace(c); else { ui.restartRace(); while (!game.session || game.session === old || ui.phase !== 'race') await new Promise(k => setTimeout(k, 50)); } const r = game.pipe.render; game.pipe.render = () => {}; let gap = 0, seen = 0;
    for (let i = 0; i < (full ? 9000 : 500); i++) { game.tick(1 / 30); const s = game.session; if (!s) break; if (s.ghost?.root?.visible) { seen++; const q = s.ghost.root.position, m = s.race.player; gap = Math.max(gap, Math.hypot(q.x - m.x, q.z - m.z)); } if (full && s.race.player.finished && s.phase === 'podium') break; }
    game.pipe.render = r; game.tick(1 / 30); const s = game.session; return { racers: s.race.sleds.length, items: !!s.race.player.item, time: s.race.player.finishTime, seen, gap, phase: s.phase };
  }, full);
  const a = await ride(true); ok('alone on the mountain', a.racers === 1, `${a.racers} racer`); ok('first ride reaches the village', a.time > 60, `${a.time.toFixed(1)} s`); ok('no ghost on the first ride', a.seen === 0);
  await p.waitForTimeout(1500); const g = await p.evaluate(() => Object.keys(localStorage).map(k => [k, localStorage[k].length])); ok('ride is saved', g.some(([, n]) => n > 2000), JSON.stringify(g));
  await p.evaluate(() => { game.session.skip?.(); }); await p.waitForTimeout(1500); const c = await ride(false); ok('ghost rides along the second time', c.seen > 100, `${c.seen} pictures, up to ${c.gap.toFixed(1)} m apart`); if (process.argv[2]) { await p.waitForTimeout(400); await p.screenshot({ path: process.argv[2], type: 'jpeg', quality: 85 }); }
  ok('no console errors', !errs.length, errs.slice(0, 2).join(' | ').slice(0, 300)); await b.close(); console.log(bad ? `${bad} failed` : 'ghost: all passed'); process.exit(bad ? 1 : 0);
})();
