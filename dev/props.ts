/**
 * Prop preview.  dev/props.html?name=cabin_a,cabin_b&view=3q&lod=0&t=2
 *  scene=props (default) | forest | field | bake     view=front|back|side|3q|3qb|top|low|close
 *  lod=0..2  night=0..1  snow=0..1  t=frozen time (omit to animate)  q=quality  dist=  h=camera height  fov=
 */
import * as THREE from 'three';
import { impostorSize, loadProps, propUniforms, type PropItem } from '../src/render/props/PropLibrary';

const P = new URLSearchParams(location.search); const num = (k: string, d: number): number => P.has(k) ? Number(P.get(k)) : d;
declare global { interface Window { READY: boolean; bake: (name: string) => string[]; info: unknown } }
const bake = P.get('scene') === 'bake';
const r = new THREE.WebGLRenderer({ antialias: !bake, preserveDrawingBuffer: true, alpha: bake }); r.setPixelRatio(1); r.setSize(innerWidth, innerHeight); document.body.prepend(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = num('exp', 1.0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(num('fov', 45), innerWidth / innerHeight, .1, 3000); const night = num('night', 0.35), dark = num('dark', 0);
const lib = await loadProps(import.meta.env.BASE_URL === './' ? '/' : import.meta.env.BASE_URL);
propUniforms.uNight.value = night; propUniforms.uSnow.value = num('snow', .5);
console.log('PROPS ' + JSON.stringify(Object.fromEntries(lib.names().map((n) => [n, lib.triangles(n)]))));

const sunAz = num('az', P.get('scene') ? 2.3 : 1.0), sunEl = num('el', .42); const sunDir = new THREE.Vector3(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), Math.cos(sunAz) * Math.cos(sunEl));
const day = 1 - dark;
const sun = new THREE.DirectionalLight(new THREE.Color(1, .84, .62), 3.6 * day + .15); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(new THREE.Color(.50, .68, 1.), new THREE.Color(.62, .70, .85), 1.15 * day + .22));
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: sunDir }, d: { value: day } }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 v; uniform vec3 s; uniform float d; void main(){ vec3 n = normalize(v); float h = clamp(n.y, 0., 1.); vec3 c = mix(vec3(.62,.74,.90), vec3(.12,.30,.68), pow(h, .55)); float g = max(dot(n, s), 0.); c += vec3(1.,.72,.42) * (pow(g, 8.) * .35 + pow(g, 400.) * 6.); if (n.y < 0.) c = mix(c, vec3(.70,.78,.90), min(1., -n.y * 6.)); gl_FragColor = vec4(c * (d * .95 + .03), 1.); }' }));
{ const pm = new THREE.PMREMGenerator(r); const es = new THREE.Scene(); es.add(sky.clone()); scene.environment = pm.fromScene(es, .02).texture; scene.environmentIntensity = .55; }

function ground(size: number, seg: number, f: (x: number, z: number) => number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2); const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(.80, .86, .94), roughness: .85 }); m.onBeforeCompile = (s) => {
    s.uniforms.uD = { value: lib.textures.solidD }; s.uniforms.uN = { value: lib.textures.solidN }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2DArray uD, uN;').replace('#include <map_fragment>', 'diffuseColor.rgb *= texture(uD, vec3(vW.xz * .3, 0.)).rgb / .8 * (.94 + .12 * texture(uD, vec3(vW.xz * .037, 0.)).a);').replace('#include <normal_fragment_maps>', 'vec2 n0 = texture(uN, vec3(vW.xz * .3, 0.)).xy * 2. - 1.; normal = normalize(normal + (viewMatrix * vec4(n0.x, 0., n0.y, 0.)).xyz * .6);');
  }; const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o;
}
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const info = document.getElementById('i')!; const target = new THREE.Vector3();
let field: ReturnType<typeof lib.createField> | null = null; let shadowR = 30;

if (bake) {
  // Eight views of every tree, albedo / object normal / snow, on transparent black.
  window.bake = (name) => {
    const b = lib.bounds(name), s = impostorSize(b), W = innerWidth / 8, H = innerHeight; const out: string[] = []; r.setClearColor(0, 0); r.toneMapping = THREE.NoToneMapping; r.autoClear = false; propUniforms.uWind.value = 0; propUniforms.uSnow.value = .5;
    for (const mode of [1, 2, 3] as const) {
      const sc = new THREE.Scene(); sc.add(lib.make(name, 0, mode)); r.setScissorTest(false); r.setViewport(0, 0, innerWidth, H); r.clear();
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const c = new THREE.OrthographicCamera(-s.w / 2, s.w / 2, s.h, 0, .1, 100); c.position.set(Math.sin(a) * 50, -.02 * s.h, Math.cos(a) * 50); c.lookAt(0, -.02 * s.h, 0); c.updateMatrixWorld(); r.setViewport(k * W, 0, W, H); r.setScissor(k * W, 0, W, H); r.setScissorTest(true); r.render(sc, c); }
      out.push(r.domElement.toDataURL('image/png'));
    }
    return out;
  };
} else if (P.get('scene') === 'forest' || P.get('scene') === 'field') {
  scene.fog = new THREE.FogExp2(new THREE.Color(.60, .73, .90).multiplyScalar(day * .95 + .03), num('fog', .0016)); const slope = .16; const f = (x: number, z: number): number => { const ax = Math.abs(x + Math.sin(z * .02) * 14 - 0); return -z * slope + Math.sin(x * .09 + 1) * .5 + Math.sin(z * .06) * .6 + Math.min(4, Math.max(0, ax - 9) * .16) + Math.sin(x * .5 + z * .3) * .08; };
  const g = ground(900, 300, f); scene.add(g); const items: PropItem[] = []; const lane = (z: number): number => -Math.sin(z * .02) * 14;
  const put = (name: string, x: number, z: number, scale = 1, yaw = hash(x * 3 + z) * 6.28, tilt = 0, sink = .1): void => { if (lib.has(name)) items.push({ name, x, y: f(x, z) - sink, z, yaw, scale, tilt }); };
  const N = num('n', 5000); for (let i = 0; i < N; i++) { const z = -120 + hash(i) * 560, side = hash(i + .5) < .5 ? -1 : 1, d = 9.5 + Math.pow(hash(i + .25), 1.5) * 120, x = lane(z) + side * d; const q = hash(i + .7); put(q < .36 ? 'pine_a' : q < .66 ? 'pine_b' : q < .87 ? 'pine_c' : q < .985 ? 'pine_small' : 'pine_dead', x, z, .75 + hash(i + .9) * .5, hash(i + .33) * 6.28, (hash(i + .11) - .5) * .06); }
  for (let i = 0; i < num('rocks', 300); i++) { const z = -100 + hash(i + 1000) * 540, side = hash(i + 1000.5) < .5 ? -1 : 1, d = 8.5 + Math.pow(hash(i + 1000.25), 2) * 90; put('rock_' + 'abcde'[Math.floor(hash(i + 7) * 5)], lane(z) + side * d, z, .6 + hash(i + 3) * .7); }
  if (P.get('scene') === 'forest') { for (let z = 6; z < 200; z += 24) { put('lantern_post', lane(z) + 8.3, z, 1, -1.57); } put('sign_arrow_right', lane(34) - 8.2, 34, 1, 0); for (let z = 40; z < 64; z += 3) put('fence', lane(z) - 8.6, z, 1, 1.57); put('banner_arch_start', lane(90), 90, 1, Math.PI); }
  field = lib.createField(items); scene.add(field.object); const z = num('z', 0); cam.position.set(lane(z) + num('x', 0), f(lane(z), z) + num('h', 2.5), z); cam.fov = num('fov', 62); target.set(lane(z + 30), f(lane(z + 30), z + 30) + num('ty', 1.6), z + 30); if (P.has('yaw')) { const a = num('yaw', 0); target.set(cam.position.x + Math.sin(a) * 30, cam.position.y + num('ty', 0), cam.position.z + Math.cos(a) * 30); } shadowR = 55;
} else {
  scene.add(ground(400, 200, (x, z) => (Math.hypot(x, z) > 60 ? Math.sin(x * .05) * 2 + Math.sin(z * .04) * 2 : 0) + Math.sin(x * 1.1) * .02 + Math.sin(z * .9 + x * .3) * .03));
  const names = (P.get('name') ?? P.get('group') ?? 'pine_a').split(',').flatMap((n) => n.endsWith('*') ? lib.names().filter((q) => q.startsWith(n.slice(0, -1))) : [n]).filter((n) => lib.has(n)); const lod = num('lod', 0), gap = num('gap', .6);
  let x = 0, H = 1, R = 1; const items: PropItem[] = [];
  names.forEach((n) => { const b = lib.bounds(n); x += b.radius; if (lod < 0 || lod === 2) items.push({ name: n, x, y: 0, z: 0, yaw: num('yaw', 0), scale: 1 }); else { const o = lib.make(n, lod); o.position.x = x; o.rotation.y = num('yaw', 0); scene.add(o); } x += b.radius + gap; H = Math.max(H, b.height); R = Math.max(R, b.radius); });
  const W = x - gap; if (items.length) { field = lib.createField(items); scene.add(field.object); }
  const v = P.get('view') ?? '3q'; const fv = Math.tan(cam.fov * Math.PI / 360); const D = num('dist', Math.max(H * .62 / fv, W * .56 / (fv * cam.aspect)) + R * .8); const c = new THREE.Vector3(W / 2, H * num('ty', .48), 0);
  const dirs: Record<string, [number, number]> = { front: [0, .08], back: [Math.PI, .08], side: [Math.PI / 2, .08], '3q': [.6, .22], '3qb': [Math.PI + .6, .25], top: [.4, 1.0], low: [.5, -.02], close: [.5, .1] }; const [a, e] = dirs[v] ?? [.6, .2];
  cam.position.set(c.x + Math.sin(a) * Math.cos(e) * D, Math.max(.4, c.y + Math.sin(e) * D), c.z + Math.cos(a) * Math.cos(e) * D); if (P.has('cx')) { cam.position.set(num('cx', 0), num('cy', 2), num('cz', 10)); c.set(num('lx', 0), num('ly', 1), num('lz', 0)); } target.copy(c); shadowR = Math.max(W, H) * .8 + 4;
  scene.fog = new THREE.FogExp2(new THREE.Color(.60, .73, .90).multiplyScalar(day * .95 + .03), .0015);
}
scene.add(sky); cam.lookAt(target); cam.updateMatrixWorld();
const sc = sun.shadow.camera; sc.left = sc.bottom = -shadowR; sc.right = sc.top = shadowR; sc.near = 1; sc.far = 400; const fwd = new THREE.Vector3().subVectors(target, cam.position).normalize(); const sp = field && P.get('scene') ? cam.position.clone().addScaledVector(fwd, shadowR * .75) : target.clone(); sun.target.position.copy(sp); sun.position.copy(sp).addScaledVector(sunDir, 150); sc.updateProjectionMatrix();
const t0 = performance.now(); let frames = 0;
function frame(): void {
  const t = P.has('t') ? num('t', 0) : (performance.now() - t0) / 1000; lib.updateWind(t, num('wind', .5)); const a = performance.now(); field?.update(cam.position, num('q', 2) as 0 | 1 | 2, cam); const cpu = performance.now() - a;
  r.render(scene, cam); frames++; info.textContent = `calls ${r.info.render.calls} tris ${(r.info.render.triangles / 1000).toFixed(0)}k  field ${JSON.stringify(field?.stats ?? {})} cpu ${cpu.toFixed(2)}ms  tex ${r.info.memory.textures}`; window.info = { ...r.info.render, field: field?.stats, cpu };
  if (frames === 2) window.READY = true; if (!P.has('t') || frames < 2) requestAnimationFrame(frame);
}
if (bake) window.READY = true; else frame();
