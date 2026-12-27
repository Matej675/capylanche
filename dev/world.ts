// Preview of a track without racing: window.shot({s, d, h, route, yaw, pitch}) renders one frame.
import * as THREE from 'three';
import { Pipeline } from '../src/render/Pipeline';
import { World } from '../src/render/world/World';
import { loadProps } from '../src/render/props/PropLibrary';
import { trackDef } from '../src/sim/tracks';

const q = new URLSearchParams(location.search), canvas = document.getElementById('view') as HTMLCanvasElement;
const pipe = new Pipeline(canvas, true); pipe.setQuality((q.get('q') as 'high') ?? 'high'); pipe.resize(innerWidth, innerHeight, 1);
const t0 = performance.now();
const props = await loadProps('/');
const world = await World.load(trackDef(q.get('t') ?? 'peak'), props, { base: '/', level: 2, renderer: pipe.renderer });
console.log('built in', Math.round(performance.now() - t0), 'ms');
const cam = new THREE.PerspectiveCamera(66, 1.6, 0.25, 12000), fwd = new THREE.Vector3(), foc = new THREE.Vector3();
interface Shot { s: number; d?: number; h?: number; route?: string; yaw?: number; pitch?: number; back?: number; fov?: number; time?: number; free?: [number, number, number, number, number, number] }
(window as unknown as { shot: (o: Shot) => object }).shot = o => {
  const r = world.track.routes.find(x => x.id === (o.route ?? 'main'))!, s = o.s, p = world.track.pointOn(r, s, o.d ?? 0, 0), y = r.at(r.yaw, s) + (o.yaw ?? 0);
  fwd.set(Math.sin(y), 0, Math.cos(y)); foc.set(p.x, p.y, p.z); cam.fov = o.fov ?? 66;
  const back = o.back ?? 6, bp = world.track.pointOn(r, Math.max(1, s - back), o.d ?? 0, 0);
  cam.position.set(bp.x, Math.max(bp.y + (o.h ?? 2.6), p.y + (o.h ?? 2.6) * 0.4), bp.z);
  cam.lookAt(foc.x + fwd.x * 12, foc.y + 0.9 + Math.tan(o.pitch ?? 0) * 12 + r.at(r.grade, s) * 9, foc.z + fwd.z * 12);
  if (o.free) { cam.position.set(o.free[0], o.free[1], o.free[2]); cam.lookAt(o.free[3], o.free[4], o.free[5]); }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  world.update(0, o.time ?? 0, cam, foc, fwd, null, r, s); pipe.render(world.scene, cam, world.theme.look, 0); const full = pipe.stats.calls; world.update(0, o.time ?? 0, cam, foc, fwd, null, r, s); pipe.render(world.scene, cam, world.theme.look, 0);
  return { full, prop: world.field.stats, ...pipe.stats, res: pipe.resolution, pos: cam.position.toArray().map(v => Math.round(v)) };
};
(window as unknown as { world: World; cam: unknown }).world = world; (window as unknown as { cam: unknown }).cam = cam; (window as unknown as { ready: boolean }).ready = true;
