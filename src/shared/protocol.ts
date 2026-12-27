// Wire protocol between the phone (controller) and the tablet (host).
//
// Two WebRTC data channels per phone, on one peer connection:
//  - "in"  : unordered, no retransmit, binary, ~60 packets/s. Latest state wins; stale packets are dropped.
//  - "ctl" : ordered + reliable JSON for everything that must arrive (button presses, haptics, screen changes).
//
// Button presses travel on BOTH channels as counters. Whichever arrives first counts, the other is ignored,
// so a press is both instant and impossible to lose.
import type { ItemId } from './roster';

export const PEER_PREFIX = 'capylanche1-';
/** No 0/O/1/I/L: easy to read aloud and type. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;
export const INPUT_HZ = 60;

/** Buttons with edge events. In a menu "drift" is Confirm and "item" is Back (the phone relabels them). */
export const BUTTONS = ['drift', 'item', 'itemBack', 'brake', 'pause', 'confirm', 'back'] as const;
export type Button = (typeof BUTTONS)[number];

export interface InputPacket {
  seq: number;        // 0..65535, wraps
  x: number;          // joystick -1 (left) .. 1 (right), after dead zone and curve
  y: number;          // joystick -1 (up) .. 1 (down), only used in menus
  driftHeld: boolean;
  brakeHeld: boolean;
  /** Press counters, 0..255 wrapping, one per entry of BUTTONS. */
  presses: number[];
}

/** Which layout the phone shows. */
export type PhoneScreen = 'menu' | 'race' | 'paused' | 'wait';

export type PhoneToHost =
  /** `n` = press counters at this moment, so nothing pressed before the hello is replayed. */
  | { t: 'hello'; v: 1; ua: string; id: string; vibrate: boolean; n: number[] }
  /** n = press counter after this press, s = sequence number of the input packet sent at the same moment. */
  | { t: 'btn'; b: Button; n: number; s: number }
  | { t: 'pong'; id: number }
  | { t: 'bye' };                                            // phone page hidden or closed

export type PulseKind = 'drift1' | 'drift2' | 'drift3' | 'boost' | 'hit' | 'land' | 'ready';

export type HostToPhone =
  | { t: 'ping'; id: number }
  | { t: 'state'; screen: PhoneScreen; item: ItemId | null; itemReady: boolean; accent: string; layout: PhoneLayout }
  | { t: 'haptic'; p: number[] }                             // vibration pattern in ms
  | { t: 'pulse'; k: PulseKind }                             // small visual cue on the phone
  | { t: 'replaced' }                                        // another phone took over
  | { t: 'bye' };                                            // tablet page closing or reloading

export type PhoneState = Omit<Extract<HostToPhone, { t: 'state' }>, 't'>;

export interface PhoneLayout {
  /** 0.8 .. 1.25, from the settings menu. */
  stick: number;
  buttons: number;
  vibration: boolean;
}
export const DEFAULT_LAYOUT: PhoneLayout = { stick: 1, buttons: 1, vibration: true };
export const DEFAULT_STATE: PhoneState = { screen: 'menu', item: null, itemReady: false, accent: '#e0404a', layout: DEFAULT_LAYOUT };

// ---------------------------------------------------------------- room codes

export const peerIdForCode = (code: string): string => PEER_PREFIX + code.toLowerCase();

/** Upper-cases, drops everything that cannot be in a code, and cuts to length. */
export function normaliseCode(raw: string): string {
  let s = '';
  for (const c of raw.toUpperCase()) if (CODE_ALPHABET.includes(c)) s += c;
  return s.slice(0, CODE_LENGTH);
}
export const isCode = (s: string): boolean => s.length === CODE_LENGTH && normaliseCode(s) === s;

export function randomCode(): string {
  let s = '';
  for (const v of crypto.getRandomValues(new Uint32Array(CODE_LENGTH))) s += CODE_ALPHABET[v % CODE_ALPHABET.length];
  return s;
}

// ---------------------------------------------------------------- binary input packet

export const PACKET_BYTES = 7 + BUTTONS.length;

export function encodeInput(p: InputPacket): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(PACKET_BYTES));
  const axis = (a: number): number => Math.round(Math.max(-1, Math.min(1, a)) * 32767);
  v.setUint16(0, p.seq & 0xffff);
  v.setInt16(2, axis(p.x));
  v.setInt16(4, axis(p.y));
  v.setUint8(6, (p.driftHeld ? 1 : 0) | (p.brakeHeld ? 2 : 0));
  for (let i = 0; i < BUTTONS.length; i++) v.setUint8(7 + i, p.presses[i] & 0xff);
  return v.buffer as ArrayBuffer;
}

export function decodeInput(data: unknown): InputPacket | null {
  if (!(data instanceof ArrayBuffer) || data.byteLength < PACKET_BYTES) return null;
  const v = new DataView(data);
  const flags = v.getUint8(6);
  const presses: number[] = [];
  for (let i = 0; i < BUTTONS.length; i++) presses.push(v.getUint8(7 + i));
  return { seq: v.getUint16(0), x: v.getInt16(2) / 32767, y: v.getInt16(4) / 32767, driftHeld: (flags & 1) !== 0, brakeHeld: (flags & 2) !== 0, presses };
}

/** True if sequence number a is newer than b, with 16-bit wrap-around. */
export function seqNewer(a: number, b: number): boolean {
  const d = (a - b) & 0xffff;
  return d !== 0 && d < 0x8000;
}

/** How many presses counter `now` is ahead of `last` (8-bit wrap-around). 0 if it is the same or older. */
export function pressesSince(now: number, last: number): number {
  const d = (now - last) & 0xff;
  return d < 0x80 ? d : 0;
}
