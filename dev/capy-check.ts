// Fit check: every hat and scarf on every capybara. Rays leave the skull (or the neck) through each covered skin vertex; the cloth must lie outside of it.
import * as THREE from 'three';
import { CAPYS, COLORS, HATS, SCARVES } from '../src/shared/roster';
import { CapybaraView, type CapybaraAssets } from '../src/render/capybara/CapybaraView';
import { defaultPose } from '../src/render/capybara/types';

export interface FitRow { capy: string; item: string; tested: number; poked: number; missed: number; worstMm: number; /** the same test with the cloth shrunk by 35%: must find holes, or the test itself is broken */ control: number }

function skinned(m: THREE.SkinnedMesh): Float32Array { const n = m.geometry.attributes.position.count, o = new Float32Array(n * 3), v = new THREE.Vector3(); for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); o[i * 3] = v.x; o[i * 3 + 1] = v.y; o[i * 3 + 2] = v.z; } return o; }

/** Farthest hit of a ray with the cloth, or -1. */
function farthest(o: THREE.Vector3, d: THREE.Vector3, sets: { p: Float32Array; ix: THREE.BufferAttribute }[]): number {
  let best = -1; for (const { p, ix } of sets) for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i) * 3, b = ix.getX(i + 1) * 3, c = ix.getX(i + 2) * 3, e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
    const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue;
    const f = 1 / det, sx = o.x - p[a], sy = o.y - p[a + 1], sz = o.z - p[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (d.x * qx + d.y * qy + d.z * qz); if (w < 0 || u + w > 1) continue;
    const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t > best) best = t;
  }
  return best;
}

export async function runChecks(assets: CapybaraAssets, r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera): Promise<unknown> {
  const v = new CapybaraView(assets, 'miso', { hat: 'none', scarf: 'none', color: 'cherry' }, { lod: 0, shells: 4 }), rows: FitRow[] = [], pose = defaultPose(); scene.add(v.root); const [body] = v.root.children[0].children.filter(o => (o as THREE.Mesh).isMesh) as THREE.SkinnedMesh[];
  const RN = [0, .811, -.5851], RD = .9431, o = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3(), before = r.info.memory.geometries; let nan = 0;
  const outfits = [...HATS.map(h => ({ hat: h.id, scarf: 'none' as const })), ...SCARVES.filter(s => s.id !== 'none').map(s => ({ hat: 'none' as const, scarf: s.id }))];
  for (const [ci, c] of CAPYS.entries()) { v.setCapy(c.id); for (const [oi, of] of outfits.entries()) {
    v.setOutfit({ ...of, color: COLORS[(ci + oi) % 8].id }); for (let i = 0; i < 40; i++) { v.root.updateMatrixWorld(true); v.update(1 / 60, pose); } v.root.updateMatrixWorld(true); r.render(scene, cam);
    const meshes = (v.root.children[0].children.filter(m => (m as THREE.Mesh).isMesh && m.visible) as THREE.SkinnedMesh[]).filter(m => (m.material as THREE.Material).name.match(/Cloth|Fluff/)), sets = meshes.map(m => ({ p: skinned(m), ix: m.geometry.index! })); if (sets.some(s => s.p.some(x => !Number.isFinite(x)))) nan++;
    const scarf = of.scarf !== 'none', cap = of.hat === 'bobble' || of.hat === 'ushanka', bandOnly = of.hat === 'headband' || of.hat === 'goggles'; if (!scarf && !cap && !bandOnly && of.hat !== 'earmuffs') continue;
    const bp = body.geometry.attributes.position, si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight, names = body.skeleton.bones.map(b => b.name), P = skinned(body), bm = new Map(body.skeleton.bones.map(b => [b.name, b])), row: FitRow = { capy: c.id, item: scarf ? 'scarf ' + of.scarf : of.hat, tested: 0, poked: 0, missed: 0, worstMm: 0, control: 0 };
    o.set(0, 1.105, -.07).applyMatrix4(new THREE.Matrix4().multiplyMatrices(bm.get('head')!.matrixWorld, new THREE.Matrix4().makeTranslation(0, -.97, .03))); body.worldToLocal(o);
    // vertices, edge middles and triangle centres: flat areas have few vertices
    const ix = body.geometry.index!, seen = new Set<number>(), earW = (i: number) => { let e = 0; for (let k = 0; k < 4; k++) if (names[si.getComponent(i, k)].startsWith('ear')) e += sw.getComponent(i, k); return e; }, samples: number[][] = [];
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c2 = ix.getX(i + 2); if (bp.getY(a) < .55 || Math.abs(bp.getX(a)) > .3) continue; for (const q of [a, b, c2]) if (!seen.has(q)) { seen.add(q); samples.push([q]); } samples.push([a, b, c2], [a, b], [b, c2]); }
    for (const q of samples) {
      const m = (get: (i: number) => number) => q.reduce((t, i) => t + get(i), 0) / q.length, x = m(i => bp.getX(i)), y = m(i => bp.getY(i)), z = m(i => bp.getZ(i)), ear = m(earW);
      const s = RN[1] * y + RN[2] * z - RD; let use = false;
      if (scarf) use = Math.abs(y + .285 * z - .838) < .014 && Math.abs(x) < .24 && y > .6 && Math.abs(z) < .26;
      else if (cap) use = s > -.005 && y > .95 && (of.hat === 'ushanka' || ear < .02); else if (bandOnly) use = Math.abs(s - (of.hat === 'headband' ? -.014 : .001)) < (of.hat === 'headband' ? .026 : .008) && y > .95 && ear < .3 && !(of.hat === 'goggles' && Math.abs(x) < .15 && z > .02); else use = ear > .5;
      if (!use) continue; p.set(m(i => P[i * 3]), m(i => P[i * 3 + 1]), m(i => P[i * 3 + 2]));
      if (scarf) { d.set(0, 0, -.015); const oo = d.clone(); oo.y = p.y; d.subVectors(p, oo); const L = d.length(); if (L < .02) continue; d.multiplyScalar(1 / L); row.tested++; const t = farthest(oo, d, sets); if (t < 0) row.missed++; else { if (t < L) { row.poked++; row.worstMm = Math.max(row.worstMm, (L - t) * 1000); } if (t * .65 < L) row.control++; } }
      else { d.subVectors(p, o); const L = d.length(); d.multiplyScalar(1 / L); const t = farthest(o, d, sets); row.tested++; if (t < 0) row.missed++; else { if (t < L + .001) { row.poked++; row.worstMm = Math.max(row.worstMm, (L - t) * 1000); } if (t * .65 < L) row.control++; } }
    }
    row.worstMm = +row.worstMm.toFixed(1); rows.push(row);
  } }
  // changing clothes for a while must not pile up GPU objects
  const g0 = r.info.memory.geometries, t0 = r.info.memory.textures; for (let i = 0; i < 40; i++) { v.setCapy(CAPYS[i % 8].id); v.setOutfit({ hat: HATS[i % 7].id, scarf: SCARVES[i % 4].id, color: COLORS[i % 8].id }); v.update(1 / 60, pose); r.render(scene, cam); }
  const res = { combos: CAPYS.length * outfits.length, rows, nan, geometriesBefore: before, geometriesAfterAll: g0, geometriesAfterSwitching: r.info.memory.geometries, texturesGrowth: r.info.memory.textures - t0 }; v.dispose(); return res;
}
