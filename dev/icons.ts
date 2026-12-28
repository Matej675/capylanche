// Icon studio: renders the real models on a transparent background. tools/icons.cjs calls window.icon() for every picture.
// window.yeti() is a turntable for the yeti on snow.
import * as THREE from 'three';
import { capy as capyDef, type CapyId, type ColorId, type HatId, type ItemId, type ScarfId, type SledId } from '../src/shared/roster';
import { CapybaraView, loadCapybaras } from '../src/render/capybara/CapybaraView';
import { defaultPose } from '../src/render/capybara/types';
import { loadSleds, SledView } from '../src/render/sled/SledView';
import { loadItems, makeItem, setGrenadeLamp, type ItemModelId } from '../src/render/items/ItemModels';
import { tickHotWater } from '../src/render/items/hotWater';
import { loadYeti, YetiView, type YetiPose } from '../src/render/yeti/YetiView';

type V3 = [number, number, number];
interface Shot { kind: 'item' | 'sled' | 'capy' | 'head' | 'hat' | 'scarf' | 'none'; id: string; w: number; h: number; hat?: HatId; color?: ColorId }
interface YetiShot { phase: YetiPose['phase']; t: number; speed?: number; yaw?: number; w?: number; h?: number; level?: 0 | 1 | 2; dist?: number; look?: number; up?: number; fov?: number; cells?: number; step?: number }
declare global { interface Window { ready: boolean; icon: (s: Shot) => string; yeti: (s: YetiShot) => string } }
window.ready = false;
let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: true }), canvas = renderer.domElement; document.body.append(canvas);
renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

/** Soft boxes on a dark blue room, seen only in reflections and as fill light. */
function studio(): THREE.Texture {
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.34, .40, .52), side: THREE.BackSide })));
  const box = (p: V3, w: number, h: number, c: V3): void => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); s.add(m); };
  box([-9, 10, 8], 10, 7, [6.5, 5.9, 5.0]); box([11, 4, -7], 4, 12, [2.6, 4.2, 6.5]); box([-12, 3, -8], 3, 10, [1.5, 2.2, 3.4]); box([6, -1, 13], 8, 4, [.9, .8, .75]); box([0, -12, 0], 24, 24, [.55, .5, .46]);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture; p.dispose(); return t;
}
const scene = new THREE.Scene(); scene.environment = studio(); scene.environmentIntensity = .75;
const key = new THREE.DirectionalLight('#fff0dc', 2.7), rim = new THREE.DirectionalLight('#9fd0ff', 3.0), rim2 = new THREE.DirectionalLight('#8fb6ff', 1.1); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.normalBias = .01; key.shadow.bias = -.0004; scene.add(key, key.target, rim, rim.target, rim2, rim2.target);
const cam = new THREE.PerspectiveCamera(24, 1, .05, 100), stage = new THREE.Group(); scene.add(stage);
const capys = loadCapybaras('/'), sleds = loadSleds('/'), items = loadItems('/'), yeti = loadYeti('/');
const [capyA, sledA] = await Promise.all([capys, sleds, items, yeti]);

const out = document.createElement('canvas'), g2 = out.getContext('2d')!;
const SS = 3;
/** Camera direction by yaw/pitch (degrees) around a point; lights follow the camera. */
function aim(c: THREE.Vector3, yaw: number, pitch: number, dist: number, size: number): void {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180; cam.position.set(c.x + Math.sin(y) * Math.cos(p) * dist, c.y + Math.sin(p) * dist, c.z + Math.cos(y) * Math.cos(p) * dist); cam.lookAt(c); cam.near = Math.max(.02, dist - size * 4); cam.far = dist + size * 6; cam.updateMatrixWorld(true);
  const put = (l: THREE.DirectionalLight, x: number, h: number, z: number): void => { l.position.set(x, h, z).multiplyScalar(size * 3).applyQuaternion(cam.quaternion).add(c); l.target.position.copy(c); l.target.updateMatrixWorld(); };
  put(key, -.75, .85, .75); put(rim, .95, .45, -.85); put(rim2, -.95, .15, -.7); const k = key.shadow.camera; k.left = k.bottom = -size * 1.3; k.right = k.top = size * 1.3; k.near = .01; k.far = size * 8; k.updateProjectionMatrix();
}
function render(w: number, h: number): void { renderer.setPixelRatio(1); renderer.setSize(w * SS, h * SS); cam.aspect = w / h; cam.updateProjectionMatrix(); renderer.render(scene, cam); }
/** Moves the picture frame so that everything visible fills it with a margin. */
function fit(w: number, h: number, margin = .06): void {
  cam.clearViewOffset(); render(w, h); const W = w * SS, H = h * SS, t = document.createElement('canvas'); t.width = W; t.height = H; const c = t.getContext('2d', { willReadFrequently: true })!; c.drawImage(canvas, 0, 0); const d = c.getImageData(0, 0, W, H).data;
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = 1 - 2 * margin, vw = Math.max((x1 - x0) / m, (y1 - y0) / m * w / h), vh = vw * h / w; cam.setViewOffset(W, H, (x0 + x1) / 2 - vw / 2, (y0 + y1) / 2 - vh / 2, vw, vh);
}
function clear(): void { stage.clear(); stage.rotation.set(0, 0, 0); cam.clearViewOffset(); renderer.clippingPlanes = []; cam.fov = 24; }
const centre = (o: THREE.Object3D): { c: THREE.Vector3; r: number } => { o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()); return { c, r: b.getSize(new THREE.Vector3()).length() / 2 }; };

/** Yaw and pitch of the camera and rotation of each item model, so that its silhouette reads best. */
const ITEM: Record<ItemId, { model: ItemModelId; yaw: number; pitch: number; rot: V3 }> = {
  rpg: { model: 'rpg', yaw: 58, pitch: 14, rot: [-.80, 0, 0] }, grenade: { model: 'grenade', yaw: 28, pitch: 12, rot: [0, 0, -.22] }, boosters: { model: 'boosters', yaw: 46, pitch: 20, rot: [-.85, 0, 0] },
  harpoon: { model: 'hook', yaw: 66, pitch: 12, rot: [-.80, 0, 0] }, hotspring: { model: 'hotspring', yaw: 20, pitch: 42, rot: [0, 0, 0] }, yuzu: { model: 'yuzu', yaw: 24, pitch: 20, rot: [0, 0, .12] }, mate: { model: 'mate', yaw: 24, pitch: 18, rot: [0, 0, .08] }, yeti: { model: 'horn', yaw: 62, pitch: 12, rot: [-.35, 0, 0] },
};
function under(w: number, h: number, id: string): void {
  if (id !== 'yuzu') return; const g = g2.createRadialGradient(w / 2, h / 2, w * .20, w / 2, h / 2, w * .5); g.addColorStop(0, 'rgba(255,226,110,.95)'); g.addColorStop(.55, 'rgba(255,196,60,.42)'); g.addColorStop(1, 'rgba(255,180,40,0)'); g2.fillStyle = g; g2.fillRect(0, 0, w, h);
}
function over(w: number, h: number, id: string): void {
  if (id !== 'hotspring') return; g2.save(); g2.lineCap = 'round'; g2.filter = `blur(${w * .012}px)`;
  for (const [x, s, l, r] of [[.33, 1, .30, .05], [.52, -1, .40, .06], [.69, 1, .28, .048]] as const) for (let i = 0; i < 40; i++) { const t = i / 39, y = .56 - l * t; g2.fillStyle = `rgba(255,255,255,${.34 * Math.sin(Math.PI * Math.min(1, t * 1.02 + .03))})`; g2.beginPath(); g2.arc((x + s * .045 * Math.sin(t * 6.6)) * w, y * h, r * w * (.65 + .5 * t) * .62, 0, 7); g2.fill(); }
  g2.restore();
}

const views = new Map<string, CapybaraView>();
function capyOn(id: CapyId, hat: HatId, scarf: ScarfId, col = capyDef(id).outfit.color): CapybaraView {
  const k = `${id}${hat}${scarf}${col}`; let v = views.get(k); if (!v) { if (views.size > 24) { for (const o of views.values()) o.dispose(); views.clear(); } v = new CapybaraView(capyA, id, { hat, scarf, color: col }, { lod: 0, shells: 11 }); views.set(k, v); const p = { ...defaultPose(), mode: 'stand' as const }; for (let i = 0; i < 50; i++) { v.root.updateMatrixWorld(true); v.update(1 / 60, p); } }
  stage.add(v.root); v.root.updateMatrixWorld(true); return v;
}

window.icon = s => {
  clear(); renderer.toneMappingExposure = 1.12; scene.environmentIntensity = .8; const { w, h } = s; let mask: 'none' | 'bust' | 'soft' = 'none'; g2.globalCompositeOperation = 'source-over'; out.width = w; out.height = h; g2.imageSmoothingQuality = 'high';
  if (s.kind === 'none') { g2.strokeStyle = '#7a4a2a'; g2.lineWidth = w * .085; g2.lineCap = 'round'; g2.beginPath(); g2.arc(w / 2, h / 2, w * .36, 0, 7); g2.moveTo(w * (.5 - .2546), h * (.5 - .2546)); g2.lineTo(w * (.5 + .2546), h * (.5 + .2546)); g2.stroke(); return out.toDataURL('image/webp', .92); }
  if (s.kind === 'item') {
    const id = s.id as ItemId, I = ITEM[id], o = new THREE.Group(); setGrenadeLamp(1); tickHotWater(3.2);
    if (id === 'boosters') for (const x of [-1, 1]) { const b = makeItem('boosters'), k = centre(b); b.position.x = x * new THREE.Box3().setFromObject(b).getSize(new THREE.Vector3()).x * .56 - k.c.x; o.add(b); }
    else if (id === 'yeti') {
      const y = new YetiView(2); for (let i = 0; i < 30; i++) y.update(1 / 60, { phase: 'horn', t: 1, speed: 0 }); for (const b of ['upperL', 'upperR']) y.root.getObjectByName(b)!.scale.setScalar(.001); const f = new THREE.Group(); f.add(y.root); y.root.scale.setScalar(.2); y.root.position.set(0, 0, 0); f.rotation.y = .3;
      o.add(f); y.root.updateMatrixWorld(true); const hd = y.root.getObjectByName('head')!.getWorldPosition(new THREE.Vector3()); const pl = (x: number, y: number, z: number, d: number): THREE.Plane => { const n = new THREE.Vector3(x, y, z).normalize(); return new THREE.Plane(n, d - n.dot(hd)); }; renderer.clippingPlanes = [pl(0, 1, .55, .065), pl(1, .75, 0, .155), pl(-1, .75, 0, .19)];
      const horn = makeItem('horn'), k = centre(horn); horn.position.sub(k.c); const hg = new THREE.Group(); hg.add(horn); hg.scale.setScalar(.20 / k.r); hg.rotation.set(-.35, 1.15, 0); hg.position.set(hd.x + .06, hd.y - .09, hd.z + .36); o.add(hg);
      stage.add(o); const c = new THREE.Vector3(hd.x, hd.y + .02, hd.z); aim(c, 6, 4, 3, .5); fit(w, h, .03); render(w, h); g2.drawImage(canvas, 0, 0, w, h); return out.toDataURL('image/webp', .92);
    } else if (id === 'harpoon') {   // the barbed head and its coiled rope: with stock and barrel the small picture looked like a rifle
      const hook = makeItem('hook'), pts: THREE.Vector3[] = [], c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; g.fillStyle = '#d8a35c'; g.fillRect(0, 0, 32, 32); g.strokeStyle = '#7d4f24'; g.lineWidth = 7; for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 32 - 16, 32); g.lineTo(i * 32 + 16, 0); g.stroke(); }
      hook.scale.setScalar(2.0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(46, 1);
      const R = .25, z0 = -.86; pts.push(new THREE.Vector3(0, 0, z0 + .06)); for (let i = 0; i <= 44; i++) { const a = i / 44 * Math.PI * 6.55, r = R * (1.22 - .42 * i / 44); pts.push(new THREE.Vector3(-.05 + i / 44 * .22, -R + Math.cos(a) * r, z0 - .05 - Math.sin(a) * r)); }  
      o.add(hook, new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 300, .055, 12), new THREE.MeshStandardMaterial({ map: t, roughness: .8 })));
    } else o.add(makeItem(I.model));
    o.rotation.set(...I.rot); stage.add(o); const k = centre(o); aim(k.c, I.yaw, I.pitch, k.r * 5, k.r); fit(w, h, id === 'yuzu' ? .14 : .06); if (id === 'hotspring') { fit(w, h, .04); }
  } else if (s.kind === 'sled') {
    const v = new SledView(sledA, s.id as SledId, { lod: 0 }), p = { speed: 0, steer: .0, drift: 0, air: 0, bounce: 0, boosters: 0, time: 1.5 }; for (let i = 0; i < 40; i++) v.update(1 / 60, p); stage.add(v.root); const k = centre(v.root); aim(k.c, 48, 22, k.r * 5, k.r); fit(w, h);
  } else {
    const wear = s.kind === 'hat' || s.kind === 'scarf', id = (wear ? 'miso' : s.id) as CapyId, d = capyDef(id), v = s.kind === 'hat' ? capyOn(id, s.id as HatId, 'none') : s.kind === 'scarf' ? capyOn(id, 'none', s.id as ScarfId) : capyOn(id, s.hat ?? d.outfit.hat, s.kind === 'head' ? 'none' : d.outfit.scarf, s.color), S = d.scale;
    const t = v.headTop.parent!.getWorldPosition(new THREE.Vector3()); t.y += .28 * S;  renderer.toneMappingExposure = 1.75; scene.environmentIntensity = 1.15; const at = (y: number, z: number, size: number, yaw: number, pitch: number): void => { const c = new THREE.Vector3(t.x, t.y + y * S, t.z + z * S); aim(c, yaw, pitch, 4, .8); cam.fov = 2 * Math.atan(size * S / 2 / 4) * 180 / Math.PI; };
    if (s.kind === 'capy') { at(-.25, .10, 1.06, 32, 8); mask = 'bust'; }
    else if (s.kind === 'head') { renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, .42).normalize(), -(new THREE.Vector3(0, 1, .42).normalize().dot(new THREE.Vector3(t.x, t.y - .30 * S, t.z))))]; at(-.1, .12, 1, 34, 7); fit(w, h, .05); }
    else {   // hats and scarves on their own: a small picture has to show the shape, not the fur around it
      const q = v as unknown as { skin: THREE.Object3D; shell: THREE.Object3D }; q.skin.visible = q.shell.visible = false; if (s.kind === 'hat') at(.05, .02, .8, s.id === 'goggles' ? 8 : 34, s.id === 'goggles' ? 4 : 14); else if (s.id === 'long') at(-.52, -.05, 1.3, 138, 10); else at(-.42, .06, 1.1, 30, 16); fit(w, h, .03);
    }
  }
  render(w, h); g2.clearRect(0, 0, w, h); under(w, h, s.kind === 'item' ? s.id : ''); g2.drawImage(canvas, 0, 0, w, h); over(w, h, s.kind === 'item' ? s.id : '');
  if (mask !== 'none') { g2.globalCompositeOperation = 'destination-in'; const g = mask === 'bust' ? g2.createLinearGradient(0, h * .80, 0, h) : g2.createRadialGradient(w / 2, h / 2, w * .40, w / 2, h / 2, w * .5); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = g; g2.fillRect(0, 0, w, h); }
  return out.toDataURL('image/webp', .92);
};

// ---- yeti preview
const snow = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#dfe8f4', roughness: .9 })); snow.receiveShadow = true;
window.yeti = s => {
  clear(); const w = s.w ?? 480, h = s.h ?? 480, n = s.cells ?? 1; out.width = w * n; out.height = h; scene.add(snow); scene.background = new THREE.Color('#a9c0dd'); const y = new YetiView(s.level ?? 2); stage.add(y.root); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const sun = key.color.clone(); key.color.set('#ffd9ab'); let t = s.phase === 'chase' ? 0 : s.t - .3; if (s.phase !== 'chase') for (let i = 0; i < 70; i++) y.update(1 / 60, { phase: 'chase', t: 2, speed: s.speed ?? 1 }); let steps = 0;
  for (let i = 0; i < n; i++) { const to = s.t + i * (s.step ?? .1); while (t < to) { t += 1 / 60; if (t > 0 && y.update(1 / 60, { phase: s.phase, t, speed: s.speed ?? 1 })) steps++; }
    const c = new THREE.Vector3(0, s.look ?? 2.4, .2); aim(c, s.yaw ?? 30, s.up ?? 4, s.dist ?? 16, 4); cam.fov = s.fov ?? 22; const q = new THREE.Vector3(-7, 7, 6); key.position.copy(c).addScaledVector(q, 2); key.shadow.camera.left = key.shadow.camera.bottom = -5; key.shadow.camera.right = key.shadow.camera.top = 5; key.shadow.camera.far = 60; key.shadow.camera.updateProjectionMatrix(); render(w, h); g2.drawImage(canvas, i * w, 0, w, h); }
  key.color.copy(sun); scene.remove(snow); scene.background = null; renderer.toneMapping = THREE.NeutralToneMapping; y.dispose(); console.log('yeti steps', steps); return out.toDataURL('image/jpeg', .9);
};
window.ready = true;
