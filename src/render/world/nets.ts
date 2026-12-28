// Safety nets like on a real downhill course: red and blue panels on posts, along the outside of bends, on top of the bank where no sled can reach them.
// They show from far away where the road goes, and they rush past.
import * as THREE from 'three';
import '../nearFade';
import type { Route, Track } from '../../sim/track';
import type { Terrain } from './terrain';

const HEIGHT = 1.75, PANEL = 7;
/** Metres outside the road. Sleds can climb the bank up to 3.6 m. */
export const NET_OUT = 4.1;
/** One picture: left half a red panel, right half a blue one, and a strip of solid post colours at the bottom. */
function picture(): THREE.CanvasTexture {
  const W = 1024, H = 256, N = 24, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.clearRect(0, 0, W, H);
  for (const [x0, net, band] of [[0, '#d8261c', '#b3160f'], [W / 2, '#1f5fc4', '#174796']] as const) {
    g.save(); g.beginPath(); g.rect(x0, 0, W / 2, H - N); g.clip(); g.strokeStyle = net; g.lineWidth = 5; const w = W / 2, step = 21.333;
    for (let i = -H; i < w + H; i += step) { g.beginPath(); g.moveTo(x0 + i, 0); g.lineTo(x0 + i + H, H); g.moveTo(x0 + i + H, 0); g.lineTo(x0 + i, H); g.stroke(); }
    // solid band on top with paw prints, a rope at the bottom
    g.fillStyle = band; g.fillRect(x0, 0, w, 62); g.fillStyle = '#f4efe2'; g.fillRect(x0, 0, w, 6); g.fillRect(x0, 56, w, 6); g.fillStyle = band; g.fillRect(x0, H - N - 9, w, 9);
    g.fillStyle = '#f4efe2'; for (let k = 0; k < 4; k++) { const px = x0 + (k + 0.5) * w / 4, py = 35; g.beginPath(); g.ellipse(px, py + 6, 11, 9, 0, 0, 7); g.fill(); for (const [dx, dy] of [[-13, -3], [-5, -11], [5, -11], [13, -3]]) { g.beginPath(); g.ellipse(px + dx, py + dy, 4.2, 5.6, dx * 0.03, 0, 7); g.fill(); } }
    g.restore();
  }
  g.fillStyle = '#e8641b'; g.fillRect(0, H - N, W, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

/** Where nets stand: [from, to, side] on the main road. Pure, so that other dressing can keep clear. */
export function netRuns(track: Track): [number, number, number][] {
  const m = track.main, out: [number, number, number][] = [], v = track.sections.find(q => q.id === 'village')?.s0 ?? m.length;
  const forks = track.routes.filter(r => r !== m && r.side?.entry === 'fork');
  for (const [side, edge] of [[-1, m.left], [1, m.right]] as const) {
    let from = -1; const end = (s: number): void => { if (from >= 0 && s - from > 26) out.push([from, s, side]); from = -1; };
    for (let s = 60; s < v - 20; s += 2) {
      const i = m.idx(s), k = Math.max(...[-22, -10, 0, 10, 22].map(o => -m.at(m.k, s + o) * side)), e = edge[i];
      // nothing in front of the frozen bay
      const view = (track.def.marks ?? []).some(q => q.bay && Math.sign(q.d) === side && Math.abs(s - q.s) < 75);
      const ok = !view && e === 'bank' && k > 0.0055 && !track.partner(m, s) && !track.gapAt(m, s, side * m.hw[i]) && !forks.some(r => Math.abs(s - r.forkS0) < 40 || Math.abs(s - r.forkS1) < 40);
      if (ok) { if (from < 0) from = s; } else end(s);
    }
    end(v - 20);
  }
  return out;
}

export function nets(track: Track, terrain: Terrain): THREE.Group {
  const G = new THREE.Group(), tex = picture(), mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.04, depthWrite: true, roughness: 0.75, side: THREE.DoubleSide }), m = track.main; G.name = 'nets'; mat.defines = { ...mat.defines, NEAR_FADE: '1.90' };   // gone at 4 m: a net next to the camera would hide the driver
  const P = (r: Route, s: number, d: number): [number, number] => [r.at(r.x, s) - r.at(r.fz, s) * d, r.at(r.z, s) + r.at(r.fx, s) * d];
  // one mesh per stretch of road, so that only what is near is drawn
  const parts = new Map<number, { pos: number[]; nor: number[]; uv: number[]; idx: number[] }>();
  for (const [s0, s1, side] of netRuns(track)) {
    const key = Math.floor((s0 + s1) / 2 / 320); let q = parts.get(key); if (!q) parts.set(key, q = { pos: [], nor: [], uv: [], idx: [] }); const { pos, nor, uv, idx } = q;
    const n = Math.max(1, Math.round((s1 - s0) / (PANEL / 4))), base = pos.length / 3, V = 24 / 256;
    for (let j = 0; j <= n; j++) {
      const s = s0 + (s1 - s0) * j / n, d = side * (m.at(m.hw, s) + NET_OUT), [x, z] = P(m, s, d), y = terrain.height(x, z), sag = Math.abs(Math.sin(j / 2 * Math.PI)) * 0.1, fx = m.at(m.fx, s), fz = m.at(m.fz, s), end = Math.min(1, Math.min(j, n - j) / 2 + 0.35);
      pos.push(x, y - 0.12, z, x, y + HEIGHT * end - sag, z); for (let k = 0; k < 2; k++) { nor.push(fz * side * 0.8, 0.6, -fx * side * 0.8); uv.push((s - s0) / PANEL * 0.5, k ? 1 : V); }
      if (j < n) { const b = base + j * 2; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    }
    // posts
    for (let j = 0; j <= n; j += 2) {
      const s = s0 + (s1 - s0) * j / n, [x, z] = P(m, s, side * (m.at(m.hw, s) + NET_OUT + 0.08)), y = terrain.height(x, z), fx = m.at(m.fx, s) * 0.045, fz = m.at(m.fz, s) * 0.045, b = pos.length / 3, top = HEIGHT * Math.min(1, Math.min(j, n - j) / 2 + 0.35) + 0.16;
      for (const [a, c] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) for (const h of [-0.3, top]) { pos.push(x + fx * a - fz * c, y + h, z + fz * a + fx * c); nor.push(fx * a * 15 - fz * c * 15, 0.2, fz * a * 15 + fx * c * 15); uv.push(0.3, V * 0.5); }
      for (let k = 0; k < 4; k++) { const a = b + k * 2, c = b + ((k + 1) % 4) * 2; idx.push(a, a + 1, c, c, a + 1, c + 1); }
    }
  }
  for (const [k, q] of parts) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2)); g.setIndex(q.idx); g.computeBoundingSphere();
    const o = new THREE.Mesh(g, mat); o.name = `nets-${k}`; o.receiveShadow = true; o.matrixAutoUpdate = false; G.add(o);
  }
  return G;
}
