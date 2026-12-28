// Dressing room and garage in one: a snowy turntable in front of the mountains, in soft morning light.
import * as THREE from 'three';
import { SLEDS } from '../shared/roster';
import { smooth, smoothstep } from '../sim/math';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose } from '../render/capybara/types';
import { SledView } from '../render/sled/SledView';
import type { PropItem } from '../render/props/PropLibrary';
import type { PlayerChoice } from '../game/types';
import { save } from '../ui/save';
import { Diorama } from './Diorama';
import type { WardrobeStageApi } from './Stages';

const TOP = 0.42;
export async function createWardrobeStage(onProgress: (p: number) => void): Promise<WardrobeStageApi> {
  const d = await Diorama.load({
    sky: 'peak', sunYaw: -84, sunEl: 22, sun: 0xffdcb4, power: 5.0, ambient: 0.85, night: 0.2, fog: 0x9db8dc, fogSun: 0xffc890, density: 0.00032, range: [-142, 0, -150, -1900], look: {},
    height: (x, z) => -0.25 * (1 - smoothstep(2.0, 3.4, Math.hypot(x, z))),
  }, onProgress);
  const items: PropItem[] = [], put = (name: string, x: number, z: number, yaw = 0, scale = 1): void => { items.push({ name, x, y: d.height(x, z) - 0.03, z, yaw, scale }); };
  const trees = ['pine_a', 'pine_b', 'pine_c', 'pine_small']; for (let i = 0; i < 80; i++) { const a = i * 2.399, r = 13 + Math.sqrt(i) * 10, x = Math.sin(a) * r, z = Math.cos(a) * r; if (z > -6 && Math.abs(x) < 10 + z) continue; if (z < 0 && Math.abs(x) < 7 - z * 0.12) continue; put(trees[i % 4], x, z, a * 5, 0.8 + (i * 0.31 % 0.5)); }
  // the edge of the forest, between the snowfield and the mountains
  for (let i = 0; i < 130; i++) { const u = (i * 0.618034) % 1, v = (i * 0.754877) % 1, x = (u - 0.5) * 260, z = -84 - 70 * v - Math.abs(x) * 0.12 - 16 * Math.sin(x * 0.055 + 0.8); put(trees[i % 4], x, z, i * 1.7, 0.8 + 0.6 * ((i * 0.39) % 1)); }
  put('flag_a', -5.2, -3.4, 0.4); put('flag_a', 5.2, -3.4, -0.4); put('cabin_a', -13, -13, 0.8); put('fence', -7.4, -5.6, 0.35); put('fence', 7.4, -5.6, -0.35); put('rock_c', 6.4, 0.6, 1, 0.8); put('rock_a', -6.2, 1.2, 2, 0.7); d.props(items);
  // ---- turntable: a drum of packed snow in a timber ring
  const table = new THREE.Group(); d.scene.add(table); const prof = [[0, 0], [1.72, 0], [1.86, -0.03], [1.93, -0.1], [1.95, -0.2], [1.95, -0.7]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const snow = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), new THREE.MeshStandardMaterial({ color: 0xe9f1fa, roughness: 0.82 })); snow.position.y = TOP; snow.receiveShadow = snow.castShadow = true; table.add(snow);
  const wood = new THREE.MeshStandardMaterial({ map: grain(), roughness: 0.85 }), cap = new THREE.MeshStandardMaterial({ color: 0xeaf2fb, roughness: 0.85 }), ring = new THREE.Group(); for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, m = new THREE.Mesh(LOG, wood); m.position.set(Math.sin(a) * 2.04, TOP - 0.24 + (i % 3) * 0.012, Math.cos(a) * 2.04); m.rotation.y = a; m.castShadow = m.receiveShadow = true; const c = new THREE.Mesh(LOG, cap); c.scale.set(0.9 - (i * 0.37 % 0.3), 0.42, 0.82); c.position.set((i * 0.61 % 0.1) - 0.05, 0.078, 0); c.receiveShadow = true; m.add(c); ring.add(m); } table.add(ring);
  const start = save().choice, shells = 11, capy = new CapybaraView(d.assets.capys, start.capy, start.outfit, { lod: 0, shells }), sled = new SledView(d.assets.sleds, start.sled, { lod: 0 }), pose = defaultPose(), holder = new THREE.Group(); table.add(holder); holder.add(sled.root);
  const fill = new THREE.DirectionalLight(0xd4e2ff, 1.25); fill.position.set(3, 3, 7); d.scene.add(fill);
  d.focus.set(0, 0.8, 0); d.snowing(0.16); onProgress(1);
  let cur: PlayerChoice = structuredClone(start), mode: 'capy' | 'sled' | 'track' = 'capy', k = 1, pop = 0, spin = 0.0, hop = -1, slide = 1, joy = 0, dir = 1, t = 0;
  const seat = (): void => {
    sled.setDriver(cur.capy);
    const s = mode !== 'capy'; table.visible = mode !== 'track'; capy.root.removeFromParent(); sled.root.visible = s; pose.mode = s ? 'sled' : 'stand'; pose.posture = SLEDS.find(q => q.id === cur.sled)!.posture;
    if (s) { sled.seat.add(capy.root); capy.setHands(sled.handL, sled.handR); } else { holder.add(capy.root); capy.setHands(null, null); } capy.root.position.set(0, 0, 0);
  };
  seat();
  return {
    scene: d.scene, camera: d.camera, look: { exposure: 1.42, bloom: 0.45, vignette: 0.2, saturation: 1.12 },
    update(dt, time) {
      t += dt; k = Math.min(1, k + dt / 0.9); const e = smooth(k), s = mode === 'sled' ? e : mode === 'track' ? 1 : 1 - e, c = d.camera;
      pop = Math.max(0, pop - dt * 3.4); joy = Math.max(0, joy - dt); slide = Math.min(1, slide + dt * 4.2); if (hop >= 0) { hop += dt * 2.6; if (hop >= 1) hop = -1; }
      spin += dt * (mode === 'sled' ? 0.42 : 0); const face = mode === 'capy' ? -0.18 + Math.sin(t * 0.35) * 0.32 : spin; table.rotation.y += Math.atan2(Math.sin(face - table.rotation.y), Math.cos(face - table.rotation.y)) * Math.min(1, dt * 4);
      const y = hop >= 0 ? Math.sin(hop * Math.PI) * 0.24 : 0, q = 1 + Math.sin(pop * Math.PI) * 0.07; holder.position.set((1 - smooth(slide)) * 3.2 * dir, TOP + y, 0); holder.scale.setScalar(q);
      pose.bounce = hop > 0.75 ? 0.5 : pop * 0.35; pose.celebrate = Math.min(1, joy * 1.4); pose.lookYaw = Math.sin(t * 0.4) * 0.25 - (mode === 'capy' ? table.rotation.y * 0.6 : 0); pose.speed = 0.05; pose.steer = mode === 'sled' ? Math.sin(t * 0.8) * 0.25 : 0; pose.lean = pose.steer;
      sled.update(dt, { speed: 0.05, steer: pose.steer, drift: 0, air: 0, bounce: pose.bounce * 0.6, boosters: 0, time }); capy.update(dt, pose);
      // the menu covers one side: the subject sits in the free half
      const dist = 6.1 + s * 1.3, off = 1.42 * (1 - s) - 0.62 * s, ly = 0.86 + s * 0.12; c.position.set(-off + Math.sin(t * 0.2) * 0.1 + s * 0.5, 1.6 + s * 0.85, dist); c.lookAt(-off, ly - s * 0.32, 0); const f = 30 + s * 3; if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); } d.update(dt, time);
    },
    choose(c) {
      const o = cur; cur = structuredClone(c); if (c.capy !== o.capy) { capy.setCapy(c.capy); sled.setDriver(c.capy); pop = 1; d.fx.landing(0, TOP, 0.3, 0.35, 'powder'); } if (JSON.stringify(c.outfit) !== JSON.stringify(o.outfit)) { capy.setOutfit(c.outfit); pop = 1; }
      if (c.sled !== o.sled) { const a = SLEDS.findIndex(q => q.id === o.sled), b = SLEDS.findIndex(q => q.id === c.sled); dir = Math.sign(b - a) || 1; sled.setSled(c.sled); slide = 0; pop = 0.8; if (mode === 'sled') seat(); }
    },
    view(v) { if (v === mode) return; mode = v; k = 0; spin = table.rotation.y; seat(); pop = 1; },
    react(kind) { if (kind === 'hop') hop = 0; else if (kind === 'ready') { hop = 0; joy = 1.2; capy.react('happy'); } else { pop = 1; capy.react(kind === 'color' ? 'nod' : 'happy'); } },
    dispose() { capy.dispose(); sled.dispose(); wood.dispose(); snow.geometry.dispose(); (snow.material as THREE.Material).dispose(); d.dispose(); },
  };
}
const LOG = new THREE.CapsuleGeometry(0.11, 0.42, 5, 16); LOG.rotateZ(Math.PI / 2);
/** Dark bark with long cracks. */
function grain(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), W = c.width = 256, H = c.height = 256, g = c.getContext('2d') as CanvasRenderingContext2D; let q = 7; const r = (): number => (q = (q * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#5b3820'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 520; i++) { const x = r() * W, y = r() * H, l = 20 + r() * 90, w = 0.8 + r() * 2.6, v = r(); g.strokeStyle = v < 0.45 ? `rgba(28,15,8,${0.25 + r() * 0.5})` : v < 0.8 ? `rgba(122,82,50,${0.2 + r() * 0.4})` : `rgba(168,128,88,${0.12 + r() * 0.25})`; g.lineWidth = w; for (const o of [0, -H, H]) { g.beginPath(); g.moveTo(x + r() * 3, y + o); g.bezierCurveTo(x + r() * 8 - 4, y + o + l * 0.3, x + r() * 8 - 4, y + o + l * 0.7, x + r() * 6 - 3, y + o + l); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); t.anisotropy = 4; return t;
}
