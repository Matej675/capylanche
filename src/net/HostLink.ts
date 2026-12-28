// Tablet side of the phone link. Create one, keep it for the whole session.
//
//   const link = new HostLink();
//   link.onState = s => ...;            // 'starting' | 'waiting' | 'connected' | 'lost' | 'offline'
//   link.onPress = b => ...;            // exactly once per physical press; link.input is already up to date
//   link.start();
//   every frame: link.tick(performance.now()); then read link.input
//
// Pairing
//   code        4 characters, remembered between visits, so a phone paired before finds the tablet again by itself
//   url         address for the phone: controller.html#CODE next to the current page (works in any subpath)
//   qrSvg()     that address as an SVG string (dark on light, quiet zone included, scales to its box)
//   newCode()   forget the old code and take a new one (disconnects the phone)
//   state       starting: first contact with the pairing service      waiting: show the QR code
//               connected: phone linked and sending                    lost: had a phone, it went quiet; keep showing the QR code
//               offline: pairing service unreachable, retrying by itself (never reported while a phone is connected)
//   error       '' or one friendly sentence for the pairing screen
//   phone       { vibrate, ua } of the connected phone, or null. Without vibration the phone knocks softly instead.
//   rtt         smoothed round trip in ms;  inputHz  packets per second from the phone
//
// Input
//   input       { x, y, driftHeld, brakeHeld }: newest values. x, y are -1..1 after dead zone and curve; y is only meant
//               for menus. Everything is 0/false while the phone is not connected.
//   releaseAll()  zero the input now. A button that is still held stays "up" until it is let go and pressed again,
//               so the Confirm press that starts a race does not also start a drift.
//
// To the phone
//   setState({ screen, item, itemReady, accent, layout })   any subset; cheap to call every frame, only changes are sent,
//               and the whole state is sent again after a reconnect
//   haptic(20) / haptic([30, 20, 60])    vibration in ms (respects layout.vibration)
//   pulse('drift1' | 'drift2' | 'drift3' | 'boost' | 'hit' | 'land' | 'ready')   short light on the phone
//   send(msg)   anything else from HostToPhone
//
// Behaviour: a silent phone is reported as 'lost' after ~600 ms. It comes back on its own after a screen lock, app switch,
// Wi-Fi blip or page reload on either side. The newest phone wins; the older one is told so. stop() closes everything.
import qrcode from 'qrcode-generator';
import {
  BUTTONS, DEFAULT_STATE, decodeInput, isCode, peerIdForCode, pressesSince, randomCode, seqNewer,
  type Button, type HostToPhone, type InputPacket, type PhoneState, type PhoneToHost, type PulseKind,
} from '../shared/protocol';
import { CandidateQueue, openChannels, randomToken, rtcConfig, Signal, type SignalMessage } from './signal';

export type LinkState = 'starting' | 'waiting' | 'connected' | 'lost' | 'offline';

const STORE_KEY = 'capylanche-room';
const LOST_AFTER_MS = 600;
/** One tick may count for at most this much silence, so a stall of our own page is not blamed on the phone. */
const MAX_TICK_MS = 250;
const PING_MS = 250;
const PROBE_MS = 15000;
const HANDSHAKE_MS = 15000;
const RETRY_MS = [500, 1000, 2000, 4000];

/** One phone page talking to us. Several can exist for a moment while a phone reconnects. */
interface Phone {
  cid: string;
  peer: string;
  pc: RTCPeerConnection;
  ctl: RTCDataChannel;
  inp: RTCDataChannel;
  candidates: CandidateQueue;
  born: number;
  id: string;                 // set by hello
  /** Ignore input until this time (after a bye, packets can still be in flight). */
  mutedUntil: number;
}

export class HostLink {
  code = '';
  state: LinkState = 'starting';
  error = '';
  rtt = 0;
  inputHz = 0;
  phone: { vibrate: boolean; ua: string } | null = null;
  readonly input = { x: 0, y: 0, driftHeld: false, brakeHeld: false };

  onState: (s: LinkState) => void = () => {};
  onPress: (b: Button) => void = () => {};

  private token = '';
  private signal: Signal | null = null;
  private fails = 0;
  private retryTimer = 0;
  private started = false;
  private timers: number[] = [];

  private phones: Phone[] = [];
  private active: Phone | null = null;
  private seq = 0;
  private haveSeq = false;
  private counters: number[] = BUTTONS.map(() => 0);
  private latched = { drift: false, brake: false };

  private lastTick = 0;
  private silence = 0;
  private pingId = 0;
  private pings = new Map<number, number>();
  private packets = 0;
  private packetsSince = 0;
  private last: PhoneState = { ...DEFAULT_STATE };
  private lastSent = '';

  start(): void {
    if (this.started) return;
    this.started = true;
    this.loadRoom();
    this.connectSignal();
    // The game calls tick() every frame; this one covers pages that are not rendering.
    this.timers.push(window.setInterval(() => this.tick(performance.now()), 100));
    this.timers.push(window.setInterval(() => this.ping(), PING_MS));
    this.timers.push(window.setInterval(() => this.checkSignal(), PROBE_MS));
    addEventListener('online', this.onOnline);
    addEventListener('pagehide', this.onPageHide);
    addEventListener('pageshow', this.onPageShow);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    this.started = false;
    removeEventListener('online', this.onOnline);
    removeEventListener('pagehide', this.onPageHide);
    removeEventListener('pageshow', this.onPageShow);
    document.removeEventListener('visibilitychange', this.onVisible);
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    clearTimeout(this.retryTimer);
    this.send({ t: 'bye' });
    this.signal?.close();
    this.signal = null;
    for (const p of [...this.phones]) this.drop(p);
  }

  get url(): string {
    const u = new URL('controller.html', document.baseURI);
    const peer = new URLSearchParams(location.search).get('peer');
    if (peer) u.searchParams.set('peer', peer);
    u.hash = this.code;
    return u.href;
  }

  qrSvg(): string {
    const qr = qrcode(0, 'M');
    qr.addData(this.url);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 4;
    let path = '';
    // One path with horizontal runs: small, and no hairlines between modules.
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        let w = 1;
        while (c + w < n && qr.isDark(r, c + w)) w++;
        path += `M${c + quiet} ${r + quiet}h${w}v1h-${w}z`;
        c += w;
      }
    }
    const size = n + quiet * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="100%" height="100%" shape-rendering="crispEdges" role="img" aria-label="QR code for the phone controller"><path fill="#fdfefe" d="M0 0h${size}v${size}H0z"/><path fill="#14213a" d="${path}"/></svg>`;
  }

  newCode(): void {
    this.pickCode();
    for (const p of [...this.phones]) this.drop(p);
    this.active = null;
    this.phone = null;
    this.releaseAll();
    this.set('starting');
    this.connectSignal();
  }

  /** Detects silence. Call it every frame with performance.now(). */
  tick(now: number): void {
    if (now <= this.lastTick) return;        // frame timestamps can be a little behind our own timer
    const dt = now - this.lastTick;
    this.lastTick = now;
    if (this.state === 'connected') {
      this.silence += Math.min(dt, MAX_TICK_MS);
      if (this.silence > LOST_AFTER_MS) this.lose();
    }
    if (now - this.packetsSince >= 1000) {
      this.inputHz = this.packets * 1000 / (now - this.packetsSince);
      this.packets = 0;
      this.packetsSince = now;
    }
  }

  releaseAll(): void {
    this.latched.drift ||= this.input.driftHeld;
    this.latched.brake ||= this.input.brakeHeld;
    this.zero();
  }

  send(msg: HostToPhone): void { if (this.active) this.sendTo(this.active, msg); }

  setState(s: Partial<PhoneState>): void {
    Object.assign(this.last, s);
    this.sendState(false);
  }

  haptic(pattern: number | number[]): void {
    if (this.last.layout.vibration) this.send({ t: 'haptic', p: typeof pattern === 'number' ? [pattern] : pattern });
  }

  pulse(kind: PulseKind): void { this.send({ t: 'pulse', k: kind }); }

  // ---------------------------------------------------------------- pairing service

  private loadRoom(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as { code?: string; token?: string } | null;
      if (saved && isCode(saved.code ?? '') && saved.token) { this.code = saved.code as string; this.token = saved.token; return; }
    } catch { /* private mode or damaged value */ }
    this.pickCode();
  }

  private pickCode(): void {
    this.code = randomCode();
    this.token = randomToken();
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ code: this.code, token: this.token })); } catch { /* private mode */ }
  }

  private connectSignal(): void {
    clearTimeout(this.retryTimer);
    this.signal?.close();
    // The saved token lets a reloaded page take its own code back at once, even if the server has not noticed it left.
    const s = this.signal = new Signal(peerIdForCode(this.code), this.token);
    s.onOpen = () => {
      this.fails = 0;
      this.error = '';
      if (this.state === 'starting' || this.state === 'offline') this.set(this.phone ? 'lost' : 'waiting');
    };
    s.onMessage = m => void this.onSignal(m);
    s.onEnd = why => {
      this.signal = null;
      if (why === 'taken') { this.pickCode(); this.connectSignal(); return; }        // another game already uses this code
      this.fails++;
      this.error = navigator.onLine ? 'Can’t reach the pairing service. Trying again…' : 'The tablet is offline. Check the Wi-Fi.';
      // One failure is often just a socket that timed out: only make it visible when it repeats.
      if (this.state === 'starting' || (this.state === 'waiting' && this.fails > 1)) this.set('offline');
      this.retryTimer = window.setTimeout(() => this.connectSignal(), RETRY_MS[Math.min(this.fails - 1, RETRY_MS.length - 1)]);
    };
  }

  /** With a phone connected the pairing service is not needed; otherwise make sure our socket really is alive. */
  private checkSignal(): void { if (this.state !== 'connected') this.signal?.probe(); }

  private readonly onOnline = (): void => { if (this.started) { this.fails = 0; this.connectSignal(); } };
  private readonly onVisible = (): void => { if (!document.hidden) this.checkSignal(); };
  private readonly onPageHide = (): void => this.send({ t: 'bye' });
  private readonly onPageShow = (e: PageTransitionEvent): void => { if (e.persisted) this.onOnline(); };

  private async onSignal(m: SignalMessage): Promise<void> {
    const { src, payload } = m;
    if (!src || !payload?.cid) return;
    const phone = this.phones.find(p => p.cid === payload.cid);
    if (m.type === 'CANDIDATE' && payload.candidate) { phone?.candidates.add(payload.candidate); return; }
    if (m.type !== 'OFFER' || !payload.sdp || phone) return;

    // Clear out handshakes that never finished, then keep a sane limit.
    const now = performance.now();
    for (const p of [...this.phones]) if (!p.id && now - p.born > HANDSHAKE_MS) this.drop(p);
    while (this.phones.length >= 6) { const old = this.phones.find(p => p !== this.active); if (!old) break; this.drop(old); }

    let p: Phone;
    try { p = this.makePhone(payload.cid, src); } catch { this.error = 'This browser can’t connect to phones (no WebRTC).'; this.set('offline'); return; }
    try {
      await p.pc.setRemoteDescription(payload.sdp);
      p.candidates.flush();
      await p.pc.setLocalDescription();
      if (p.pc.localDescription) this.signal?.send('ANSWER', src, { cid: p.cid, sdp: p.pc.localDescription.toJSON() });
    } catch { this.drop(p); }
  }

  private makePhone(cid: string, peer: string): Phone {
    const pc = new RTCPeerConnection(rtcConfig());
    const p: Phone = { cid, peer, pc, ...openChannels(pc), candidates: new CandidateQueue(pc), born: performance.now(), id: '', mutedUntil: 0 };
    this.phones.push(p);
    pc.onicecandidate = e => { if (e.candidate?.candidate) this.signal?.send('CANDIDATE', peer, { cid, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.drop(p); };
    p.ctl.onmessage = e => this.onControl(p, e.data);
    p.inp.onmessage = e => this.onPacket(p, e.data);
    p.ctl.onclose = () => this.drop(p);
    p.ctl.onerror = p.inp.onerror = e => e.preventDefault?.();
    return p;
  }

  private drop(p: Phone): void {
    const i = this.phones.indexOf(p);
    if (i < 0) return;
    this.phones.splice(i, 1);
    p.pc.onicecandidate = p.pc.onconnectionstatechange = null;
    p.ctl.onmessage = p.inp.onmessage = p.ctl.onclose = null;
    p.pc.close();
    if (p === this.active) { this.active = null; this.lose(); }
  }

  // ---------------------------------------------------------------- messages from the phone

  private onControl(p: Phone, data: unknown): void {
    let m: PhoneToHost;
    try { m = JSON.parse(String(data)) as PhoneToHost; } catch { return; }
    if (m.t === 'hello') { this.welcome(p, m); return; }
    if (p !== this.active) return;
    if (m.t === 'bye') { p.mutedUntil = performance.now() + 500; this.lose(); return; }
    if (!this.alive(p)) return;
    if (m.t === 'pong') {
      const sent = this.pings.get(m.id);
      if (sent === undefined) return;
      this.pings.delete(m.id);
      const r = performance.now() - sent;
      this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r;
    } else if (m.t === 'btn') {
      const i = BUTTONS.indexOf(m.b);
      if (i < 0) return;
      // The unreliable packet that carried this press was lost: at least mark the button as held.
      if (seqNewer(m.s, this.seq)) this.press(i, m.n, true);
      else this.press(i, m.n, false);
    }
  }

  private welcome(p: Phone, m: Extract<PhoneToHost, { t: 'hello' }>): void {
    const old = this.active;
    p.id = String(m.id);
    p.mutedUntil = 0;
    this.active = p;
    if (old && old !== p) {
      if (old.id !== p.id) this.sendTo(old, { t: 'replaced' });
      // Give the message a moment to leave before the connection goes away.
      setTimeout(() => this.drop(old), 300);
    }
    this.phone = { vibrate: !!m.vibrate, ua: String(m.ua ?? '') };
    this.counters = BUTTONS.map((_, i) => Number(m.n?.[i]) || 0);
    this.haveSeq = false;
    this.latched.drift = this.latched.brake = false;
    this.zero();
    this.pings.clear();
    this.rtt = 0;
    this.sendState(true);
    this.alive(p);
  }

  private onPacket(p: Phone, data: unknown): void {
    if (p !== this.active || !this.alive(p)) return;
    const k: InputPacket | null = decodeInput(data);
    if (!k) return;
    this.packets++;
    if (!this.haveSeq || seqNewer(k.seq, this.seq)) {
      this.haveSeq = true;
      this.seq = k.seq;
      // A new press ends the latch even if the release in between was lost.
      if (!k.driftHeld || pressesSince(k.presses[0], this.counters[0])) this.latched.drift = false;
      if (!k.brakeHeld || pressesSince(k.presses[3], this.counters[3])) this.latched.brake = false;
      this.input.x = k.x;
      this.input.y = k.y;
      this.input.driftHeld = k.driftHeld && !this.latched.drift;
      this.input.brakeHeld = k.brakeHeld && !this.latched.brake;
    }
    for (let i = 0; i < BUTTONS.length; i++) this.press(i, k.presses[i], false);
  }

  /** Counters make presses exact: fires for every step not seen yet, on whichever channel it shows up first. */
  private press(i: number, counter: number, markHeld: boolean): void {
    let n = pressesSince(counter, this.counters[i]);
    if (!n) return;
    this.counters[i] = counter & 0xff;
    const b = BUTTONS[i];
    if (markHeld && b === 'drift') { this.latched.drift = false; this.input.driftHeld = true; }
    if (markHeld && b === 'brake') { this.latched.brake = false; this.input.brakeHeld = true; }
    while (n-- > 0) this.onPress(b);
  }

  /** Notes a sign of life. False if the phone just said goodbye and this is a leftover packet. */
  private alive(p: Phone): boolean {
    if (performance.now() < p.mutedUntil) return false;
    this.silence = 0;
    if (this.state !== 'connected') { this.lastTick = performance.now(); this.error = ''; this.set('connected'); }
    return true;
  }

  // ---------------------------------------------------------------- to the phone

  private sendTo(p: Phone, m: HostToPhone): void {
    if (p.ctl.readyState !== 'open') return;
    try { p.ctl.send(JSON.stringify(m)); } catch { /* closing */ }
  }

  private sendState(force: boolean): void {
    const msg: HostToPhone = { t: 'state', ...this.last };
    const text = JSON.stringify(msg);
    if (!this.active || (!force && text === this.lastSent)) return;
    this.lastSent = text;
    this.sendTo(this.active, msg);
  }

  private ping(): void {
    if (!this.active) return;
    const id = ++this.pingId;
    this.pings.set(id, performance.now());
    if (this.pings.size > 20) this.pings.delete(this.pings.keys().next().value as number);
    this.send({ t: 'ping', id });
  }

  private zero(): void { this.input.x = this.input.y = 0; this.input.driftHeld = this.input.brakeHeld = false; }

  private lose(): void {
    if (this.state !== 'connected') return;
    this.releaseAll();
    this.rtt = 0;
    this.set('lost');
    // The phone will come back through the pairing service, so make sure we are still registered there.
    if (this.signal) this.checkSignal(); else this.connectSignal();
  }

  private set(s: LinkState): void {
    if (s === this.state) return;
    this.state = s;
    this.onState(s);
  }
}
