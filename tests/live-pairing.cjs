// Pairs a phone with the tablet through the REAL public servers (the other tests use a local one).
// node tests/live-pairing.cjs     env BASE = address of the game (default: the dev server), ONLY = part of a server name: block all others
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5173/', ONLY = process.env.ONLY || '';
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const limit = setTimeout(() => { console.log('FAIL  took longer than 60 s'); process.exit(1); }, 60000);
(async () => {
  const b = await chromium.launch({ proxy, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let bad = 0;
  const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}  ${more}`); };
  const used = new Set();
  const page = async (name, options) => {
    const p = await (await b.newContext(options)).newPage();
    p.on('pageerror', e => check(`no error on the ${name}`, false, e.message));
    if (ONLY) await p.routeWebSocket(/^wss:/, ws => { if (ws.url().includes(ONLY)) ws.connectToServer(); else ws.close(); });
    p.on('websocket', w => w.on('framereceived', f => { if (/"EVENT"|"OFFER"|"ANSWER"/.test(String(f.payload))) used.add(`${name}<${new URL(w.url()).host}`); }));
    return p;
  };
  const text = p => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const tablet = await page('tablet', { viewport: { width: 640, height: 400 } });
  await tablet.goto(`${BASE}?q=low`);
  await tablet.waitForFunction(() => /Tap to start/i.test(document.body.innerText), null, { timeout: 30000 });
  await tablet.waitForTimeout(1200);
  await tablet.mouse.click(320, 250);
  const find = /Room code\s+(\S)\s*(\S)\s*(\S)\s*(\S)/;
  await tablet.waitForFunction(r => new RegExp(r).test(document.body.innerText), find.source, { timeout: 15000 });
  const code = (await text(tablet)).match(find).slice(1).join('');
  const phone = await page('phone', { viewport: { width: 850, height: 390 }, hasTouch: true, isMobile: true });
  await phone.goto(`${BASE}controller.html#${code}`);
  await phone.waitForTimeout(500);
  const t0 = Date.now();
  await phone.touchscreen.tap(425, 195);
  const linked = await tablet.waitForFunction(() => !/Waiting for your phone|Room code/i.test(document.body.innerText), null, { timeout: 20000 }).then(() => true, () => false);
  check('phone and tablet are connected', linked, `room ${code}, ${((Date.now() - t0) / 1000).toFixed(1)} s after the tap`);
  if (!linked) console.log('phone says:', (await text(phone)).slice(0, 200));
  console.log('servers that passed messages on:', [...used].join('  '));
  await b.close();
  clearTimeout(limit);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ', e.message.slice(0, 300)); process.exit(1); });
