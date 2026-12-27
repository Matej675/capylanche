// Counts the graphics memory the game asks for: textures, render targets, geometry. node tools/memory.cjs [quality] [w] [h]   (needs npm run dev)
const { chromium } = require('playwright');
(async () => {
  const [q = 'high', w = '1400', h = '876'] = process.argv.slice(2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 }); p.setDefaultTimeout(150000);
  await p.addInitScript(n => { window.TOPN = n; }, process.env.TOP || 14); await p.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, tex = new Map(), buf = new Map(), rb = new Map(), bound = new WeakMap(); window.GPU = { tex, buf, rb };
    const size = f => ({ 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8C3A: 4, 0x8229: 1, 0x822B: 2, 0x822D: 2, 0x822E: 4, 0x81A5: 2, 0x81A6: 4, 0x88F0: 4, 0x8CAC: 4, 0x8051: 4, 0x881B: 8, 0x822F: 4, 0x1908: 4, 0x1907: 4, 0x1903: 1, 0x8D62: 2, 0x8056: 2 }[f] ?? 4);
    const slot = (g, t) => { const m = bound.get(g) ?? {}; bound.set(g, m); const k = (t >= 0x8515 && t <= 0x851A) ? 0x8513 : t; return m[(m.unit ?? 0) + ':' + k]; };
    const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f(this, a); return o.apply(this, a); }; };
    wrap('activeTexture', (g, a) => { const m = bound.get(g) ?? {}; bound.set(g, m); m.unit = a[0]; }); wrap('bindTexture', (g, a) => { const m = bound.get(g) ?? {}; bound.set(g, m); m[(m.unit ?? 0) + ':' + a[0]] = a[1]; });
    const chain = (lv, w, h, d, f) => { let s = 0; for (let i = 0; i < lv; i++) s += Math.max(1, w >> i) * Math.max(1, h >> i) * d * size(f); return s; };
    wrap('texStorage2D', (g, a) => { const t = slot(g, a[0]); if (t) tex.set(t, { bytes: chain(a[1], a[3], a[4], a[0] === 0x8513 ? 6 : 1, a[2]), w: a[3], h: a[4], lv: a[1], f: a[2].toString(16) }); });
    wrap('texStorage3D', (g, a) => { const t = slot(g, a[0]); if (t) tex.set(t, { bytes: chain(a[1], a[3], a[4], a[5], a[2]), w: a[3], h: a[4], d: a[5], lv: a[1], f: a[2].toString(16) }); });
    wrap('texImage2D', (g, a) => { if (a.length < 9 || a[1] !== 0) return; const t = slot(g, a[0]); if (t) tex.set(t, { bytes: a[3] * a[4] * size(a[2]) * (a[0] >= 0x8515 && a[0] <= 0x851A ? 6 : 1), w: a[3], h: a[4], lv: 1, f: a[2].toString(16) }); });
    wrap('deleteTexture', (g, a) => tex.delete(a[0])); let rbB = null; wrap('bindRenderbuffer', (g, a) => { rbB = a[1]; }); wrap('renderbufferStorage', (g, a) => rb.set(rbB, a[2] * a[3] * size(a[1]))); wrap('renderbufferStorageMultisample', (g, a) => rb.set(rbB, a[3] * a[4] * size(a[2]) * Math.max(1, a[1]))); wrap('deleteRenderbuffer', (g, a) => rb.delete(a[0]));
    const cur = {}; wrap('bindBuffer', (g, a) => { cur[a[0]] = a[1]; }); wrap('bufferData', (g, a) => { if (cur[a[0]]) buf.set(cur[a[0]], typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0); }); wrap('deleteBuffer', (g, a) => buf.delete(a[0]));
  });
  await p.goto(`http://127.0.0.1:5173/?debug=1&clean=1&seed=7&auto=1&intro=0&q=${q}`); await p.waitForFunction(() => window.game && ui.current && /title/.test(ui.current.el.className));
  const read = () => p.evaluate(() => { const s = m => [...m.values()].reduce((a, v) => a + (typeof v === 'number' ? v : v.bytes), 0) / 1048576, big = [...GPU.tex.values()].sort((a, b) => b.bytes - a.bytes).slice(0, +(window.TOPN ?? 14)).map(t => `${t.w}x${t.h}${t.d ? 'x' + t.d : ''} mips ${t.lv} 0x${t.f}: ${(t.bytes / 1048576).toFixed(1)}`); return { textures: +s(GPU.tex).toFixed(1), count: GPU.tex.size, renderbuffers: +s(GPU.rb).toFixed(1), geometry: +s(GPU.buf).toFixed(1), big }; });
  const t = await read(); console.log(`${q}, title: textures ${t.textures} MB (${t.count}), multisample and depth buffers ${t.renderbuffers} MB, geometry ${t.geometry} MB`);
  await p.evaluate(async () => { game.manual = true; ui.root.classList.remove('noscene'); await ui.startRace(quick()); const f = game.pipe.render; game.pipe.render = () => {}; for (let i = 0; i < 200; i++) game.tick(1 / 30); game.pipe.render = f; game.tick(1 / 30); });
  const r = await read(); console.log(`${q}, race:  textures ${r.textures} MB (${r.count}), multisample and depth buffers ${r.renderbuffers} MB, geometry ${r.geometry} MB\nlargest (MB): ${r.big.join(' | ')}`); await b.close();
})();
