// The real game page with a stopped clock: every item in the race, then ten races in a row without growing memory.
//   NODE_PATH=$(npm root -g) node tests/soak.cjs [races=10]      (dev server, or URL=<built game>)
const { chromium } = require('playwright');
const N = Number(process.argv[2] ?? 10), URL_ = process.env.URL || 'http://127.0.0.1:5173/'; let bad = 0, n = 0;
const check = (name, ok, info = '') => { n++; if (!ok) bad++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${info ? `  (${info})` : ''}`); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 480, height: 300 } }), errs = []; p.setDefaultTimeout(200000);
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300) + ' ' + (m.location().url || '')); }); p.on('pageerror', e => errs.push('uncaught ' + e.stack.slice(0, 400)));
  await p.goto(`${URL_}?debug=1&clean=1&seed=5&intro=0&auto=1&q=low`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className), null, { timeout: 90000 });
  await p.evaluate(() => {
    game.manual = true; const real = game.pipe.render;
    /** runs the game; draws one frame in every `each` */
    window.adv = (sec, each = 60) => { const k = Math.round(sec * 30); for (let i = 0; i < k; i++) { game.pipe.render = i % each === each - 1 ? real : () => {}; game.tick(1 / 30); } game.pipe.render = real; };
    window.race = async seed => { const c = quick(); c.difficulty = 'normal'; void seed; await ui.startRace(c); };
  });
  const start = async () => { const s = p.evaluate(() => race()); let done = false; s.then(() => { done = true; }); while (!done) { await p.evaluate(() => adv(0.2, 6)).catch(() => {}); await new Promise(r => setTimeout(r, 60)); } await s; };
  await start();
  // ---- items
  await p.evaluate(() => { adv(9, 30); });
  for (const id of ['rpg', 'grenade', 'boosters', 'harpoon', 'hotspring', 'yuzu', 'mate', 'yeti']) for (const back of [false, true]) {
    if (back && !['rpg', 'grenade', 'hotspring', 'yuzu'].includes(id)) continue;
    const r = await p.evaluate(([id, back]) => {
      const s = game.session, R = s.race, seen = {}; const me = R.player; if (me.finished) return { late: true }; me.itemRoulette = 0; s.give(id); const push = R.events.push; R.events.push = function (...e) { for (const x of e) if (x.id === undefined || x.id === me.index || x.by === me.index || x.type === 'explosion') seen[x.type] = (seen[x.type] ?? 0) + 1; return push.apply(this, e); };
      adv(0.4, 4); for (let i = 0; i < 40 && me.busy | me.onRail; i++) adv(0.2, 6); me.itemRoulette = 0; s.give(id); const had = me.item; s.press(back ? 'itemBack' : 'item'); adv(id === 'yeti' ? 7 : 3.2, 12); R.events.push = push; return { had, now: me.item, seen };
    }, [id, back]);
    check(`${id}${back ? ' backwards' : ''} works`, r.seen?.itemUse > 0, JSON.stringify(r.seen ?? r).slice(0, 170));
  }
  await p.evaluate(() => { adv(1); }); check('no errors while using items', errs.length === 0, errs.slice(0, 3).join(' | '));
  // ---- ten races
  const mem = () => p.evaluate(() => { gc(); gc(); const i = game.pipe.renderer.info; return { mb: performance.memory.usedJSHeapSize / 1e6, geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, nodes: document.getElementsByTagName('*').length }; });
  let first = {}, more = []; const log = []; const t0 = Date.now();
  for (let k = 0; k < N; k++) {
    if (k) await start();
    const r = await p.evaluate(() => { let t = 0; const s = game.session; while (!s.race.player.finished && t < 260) { adv(5, 75); t += 5; } const f = s.race.player.finishTime, place = s.race.player.place; adv(9, 60); return { f, place, stuck: Math.max(...s.race.sleds.map(q => q.maxStuck)) }; });
    await p.evaluate(() => { for (let i = 0; i < 40 && !(ui.current && /result/.test(ui.current.el.className)); i++) adv(1, 30); }); await p.waitForTimeout(400);
    const m = await mem(); log.push(m); if (k === 1 || k === N - 1) { const el = await p.evaluate(() => { const c = {}; for (const e of document.querySelectorAll('*')) { const q = `${e.parentElement?.className?.baseVal ?? e.parentElement?.className} > ${e.className?.baseVal ?? e.className}`; c[q] = (c[q] ?? 0) + 1; } return c; }); if (k === 1) first = el; else more = Object.keys(el).filter(q => el[q] > (first[q] ?? 0)).map(q => `${q}: ${first[q] ?? 0} -> ${el[q]}`); } console.log(`       race ${k + 1}: ${r.f.toFixed(1)} s, place ${r.place}, longest standstill ${r.stuck.toFixed(2)} s, heap ${m.mb.toFixed(1)} MB, geometries ${m.geo}, textures ${m.tex}, programs ${m.prog}, elements ${m.nodes}  [${((Date.now() - t0) / 1000).toFixed(0)} s]`);
  }
  if (N > 3) { /* some things are only made when first used, all of them are there by race 3; from then on even one object per race would show */ const a = log[Math.min(2, N - 2)], z = log[N - 1]; check('memory does not grow from race 3 to the last race', z.mb - a.mb < 6 && z.geo - a.geo <= 2 && z.tex - a.tex <= 1 && z.prog - a.prog <= 1, `${a.mb.toFixed(1)} -> ${z.mb.toFixed(1)} MB, geometries ${a.geo} -> ${z.geo}, textures ${a.tex} -> ${z.tex}, programs ${a.prog} -> ${z.prog}`); }
  if (more.length) console.log('       more elements than after race 2: ' + more.slice(0, 12).join(' | '));
  check('no console errors', errs.length === 0, [...new Set(errs)].slice(0, 4).join(' | ')); console.log(`\nsoak: ${n - bad}/${n} passed`); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log(' FAIL ', e); process.exit(1); });
