// Finds the other device: a tiny client for the public PeerJS signalling server (same wire format as the peerjs library).
// Only used to swap WebRTC offers and answers. Once phone and tablet are linked, all traffic goes directly between them.
//
// Why not the peerjs library: it opens one peer connection per channel, its "unreliable" channels still retransmit,
// it goes silent when a reloaded page takes back its old id, and it would be most of the phone's download.

export interface SignalMessage { type: string; src?: string; payload?: SignalPayload }
export interface SignalPayload { cid?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; probe?: number; msg?: string }

export type SignalEnd = 'closed' | 'taken' | 'error';

const HEARTBEAT_MS = 5000;
/** The server sends no OPEN when a page takes back an id it already holds; an open socket that stays quiet this long is in. */
const ASSUME_OPEN_MS = 1200;
const CONNECT_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 3000;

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
      // PeerJS's free relays, only a last resort when the two devices cannot reach each other directly.
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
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

/** One socket, used once. Make a new one to reconnect. */
export class Signal {
  open = false;
  onOpen: () => void = () => {};
  onMessage: (m: SignalMessage) => void = () => {};
  /** Fires at most once, and never after close(). */
  onEnd: (why: SignalEnd) => void = () => {};

  private ws: WebSocket | null = null;
  private timers: number[] = [];
  private probeSent = 0;
  private probeBack = 0;

  constructor(readonly id: string, token: string) {
    let ws: WebSocket;
    try { ws = new WebSocket(socketUrl(id, token)); } catch { queueMicrotask(() => this.end('error')); return; }
    this.ws = ws;
    this.timers.push(window.setTimeout(() => { if (!this.open) this.end('closed'); }, CONNECT_TIMEOUT_MS));
    ws.onopen = () => {
      this.timers.push(window.setTimeout(() => this.ready(), ASSUME_OPEN_MS));
      this.timers.push(window.setInterval(() => this.raw({ type: 'HEARTBEAT' }), HEARTBEAT_MS));
    };
    ws.onmessage = e => {
      let m: SignalMessage;
      try { m = JSON.parse(String(e.data)) as SignalMessage; } catch { return; }
      if (m.type === 'OPEN') this.ready();
      else if (m.type === 'ID-TAKEN') this.end('taken');
      else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') this.end('error');
      else if (m.payload?.probe) this.probeBack = m.payload.probe;
      else { this.ready(); this.onMessage(m); }
    };
    ws.onclose = () => this.end('closed');
    ws.onerror = () => { /* close follows */ };
  }

  send(type: 'OFFER' | 'ANSWER' | 'CANDIDATE', dst: string, payload: SignalPayload): void { this.raw({ type, dst, payload }); }

  /**
   * A socket can be dead without knowing it (tablet slept, Wi-Fi changed). Sends a message to ourselves through the server
   * and ends the socket if it does not come back.
   */
  probe(): void {
    if (!this.open || this.probeBack !== this.probeSent) return;
    this.send('CANDIDATE', this.id, { probe: ++this.probeSent });
    this.timers.push(window.setTimeout(() => { if (this.probeBack !== this.probeSent) this.end('closed'); }, PROBE_TIMEOUT_MS));
  }

  close(): void {
    this.open = false;
    this.onEnd = this.onOpen = this.onMessage = () => {};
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

  private raw(m: object): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify(m)); } catch { /* closing */ }
  }

  private ready(): void { if (!this.open && this.ws) { this.open = true; this.onOpen(); } }

  private end(why: SignalEnd): void { const cb = this.onEnd; this.close(); cb(why); }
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
