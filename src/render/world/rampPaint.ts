// Blue dye on the jumps, like on real ski runs: arrows up the ramp, lines along its sides and a thick line on the lip.
// Without it a snow ramp is white on white and nobody sees the jump coming. On ice the dye hardly holds: there it is a pale, worn trace.
import * as THREE from 'three';
import { clamp01 } from '../../sim/math';
import type { Route, Track } from '../../sim/track';

/** Thins out right in front of the camera, where a flat patch of colour would cut through the picture. */
function soft(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= smoothstep(3.5, 11.0, length(vViewPosition));'); };
  return m;
}

function paint(): THREE.CanvasTexture {
  const W = 512, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'butt'; g.lineJoin = 'miter';
  // left part: a lane of slim arrows, stretched along the ramp because the driver sees them from a very low angle; right part: the line along the edge
  for (const y of [84, 196, 308]) { g.beginPath(); g.moveTo(200, y); g.lineTo(306, y + 84); g.lineTo(306, y + 134); g.lineTo(200, y + 50); g.lineTo(94, y + 134); g.lineTo(94, y + 84); g.closePath(); g.fill(); }
  g.fillRect(0, 0, W, 34); g.fillRect(440, 30, 72, H - 40);
  // sprayed by hand: grainy, worn, thin at the start of the ramp
  { const t = document.createElement('canvas'); t.width = W; t.height = H; const q = t.getContext('2d')!; q.filter = 'blur(5px)'; q.drawImage(c, 0, 0); q.drawImage(c, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(t, 0, 0); }     // spray has no sharp edge
  const d = g.getImageData(0, 0, W, H), a = d.data; let r = 7; const rnd = (): number => (r = (r * 16807) % 2147483647) / 2147483647;
  const N = 33, n = Array.from({ length: N * N }, rnd), at = (x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, q = (p: number, o: number): number => n[((j + o) % N) * N + (i + p) % N]; return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, m = at(x / 26, y / 26) * 0.6 + at(x / 9, y / 9) * 0.4, k = clamp01((a[i + 3] / 255 + (m - 0.5) * 0.55 + (rnd() - 0.5) * 0.25 - 0.36) / 0.26); a[i + 3] = 255 * k * k * (3 - 2 * k) * Math.min(1, Math.max(0, 0.30 + m * 1.1)) * (0.78 + 0.22 * rnd()) * Math.min(1, (H - y) / 90); a[i] = a[i + 1] = a[i + 2] = 255; }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

/** One mesh per jump, all with the same material. */
export function rampPaint(track: Track): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], p = { s: 0, d: 0 }; let mat: THREE.Material | null = null, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
  const add = (r: Route, s0: number, s1: number, a: number, b: number, ice: boolean, u0: number, u1: number): void => {
    const nx = Math.max(1, Math.min(6, Math.round((b - a) / 0.9))), ns = Math.max(6, Math.round((s1 - s0) / 1.5)), base = pos.length / 3, y: number[] = [];
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nx; i++) {
      const s = s0 + (s1 - 0.03 - s0) * j / ns, d = a + (b - a) * i / nx, x = r.at(r.x, s) - r.at(r.fz, s) * d, z = r.at(r.z, s) + r.at(r.fx, s) * d; p.s = s; p.d = d;
      const h = track.ground(r, x, z, p); y.push(h); pos.push(x, (h === -Infinity ? r.at(r.y, s) : h) + 0.05, z); nor.push(0, 1, 0); uv.push(u0 + (u1 - u0) * i / nx, j / ns); if (ice) col.push(0.75, 1.0, 1.1, 0.34); else col.push(1, 1, 1, 1);
    }
    for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) { const k = base + j * (nx + 1) + i, m = k + nx + 1; if ([k, k + 1, m, m + 1].some(q => y[q - base] === -Infinity)) continue; idx.push(k, m, k + 1, k + 1, m, m + 1); }
  };
  for (const r of track.routes) for (const q of r.ramps) {
    const hw = r.at(r.hw, q.s1) - 0.5, a = Math.max(-hw, (q.d0 ?? -99) + 0.35), b = Math.min(hw, (q.d1 ?? 99) - 0.35), w = b - a; if (w < 1) continue; pos = []; nor = []; uv = []; idx = []; col = [];
    const n = Math.max(1, Math.round(w / 5.2)), ice = q.kind === 'ice' || r.surf[r.idx(q.s0 + 2)] === 'ice', s0 = q.s0 + (q.s1 - q.s0) * 0.12, e = 0.28;
    add(r, s0, q.s1, a, a + e, ice, 0.89, 0.97); add(r, s0, q.s1, b - e, b, ice, 0.89, 0.97);
    for (let i = 0; i < n; i++) add(r, s0, q.s1, a + e + (w - 2 * e) * i / n, a + e + (w - 2 * e) * (i + 1) / n, ice, 0.02, 0.76);
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    mat ??= soft(new THREE.MeshStandardMaterial({ color: 0x1a5fd6, vertexColors: true, map: paint(), transparent: true, opacity: 0.88, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide }));
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'rampPaint'; m.renderOrder = 1; m.matrixAutoUpdate = false; out.push(m);
  }
  return out;
}
