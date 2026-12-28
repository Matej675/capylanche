// Dead buttons? Opens every menu, selects every single thing in it, confirms it (sliders and switches: also left and right) and
// checks that something really changed. node tests/menus.cjs   (needs npm run dev)
const { chromium } = require('playwright'); let bad = 0, n = 0;
const ok = (t, good, more = '') => { n++; if (!good) bad++; console.log(` ${good ? ' ok  ' : 'FAIL '} ${t}${more ? '  (' + more + ')' : ''}`); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.setDefaultTimeout(120000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:5173/?debug=1&clean=1&seed=7&auto=1&intro=0&q=low'); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  // no pictures needed, only what the menus do
  await p.evaluate(() => { game.manual = true; game.pipe.render = () => {}; window.wait = ms => new Promise(k => setTimeout(k, ms)); window.steps = async (k = 12) => { for (let i = 0; i < k; i++) { game.tick(1 / 30); await wait(20); } };
    // everything a press can change: the page on show, what it says and marks, what is saved, the race behind it
    window.state = () => { const s = ui.overlay ?? ui.current; return JSON.stringify([ui.phase, !!ui.overlay, s?.el.className, !s ? 0 : (window.ids ??= new WeakMap(), ids.get(s) ?? (ids.set(s, window.idn = (window.idn ?? 0) + 1), ids.get(s))), s?.nav.row, s?.nav.col, s?.el.innerHTML.replace(/--i:\s*\d+;?/g, ''), Object.keys(localStorage).sort().map(k => localStorage[k]), !!game.session, game.session?.paused]); }; });
  const inRace = async () => p.evaluate(async () => { if (!(ui.phase === 'race' && game.session) || game.session.race.player.finished) { if (game.racing) { ui.leaveRaceTo(() => ui.toMode()); await steps(5); } ui.chooseMode('quick'); await steps(4); ui.raceFromMenu(); for (let i = 0; i < 1500 && !(ui.phase === 'race' && game.session); i++) { game.tick(1 / 60); await wait(20); } } ui.closeOverlay(); await steps(20); });
  const results = async () => { await inRace(); await p.evaluate(async () => { for (let i = 0; i < 9000 && !game.session.race.player.finished; i++) game.tick(1 / 30); for (let i = 0; i < 2400 && !(/result/.test(ui.current?.el.className ?? '') && ui.current.nav.rows.length); i++) { game.tick(1 / 30); if (i % 30 === 29) { if (!/result/.test(ui.current?.el.className ?? '')) ui.press('confirm'); await wait(30); } } await steps(10); }); };
  const pages = {
    title: () => p.evaluate(async () => { ui.start(); await steps(); }), mode: () => p.evaluate(async () => { ui.toMode(); await steps(); }), capybara: () => p.evaluate(async () => { ui.toCapy(); await steps(); }), sled: () => p.evaluate(async () => { ui.toSled(); await steps(); }),
    'track, quick race': () => p.evaluate(async () => { ui.chooseMode('quick'); ui.toTrack(); await steps(); }), 'track, time trial': () => p.evaluate(async () => { ui.chooseMode('trial'); ui.toTrack(); await steps(); }),
    settings: () => p.evaluate(async () => { ui.toSettings(() => ui.toMode()); await steps(); }), credits: () => p.evaluate(async () => { ui.toCredits(); await steps(); }),
    'reset question': () => p.evaluate(async () => { ui.toSettings(() => ui.toMode()); await steps(6); const r = ui.current.nav.rows.at(-1).items[0]; r.confirm(); await steps(); }),
    pause: async () => { await inRace(); await p.evaluate(async () => { ui.onPauseRequest(); await steps(); }); }, results,
  };
  const only = process.argv[2];
  for (const [name, open_] of Object.entries(pages)) { let open = open_;
    if (only && !name.includes(only)) continue; const first = open_; open = async () => { if (name !== 'pause') await p.evaluate(() => { ui.closeOverlay(); if (ui.phase === 'race') ui.leaveRaceTo(() => ui.toMode()); }); await first(); }; await open();
    const shape = await p.evaluate(() => { const s = ui.overlay ?? ui.current; return { cls: s.el.className, rows: s.nav.rows.map(r => r.items.map(i => (i.el.getAttribute('aria-label') || i.el.innerText || i.el.className).replace(/\s+/g, ' ').trim().slice(0, 28))) }; });
    const all = shape.rows.flatMap((r, y) => r.map((t, x) => [y, x, t])); console.log(`${name}: ${all.length} things to choose [${shape.cls}]`); if (!all.length) { ok(`${name}: back or confirm leads on`, await p.evaluate(async () => { const a = state(); ui.press('confirm'); await steps(30); if (state() !== a) return true; ui.press('back'); await steps(30); return state() !== a; })); continue; }
    for (const [y, x, t] of all) {
      await open();
      const r = await p.evaluate(async ([y, x]) => {
        const s = ui.overlay ?? ui.current, nav = s.nav; nav.row = y; nav.col = x; nav.item?.focus?.(); await steps(3); const it = nav.item; if (!it) return 'gone'; const a = state();
        s.confirm(); await steps(25);
        if (/Race!/.test(it.el.innerText)) { for (let i = 0; i < 1500 && !(ui.phase === 'race' && game.session); i++) { game.tick(1 / 60); await wait(20); } const c = game.session?.cfg ?? ui.lastConfig; return ui.phase === 'race' && game.session ? `a race starts: ${c.mode}, ${game.session.race.sleds.length} sleds` : ''; }
        if (state() !== a) return 'confirm'; for (const d of [1, -1]) if (it.side?.(d)) { await steps(3); if (state() !== a) return 'left/right'; } return '';
      }, [y, x]);
      ok(`${name}: ${t}`, !!r && r !== 'gone', r);
    }
    if (name === 'mode' || name === 'title' || name === 'results') continue;   // nothing lies behind these
    await open(); const back = await p.evaluate(async () => { const a = state(); ui.press('back'); await steps(30); return state() !== a; }); ok(`${name}: back works`, back);
  }
  ok('no console errors', !errs.length, errs.slice(0, 2).join(' | ').slice(0, 300)); await b.close(); console.log(`menus: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
