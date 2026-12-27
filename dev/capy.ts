// Preview of the capybaras. URL: ?capy=miso&hat=bobble&scarf=long&color=cherry&view=tq&pose=ride&t=2&shells=9&lod=0&speed=1&check=1
import * as THREE from 'three';
import { CAPYS, COLORS, HATS, SCARVES, capy as capyDef, type CapyId, type ColorId, type HatId, type Outfit, type ScarfId } from '../src/shared/roster';
import { CapybaraView, loadCapybaras } from '../src/render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../src/render/capybara/types';

const Q = new URLSearchParams(location.search), num = (k: string, d: number) => (Q.has(k) ? +Q.get(k)! : d), str = (k: string, d: string) => Q.get(k) ?? d;
declare global { interface Window { READY: boolean; REPORT: unknown; VIEWS: CapybaraView[]; THREE_: typeof THREE; STEP: (n: number) => void } }
window.READY = false;
let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);   // same picture every time

const W = innerWidth, H = innerHeight, renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(num('dpr', 1)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = num('exp', 1.0);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement);

const scene = new THREE.Scene(); scene.background = new THREE.Color('#b9cbe2'); scene.fog = new THREE.Fog('#c4d3e6', 14, 60);
const SUN = new THREE.Vector3(num('sx', -6), num('sy', 5.2), num('sz', 5.5));
function env(): THREE.Texture {
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(20, 48, 24);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { d: { value: SUN.clone().normalize() } }, vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; uniform vec3 d; void main(){vec3 n=normalize(p); vec3 sky=mix(vec3(.62,.74,.90),vec3(.20,.38,.72),clamp(n.y*1.3,0.,1.)); vec3 snow=vec3(.72,.76,.84); vec3 c=n.y<0.?snow*.8:sky; float hz=smoothstep(.12,0.,abs(n.y-.02)); c=mix(c,vec3(.95,.86,.76),hz*.5); float s=max(dot(n,d),0.); c+=vec3(1.,.78,.5)*(pow(s,350.)*30.+pow(s,8.)*.25); gl_FragColor=vec4(c,1.);}' });
  s.add(new THREE.Mesh(g, m)); const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
scene.environment = env(); scene.environmentIntensity = .55;
scene.add(new THREE.HemisphereLight('#a8c6f2', '#dfe6f2', .9));
const sun = new THREE.DirectionalLight('#ffd9ab', 3.4); sun.position.copy(SUN); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; const sr = num('sr', 3); Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: .5, far: 30 }); scene.add(sun, sun.target);
const gm = new THREE.PlaneGeometry(80, 80, 200, 200); gm.rotateX(-Math.PI / 2); { const p = gm.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, .10 * Math.sin(x * .7 + 1) * Math.cos(z * .5) * Math.min(1, Math.hypot(x, z) / 5) + .02 * Math.sin(x * 3.1) * Math.sin(z * 2.7) * Math.min(1, Math.hypot(x, z) / 3)); } gm.computeVertexNormals(); }
const ground = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ color: '#e9eff8', roughness: .85 })); ground.receiveShadow = true; scene.add(ground);

const cam = new THREE.PerspectiveCamera(30, W / H, .05, 200);
/** ?posture=low or crouch puts any pose on another kind of sled. */
const P = (o: Partial<DriverPose>): DriverPose => ({ ...defaultPose(), posture: (new URLSearchParams(location.search).get('posture') ?? 'sit') as DriverPose['posture'], ...o }), sp = num('speed', 0);
const POSES: Record<string, () => DriverPose> = {
  ride: () => P({ speed: sp }), low: () => P({ posture: 'low', speed: sp }), crouch: () => P({ posture: 'crouch', speed: sp }), left: () => P({ steer: -1, lean: -1, speed: 1 }), right: () => P({ steer: 1, lean: 1, speed: 1 }), driftL: () => P({ steer: -1, lean: -.7, drift: -1, speed: 1 }), driftR: () => P({ steer: 1, lean: .7, drift: 1, speed: 1 }),
  air: () => P({ air: 1, speed: 1 }), boost: () => P({ tuck: 1, speed: 1.5 }), aim: () => P({ aim: 1, speed: 1 }), sip: () => P({ sipT: num('k', .5) }), horn: () => P({ hornT: num('k', .5) }), throw: () => P({ throwT: num('k', .2) }), hit: () => P({ hit: 1 }), wave: () => P({ wave: 1 }), glare: () => P({ angry: 1, lookYaw: .5 }), duck: () => P({ duck: 1 }), celebrate: () => P({ mode: 'stand', celebrate: 1 }), sad: () => P({ mode: 'stand', sad: 1 }), stand: () => P({ mode: 'stand' }), hotspring: () => P({ mode: 'hotspring' }), crowd: () => P({ mode: 'crowd' }), singed: () => P({ singed: 1 }), look: () => P({ lookYaw: .9, lookPitch: .1 }), sit: () => P({}),
};
for (let i = 0; i < 6; i++) POSES['trick' + i] = () => P({ air: 1, trick: i, trickT: num('k', .5), speed: 1 });

/** A plain sled stand-in: seat, foot rest and a handle bar where the paws belong. */
function dummySled(scale: number): THREE.Group {
  const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: .7 }), add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => { const m = new THREE.Mesh(geo, wood); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; g.add(m); };
  for (const x of [-.24, 0, .24]) add(new THREE.BoxGeometry(.2, .035, 1.5), x, -.02, .22); for (const x of [-.32, .32]) { add(new THREE.BoxGeometry(.04, .05, 1.7), x, -.24, .22); for (const z of [-.3, .3, .8]) add(new THREE.BoxGeometry(.035, .2, .05), x, -.13, z); }
  const bar = new THREE.CylinderGeometry(.018, .018, .62, 12); bar.rotateZ(Math.PI / 2); add(bar, 0, GRIP.y * scale, GRIP.z * scale); return g;
}
const GRIP = new THREE.Vector3(.17, .40, .55);

async function main(): Promise<void> {
  const assets = await loadCapybaras('/'), view = str('view', 'tq'), poseName = str('pose', 'ride'), lod = num('lod', 0) as 0 | 1, shells = num('shells', 9), t = num('t', 2.2);
  const views: CapybaraView[] = []; window.VIEWS = views; window.THREE_ = THREE;
  const add = (id: CapyId, o: Outfit | null, x: number, z: number, pose = poseName, yaw = 0, y = 0): CapybaraView => {
    const d = capyDef(id), out: Outfit = o ?? { hat: str('hat', d.outfit.hat) as HatId, scarf: str('scarf', d.outfit.scarf) as ScarfId, color: str('color', d.outfit.color) as ColorId }, v = new CapybaraView(assets, id, out, { lod, shells });
    const p = (POSES[pose] ?? POSES.ride)(), ride = p.mode === 'sled', g = new THREE.Group(); g.position.set(x, ride ? .27 + y : y, z); g.rotation.y = yaw; g.add(v.root); scene.add(g);
    if (p.mode === 'hotspring') { g.position.y = -.62 * d.scale + .02; }
    if (ride && !Q.has('nosled')) { const s = dummySled(d.scale); if (p.air > 0) { g.position.y += .8; } g.add(s); v.setHands(new THREE.Vector3(GRIP.x, GRIP.y, GRIP.z).multiplyScalar(d.scale), new THREE.Vector3(-GRIP.x, GRIP.y, GRIP.z).multiplyScalar(d.scale)); }
    if (num('snow', 0)) v.setSnow(num('snow', 0));
    if (p.sipT >= 0) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.045, .038, .10, 20), new THREE.MeshStandardMaterial({ color: '#5a3115', roughness: .5 })); v.rightPaw.add(cup); }
    if (p.hornT >= 0) { const horn = new THREE.Mesh(new THREE.ConeGeometry(.06, .34, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#d9c39a', roughness: .5, side: 2 })); horn.rotation.x = -Math.PI / 2; horn.position.z = .06; v.rightPaw.add(horn); }
    if (p.throwT >= 0) v.rightPaw.add(new THREE.Mesh(new THREE.SphereGeometry(.055, 16, 12), new THREE.MeshStandardMaterial({ color: '#3f4a2c', roughness: .5 })));
    if (p.aim > 0) { const tube = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.1, 20), new THREE.MeshStandardMaterial({ color: '#4b5236', roughness: .5 })); tube.rotation.x = Math.PI / 2; tube.position.set(0, .06, .15); v.shoulderMount.add(tube); }
    for (let i = 0; i < Math.round(t * 60); i++) { v.root.updateMatrixWorld(true); v.update(1 / 60, p); }
    views.push(v); (v as unknown as { pose_: DriverPose }).pose_ = p; return v;
  };
  const id = str('capy', 'miso') as CapyId, S = capyDef(id).scale, look = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number) => { cam.fov = fov; cam.position.set(px, py, pz); cam.lookAt(tx, ty, tz); cam.updateProjectionMatrix(); };
  const pm = (POSES[poseName] ?? POSES.ride)(), y0 = (pm.mode === 'sled' ? .27 : pm.mode === 'stand' || pm.mode === 'crowd' ? .40 * S : pm.mode === 'hotspring' ? -.6 * S : 0) + (pm.air > 0 ? .8 : 0), hy = y0 + 1.03 * S;
  if (view === 'lineup') { CAPYS.forEach((c, i) => add(c.id, null, (3.5 - i) * 1.18, 0, poseName, num('yaw', 0))); sun.shadow.camera.left = sun.shadow.camera.bottom = -6; sun.shadow.camera.right = sun.shadow.camera.top = 6; const a = num('az', .12); look(Math.sin(a) * 13, 1.9, Math.cos(a) * 13, 0, .72 + (pm.mode === 'stand' ? .2 : 0), 0, 27 * Math.max(1, 1.6 / cam.aspect) * .92); }
  else if (view === 'hats') {
    // one cell per combination: hats three-quarter from the front, then scarves from behind
    const rows = [...HATS.filter(h => h.id !== 'none').map(h => ({ hat: h.id, scarf: 'none' as ScarfId, back: false })), ...SCARVES.filter(x => x.id !== 'none').map((x, i) => ({ hat: HATS[i + 1].id, scarf: x.id, back: true }))], cw = W / 8, ch = H / rows.length;
    const v = add('miso', null, 0, 0, 'ride'), po = P({ speed: num('speed', .5) }); renderer.setScissorTest(true); cam.aspect = cw / ch; renderer.autoClear = true;
    rows.forEach((o, r) => CAPYS.forEach((c, i) => { v.setCapy(c.id); v.setOutfit({ hat: o.hat, scarf: o.scarf, color: COLORS[(i + r) % 8].id }); for (let k = 0; k < 45; k++) { v.root.updateMatrixWorld(true); v.update(1 / 60, po); }
      const s = c.scale, y = .27 + 1.0 * s; if (o.back) look(.9, y + .75, -3.0, 0, y - .10, 0, 27); else look(-1.7, y + .35, 2.6, 0, y + .06, .08, 22); renderer.setViewport(i * cw, H - (r + 1) * ch, cw, ch); renderer.setScissor(i * cw, H - (r + 1) * ch, cw, ch); renderer.render(scene, cam); }));
    window.READY = true; return;
  }
  else {
    add(id, null, 0, 0); const face = [0, hy + .03, .12] as const;
    if (view === 'front') look(0, hy + .06, 2.6, ...face, 21); else if (view === 'side') look(2.7, hy + .02, .12, ...face, 21); else if (view === 'sideR') look(-2.7, hy + .02, .12, ...face, 21); else if (view === 'tq') look(-1.5, hy + .25, 2.2, ...face, 22); else if (view === 'tql') look(1.6, hy + .2, 2.1, ...face, 22);
    else if (view === 'back') look(.5, hy + .55, -2.7, 0, hy - .12, 0, 25); else if (view === 'top') look(-.4, hy + 1.9, -1.4, 0, hy, .05, 25); else if (view === 'race') look(0, y0 + 2.0, -5, 0, y0 + 1.15, 3, 55); else if (view === 'full') look(-2.6, y0 + 1.35, 4.2, 0, y0 + .58, .1, 24); else if (view === 'fullside') look(5, y0 + .8, .2, 0, y0 + .58, .2, 24); else if (view === 'fullback') look(1.7, y0 + 1.7, -4.4, 0, y0 + .55, 0, 24); else if (view === 'eye') look(1.05, hy + .10, .85, .15, hy + .05, .13, 16); else if (view === 'paws') look(-.7, y0 + .75, 1.6, 0, y0 + .4, .5, 24);
    else if (view === 'free') look(num('cx', 0), num('cy', 1), num('cz', 3), num('tx', 0), num('ty', .8), num('tz', 0), num('fov', 30));
  }
  sun.target.position.set(0, .6, 0);
  const pose = (v: CapybaraView) => (v as unknown as { pose_: DriverPose }).pose_;
  window.STEP = n => { for (let i = 0; i < n; i++) for (const v of views) { v.root.updateMatrixWorld(true); v.update(1 / 60, pose(v)); } renderer.render(scene, cam); };
  renderer.compile(scene, cam); renderer.render(scene, cam);
  window.REPORT = { info: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }, first: views[0]?.stats() };
  if (num('check', 0)) { const { runChecks } = await import('./capy-check'); window.REPORT = await runChecks(assets, renderer, scene, cam); }
  window.READY = true;
  if (num('live', 0)) { let last = performance.now(); const loop = (n: number) => { const dt = Math.min(.05, (n - last) / 1000); last = n; for (const v of views) v.update(dt, pose(v)); renderer.render(scene, cam); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
}
main().catch(e => { console.error('PREVIEW FAILED', e); window.REPORT = String(e); window.READY = true; });
