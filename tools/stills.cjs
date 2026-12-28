// Menu pictures taken inside a real race: track preview and mode cards. node tools/stills.cjs [name ...]   (dev server must run; then the files in public/ui are replaced)
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const OUT = path.join(__dirname, '..', 'public', 'ui'), only = process.argv.slice(2);
const near = "const p = game.session.race.player.p.s, d = game.session.race.player.p.d, h = Math.max(0, game.session.race.player.air ?? 0); ";
// the field right after the gate, the hero in front
const PACK = `{ const R = game.session.race, A = [[62, 1.6], [60, -2.4], [57, 4.6], [55, -0.4], [53, -4.6], [51, 2.8], [49.5, -2], [48, 5.2]]; let k = 1; for (const q of R.sleds) { const [s, d] = A[q === R.player ? 0 : k++]; q.place0(s, d); q.speed = 26; q.vx = Math.sin(q.yaw) * 26; q.vz = Math.cos(q.yaw) * 26; } }`;
const JOBS = [
  { file: 'art/mode_quick', size: [1100, 620], q: 'mode=quick', steps: [4.2, PACK, 0.4, "still(80.5, 3.0, 0.9, 58, 0.0, 2.5, 48)"] },
  { file: 'art/mode_trial', size: [1100, 620], q: 'mode=trial', steps: ["game.session.teleport(960)", 2.2, near + "still(p + 4.6, d + 2.4, 1.35, p - 0.4, d - 0.9, 1.15, 42)"] },
  { file: 'tracks/peak', size: [1840, 660], q: 'mode=quick', steps: ["game.session.teleport(4700); { const R = game.session.race; R.sleds.filter(q => q !== R.player).slice(0, 5).forEach((q, i) => q.place0(4704 + i * 4.5, [-3.2, 2.6, -0.6, 4.0, -4.4][i])); }", 4.6, "chase(6.0, -2.6, 1.6, 14, 1.0, 1.7, 48)"] },
];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const j of JOBS.filter(q => !only.length || only.some(o => q.file.includes(o)))) {
    const p = await b.newPage({ viewport: { width: j.size[0], height: j.size[1] } }); p.setDefaultTimeout(100000);
    await p.goto(`http://127.0.0.1:5173/?debug=1&shot=1&clean=1&seed=7&auto=1&intro=0&capy=miso&sled=classic&q=high&${j.q}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
    await p.evaluate(async () => {
      game.manual = true; await game.startRace(quick(), () => {}); document.getElementById('ui').style.visibility = 'hidden';
      const r = game.pipe.render; window.adv = s => { game.pipe.render = () => {}; for (let i = 0; i < Math.round(s * 30); i++) game.tick(1 / 30); game.pipe.render = r; };
      window.still = (s, side, up, ls, lside, lup, fov) => {
        const S = game.session, t = S.race.track, m = t.main, a = t.pointOn(m, s, side, up), l = t.pointOn(m, ls, lside, lup), c = S.camera.cam.clone(); c.up.set(0, 1, 0); c.position.set(a.x, a.y, a.z); c.lookAt(l.x, l.y, l.z); c.fov = fov; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); c.updateMatrixWorld();
        S.d.world.field.update(c.position, 2, c); S.views.forEach(v => { v.root.visible = true; }); S.fx.weather.lines.visible = false; game.pipe.render(S.scene, c, { ...S.look, blur: 0, speed: 0, radial: 0 }, game.time);
      };
      window.chase = (back, side, up, ahead, lside, lup, fov) => {
        const S = game.session, m = S.race.player, f = Math.atan2(m.vx, m.vz), fx = Math.sin(f), fz = Math.cos(f), c = S.camera.cam.clone(); c.up.set(0, 1, 0); c.position.set(m.x - fx * back - fz * side, m.y + up, m.z - fz * back + fx * side);
        c.lookAt(m.x + fx * ahead - fz * lside, m.y + lup, m.z + fz * ahead + fx * lside); c.fov = fov; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); c.updateMatrixWorld(); S.d.world.field.update(c.position, 2, c); S.views.forEach(v => { v.root.visible = true; }); S.fx.weather.lines.visible = false; game.pipe.render(S.scene, c, { ...S.look, radial: 0 }, game.time);
      };
    });
    for (const s of j.steps) await p.evaluate(s => { typeof s === 'number' ? adv(s) : (0, eval)(`{${s}}`); }, s);
    const png = path.join(OUT, j.file + '.png'); fs.mkdirSync(path.dirname(png), { recursive: true }); await p.screenshot({ path: png });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-quality', '84', png.replace('.png', '.webp')]); fs.unlinkSync(png); console.log(j.file); await p.close();
  }
  await b.close();
})();
