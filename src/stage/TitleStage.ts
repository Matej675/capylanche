// Dusk above the village: a capybara soaks in the hot spring under falling snow.
import * as THREE from 'three';
import { CAPYS } from '../shared/roster';
import { smooth, smoothstep } from '../sim/math';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../render/capybara/types';
import type { PropItem } from '../render/props/PropLibrary';
import { makeItem, updateItemMaterials } from '../render/items/ItemModels';
import { save } from '../ui/save';
import { Diorama } from './Diorama';
import type { TitleStageApi } from './Stages';

type View = { p: [number, number, number]; l: [number, number, number]; f: number };
const VIEWS: Record<'title' | 'pair' | 'menu', View> = { title: { p: [2.6, 1.75, 5.9], l: [-0.95, 1.0, 0], f: 34 }, pair: { p: [2.2, 1.5, 4.9], l: [-1.35, 0.85, 0], f: 32 }, menu: { p: [-3.4, 1.75, 5.6], l: [1.05, 0.95, -0.4], f: 34 } };

export async function createTitleStage(onProgress: (p: number) => void): Promise<TitleStageApi> {
  const d = await Diorama.load({
    sky: 'menu', sunYaw: 205, sunEl: 9, sun: 0xffb27a, power: 2.6, ambient: 0.85, night: 0.95, fog: 0x8f9cc4, fogSun: 0xff9a66, density: 0.0011, look: {},
    height: (x, z) => { const r = Math.hypot(x, z); return 0.25 * smoothstep(3.6, 5.2, r) * (1 - smoothstep(6, 11, r)) - 0.4 * (1 - smoothstep(2.6, 3.7, r)); },
  }, onProgress);
  const lib = d.assets.props, items: PropItem[] = [], put = (name: string, x: number, z: number, yaw = 0, scale = 1, up = 0): void => { items.push({ name, x, y: d.height(x, z) + up, z, yaw, scale }); };
  put('hot_spring_pool', 0, 0, 0.3, 1, 0.38); put('cabin_a', -9.5, -9, 0.75); put('chalet', 9.5, -15, -0.5); put('cabin_b', -21, -20, 0.9); put('cabin_a', 24, -27, -0.9); put('church', 3, -46, 0.1);
  put('lantern_post', -4.7, 1.4, 1.2); put('lantern_post', 4.8, -2.6, -1.4); put('lantern_post', -13, -4, 0.8); put('hay_bale', 6.4, 1.4, 0.4); put('barrel', -5.4, -2.4, 0.4); put('crate_wood', -6.0, -1.5, 0.9);
  const trees = ['pine_a', 'pine_b', 'pine_c', 'pine_small']; for (let i = 0; i < 90; i++) { const a = i * 2.399 + 0.4, r = 15 + Math.sqrt(i) * 11.5, x = Math.sin(a) * r, z = Math.cos(a) * r; if (z > 3 && Math.abs(x) < 15 + z * 0.6) continue; if (Math.hypot(x + 9.5, z + 9) < 8 || Math.hypot(x - 9.5, z + 15) < 9 || Math.hypot(x - 3, z + 46) < 9 || Math.hypot(x - 24, z + 27) < 8) continue; put(trees[i % 4], x, z, a * 7, 0.85 + (i * 0.37 % 0.5)); }
  for (const [n, x, z, s] of [['rock_a', 4.6, 2.9, 0.8], ['rock_c', -4.2, -3.9, 0.9], ['rock_b', 5.6, -5.2, 1.1]] as const) put(n, x, z, x, s); d.props(items);
  for (const [x, z, y] of [[-3.1, -4.6, 0.2], [2.6, -5.0, -0.15]] as const) { const o = lib.make('string_lights'); o.position.set(x, d.height(x, z) + 3.6, z); o.rotation.y = y; d.scene.add(o); }
  // ---- the bathers
  const water = d.height(0, 0) + 0.38 + 0.42, people: { v: CapybaraView; p: DriverPose; t: number }[] = [], root = new THREE.Group(); d.scene.add(root);
  const bather = (i: number, x: number, z: number, yaw: number, lod: 0 | 1): void => { const c = i ? CAPYS[[0, 3, 7][i]] : CAPYS.find(q => q.id === save().choice.capy) ?? CAPYS[0], v = new CapybaraView(d.assets.capys, c.id, i ? { ...c.outfit, hat: 'yuzu', scarf: 'none' } : { ...save().choice.outfit, hat: 'yuzu', scarf: 'none' }, { lod, shells: lod ? 0 : 11 }), p = defaultPose(); p.mode = 'hotspring'; v.root.position.set(x, water - 0.62, z); v.root.rotation.y = yaw; root.add(v.root); people.push({ v, p, t: i * 1.9 }); };
  bather(0, -0.35, 0.35, 0.86, 0); bather(1, 1.55, -1.15, -0.35, 1); if (save().stats.races >= 0) bather(2, -1.95, -1.05, 0.9, 1);
  const fruit = [[0.95, 1.35], [-1.35, 1.5], [0.4, -1.7], [2.1, 0.6]].map(([x, z], i) => { const o = makeItem('yuzu'); o.scale.setScalar(0.75); o.position.set(x, water, z); o.rotation.set(i, i * 2, 0); root.add(o); return o; });
  const glow = new THREE.PointLight(0xffa558, 26, 16, 1.6); glow.position.set(-3.6, 2.5, 1.6); const glow2 = new THREE.PointLight(0xffa558, 20, 16, 1.6); glow2.position.set(4.0, 2.4, -1.8); d.scene.add(glow, glow2);
  // a lantern's worth of light from the viewer's side, so the hero's face and eyes are not lost against the low sun
  const face = new THREE.PointLight(0xffc793, 13, 9, 1.5); face.position.set(0.9, water + 1.5, 3.3); d.scene.add(face);
  d.snowing(0.5); d.focus.set(0, 0.6, 0); onProgress(1);
  let from: View = VIEWS.title, to: View = from, k = 1, nod = 0; const pos = new THREE.Vector3(...from.p), look = new THREE.Vector3(...from.l), a = new THREE.Vector3(), b = new THREE.Vector3(); let fov = from.f;
  return {
    scene: d.scene, camera: d.camera, look: { exposure: 1.35, bloom: 0.75, vignette: 0.3, saturation: 1.12, warmth: 0.08, bloomThreshold: 1.0 },
    update(dt, time) {
      k = Math.min(1, k + dt / 1.6); const e = smooth(k); pos.set(...from.p).lerp(a.set(...to.p), e); look.set(...from.l).lerp(b.set(...to.l), e); fov = from.f + (to.f - from.f) * e;
      const c = d.camera; c.position.set(pos.x + Math.sin(time * 0.13) * 0.45, pos.y + Math.sin(time * 0.19) * 0.12, pos.z + Math.cos(time * 0.11) * 0.25); c.lookAt(look); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
      for (const q of people) { q.t += dt; q.v.root.position.y = water - 0.62 + Math.sin(q.t * 0.9) * 0.018; q.p.lookYaw = Math.sin(q.t * 0.23) * 0.3; q.p.lookPitch = Math.sin(q.t * 0.31) * 0.08; q.v.update(dt, q.p); }
      fruit.forEach((o, i) => { o.position.y = water + 0.02 + Math.sin(time * 1.1 + i * 2) * 0.025; o.rotation.y += dt * 0.08; });
      if (nod > 0) nod -= dt; updateItemMaterials(time); glow.intensity = 26 + Math.sin(time * 9) * 1.2 + Math.sin(time * 13.7) * 1; for (const [x, z] of [[0.5, -2.9], [2.9, -2.3], [-2.9, -2.5]]) d.fx.steam(x, water, z, 1.3, 0.45, dt); d.update(dt, time);
    },
    view(v) { if (to === VIEWS[v]) return; from = { p: [pos.x, pos.y, pos.z], l: [look.x, look.y, look.z], f: fov }; to = VIEWS[v]; k = 0; },
    nod() { nod = 1; people[0].v.react('nod'); },
    dispose() { for (const q of people) q.v.dispose(); d.dispose(); },
  };
}
