import { Race } from '../src/sim/race';
import { trackDef } from '../src/sim/tracks';
import { SLEDS } from '../src/shared/roster';
for (let seed = 0; seed < 3; seed++) {
  const race = new Race({ track: trackDef('peak'), entrants: [{ capy: (['miso', 'yuki', 'tango'] as const)[seed % 3], sled: SLEDS[seed % 6].id }], difficulty: 'hard', seed, forceRoutes: ['cable'], items: false }), s = race.sleds[0], T = race.track, o = T.route('cable'), out: string[] = []; let next = o.forkS0 - 24;
  while (!race.over && race.time < 200) { race.step(); for (const e of race.events ?? []) if (s.p.s > o.forkS0 - 60 && s.p.s < o.forkS0 + 5) out.push('*' + e.type + ((e as { source?: string }).source ?? '') + '@' + (s.p.s - o.forkS0).toFixed(0) + ' yaw' + (s.yaw - T.main.at(T.main.yaw, s.p.s)).toFixed(2) + ' st' + s.steer.toFixed(1)); if (s.route === o) { out.push('BOARD'); break; } if (s.p.s > next && s.route === T.main) { const q = { s: s.p.s - o.forkS0, d: 0 }; let h = 0; if (q.s > 0) { T.project(o, s.x, s.z, q, 30); h = o.at(o.y, q.s); } out.push(`${(s.p.s - o.forkS0).toFixed(0)}: d${s.p.d.toFixed(1)} ${s.grounded ? 'G' : 'a'} v${s.speed.toFixed(0)} rd${q.d.toFixed(1)} dy${(s.y - h).toFixed(1)}`); next += 14; if (s.p.s > o.forkS0 + 40) break; } }
  console.log(seed, SLEDS[seed % 6].id, out.join(' | '));
}
