// A walk through the whole game in pictures, for looking at it critically. node tools/gallery.cjs <dir> [quality] [w] [h] [only,names]   (dev server must run)
const { chromium } = require('playwright'), fs = require('node:fs');
const T = (s, run = 1.6) => [`game.session.teleport(${s})`, run], R = (id, s, run) => [`{ const r = game.session.race, t = r.track, m = r.player, q = t.route('${id}'); game.session.teleport(q.entry?.s ?? 2800); window.onRoute('${id}', ${s}); }`, run];
const SHOTS = [
  ['start', [0.4]], ['launch', [4.3]], ['forest', T(620, 3)], ['drift', [T(960)[0], 1.0, "steer(0.7, true)", 0.6]], ['drift2', [T(960)[0], 1.0, "steer(0.7, true)", 0.42, "{ const q = game.session.race.player; q.driftCharge = CH[0]; }", 0.22]], ['drift3', [T(960)[0], 1.0, "steer(0.7, true)", 0.42, "{ const q = game.session.race.player; q.driftCharge = CH[1]; }", 0.22]], ['drift4', [T(960)[0], 1.0, "steer(0.7, true)", 0.42, "{ const q = game.session.race.player; q.driftCharge = CH[2]; }", 0.22]], ['glacier', T(1720, 1.4)], ['canyon', T(1770, 3.2)], ['jump1', T(476, 0.35)], ['jump2', T(1780, 0.7)], ['jump3', T(3318, 0.6)], ['lake', T(2420, 1.5)], ['split', T(2800, 1.2)],
  ['cave', R('cave', 120, 1)], ['cave1', R('cave', 74, 0.4)], ['cave2', R('cave', 196, 1)], ['cave3', R('cave', 246, 1)], ['cave4', R('cave', 300, 1)], ['mine', R('mine', 120, 1)], ['mine2', R('mine', 236, 0.6)], ['icewall', T(3560, 1.5)], ['halfpipe', T(3800, 2)], ['avrear', [T(4225)[0], 0.95]], ['avalanche', [2.6]], ['village', T(4800, 4)], ['finish', T(4985, 2.6)], ['spring', ["camAt(-14, 4, 2.4, 13, 14, 0.8)", 0.05]],
  ['bank', [T(1500)[0], 0.4, 'steer(1, false)', 0.42, 'steer(-0.9, true)', 0.62]], ['bank2', [T(1500)[0], 0.4, 'steer(1, false)', 0.75, 'steer(-0.9, true)', 0.6]], ['bales', [T(4752)[0], "camAt(4764 - game.session.race.track.finish, 0.5, 2.6, 4800 - game.session.race.track.finish, 0, 0.6)", 0.3]], ['bales2', [T(4884)[0], "camAt(4890 - game.session.race.track.finish, 0, 2.6, 4925 - game.session.race.track.finish, 0, 0.6)", 0.3]], ['fall', [T(3960)[0], 0.4, "camAt(4066 - game.session.race.track.finish, 5, 3.4, 4028 - game.session.race.track.finish, 0, 3)", 0.4]], ['crate', [T(640)[0], "until(r => r.crates.some(c => c.route === r.player.route && c.s - r.player.p.s > 0 && c.s - r.player.p.s < 12))", 'crate()', 0.08]], ['crate2', [0.17]], ['crate3', [0.3]], ['rpg', [T(700)[0], 0.6, "game.session.give('rpg')", 0.8, "game.session.press('item')", 0.25]], ['rpg2', [0.2]], ['rpg3', [0.25]], ['boom', [T(1200)[0], 0.5, "blast(16)", 0.22]], ['boom2', [0.55]], ['boosters', [T(560)[0], 0.4, "game.session.give('boosters')", 0.3, "game.session.press('item')", 0.9]], ['yeti', [T(1100)[0], 0.5, 'yeti()', 'steer(0, false)', "until(r => r.items.yeti?.phase === 'chase' && r.items.yeti.gap < 3.4)", 0.05]], ['swat', ['steer(0, false)', "until(r => r.items.yeti?.phase === 'swat')", 0.25]], ['tut1', [4.6, 'nap', 0.1]], ['tut2', ['game.session.lesson.go("drift")', 0.6, 'nap', 0.1]], ['tut3', ['game.session.lesson.go("item")', 0.8, 'nap', 0.1]], ['tut4', ['game.session.lesson.go("jump")', 0.6, 'nap', 0.1]], ['pause', ['game.session.press("pause")', 0.1, 'nap', 0.1]],
  // the other items, each just after the button; a rival is put in front of the player where one is needed
  ...[['harpoon', 1400, 0.24], ['grenade', 2380, 0.6], ['hotspring', 1480, 0.8], ['yuzu', 700, 0.6], ['mate', 640, 0.45], ['yeticall', 1300, 0.5]].map(([n, s, t]) => ['i-' + n, [T(s)[0], 0.6, 'ahead(16)', 0.1, `game.session.give('${n}')`, 0.2, "game.session.press('item')", t]]),
  // braking on snow and on ice, and a level 3 boost
  ['brake', [T(700)[0], 1.2, 'steer(0, false); hold[3] = true', 0.45]], ['brakeice', [T(2420)[0], 1.2, 'steer(0.1, false); hold[3] = true', 0.45]], ['boost', [T(900)[0], 0.8, 'game.session.race.player.boost({ time: 1.6, power: 1.42, kick: 4 }, "drift", 3)', 0.35]],
  // the same from the side: camera beside the player
  ...[['brakeside', 1330, 'steer(0, false); hold[3] = true'], ['rideside', 1330, 'steer(0, false)']].map(([n, at, act]) => [n, [T(at)[0], 0.7, act, 0.35, '{ const R = game.session.race, m = R.player, F = R.track.finish; camAt(m.p.s - F + 4.2, m.p.d + 3.2, 1.3, m.p.s - F + 1.2, m.p.d, 0.7); }', 0.034]]),
  // an explosion step by step, ahead of the player
  ['bang1', [T(1500)[0], 0.5, 'blast(17)', 0.067]], ...[[2, 0.066], [3, 0.1], [4, 0.134], [5, 0.2], [6, 0.3]].map(([n, t]) => ['bang' + n, [t]]),
  // the piste machine: from the sled, then close from the front and from behind
  // the same picture with and without sun shadows
  ...['shade1', 'shade0'].map((n, i) => [n, [T(1330)[0], 0.7, `steer(0, false); game.session.d.world.sun.near.shadow.intensity = game.session.d.world.sun.far.shadow.intensity = ${1 - i}`, 0.35]]),
  ['crev', [T(1985)[0], 'camAt(2012 - game.session.race.track.finish, -4, 2.8, 2028 - game.session.race.track.finish, -5, -1.5)', 0.1]], ['crevb', [T(1985)[0], 'camAt(2017 - game.session.race.track.finish, 3, 2.2, 2027 - game.session.race.track.finish, -5, -1)', 0.1]],
  ['groomer', [T(2662)[0], 0.7]], ...[['groomera', 9, 5, 2.6], ['groomerb', -8, -5.5, 3.2]].map(([n, ds, dd, up]) => [n, [`{ const R = game.session.race, g = R.mountain.groomers[0], F = R.track.finish; camAt(g.s - F + ${ds}, g.d + ${dd}, ${up}, g.s - F, g.d, 1.3); }`, 0.034]]),
  // braking in front of the avalanche: it breaks over the sled and moves on
  ['caught', [T(4225)[0], 1.4, 'steer(0, false); hold[3] = true', 'until(r => r.player.buried > 0.5)', 0.1]], ['caught2', ['steer(0, false)', 0.8]], ['caught3', ['steer(0, false)', 1.6]],
  ['shed', [T(4432)[0], 0.35]], ['shed2', [T(4464)[0], 0.3]],
  ['podium', [T(5020)[0], 3, "until(() => ui.current && /podium/.test(ui.current.el.className))", 5, 'nap']], ['results', ['game.skip()', 1.5, 'nap', 0.3, 'nap', 0.3, 'nap']],
  // one uninterrupted race: x<second>
  ...(process.env.XS ? process.env.XS.split(',').map(Number) : [5, 11, 18, 26, 34, 42, 50, 58, 66, 74, 82, 90, 98, 106, 114, 122, 130, 138]).map((t, i, a) => ['x' + t, [t - (a[i - 1] ?? -4)]]),
];
(async () => {
  const [dir, q = 'high', w = '960', h = '600', only] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h } }), errs = new Set(); p.setDefaultTimeout(120000);
  p.on('pageerror', e => errs.add(e.stack.slice(0, 300))); p.on('console', m => { if (m.type() === 'error') errs.add(m.text().slice(0, 300)); });
  await p.goto(`http://127.0.0.1:5173/?debug=1&shot=1&clean=1&seed=7&auto=1&intro=0&q=${q}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  await p.evaluate(m => { window.MODE = m; }, process.env.MODE || '');
  await p.evaluate(async () => {
    game.manual = true; const c = quick(); c.player.outfit = { hat: 'bobble', scarf: 'long', color: 'cherry' }; c.difficulty = 'normal'; if (window.MODE) c.mode = MODE; ui.root.classList.remove('noscene'); await ui.startRace(c);
    const r = game.pipe.render; window.ctl = () => { const q = game.session, K = q.keys; if (window.hold) { K.x = hold[0]; K.drift = hold[1]; K.brake = !!hold[3]; if (hold[2]) { q.race.player.ctl.driftPress = true; hold[2] = false; } } else { K.x = 0; K.drift = K.brake = false; } }; window.adv = s => { const n = Math.max(1, Math.round(s * 30)); for (let i = 0; i < n; i++) { game.pipe.render = i === n - 1 ? r : () => {}; ctl(); game.tick(1 / 30); } game.pipe.render = r; };
    window.camAt = (s, d, u, s2, d2, u2) => { const R = game.session.race, T = R.track, F = T.finish, a = T.pointOn(T.main, F + s, d, u), b = T.pointOn(T.main, F + s2, d2, u2), c = game.session.camera, f = c.update; window.camFree = () => { delete c.update; }; c.update = function (...q) { f.apply(c, q); c.cam.position.set(a.x, a.y, a.z); c.cam.lookAt(b.x, b.y, b.z); }; };
    window.until = f => { game.pipe.render = () => {}; for (let i = 0; i < 400 && !f(game.session.race); i++) { ctl(); game.tick(1 / 30); const y = game.session.race.items.yeti; if (i % 15 === 0) (window.YL ??= []).push(y ? `${y.phase} ${y.gap.toFixed(1)} t${y.target} esc${y.escaped}` : 'none'); } game.pipe.render = r; };
    window.CH = [0.8, 1.6, 9]; window.steer = (x, d) => { const q = game.session, R = q.race, i = R.sleds.indexOf(R.player); window.hold = [x, d, d]; if (R.rivals[i]) { window.pilot = [R, i, R.rivals[i]]; R.rivals[i] = null; } q.d.autopilot = false; R.player.ctl.item = 0; }; window.release = () => { if (window.pilot) { const [R, i, r] = pilot; R.rivals[i] = r; window.pilot = null; } game.session.d.autopilot = true; };
    window.onRoute = (id, s) => { const R = game.session.race, m = R.player, q = R.track.route(id), a = q.at ? R.track.pointOn(q, s, 0, 0) : null; m.route = q; m.p.s = s; m.p.d = 0; m.x = m.px = a.x; m.y = m.py = a.y + 0.1; m.z = m.pz = a.z; m.yaw = q.at(q.yaw, s); m.speed = 22; m.vx = Math.sin(m.yaw) * 22; m.vz = Math.cos(m.yaw) * 22; m.vy = 0; game.session.camera.snap(); };
    window.crate = () => { const m = game.session.race.player, c = game.session.race.crates.filter(q => q.route === m.route && q.s > m.p.s).sort((a, b) => Math.abs(a.d - m.p.d) - Math.abs(b.d - m.p.d) || a.s - b.s)[0]; m.x += 0; game.session.fx.crateBreak(m.x + m.vx * 0.06, m.y + 0.8, m.z + m.vz * 0.06); };
    window.blast = d => { const R = game.session.race, m = R.player, a = R.track.pointOn(m.route, m.p.s + d, 2.5, 0.4); R.items.explode(a.x, a.y, a.z, 9, 3, 12, m.index, true); };
    window.ahead = d => { const R = game.session.race, m = R.player, o = R.sleds.find(q => q !== m), a = R.track.pointOn(m.route, m.p.s + d, m.p.d + 1.5, 0); o.route = m.route; o.p.s = m.p.s + d; o.p.d = m.p.d + 1.5; o.x = o.px = a.x; o.y = o.py = a.y + 0.1; o.z = o.pz = a.z; o.yaw = m.yaw; o.vx = m.vx; o.vy = m.vy; o.vz = m.vz; o.progress = m.progress + d; };
    window.yeti = () => { const R = game.session.race, l = R.player; R.items.yeti = { target: l.index, owner: 3, phase: 'chase', t: 6.2, gap: 26, side: 1, x: l.x, y: l.y - 50, z: l.z, px: l.x, py: l.y - 50, pz: l.z, yaw: 0, escaped: false }; };
  });
  for (const [name, steps] of SHOTS.filter(s => only ? only.split(',').includes(s[0]) : !/^tut|^pause|^x\d/.test(s[0]))) {
    try { for (const s of steps) if (s === 'nap') await p.waitForTimeout(1600); else await p.evaluate(s => { typeof s === 'number' ? adv(s) : (0, eval)(s); }, s); await p.evaluate(() => { window.hold = null; window.release?.(); window.camFree?.(); }); if (process.env.STATS) console.log(name, await p.evaluate(() => { const i = game.pipe.renderer.info; return JSON.stringify({ calls: game.pipe.stats?.calls ?? i.render.calls, tris: game.pipe.stats?.triangles ?? i.render.triangles, geo: i.memory.geometries, tex: i.memory.textures }); })); await p.screenshot({ path: `${dir}/${name}.jpg`, type: 'jpeg', quality: 88 }); } catch (e) { console.log(name, String(e).slice(0, 300)); }
  }
  if (process.env.EVAL) console.log(await p.evaluate(process.env.EVAL));   // any expression after the last picture
  // PICK="0.85,0.7" names what is drawn at that point of the last picture (0..1 from the left, from the top)
  if (process.env.PICK) console.log(await p.evaluate(async ([u, v]) => {
    const T = await import('/node_modules/three/build/three.module.js'), S = game.session, cam = S.camera.cam, r = new T.Raycaster(), o = []; let n = 0, bad = '';
    cam.updateMatrixWorld(true); r.setFromCamera(new T.Vector2(u * 2 - 1, 1 - v * 2), cam); r.camera = cam;
    S.d.world.scene.traverse(m => {
      if (!m.isMesh || m.isSkinnedMesh) return; let q = m; while (q) { if (!q.visible) return; q = q.parent; } n++;
      const side = m.material.side; m.material.side = 2; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      try { for (const h of r.intersectObject(m, false)) o.push([+h.distance.toFixed(1), m.name || m.parent?.name || '?', m.material.name || m.material.type, m.geometry.type]); } catch (e) { bad = String(e).slice(0, 90); }
      m.material.side = side;
    });
    return `${n} meshes tried ${bad} ` + JSON.stringify(o.sort((a, b) => a[0] - b[0]).slice(0, 6));
  }, process.env.PICK.split(',').map(Number)));
  if (process.env.YETI) console.log(await p.evaluate(() => (window.YL ?? []).join(' | '))); console.log([...errs].slice(0, 6).join('\n')); await b.close();
})();
