// Phone side of the link: finds the tablet by its code, streams input, and reconnects by itself.
//
// Connecting happens in "attempts" (own socket + own peer connection). A new one starts every few seconds until one gets
// through, and older ones are allowed to finish: the first that opens wins. That covers every way a link can break
// (screen lock, app switch, Wi-Fi change, tablet reload) with one mechanism.
import {
  BUTTONS, encodeInput, INPUT_HZ, peerIdForCode, type Button, type HostToPhone, type PhoneToHost,
} from '../shared/protocol';
import { CandidateQueue, openChannels, randomToken, rtcConfig, Signal } from './signal';

export type PhoneLinkState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'replaced';
/** no-internet: pairing service unreachable. no-game: nobody has this code. blocked: found it, but no direct route. */
export type PhoneLinkError = '' | 'no-internet' | 'no-game' | 'blocked' | 'unsupported';

const ATTEMPT_EVERY_MS = 3000;
const ATTEMPT_LIFE_MS = 12000;
/** First connection: how long to try before saying something is wrong (trying continues in the background). */
const FAIL_AFTER_MS = 9000;
const SILENT_MS = 1200;
/** The tablet may be busy loading; only give up on a connection that still looks healthy after this long. */
const SILENT_BUSY_MS = 5000;

interface Attempt {
  cid: string;
  signal: Signal;
  pc: RTCPeerConnection;
  ctl: RTCDataChannel;
  inp: RTCDataChannel;
  born: number;
  stage: 'signal' | 'offer' | 'answer';
}

export class PhoneLink {
  state: PhoneLinkState = 'idle';
  error: PhoneLinkError = '';
  code = '';
  onState: (s: PhoneLinkState) => void = () => {};
  onMessage: (m: HostToPhone) => void = () => {};
  /** Current values; change them and call flush(). */
  readonly input = { x: 0, y: 0, driftHeld: false, brakeHeld: false };

  /** Unique per page load, so the tablet can tell "same phone again" from "another phone". */
  private readonly id = randomToken();
  private readonly counters: number[] = BUTTONS.map(() => 0);
  private seq = 0;
  private lastSend = 0;
  private active: Attempt | null = null;
  private attempts: Attempt[] = [];
  private greeted = false;
  private everConnected = false;
  private since = 0;
  private lastAttempt = 0;
  private silence = 0;
  private lastCheck = 0;
  private hiddenAt = 0;
  private timers: number[] = [];

  constructor(private readonly vibrate: boolean) {}

  /** Starts looking for the tablet at once, but only takes over as controller after greet(). */
  connect(code: string): void {
    this.closeAll();
    this.code = code;
    this.error = '';
    this.everConnected = false;
    this.since = performance.now();
    this.set('connecting');
    if (!this.timers.length) {
      this.timers.push(window.setInterval(() => this.keepAlive(), 1000 / INPUT_HZ));
      this.timers.push(window.setInterval(() => this.check(), 100));
      document.addEventListener('visibilitychange', () => (document.hidden ? this.onHide() : this.onShow()));
      addEventListener('pagehide', () => this.onHide());
      addEventListener('pageshow', e => { if (e.persisted) this.onShow(); });
      addEventListener('online', () => { if (this.wanted() && this.state !== 'connected') this.attempt(); });
    }
    this.attempt();
  }

  /** The player tapped: say hello as soon as (or if already) linked. */
  greet(): void {
    this.greeted = true;
    this.since = performance.now();
    if (this.state === 'replaced') { this.connect(this.code); return; }
    if (this.active) this.hello(this.active);
  }

  /** Counts a press and sends it on both channels right now. */
  press(b: Button): void {
    const i = BUTTONS.indexOf(b);
    this.counters[i] = (this.counters[i] + 1) & 0xff;
    this.flush();
    this.send({ t: 'btn', b, n: this.counters[i], s: this.seq });
  }

  /** Sends the current input now. */
  flush(): void {
    const c = this.active?.inp;
    if (c?.readyState !== 'open' || !this.greeted) return;
    // On a stalled link old packets only delay new ones.
    if (c.bufferedAmount > 400) return;
    this.seq = (this.seq + 1) & 0xffff;
    this.lastSend = performance.now();
    try { c.send(encodeInput({ seq: this.seq, ...this.input, presses: this.counters })); } catch { /* closing */ }
  }

  /** True while the tablet has not been heard for a moment: a hint for the UI, not yet a lost link. */
  get shaky(): boolean { return this.state === 'connected' && this.silence > 700; }

  // ---------------------------------------------------------------- attempts

  private wanted(): boolean { return this.state !== 'idle' && this.state !== 'replaced'; }

  private attempt(): void {
    if (typeof RTCPeerConnection === 'undefined') { this.fail('unsupported'); return; }
    this.lastAttempt = performance.now();
    while (this.attempts.length > 3) this.close(this.attempts[0]);
    const host = peerIdForCode(this.code);
    const cid = randomToken();
    const pc = new RTCPeerConnection(rtcConfig());
    const candidates = new CandidateQueue(pc);
    const signal = new Signal(`capylanche1-p-${cid}`, randomToken());
    const a: Attempt = { cid, signal, pc, ...openChannels(pc), born: performance.now(), stage: 'signal' };
    this.attempts.push(a);

    pc.onicecandidate = e => { if (e.candidate?.candidate) signal.send('CANDIDATE', host, { cid, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.broken(a); };
    a.ctl.onopen = () => this.opened(a);
    a.ctl.onclose = () => this.broken(a);
    a.ctl.onmessage = e => this.receive(a, e.data);
    a.ctl.onerror = a.inp.onerror = e => e.preventDefault?.();

    signal.onOpen = () => {
      a.stage = 'offer';
      pc.setLocalDescription()
        .then(() => { if (pc.localDescription) signal.send('OFFER', host, { cid, sdp: pc.localDescription.toJSON() }); })
        .catch(() => this.close(a));
    };
    signal.onMessage = m => {
      if (m.type === 'EXPIRE') { if (a !== this.active && a.stage === 'offer') { this.close(a); this.suspect('no-game'); } return; }
      if (m.payload?.cid !== cid) return;
      if (m.type === 'CANDIDATE' && m.payload.candidate) candidates.add(m.payload.candidate);
      else if (m.type === 'ANSWER' && m.payload.sdp && pc.signalingState === 'have-local-offer') {
        a.stage = 'answer';
        pc.setRemoteDescription(m.payload.sdp).then(() => candidates.flush()).catch(() => this.close(a));
      }
    };
    signal.onEnd = () => { if (a.stage === 'signal') { this.close(a); this.suspect('no-internet'); } };
  }

  private opened(a: Attempt): void {
    const old = this.active;
    this.active = a;
    this.attempts = this.attempts.filter(o => o !== a);
    for (const o of [...this.attempts]) this.close(o);
    if (old) this.close(old);
    this.silence = 0;
    this.lastCheck = performance.now();
    // The pairing socket has done its job; late network candidates may still use it for a moment.
    setTimeout(() => a.signal.close(), 8000);
    if (this.greeted) this.hello(a);
  }

  private hello(a: Attempt): void {
    const m: PhoneToHost = { t: 'hello', v: 1, ua: navigator.userAgent.slice(0, 120), id: this.id, vibrate: this.vibrate, n: [...this.counters] };
    try { a.ctl.send(JSON.stringify(m)); } catch { /* closing */ }
  }

  private receive(a: Attempt, data: unknown): void {
    if (a !== this.active) return;
    let m: HostToPhone;
    try { m = JSON.parse(String(data)) as HostToPhone; } catch { return; }
    this.silence = 0;
    if (m.t === 'ping') { this.send({ t: 'pong', id: m.id }); return; }
    if (m.t === 'bye') { this.relink(); return; }
    if (m.t === 'replaced') { this.closeAll(); this.greeted = false; this.set('replaced'); return; }
    // The state message is the tablet's answer to our hello: only now are we really the controller.
    if (m.t === 'state') { this.everConnected = true; this.error = ''; this.stopAttempts(); this.set('connected'); }
    this.onMessage(m);
  }

  private broken(a: Attempt): void {
    const wasActive = a === this.active;
    const reached = a.stage === 'answer' && !wasActive;
    this.close(a);
    if (wasActive) this.relink();
    else if (reached) this.suspect('blocked');
  }

  private relink(): void {
    if (this.active) { this.close(this.active); this.active = null; }
    if (!this.wanted()) return;
    this.since = performance.now();
    this.set(this.everConnected ? 'reconnecting' : 'connecting');
    this.attempt();
  }

  private close(a: Attempt): void {
    this.attempts = this.attempts.filter(o => o !== a);
    if (this.active === a) this.active = null;
    a.signal.close();
    a.pc.onicecandidate = a.pc.onconnectionstatechange = null;
    a.ctl.onopen = a.ctl.onclose = a.ctl.onmessage = null;
    a.pc.close();
  }

  private stopAttempts(): void { for (const a of [...this.attempts]) this.close(a); }
  private closeAll(): void { this.stopAttempts(); if (this.active) this.close(this.active); }

  // ---------------------------------------------------------------- health

  /** Ten times a second: notices silence and keeps attempts going. */
  private check(): void {
    const now = performance.now();
    const dt = Math.min(now - this.lastCheck, 250);        // time our own page was stopped does not count
    this.lastCheck = now;
    if (!this.wanted() || document.hidden) return;

    if (this.active) {
      this.silence += dt;
      const ice = this.active.pc.iceConnectionState;
      const sick = ice === 'disconnected' || ice === 'failed' || ice === 'closed';
      if (this.silence > (sick ? SILENT_MS : SILENT_BUSY_MS)) {
        // Keep the old connection: if it wakes up before a new one is ready, it simply carries on.
        if (this.state === 'connected') { this.since = now; this.set('reconnecting'); }
      } else if (this.state === 'reconnecting' && this.silence === dt && this.everConnected) {
        this.stopAttempts();
        this.hello(this.active);
      }
    }
    for (const a of [...this.attempts]) if (now - a.born > ATTEMPT_LIFE_MS) { const stage = a.stage; this.close(a); this.suspect(stage === 'answer' ? 'blocked' : stage === 'offer' ? 'no-game' : 'no-internet'); }
    const looking = !this.active || this.state === 'reconnecting';
    if (looking && now - this.lastAttempt > ATTEMPT_EVERY_MS) this.attempt();
  }

  /** Remembers what seems wrong; shown once the first connection has taken too long. */
  private suspect(e: PhoneLinkError): void {
    if (!this.wanted() || this.active) return;
    // "blocked" is the most precise finding, so a later vague one does not replace it.
    if (this.error !== 'blocked' || e === 'blocked') this.error = e;
    if (this.everConnected || this.state === 'failed') { if (this.state === 'failed') this.onState('failed'); return; }
    if (e === 'no-game' || performance.now() - this.since > FAIL_AFTER_MS || (e === 'no-internet' && !navigator.onLine)) this.fail(this.error);
  }

  private fail(e: PhoneLinkError): void { this.error = e; this.set('failed'); }

  private onHide(): void {
    if (this.hiddenAt) return;
    this.hiddenAt = performance.now();
    this.input.x = this.input.y = 0;
    this.input.driftHeld = this.input.brakeHeld = false;
    this.send({ t: 'bye' });
  }

  private onShow(): void {
    this.hiddenAt = 0;
    if (!this.wanted()) return;
    this.lastCheck = performance.now();
    if (this.active && this.greeted) {
      // Short trip away: the connection may still be fine. Say hello; without an answer soon, make a new one.
      const a = this.active;
      this.silence = 0;
      if (a.ctl.readyState === 'open') this.hello(a);
      setTimeout(() => { if (this.active === a && this.silence > 500 && !document.hidden) this.relink(); }, 900);
    } else if (!this.active) this.attempt();
  }

  private keepAlive(): void { if (this.active && !document.hidden && performance.now() - this.lastSend > 900 / INPUT_HZ) this.flush(); }

  private send(m: PhoneToHost): void {
    const c = this.active?.ctl;
    if (c?.readyState !== 'open') return;
    try { c.send(JSON.stringify(m)); } catch { /* closing */ }
  }

  private set(s: PhoneLinkState): void { if (s !== this.state) { this.state = s; this.onState(s); } }
}
