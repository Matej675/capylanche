// Phone <-> tablet link: pairing, exact presses, lost link, every way of coming back.
// node tests/pairing.cjs     (env BASE = address of the dev or preview server)
const k = require('./controller-kit.cjs');
const { check, until, sleep, hostState, input, presses, setState, pad, view } = k;

k.run('pairing', 170000, async (kit, peer) => {
  const host = await k.openHost(kit, peer);
  const code = await host.evaluate(() => window.host.code);
  const info = await host.evaluate(() => ({ url: window.host.url, svg: window.host.qrSvg() }));
  check('room code has 4 clear characters', /^[A-HJKMNP-Z2-9]{4}$/.test(code), code);
  check('link points to controller.html with the code', info.url.startsWith(`${k.BASE}controller.html?peer=`) && info.url.endsWith(`#${code}`), info.url);
  check('QR code is an SVG with quiet zone', info.svg.startsWith('<svg') && info.svg.includes('#14213a'));
  const mark = () => host.evaluate(() => { window.states.length = 0; return performance.now(); });
  const lostAfter = async (from, limit = 4000) => {
    await until('phone reported lost', () => host.evaluate(() => window.states.some(s => s.s === 'lost')), limit);
    return host.evaluate(c => window.states.find(s => s.s === 'lost').at - c, from);
  };

  // ---- first connection
  let phone = await k.openPhone(kit, host);
  await phone.locator('#go').waitFor();
  await sleep(600);
  check('tablet is not taken over before the player taps', await hostState(host) === 'waiting');
  let t = Date.now();
  await k.connect(phone);
  check('connected', await hostState(host) === 'connected', `${Date.now() - t} ms from tap to controls`);
  await setState(host, { screen: 'race', item: 'rpg', itemReady: true });
  await until('race layout', () => phone.evaluate(() => document.getElementById('pad').dataset.screen === 'race'));
  await sleep(1300);
  const live = await host.evaluate(() => ({ hz: window.host.inputHz, rtt: window.host.rtt }));
  check('input arrives about 60 times a second', live.hz > 40 && live.hz < 80, `${live.hz.toFixed(0)}/s`);
  check('round trip is measured', live.rtt > 0 && live.rtt < 100, `${live.rtt.toFixed(1)} ms`);

  // ---- presses are exact, even when packets are lost
  let f = await k.Fingers.on(phone);
  let L = await pad(phone);
  const clear = () => host.evaluate(() => { window.presses.length = 0; });
  const count = async b => (await presses(host)).filter(x => x === b).length;
  await clear();
  for (let i = 0; i < 40; i++) await f.tap(1, L.big.x, L.big.y, 5);
  await sleep(300);
  check('40 rapid drift presses arrive exactly once each', await count('drift') === 40, await count('drift'));
  await clear();
  Object.assign(peer.net, { loss: 0.3, delay: 5, jitter: 40, seen: 0, lost: 0 });
  for (let i = 0; i < 40; i++) { await f.tap(1, L.big.x, L.big.y, 15); await sleep(15); }
  await until('all presses in', async () => await count('drift') >= 40, 6000).catch(() => {});
  await sleep(400);
  check('40 presses with 30% packet loss and jitter arrive exactly once each', await count('drift') === 40 && peer.net.lost > 50, `${await count('drift')}, ${peer.net.lost} of ${peer.net.seen} packets lost`);
  const flaps = await mark();
  await sleep(4000);
  check('jitter and loss alone never count as a lost phone', flaps >= 0 && await host.evaluate(() => window.states.length) === 0);
  Object.assign(peer.net, { loss: 0, delay: 0, jitter: 0 });
  await until('link healthy again', async () => await hostState(host) === 'connected');

  // ---- Wi-Fi blip: everything is dropped, then comes back
  await f.down(1, L.stick.x + 100, L.stick.y);
  await until('steering right', async () => (await input(host)).x > 0.9);
  let from = await mark();
  peer.wifi(false);
  let ms = await lostAfter(from);
  check('silent phone is reported within 1 s', ms < 1000, `${ms.toFixed(0)} ms`);
  const dead = await input(host);
  check('input is neutral while lost', dead.x === 0 && !dead.driftHeld && !dead.brakeHeld);
  await sleep(1500);
  peer.wifi(true);
  t = Date.now();
  await until('back after blip', async () => await hostState(host) === 'connected', 15000);
  check('comes back by itself after a 2 s blip', true, `${Date.now() - t} ms`);
  await until('steering again', async () => (await input(host)).x > 0.9, 4000);
  check('a thumb that stayed down steers again', true);
  await f.up(1);

  // ---- long outage: the old connection is dead, a new one must be made
  peer.wifi(false);
  await until('lost', async () => await hostState(host) === 'lost', 4000);
  await until('phone says so', async () => await view(phone) === 'reconnecting', 12000);
  check('phone shows Reconnecting', true);
  await sleep(6000);
  peer.wifi(true);
  kit.noise.length = 0;            // the browser itself logs sockets that fail while offline
  t = Date.now();
  await until('back after a long outage', async () => await hostState(host) === 'connected', 20000);
  check('comes back by itself after a 10 s outage', true, `${Date.now() - t} ms`);
  await until('phone shows the controls', async () => await view(phone) === 'play', 6000);
  check('phone gets the current screen again', await phone.evaluate(() => document.getElementById('pad').dataset.screen) === 'race');

  // ---- phone page reload: no new tap needed
  from = await mark();
  t = Date.now();
  await phone.reload();
  ms = await lostAfter(from);
  check('phone reload is noticed within 1 s', ms < 1000, `${ms.toFixed(0)} ms`);
  await until('connected after phone reload', async () => await hostState(host) === 'connected', 15000);
  check('phone reload reconnects without a tap', true, `${Date.now() - t} ms`);

  // ---- phone page closed, then opened again
  from = await mark();
  await phone.close();
  ms = await lostAfter(from);
  check('closed phone is noticed within 1 s', ms < 1000, `${ms.toFixed(0)} ms`);
  phone = await k.openPhone(kit, host);
  await k.connect(phone);
  check('reopened phone connects again', await hostState(host) === 'connected');
  await clear();
  f = await k.Fingers.on(phone);
  L = await pad(phone);
  await f.tap(1, L.big.x, L.big.y);
  await until('press after reopening', async () => (await presses(host)).length > 0, 3000);
  await sleep(200);
  check('no old presses are replayed', (await presses(host)).length === 1, (await presses(host)).join());

  // ---- tablet page reload: same code, phone follows by itself
  t = Date.now();
  await host.reload();
  await until('tablet up again', () => host.evaluate(() => !!window.host), 15000);
  check('tablet keeps its room code after a reload', await host.evaluate(() => window.host.code) === code);
  await until('phone followed the tablet', async () => await hostState(host) === 'connected', 20000);
  check('phone reconnects by itself after a tablet reload', true, `${Date.now() - t} ms`);
  await until('phone shows the controls', async () => await view(phone) === 'play', 6000);

  // ---- app switch / screen lock: page hidden, then visible again
  const hide = v => phone.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  from = await mark();
  await hide(true);
  ms = await lostAfter(from);
  check('phone screen lock is noticed at once', ms < 700, `${ms.toFixed(0)} ms`);
  await sleep(1200);
  t = Date.now();
  await hide(false);
  await until('back when visible', async () => await hostState(host) === 'connected', 8000);
  check('unlocking the phone resumes', true, `${Date.now() - t} ms`);

  // ---- the newest phone wins
  const second = await k.openPhone(kit, host, { name: 'phone 2' });
  await k.connect(second);
  await until('first phone is told', async () => await view(phone) === 'replaced', 5000);
  check('second phone takes over and the first one is told', await hostState(host) === 'connected');
  await sleep(3500);
  check('the first phone does not fight back', await view(second) === 'play' && await view(phone) === 'replaced');
  await phone.locator('#take').click();
  await until('first phone is back', async () => await view(phone) === 'play', 10000);
  check('the first phone can take over again', await view(second) === 'replaced');
  await second.close();

  // ---- a stalled tablet (loading a track) must not be blamed on the phone
  await host.evaluate(() => { window.states.length = 0; const s = performance.now(); while (performance.now() - s < 1500) { /* busy */ } });
  await sleep(600);
  check('a 1.5 s stall of the tablet does not count as a lost phone', await host.evaluate(() => window.states.length) === 0 && await view(phone) === 'play');

  // ---- wrong code, typed by hand
  const third = await kit.page('phone 3', k.PHONE);
  await third.goto(`${k.BASE}controller.html?peer=127.0.0.1:${peer.port}`);
  const type = async s => { for (const c of s) await third.locator(`[data-k="${c}"]`).click(); };
  await type('ZZZ9');
  await until('clear error', async () => await view(third) === 'failed', 20000);
  check('a wrong code gives a clear message', (await third.locator('h1').textContent()).includes('ZZZ9'));
  await third.locator('#recode').click();
  await type(code);
  await until('connected by typed code', async () => await view(third) === 'play', 15000);
  check('the right code connects', await hostState(host) === 'connected');
});
