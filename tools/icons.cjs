// Renders all icons into public/icons. Needs the dev server on port 5173.
// node tools/icons.cjs [filter]           e.g. items, sleds, capys, heads, wear, or items/rpg
// node tools/icons.cjs --yeti out.jpg '{"phase":"chase","t":2}'
// SHEET=<dir> also writes one contact sheet per folder.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'public', 'icons');
const ITEMS = ['rpg', 'grenade', 'boosters', 'harpoon', 'hotspring', 'yuzu', 'mate', 'yeti'], SLEDS = ['classic', 'bob', 'ring', 'skeleton', 'log', 'tub'], CAPYS = ['miso', 'bruno', 'pipa', 'yuki', 'tango', 'olga', 'pepper', 'sunny'], HATS = ['bobble', 'headband', 'earmuffs', 'goggles', 'ushanka', 'yuzu'], SCARVES = ['short', 'long', 'chunky'];
const COLORS = ['cherry', 'tangerine', 'honey', 'pine', 'glacier', 'royal', 'plum', 'cream'];
const list = [
  ...ITEMS.map(id => ({ file: `items/${id}`, kind: 'item', id, w: 256, h: 256 })), ...SLEDS.map(id => ({ file: `sleds/${id}`, kind: 'sled', id, w: 384, h: 288 })),
  ...CAPYS.map(id => ({ file: `capys/${id}`, kind: 'capy', id, w: 256, h: 256 })), ...CAPYS.map(id => ({ file: `heads/${id}`, kind: 'head', id, w: 96, h: 96 })),
  ...HATS.map(id => ({ file: `wear/${id}`, kind: 'hat', id, w: 192, h: 192 })), ...SCARVES.map(id => ({ file: `wear/scarf_${id}`, kind: 'scarf', id, w: 192, h: 192 })), { file: 'wear/none', kind: 'none', id: 'none', w: 192, h: 192 },
  // the player's own face in every hat and colour (mine/<capy>_<hat>_<colour>)
  ...CAPYS.flatMap(id => [...HATS, 'none'].flatMap(hat => (hat === 'none' || hat === 'yuzu' ? ['cherry'] : COLORS).map(color => ({ file: `mine/${id}_${hat}_${color}`, kind: 'head', id, hat, color, w: 160, h: 160 })))),
];
(async () => {
  const [, , a = '', file, json] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const kill = setTimeout(() => { console.log('TIMEOUT'); process.exit(1); }, 540000);
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } }); p.setDefaultTimeout(300000);
  p.on('console', m => { if (m.type() !== 'debug' && !/GPU stall|\[vite\]/.test(m.text())) console.log(m.type() + ':', m.text().slice(0, 1200)); }); p.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 800)));
  await p.goto('http://127.0.0.1:5173/dev/icons.html'); await p.waitForFunction(() => window.ready === true);
  const save = (f, u) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); };
  if (a === '--yeti') { const l = [].concat(JSON.parse(json)); for (let i = 0; i < l.length; i++) save(l.length > 1 ? file.replace('.', `${i}.`) : file, await p.evaluate(s => window.yeti(s), l[i])); }
  else {
    const done = {}; for (const s of list.filter(s => s.file.startsWith(a))) { const u = await p.evaluate(s => window.icon(s), s); save(`${ROOT}/${s.file}.webp`, u); (done[s.file.split('/')[0]] ??= []).push({ u, w: s.w, h: s.h }); }
    if (process.env.SHEET) for (const k in done) save(`${process.env.SHEET}/${k}.jpg`, await p.evaluate(async l => {
      const { w, h } = l[0], n = Math.min(l.length, w > 300 ? 3 : 4), c = document.createElement('canvas'), z = w < 100 ? 2 : 1; c.width = n * w * z; c.height = Math.ceil(l.length / n) * h * z + 100; const g = c.getContext('2d'); g.fillStyle = '#8a7a66'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#27466f'; g.fillRect(0, c.height - 100, c.width, 100);
      for (let i = 0; i < l.length; i++) { const m = new Image(); m.src = l[i].u; await m.decode(); g.drawImage(m, i % n * w * z, Math.floor(i / n) * h * z, w * z, h * z); g.drawImage(m, i * 95 + 4, c.height - 95, 90, 90 * h / w); } return c.toDataURL('image/jpeg', .9); }, done[k]));
    console.log(Object.entries(done).map(([k, v]) => k + ' ' + v.length).join(', '));
  }
  clearTimeout(kill); await b.close();
})().catch(e => { console.log(String(e).slice(0, 1500)); process.exit(1); });
