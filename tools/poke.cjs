// Does the land poke through a road? A ray straight down onto every road, every 2 m along and 13 times across.   node tools/poke.cjs   (dev server must run)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.setDefaultTimeout(500000);
  p.on('pageerror', e => console.log(e.message));
  await p.goto('http://127.0.0.1:5173/?debug=1&shot=1&clean=1&seed=7&auto=1&intro=0&capy=miso&sled=classic&q=high&mode=quick'); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  const out = await p.evaluate(async () => {
    game.manual = true; await game.startRace(quick(), () => {}); const G = game.session, W = G.d.world, T = G.race.track, cells = new Map(), C = 4, hits = {}; W.scene.updateMatrixWorld(true); let tris = 0;
    W.scene.traverse(m => {
      if (!m.isMesh || !/^terrain:/.test(m.name)) return; const P = m.geometry.getAttribute('position').array, I = m.geometry.index.array, e = m.matrixWorld.elements;
      for (let i = 0; i < I.length; i += 3) {
        const v = [0, 1, 2].map(k => { const o = I[i + k] * 3; return [P[o] + e[12], P[o + 1] + e[13], P[o + 2] + e[14]]; }); tris++;
        const x0 = Math.floor(Math.min(v[0][0], v[1][0], v[2][0]) / C), x1 = Math.floor(Math.max(v[0][0], v[1][0], v[2][0]) / C), z0 = Math.floor(Math.min(v[0][2], v[1][2], v[2][2]) / C), z1 = Math.floor(Math.max(v[0][2], v[1][2], v[2][2]) / C);
        if (x1 - x0 > 20 || z1 - z0 > 20) continue; for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z; (cells.get(k) ?? cells.set(k, []).get(k)).push(v); }
      }
    });
    const above = (x, z, y) => { let best = -1e9; for (const [a, b, c] of cells.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? []) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue; const h = u * a[1] + v * b[1] + w * c[1]; if (h < y + 2.5 && h > best) best = h; } return best - y; };
    for (const R of T.routes.concat(T.routes.includes(T.main) ? [] : [T.main])) { if (R.side?.look === 'cable') continue; for (let s = 4; s < R.length - 6; s += 2) { if (R.gaps.some(g => s > g.s0 - 3 && s < g.s1 + 3)) continue; const hw = R.at(R.hw, s); for (let k = -6; k <= 6; k++) { const d = k / 6 * (hw - 0.1), x = R.at(R.x, s) - R.at(R.fz, s) * d, z = R.at(R.z, s) + R.at(R.fx, s) * d, y = T.ground(R, x, z, { s, d }); if (!(y > -1e5)) continue; const h = above(x, z, y); if (h > 0.02) (hits[R.side?.id ?? 'main'] ??= []).push([s, +d.toFixed(1), +h.toFixed(2)]); } } }
    return { tris, hits };
  });
  let bad = 0; console.log(out.tris, 'triangles of land'); for (const [k, v] of Object.entries(out.hits)) { bad += v.length; console.log(k, v.length, 'spots:', v.slice(0, 40).map(q => q.join('/')).join(' ')); }
  console.log(bad ? 'LAND POKES THROUGH' : 'no land pokes through a road'); await b.close(); process.exit(bad ? 1 : 0);
})();
