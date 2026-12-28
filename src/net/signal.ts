// Finds the other device through free public servers: several Nostr relays and the PeerJS signalling server, all at once.
// (Once it was PeerJS alone, until that server accepted connections but stopped passing messages on.)
// Only used to swap WebRTC offers and answers. Once phone and tablet are linked, all traffic goes directly between them.
//
// Why not the peerjs library: it opens one peer connection per channel, its "unreliable" channels still retransmit,
// it goes silent when a reloaded page takes back its old id, and it would be most of the phone's download.

import { schnorr } from '@noble/secp256k1';

export interface SignalMessage { type: string; src?: string; payload?: SignalPayload }
export interface SignalPayload { cid?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; probe?: number; msg?: string; nonce?: string }

export type SignalEnd = 'closed' | 'taken' | 'error';

const HEARTBEAT_MS = 5000;
/** The server sends no OPEN when a page takes back an id it already holds; an open socket that stays quiet this long is in. */
const ASSUME_OPEN_MS = 1200;
const CONNECT_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 3000;
const OUTBOX_MS = 12000;
/** Independent of each other. Checked by tests/live-pairing.cjs. */
const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom', 'wss://relay.snort.social', 'wss://offchain.pub'];

/** `?peer=host:port` points both pages at another PeerJS server (local tests). */
function override(): { host: string; port: number; secure: boolean } | null {
  const q = new URLSearchParams(location.search).get('peer');
  if (!q) return null;
  const [host, port] = q.split(':');
  const local = host === 'localhost' || host === '127.0.0.1';
  return { host, port: Number(port) || 9000, secure: location.protocol === 'https:' && !local };
}

function socketUrl(id: string, token: string): string {
  const o = override();
  const base = o ? `${o.secure ? 'wss' : 'ws'}://${o.host}:${o.port}/peerjs` : 'wss://0.peerjs.com:443/peerjs';
  return `${base}?key=peerjs&id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}&version=1.5.5`;
}

export function rtcConfig(): RTCConfiguration {
  if (override()) return { iceServers: [] };
  return {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    ],
  };
}

/** Channels are "negotiated": both sides create them with fixed ids, so there is no extra round trip and no ordering race. */
export function openChannels(pc: RTCPeerConnection): { ctl: RTCDataChannel; inp: RTCDataChannel } {
  const ctl = pc.createDataChannel('ctl', { negotiated: true, id: 1, ordered: true });
  const inp = pc.createDataChannel('in', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
  ctl.binaryType = inp.binaryType = 'arraybuffer';
  return { ctl, inp };
}

export const randomToken = (): string => Array.from(crypto.getRandomValues(new Uint32Array(3)), v => v.toString(36)).join('');

/** What a line (one server) tells the signal it belongs to. */
interface LineEvents { open(): void; message(m: SignalMessage, nonce?: string): void; end(why: SignalEnd): void }
interface Line { send(type: string, dst: string, payload: SignalPayload, nonce: string): void; probe(): void; close(): void }

/** A socket with a time limit for opening, that ends at most once. */
abstract class SocketLine implements Line {
  protected isOpen = false;
  protected timers: number[] = [];
  private ws: WebSocket | null = null;

  constructor(protected readonly ev: LineEvents) {}
  abstract send(type: string, dst: string, payload: SignalPayload, nonce: string): void;
  abstract probe(): void;
  protected abstract connected(): void;
  protected abstract receive(data: unknown): void;

  protected connect(url: string): void {
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { queueMicrotask(() => this.end('error')); return; }
    this.ws = ws;
    this.timers.push(window.setTimeout(() => { if (!this.isOpen) this.end('closed'); }, CONNECT_TIMEOUT_MS));
    ws.onopen = () => this.connected();
    ws.onmessage = e => { let m: unknown; try { m = JSON.parse(String(e.data)); } catch { return; } this.receive(m); };
    ws.onclose = () => this.end('closed');
    ws.onerror = () => { /* close follows */ };
  }

  close(): void {
    this.isOpen = false;
    this.done = true;
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
    this.timers = [];
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    // Closing a socket that is still connecting prints an error in the console, so let it finish first.
    if (ws.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close();
    else ws.close();
  }

  protected done = false;
  protected raw(m: unknown): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify(m)); } catch { /* closing */ }
  }
  protected ready(): void { if (!this.isOpen && !this.done) { this.isOpen = true; this.ev.open(); } }
  protected end(why: SignalEnd): void { if (this.done) return; this.close(); this.ev.end(why); }
}

/** The public PeerJS server. */
class PeerLine extends SocketLine {
  private probeSent = 0;
  private probeBack = 0;
  constructor(private readonly id: string, token: string, ev: LineEvents) { super(ev); this.connect(socketUrl(id, token)); }
  protected connected(): void {
    this.timers.push(window.setTimeout(() => this.ready(), ASSUME_OPEN_MS));
    this.timers.push(window.setInterval(() => this.raw({ type: 'HEARTBEAT' }), HEARTBEAT_MS));
  }
  protected receive(data: unknown): void {
    const m = data as SignalMessage;
    if (m.type === 'OPEN') this.ready();
    else if (m.type === 'ID-TAKEN') this.end('taken');
    else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') this.end('error');
    else if (m.payload?.probe) this.probeBack = m.payload.probe;
    else { this.ready(); this.ev.message(m, m.payload?.nonce); }
  }
  send(type: string, dst: string, payload: SignalPayload, nonce: string): void { this.raw({ type, dst, payload: { ...payload, nonce } }); }
  /** Sends a message to ourselves through the server and ends the line if it does not come back. */
  probe(): void {
    if (!this.isOpen || this.probeBack !== this.probeSent) return;
    this.raw({ type: 'CANDIDATE', dst: this.id, payload: { probe: ++this.probeSent } });
    this.timers.push(window.setTimeout(() => { if (this.probeBack !== this.probeSent) this.end('closed'); }, PROBE_TIMEOUT_MS));
  }
}

/** One public Nostr relay. Messages are short-lived events that relays pass on but do not keep. */
class RelayLine extends SocketLine {
  private waiting = false;
  constructor(url: string, private readonly id: string, ev: LineEvents) { super(ev); this.connect(url); }
  private subscribe(sub: string): void { void mailbox(this.id).then(b => this.raw(['REQ', sub, { kinds: [RELAY_KIND], '#x': [b.topic], limit: 1 }])); }
  protected connected(): void { this.subscribe('in'); }
  protected receive(m: unknown): void {
    if (!Array.isArray(m)) return;
    if (m[0] === 'EOSE') { if (m[1] === 'probe') { this.waiting = false; this.raw(['CLOSE', 'probe']); } else this.ready(); }
    else if (m[0] === 'CLOSED' && m[1] === 'in') this.end('error');
    else if (m[0] === 'EVENT') void unseal(this.id, String((m[2] as { content?: unknown } | undefined)?.content)).then(x => { if (x && !this.done) this.ev.message(x.m, x.nonce); });
  }
  send(type: string, dst: string, payload: SignalPayload, nonce: string): void { void seal(this.id, type, dst, payload, nonce).then(e => this.raw(['EVENT', e])).catch(() => {}); }
  probe(): void {
    if (!this.isOpen || this.waiting) return;
    this.waiting = true;
    this.subscribe('probe');
    this.timers.push(window.setTimeout(() => { if (this.waiting) this.end('closed'); }, PROBE_TIMEOUT_MS));
  }
}

const RELAY_KIND = 22671;
const hex = (u: Uint8Array): string => Array.from(u, v => v.toString(16).padStart(2, '0')).join('');
const utf8 = (t: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(t) as Uint8Array<ArrayBuffer>;
const secret = crypto.getRandomValues(new Uint8Array(32));        // a throw-away sender identity per page

/** Everyone can read a relay. So the address and the key of a mailbox are both derived, slowly, from the id of its owner. */
const mailboxes = new Map<string, Promise<{ topic: string; key: CryptoKey }>>();
function mailbox(id: string): Promise<{ topic: string; key: CryptoKey }> {
  let b = mailboxes.get(id);
  if (!b) mailboxes.set(id, b = (async () => {
    const base = await crypto.subtle.importKey('raw', utf8(id), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8('capylanche pairing'), iterations: 100000 }, base, 512));
    return { topic: hex(bits.slice(32, 48)), key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  })());
  if (mailboxes.size > 40) mailboxes.delete(mailboxes.keys().next().value as string);
  return b;
}

let sealed: { nonce: string; event: Promise<object> } | null = null;
/** The same event goes to every relay, so it is only made once. */
function seal(src: string, type: string, dst: string, payload: SignalPayload, nonce: string): Promise<object> {
  if (sealed?.nonce === nonce) return sealed.event;
  const event = (async () => {
    const { topic, key } = await mailbox(dst), iv = crypto.getRandomValues(new Uint8Array(12));
    const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8(JSON.stringify({ m: { type, src, payload }, nonce }))));
    const content = btoa(String.fromCharCode(...iv, ...box)), pubkey = hex(schnorr.getPublicKey(secret)), created_at = Math.floor(Date.now() / 1000), tags = [['x', topic]];
    const id = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(JSON.stringify([0, pubkey, created_at, RELAY_KIND, tags, content]))));
    return { id: hex(id), pubkey, created_at, kind: RELAY_KIND, tags, content, sig: hex(await schnorr.signAsync(id, secret)) };
  })();
  sealed = { nonce, event };
  return event;
}

async function unseal(id: string, content: string): Promise<{ m: SignalMessage; nonce: string } | null> {
  try {
    const raw = Uint8Array.from(atob(content), c => c.charCodeAt(0)), { key } = await mailbox(id);
    const x = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12)))) as { m: SignalMessage; nonce: string };
    return x?.m && typeof x.nonce === 'string' ? x : null;
  } catch { return null; }                                           // not for us, or damaged
}

/**
 * Several independent servers at once: every message goes over all of them and counts once, so any single one is enough.
 * Used once. Make a new one to reconnect.
 */
export class Signal {
  open = false;
  onOpen: () => void = () => {};
  onMessage: (m: SignalMessage) => void = () => {};
  /** Fires at most once, and never after close(). Only when no server is left. */
  onEnd: (why: SignalEnd) => void = () => {};

  private slots: { make: (ev: LineEvents) => Line; line: Line | null; open: boolean; peer: boolean; tries: number; timer: number }[] = [];
  private seen = new Set<string>();
  /** Recent messages, for a server that answers a little later than the others. */
  private outbox: { at: number; args: [string, string, SignalPayload, string] }[] = [];
  private closed = false;

  constructor(readonly id: string, token: string) {
    const add = (peer: boolean, make: (ev: LineEvents) => Line): void => { this.slots.push({ make, line: null, open: false, peer, tries: 0, timer: 0 }); };
    if (!override() && crypto.subtle) for (const r of RELAYS) add(false, ev => new RelayLine(r, id, ev));
    add(true, ev => new PeerLine(id, token, ev));
    for (const s of this.slots) this.dial(s);
  }

  private dial(s: Signal['slots'][number]): void {
    s.line = s.make({
      open: () => {
        s.open = true;
        s.tries = 0;
        const now = performance.now();
        for (const o of this.outbox) if (now - o.at < OUTBOX_MS) s.line?.send(...o.args);
        if (!this.open) { this.open = true; this.onOpen(); }
      },
      message: (m, nonce) => {
        // One server not knowing the other side says nothing while there are others.
        if (m.type === 'EXPIRE' && this.slots.some(o => o.open && !o.peer)) return;
        if (nonce) { if (this.seen.has(nonce)) return; this.seen.add(nonce); if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value as string); }
        this.onMessage(m);
      },
      end: why => {
        s.line = null;
        s.open = false;
        if (why === 'taken' || !this.slots.some(o => o.line)) { const cb = this.onEnd; this.close(); cb(why); return; }
        s.timer = window.setTimeout(() => { if (!this.closed) this.dial(s); }, Math.min(60000, 5000 * 2 ** s.tries++));
      },
    });
  }

  send(type: 'OFFER' | 'ANSWER' | 'CANDIDATE', dst: string, payload: SignalPayload): void {
    const now = performance.now(), args: [string, string, SignalPayload, string] = [type, dst, payload, randomToken()];
    this.outbox = this.outbox.filter(o => now - o.at < OUTBOX_MS);
    this.outbox.push({ at: now, args });
    for (const s of this.slots) if (s.open) s.line?.send(...args);
  }

  /** A socket can be dead without knowing it (tablet slept, Wi-Fi changed): asks every server for a sign of life. */
  probe(): void { for (const s of this.slots) s.line?.probe(); }

  close(): void {
    this.closed = true;
    this.open = false;
    this.onEnd = this.onOpen = this.onMessage = () => {};
    for (const s of this.slots) { clearTimeout(s.timer); s.line?.close(); s.line = null; s.open = false; }
  }
}

/**
 * Applies remote ICE candidates in the right order: they can arrive before the offer or answer has been processed.
 */
export class CandidateQueue {
  private queue: RTCIceCandidateInit[] | null = [];
  constructor(private readonly pc: RTCPeerConnection) {}
  add(c: RTCIceCandidateInit): void { if (this.queue) this.queue.push(c); else this.apply(c); }
  /** Call once the remote description is set. */
  flush(): void { const q = this.queue ?? []; this.queue = null; for (const c of q) this.apply(c); }
  private apply(c: RTCIceCandidateInit): void {
    if (this.pc.signalingState === 'closed') return;
    this.pc.addIceCandidate(c).catch(() => { /* a candidate we cannot use is not an error */ });
  }
}
