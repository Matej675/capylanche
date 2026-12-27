// Where do the triangles go? node tools/cost.cjs <metre> [quality]   lists the heaviest things in the picture and in the shadow pass
const { chromium } = require('playwright');
(async () => {
  const [s = '4800', q = 'high'] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.setDefaultTimeout(100000);
  await p.goto(`http://127.0.0.1:5173/?debug=1&shot=1&clean=1&seed=7&auto=1&intro=0&q=${q}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  const r = await p.evaluate(async s => {
    game.manual = true; ui.root.classList.remove('noscene'); await ui.startRace(quick()); const f = game.pipe.render; game.pipe.render = () => {}; for (let i = 0; i < 20; i++) game.tick(1 / 30); game.session.teleport(+s); for (let i = 0; i < 40; i++) game.tick(1 / 30);
    const R = game.pipe.renderer, tab = {}, orig = R.renderBufferDirect; let pass = 'main'; const n = R.info; void n;
    R.renderBufferDirect = function (cam, scene, geo, mat, obj, group) { pass = mat.isMeshDepthMaterial || /depth|shadow/i.test(mat.name) || cam.isOrthographicCamera && scene === null ? 'shadow' : 'main'; const c = (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * (obj.isInstancedMesh ? obj.count : geo.isInstancedBufferGeometry ? geo.instanceCount : 1), k = `${pass} ${(() => { let o = obj, t = []; while (o && t.length < 3) { if (o.name) t.push(o.name); o = o.parent; } return t.join('<') || mat.name || mat.type; })().replace(/[0-9]+$/, '')}`; const t = tab[k] ??= [0, 0]; t[0]++; t[1] += c; return orig.call(this, cam, scene, geo, mat, obj, group); };
    game.pipe.render = f; game.tick(1 / 30); R.renderBufferDirect = orig; const e = Object.entries(tab).sort((a, b) => b[1][1] - a[1][1]), sum = w => e.filter(([k]) => k.startsWith(w)).reduce((a, [, v]) => [a[0] + v[0], a[1] + v[1]], [0, 0]);
    return { main: sum('main'), shadow: sum('shadow'), top: e.slice(0, 40).map(([k, v]) => `${k}: ${v[0]} calls ${Math.round(v[1] / 1000)}k`) };
  }, s);
  console.log(`main ${r.main[0]} calls ${Math.round(r.main[1] / 1000)}k   shadow ${r.shadow[0]} calls ${Math.round(r.shadow[1] / 1000)}k\n` + r.top.join('\n')); await b.close();
})();
