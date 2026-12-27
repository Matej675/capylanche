// The built game under a subpath, from the title to "Race again", using nothing but one tap on the tablet and the phone.
//   npm run build && NODE_PATH=$(npm root -g) node tests/e2e.cjs [screenshot dir]
// A robot thumb watches the tablet's race and moves the phone's joystick with real touch events. Also covers: tutorial offer,
// pausing from the phone, losing the phone in the middle of the race and coming back, results, second race.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const DIST = path.join(__dirname, '..', 'dist'), SUB = '/some/project/', out = process.argv[2];
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', webp: 'image/webp', png: 'image/png', woff2: 'font/woff2', glb: 'model/gltf-binary', svg: 'image/svg+xml', wasm: 'application/wasm' };
const missing = [];
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (!u.startsWith(SUB)) { missing.push('outside subpath ' + u); r.writeHead(404).end(); return; }
  const f = path.join(DIST, u.slice(SUB.length) || 'index.html'); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.push(u); r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
server.listen(0, '127.0.0.1', () => {
  process.env.BASE = `http://127.0.0.1:${server.address().port}${SUB}`;
  const k = require('./controller-kit.cjs'), { check, until, sleep } = k;
  k.run('e2e', 1500000, async (kit, peer) => {
    const tab = await kit.page('tablet', { viewport: { width: 640, height: 400 } }); tab.setDefaultTimeout(60000);
    await tab.goto(`${k.BASE}?debug=1&clean=1&seed=11&intro=1&q=low&peer=127.0.0.1:${peer.port}`);
    const S = f => tab.evaluate(f), screen = () => S(() => ui.current?.constructor.name && (ui.current.el.className || '')), shot = async n => { if (out) { fs.mkdirSync(out, { recursive: true }); await tab.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 }); } };
    await until('title screen', () => S(() => !!ui.current && /title/.test(ui.current.el.className)), 90000); await shot('01-title');
    await tab.mouse.click(320, 300); await until('pairing screen', () => S(() => /pair/.test(ui.current.el.className)), 20000); await shot('02-pair');
    const phone = await kit.page('phone', k.PHONE); await phone.goto(await S(() => link.url)); await k.connect(phone);
    await until('tablet sees the phone', () => S(() => link.state === 'connected')); check('paired', true, await S(() => link.code));
    const f = await k.Fingers.on(phone); let L = await k.pad(phone);
    const layout = () => phone.evaluate(() => document.getElementById('pad').dataset.screen);
    const press = async () => { L = await k.pad(phone); await f.tap(1, L.big.x, L.big.y, 60); await sleep(150); };
    const seen = []; const note = async () => { const c = await S(() => (ui.current ? ui.current.el.className : 'race')); if (seen[seen.length - 1] !== c) { seen.push(c); await shot(String(seen.length + 2).padStart(2, '0') + '-' + c.replace(/\W+/g, '_').slice(0, 30)); } return c; };
    // press the big button through every menu; "skip" the first ride by going back once
    const menus = async stop => { const t = Date.now(); while (Date.now() - t < 120000) { const c = await note(); if (await S(stop)) return; if (/offer/.test(c)) { L = await k.pad(phone); await f.tap(1, L.item.x, L.item.y, 60); } else if (!/load/.test(c)) await press(); await sleep(700); } throw new Error('stuck in menus at ' + seen.join(' > ')); };
    await sleep(2500); await menus(() => game.racing && ui.phase === 'race');
    check('menus reached the race with the phone only', true, seen.join(' > '));
    await until('phone shows race controls', async () => (await layout()) === 'race');
    check('tablet shows no driving controls', await S(() => !document.querySelector('#ui .hud button, #ui .hud .joystick, #ui .hud [class*=stick]')));
    // ---- drive
    const want = () => tab.evaluate(() => {
      const s = game.session, r = s?.race, m = r?.player; if (!m) return null; if (s.phase === 'intro') return { phase: 'intro' };
      const rt = m.route, a = Math.min(m.p.s + 9 + m.speed * 0.55, rt.length - 1), q = r.track.pointOn(rt, a, 0, 0), v = Math.atan2(m.vx, m.vz), w = (x) => Math.atan2(Math.sin(x), Math.cos(x)), e = w(Math.atan2(q.x - m.x, q.z - m.z) - v), k = rt.at(rt.k, a);
      return { phase: s.phase, ui: ui.phase, steer: Math.max(-1, Math.min(1, -e * 3.2)), bend: Math.abs(k) * 1000, s: m.p.s, t: r.time, item: !!m.item && m.itemRoulette <= 0, drift: m.driftDir, lvl: m.driftLevel, fin: m.finished, place: m.place, over: !!ui.current };
    });
    const drive = async (until_, ms) => {
      L = await k.pad(phone); const R = L.stick.d * 0.42; let down = false, holding = false, itemAt = 0; const t = Date.now(); let w = null;
      while (Date.now() - t < ms) {
        w = await want(); if (!w) break; if (w.phase === 'intro') { await sleep(300); continue; } if (until_(w)) break;
        if (!down) { await f.down(1, L.stick.x, L.stick.y); down = true; } await f.move(1, L.stick.x + w.steer * R, L.stick.y);
        const go = w.t < 0 ? w.t > -0.35 : w.bend > 9 && Math.abs(w.steer) > 0.25; if (!holding && go) { await f.down(2, L.big.x, L.big.y); holding = true; } else if (holding && (w.t > 0 && (w.lvl >= 2 || w.bend < 5))) { await f.up(2); holding = false; }
        if (w.item && Date.now() - itemAt > 1500) { itemAt = Date.now(); await f.tap(3, L.item.x, L.item.y, 40); } await sleep(40);
      }
      if (holding) await f.up(2); if (down) await f.up(1); return w;
    };
    let w = await drive(q => q.s > 700, 200000); check('phone steering drives the sled', w.s > 700, `${w.s.toFixed(0)} m after ${w.t.toFixed(0)} s, place ${w.place}`); await shot('20-race');
    // ---- pause from the phone
    L = await k.pad(phone); await f.tap(4, L.pause.x, L.pause.y, 60); await until('pause menu', () => S(() => /pause/.test(ui.current?.el.className ?? ''))); const t0 = await S(() => game.session.race.time); await sleep(900); check('race stands still while paused', await S(() => game.session.race.time) === t0); await shot('21-pause');
    await press(); await until('race runs again', () => S(() => !ui.current && !game.session.paused), 15000); check('resumed from the phone', true);
    // ---- lose the phone
    await phone.close(); await until('reconnect picture', () => S(() => /reconnect/.test(ui.current?.el.className ?? '')), 8000); check('losing the phone pauses the race and shows how to reconnect', await S(() => game.session.paused)); await shot('22-lost');
    const again = await phone.context().newPage(); await again.goto(await S(() => link.url)); await until('second visit connects', async () => { if ((await k.view(again)) === 'play') return true; await again.locator('#go').click({ force: true, timeout: 800 }).catch(() => {}); return false; }, 15000);
    const f2 = await k.Fingers.on(again); await until('race goes on', async () => { if (await S(() => !ui.current && !game.session.paused)) return true; const Q = await k.pad(again); if (await S(() => !!ui.current)) await f2.tap(1, Q.big.x, Q.big.y, 60); await sleep(500); return false; }, 25000); check('race continues after reconnecting', true);
    Object.assign(f, { cdp: f2.cdp, points: f2.points }); Object.defineProperty(phone, 'evaluate', { value: again.evaluate.bind(again) });
    // ---- to the finish (this machine has no graphics card: draw every 6th frame only, so that the game runs at full speed)
    await S(() => { const r = game.pipe.render; let n = 0; window.fullRender = () => { game.pipe.render = r; }; game.pipe.render = function (...a) { if (n++ % 6 === 0) r.apply(this, a); }; });
    w = await drive(q => q.fin || q.phase !== 'race', 700000); const time = await S(() => game.session.race.player.finishTime); check('finished the race with the phone', time > 0, `${time.toFixed(1)} s, place ${w.place}`);
    await S(() => fullRender()); await until('podium', () => S(() => ui.phase === 'podium'), 60000); await sleep(1500); await shot('23-podium'); check('podium', true);
    await until('results', async () => { const c = await S(() => ui.current?.el.className ?? ''); if (/result/.test(c)) return true; await press(); return false; }, 40000); await sleep(1500); await shot('24-results'); check('results', true);
    const before = await S(() => game.session?.race.opt.seed ?? -1); void before; await menus(() => game.racing && ui.phase === 'race' && game.session.race.time < 5); check('"Race again" starts another race', true); await shot('25-again');
    check('nothing missing on the server', missing.filter(m => !/icons\//.test(m)).length === 0, missing.slice(0, 5).join(', ')); if (missing.length) console.log('missing:', [...new Set(missing)].join(' '));
    server.close();
  });
});
