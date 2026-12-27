// Shared helpers for the phone/tablet link tests: own pairing server, two pages, real multi-touch through the DevTools protocol.
const { chromium } = require('playwright');
const dgram = require('node:dgram');
const nodeNet = require('node:net');
const path = require('node:path');

const BASE = (process.env.BASE || 'http://127.0.0.1:5173/').replace(/\/?$/, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const freePort = () => new Promise((ok, no) => { const s = nodeNet.createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/**
 * Pairing server plus a pretend Wi-Fi. Browsers cannot emulate packet loss for WebRTC, so the network addresses in the pairing
 * messages are rewritten to point at a small UDP relay in this process, which can lose, delay or swallow packets.
 * net = { loss: 0..1, delay: ms, jitter: ms, down: true = no Wi-Fi at all }
 */
async function startPeerServer() {
  const modules = path.join(__dirname, '..', 'node_modules');
  const { PeerServer } = require(path.join(modules, 'peer'));
  const { WebSocketServer, WebSocket } = require(path.join(modules, 'ws'));
  const inner = await freePort(), port = await freePort();
  const http = await new Promise(ok => { PeerServer({ port: inner, host: '127.0.0.1', path: '/' }, ok); });
  const net = { loss: 0, delay: 0, jitter: 0, down: false, seen: 0, lost: 0 };
  const relays = new Map();

  /** Two sockets per connection: each side talks to "its" one and hears the other device through it. */
  const relay = async cid => {
    if (relays.has(cid)) return relays.get(cid);
    const r = { phone: dgram.createSocket('udp4'), host: dgram.createSocket('udp4'), addr: {} };
    relays.set(cid, r);
    const wire = (from, to) => r[from].on('message', (m, who) => {
      r.addr[from] = who;                                 // the device that uses this socket
      const dst = r.addr[to];
      net.seen++;
      if (net.down || Math.random() < net.loss) { net.lost++; return; }
      if (!dst) return;
      const go = () => { try { r[to].send(m, dst.port, dst.address); } catch { /* closed */ } };
      const wait = net.delay + Math.random() * net.jitter;
      if (wait > 0) setTimeout(go, wait); else go();
    });
    wire('phone', 'host');
    wire('host', 'phone');
    for (const k of ['phone', 'host']) { r[k].on('error', () => {}); await new Promise(ok => r[k].bind(0, '0.0.0.0', ok)); }
    return r;
  };
  const rewrite = async text => {
    const m = JSON.parse(text);
    const p = m.payload;
    if (p?.sdp?.sdp) p.sdp.sdp = p.sdp.sdp.replace(/a=candidate:.*\r\n/g, '');
    if (p?.candidate?.candidate) {
      const c = p.candidate.candidate.split(' ');
      if (c[2].toLowerCase() !== 'udp' || !net4(c[4])) return null;
      const r = await relay(p.cid);
      const from = m.src.includes('-p-') ? 'phone' : 'host';
      r.addr[from] ??= { address: c[4], port: Number(c[5]) };
      // The other side must reach this device through the socket on its own side of the relay.
      c[5] = String(r[from === 'phone' ? 'host' : 'phone'].address().port);
      p.candidate.candidate = c.join(' ');
    }
    return JSON.stringify(m);
  };
  const net4 = a => /^\d+\.\d+\.\d+\.\d+$/.test(a);
  const clients = new Set();
  const front = new WebSocketServer({ port, host: '127.0.0.1', verifyClient: () => !net.down });
  front.on('connection', (ws, req) => {
    clients.add(ws);
    const up = new WebSocket(`ws://127.0.0.1:${inner}${req.url}`);
    const early = [];
    ws.on('message', d => { if (net.down) return; const t = d.toString(); if (up.readyState === 1) up.send(t); else early.push(t); });
    up.on('open', () => { for (const t of early) up.send(t); });
    let chain = Promise.resolve();
    up.on('message', d => { chain = chain.then(async () => { const t = await rewrite(d.toString()); if (t && !net.down && ws.readyState === 1) ws.send(t); }).catch(() => {}); });
    ws.on('close', () => { clients.delete(ws); up.close(); });
    up.on('close', () => ws.close());
    up.on('error', () => {});
    ws.on('error', () => {});
  });
  return {
    port, net,
    /** Wi-Fi off (sockets die silently, as on a real device) or on. */
    wifi(on) { net.down = !on; },
    stop: () => new Promise(ok => {
      for (const c of clients) c.terminate();
      for (const r of relays.values()) { r.phone.close(); r.host.close(); }
      front.close();
      http.closeAllConnections?.();
      http.close(() => ok());
      setTimeout(ok, 500);
    }),
  };
}

const results = [];
function check(name, ok, info = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${info !== '' ? `  (${info})` : ''}`);
}
async function until(name, fn, ms = 10000) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch { /* page still loading */ } await sleep(30); }
  throw new Error(`timed out waiting for: ${name}`);
}

/** Browser + noise collector. Item pictures that are not delivered yet are the one thing that may be logged. */
async function launch() {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const noise = [];
  const page = async (who, opts) => {
    const ctx = await browser.newContext(opts);
    ctx.setDefaultTimeout(15000);
    const p = await ctx.newPage();
    p.on('pageerror', e => noise.push(`${who}: ${e.message}`));
    p.on('console', m => { if (m.type() === 'error' && !/icons\/items\//.test(m.location().url || '')) noise.push(`${who}: ${m.text()} ${m.location().url || ''}`); });
    return p;
  };
  return { browser, noise, page };
}

const PHONE = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/** Fingers with their own identifiers, sent as real touch events. */
class Fingers {
  constructor(cdp) { this.cdp = cdp; this.points = new Map(); }
  static async on(page) { return new Fingers(await page.context().newCDPSession(page)); }
  async send(type) { await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.points].map(([id, p]) => ({ id, x: p.x, y: p.y })) }); }
  async down(id, x, y) { this.points.set(id, { x, y }); await this.send('touchStart'); }
  async move(id, x, y) { this.points.set(id, { x, y }); await this.send('touchMove'); }
  /** touchEnd lists the fingers that are lifted. */
  async up(id) { const p = this.points.get(id); this.points.delete(id); await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: p ? [{ id, ...p }] : [] }); }
  async tap(id, x, y, ms = 20) { await this.down(id, x, y); await sleep(ms); await this.up(id); }
}

async function openHost(kit, peer) {
  const page = await kit.page('tablet', { viewport: { width: 1000, height: 640 } });
  await page.goto(`${BASE}dev/host-test.html?peer=127.0.0.1:${peer.port}`);
  // The dev server may rebuild its dependency cache on the very first visit.
  await until('tablet ready for a phone', async () => { const s = await page.evaluate(() => window.host?.state); if (!s) { await sleep(500); await page.reload(); } return s === 'waiting'; }, 40000);
  return page;
}
async function openPhone(kit, host, opts = {}) {
  const page = await kit.page(opts.name || 'phone', { ...PHONE, ...opts });
  await page.goto(await host.evaluate(() => window.host.url));
  return page;
}
const view = p => p.evaluate(() => document.body.dataset.view);
async function connect(phone) {
  await phone.locator('#go').click({ force: true });
  await until('phone shows the controls', async () => await view(phone) === 'play');
}
const hostState = p => p.evaluate(() => window.host.state);
const input = p => p.evaluate(() => ({ ...window.host.input }));
const presses = p => p.evaluate(() => window.presses.map(q => q.b));
const setState = (p, s) => p.evaluate(v => window.host.setState(v), s);
const pad = p => p.evaluate(() => window.__pad.layout);

/** Runs the test with a hard time limit and a correct exit code, whatever happens. */
function run(title, ms, fn) {
  setTimeout(() => { console.log(` FAIL  ${title} did not finish in ${ms / 1000} s`); process.exit(1); }, ms).unref();
  (async () => {
    const kit = await launch();
    const peer = await startPeerServer();
    try { await fn(kit, peer); } catch (e) { check('test ran to the end', false, e.message); }
    check('no console errors or uncaught exceptions', kit.noise.length === 0, kit.noise.slice(0, 6).join(' | '));
    await Promise.race([kit.browser.close(), sleep(4000)]);
    await peer.stop();
    const bad = results.filter(r => !r.ok).length;
    console.log(`\n${title}: ${results.length - bad}/${results.length} passed`);
    process.exit(bad ? 1 : 0);
  })().catch(e => { console.log(' FAIL ', e); process.exit(1); });
}

module.exports = { BASE, PHONE, sleep, startPeerServer, check, until, Fingers, openHost, openPhone, connect, view, hostState, input, presses, setState, pad, run, launch };
