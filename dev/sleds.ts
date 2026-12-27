// Preview for sleds and items. URL: ?id=classic&view=behind|quarter|front|side|close|top &line=1 (all six) &items=1 &item=rpg
// &t=2 frozen time &lod=1 &steer= &drift= &bounce= &boost=1 &driver=1 (stand-in the size of a capybara) &spin=1 &info=1 &sky=0
import * as THREE from 'three';
import { SLEDS, type SledId } from '../src/shared/roster';
import { SledView, loadSleds } from '../src/render/sled/SledView';
import { loadItems, makeItem, createCrateMesh, updateItemMaterials, type ItemModelId } from '../src/render/items/ItemModels';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => q.has(k) ? Number(q.get(k)) : d;
const W = innerWidth, H = innerHeight, base = import.meta.env.BASE_URL;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(num('dpr', 1)); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = num('exp', 0.95); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(num('fov', 42), W / H, 0.05, 200);

// sky dome: used as background and, blurred, as the environment map
const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 s; void main(){ vec3 n = normalize(d); float h = n.y; vec3 c = mix(vec3(.62,.74,.92), vec3(.10,.24,.55), smoothstep(0., .7, h)); c = mix(c, vec3(1.,.80,.60), exp(-abs(h)*7.) * (.35 + .65 * max(dot(n, normalize(vec3(-.62,.1,-.62))), 0.)) * .8);
    c = mix(c, vec3(.60,.70,.86), smoothstep(.01, -.05, h)); float m = max(dot(n, normalize(s)), 0.); c += vec3(1.,.72,.42) * (pow(m, 90.) * 2. + pow(m, 900.) * 40.); gl_FragColor = vec4(c, 1.); }`, uniforms: { s: { value: new THREE.Vector3(-0.62, 0.42, -0.45) } } }));
const env = new THREE.Scene(); env.add(sky); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(env, 0.02).texture; scene.environmentIntensity = 0.75; scene.add(sky);
const sun = new THREE.DirectionalLight(0xffd2a0, 4.2); sun.position.set(-6.2, 5.0, -4.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const S = q.has('line') || q.has('items') ? 7 : 2.6; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 24 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.015; sun.shadow.radius = 3; scene.add(sun, new THREE.HemisphereLight(0x9cc4ff, 0xdfe8f5, 0.55));

// snowy floor with soft bumps
const g = new THREE.PlaneGeometry(60, 60, 200, 200); g.rotateX(-Math.PI / 2); const P = g.attributes.position;
for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), d = Math.hypot(x, z); P.setY(i, (Math.sin(x * 0.7 + 1) * Math.cos(z * 0.6) * 0.16 + Math.sin(x * 2.1 + z * 1.3) * 0.03) * Math.min(1, Math.max(0, (d - 4) / 8))); } g.computeVertexNormals();
const nT = (() => { const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d')!, im = x.createImageData(n, n); const hs = new Float32Array(n * n); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 900; k++) { const cx = rnd() * n, cy = rnd() * n, R = 2 + rnd() * 12, a = (rnd() - 0.5) * R * 0.25; for (let j = -R | 0; j <= R; j++) for (let i = -R | 0; i <= R; i++) { const d = Math.hypot(i, j) / R; if (d < 1) hs[((cy + j + n) % n | 0) * n + ((cx + i + n) % n | 0)] += a * (1 - d * d) ** 2; } } for (let i = 0; i < n * n; i++) { const X = i % n, Y = i / n | 0, dx = hs[Y * n + (X + 1) % n] - hs[i], dy = hs[((Y + 1) % n) * n + X] - hs[i]; const l = Math.hypot(dx, dy, 1); im.data.set([(-dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i * 4); } x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.anisotropy = 8; return t; })();
const floor = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe4ebf5, roughness: 0.82, normalMap: nT, normalScale: new THREE.Vector2(0.7, 0.7) })); floor.receiveShadow = true; scene.add(floor);

/** Rough volume of the driver: checks room, seat height and readability until the real capybara is there. */
function dummy(posture: string): THREE.Object3D {
  const o = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.95 }), add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.x = rx; k.castShadow = k.receiveShadow = true; o.add(k); return k; };
  const lean = posture === 'crouch' ? 0.75 : posture === 'low' ? -0.35 : 0.1; const b = new THREE.Group(); b.rotation.x = lean; b.position.y = 0.12; o.add(b);
  const torso = add(new THREE.CapsuleGeometry(0.33, 0.28, 8, 20), 0, 0.36, 0); torso.scale.z = 0.88; b.add(torso); const hd = add(new THREE.CapsuleGeometry(0.19, 0.24, 6, 16), 0, 0.94, 0.12, 1.35 - lean); b.add(hd); for (const s of [-1, 1]) { const e = add(new THREE.SphereGeometry(0.06, 10, 8), s * 0.14, 1.09, -0.02); b.add(e); const l = add(new THREE.CapsuleGeometry(0.105, 0.38, 5, 12), s * 0.2, 0.13, 0.36, 1.5); l.castShadow = true; }
  return o;
}

const ids = SLEDS.map(s => s.id), t0 = num('t', 2);
const pose = { speed: num('speed', 0), steer: num('steer', 0), drift: num('drift', 0), air: num('air', 0), bounce: num('bounce', 0), boosters: num('boost', 0), time: t0 };
const views: SledView[] = [];
function place(id: SledId, x: number, z = 0): SledView {
  const v = new SledView(sleds, id, { lod: num('lod', 0) as 0 | 1 }); v.root.position.set(x, 0, z); if (q.has('driver')) v.seat.add(dummy(SLEDS.find(s => s.id === id)!.posture)); scene.add(v.root); views.push(v); return v;
}
const look = (p: [number, number, number], a: [number, number, number], fov?: number) => { cam.position.set(...p); cam.lookAt(...a); if (fov && !q.has('fov')) { cam.fov = fov; cam.updateProjectionMatrix(); } };
const VIEWS: Record<string, () => void> = {
  behind: () => look([0, 2.2, -5.4], [0, 0.85, 1.2], 55), quarter: () => look([-2.5, 1.7, -3.3], [0, 0.5, 0], 36), quarter2: () => look([2.5, 1.7, -3.3], [0, 0.5, 0], 36), front: () => look([2.3, 1.6, 3.4], [0, 0.5, 0], 36), side: () => look([-4.4, 1.0, 0], [0, 0.5, 0], 34), top: () => look([0.01, 5, -0.4], [0, 0, 0], 32), close: () => look([-1.15, 1.25, -1.9], [0, 0.45, -0.3], 38), rear: () => look([0, 1.2, -3.1], [0, 0.5, 0], 38),
};
let sleds: Awaited<ReturnType<typeof loadSleds>>;
const spin: THREE.Object3D[] = [];
async function main(): Promise<void> {
  if (q.has('item') || q.has('items') || q.has('crates')) await loadItems(base);
  if (!q.has('item') && !q.has('items')) sleds = await loadSleds(base);
  if (q.has('item')) {
    const id = q.get('item') as ItemModelId, o = id === 'crate' ? createCrateMesh(1) : makeItem(id, num('lod', 0) as 0 | 1); scene.add(o); const bb = new THREE.Box3().setFromObject(o), c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3()).length();
    if (id === 'crate') { const m = new THREE.Matrix4().makeRotationY(num('ry', 0.6)); m.setPosition(0, 1.0, 0); (o as THREE.InstancedMesh).setMatrixAt(0, m); (o as THREE.InstancedMesh).computeBoundingSphere(); c.set(0, 1, 0); s; } else if (id !== 'hotspring') { o.position.y = 0.45 - bb.min.y; c.y += o.position.y; }
    const a = num('az', 2.5), el = num('el', 0.35), D = (id === 'crate' ? 1.9 : s) * num('zoom', 1.5); cam.position.set(c.x + Math.sin(a) * Math.cos(el) * D, c.y + Math.sin(el) * D, c.z + Math.cos(a) * Math.cos(el) * D); cam.lookAt(c); cam.fov = 34; cam.updateProjectionMatrix(); floor.position.y = 0; spin.push(o);
  } else if (q.has('items')) {
    const L: ItemModelId[] = ['rpg', 'rocket', 'grenade', 'boosters', 'harpoon', 'hook', 'yuzu', 'mate', 'horn']; L.forEach((id, i) => { const o = makeItem(id, num('lod', 0) as 0 | 1); o.position.set((i % 5 - 2) * 1.25, i < 5 ? 0.45 : 1.5, i < 5 ? -0.6 : 0.6); o.rotation.y = -2.3; scene.add(o); spin.push(o); });
    const h = makeItem('hotspring'); h.position.set(2.6, 0, 3.6); scene.add(h); const c = createCrateMesh(5), m = new THREE.Matrix4(); for (let i = 0; i < 5; i++) { m.makeRotationY(i * 0.7 + 0.3); m.setPosition(-5 + i * 1.75, 1.05, 5.6); c.setMatrixAt(i, m); } scene.add(c); look([0, 2.6, -6.6], [0, 0.7, 1.2], 44);
  } else if (q.has('line')) {
    ids.forEach((id, i) => { place(id, (2 - i) * 2.05 + 1.02 - 0); }); if (q.get('view') === 'front') look([1, 2.6, 10], [0, 0.6, 0], 44); else look([0, 2.9, -10.2], [0, 0.6, 0], 46);
  } else { place((q.get('id') as SledId) ?? 'classic', 0); (VIEWS[q.get('view') ?? 'quarter'] ?? VIEWS.quarter)(); if (q.has('spin')) spin.push(views[0].root); }
  if (q.has('crates')) { const c = createCrateMesh(4), m = new THREE.Matrix4(); for (let i = 0; i < 4; i++) { m.makeRotationY(i + 0.4); m.setPosition(-3 + i * 2, 1.1, 7); c.setMatrixAt(i, m); } scene.add(c); }
  let time = t0; const frame = (dt: number) => { pose.time = time; updateItemMaterials(time); for (const v of views) v.update(dt, pose); r.render(scene, cam); };
  // settle the springs, then freeze unless ?run=1
  for (let i = 0; i < 90; i++) for (const v of views) v.update(1 / 60, pose);
  frame(1 / 60);
  if (q.has('info')) document.getElementById('i')!.textContent = `calls ${r.info.render.calls} tris ${r.info.render.triangles} geo ${r.info.memory.geometries} tex ${r.info.memory.textures}`;
  (window as unknown as { READY: boolean }).READY = true; Object.assign(window, { scene, cam, renderer: r, views, THREE, frame });
  if (q.has('run')) { let l = performance.now(); const go = (n: number) => { const dt = (n - l) / 1000; l = n; time += dt; if (q.has('spin')) for (const s of spin) s.rotation.y += dt * 0.6; frame(dt); requestAnimationFrame(go); }; requestAnimationFrame(go); }
}
main().catch(e => { console.error(e); document.getElementById('i')!.textContent = String(e?.stack ?? e); (window as unknown as { READY: boolean; ERR: string }).READY = true; });
