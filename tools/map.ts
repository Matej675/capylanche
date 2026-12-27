// Draws a top-down map + height profile of a track as SVG/PNG for checking the layout.
import { Track, STEP } from '../src/sim/track';
import { trackDef } from '../src/sim/tracks';
import { writeFileSync } from 'node:fs';
const id = process.argv[2] ?? 'peak', out = process.argv[3] ?? '/tmp/claude-0/s/516623735224/scratchpad/map.svg';
const t = new Track(trackDef(id));
let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
for (const r of t.routes) for (let i = 0; i < r.n; i++) { x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]); z0 = Math.min(z0, r.z[i]); z1 = Math.max(z1, r.z[i]); }
const P = 60, W = x1 - x0 + 2 * P, H = z1 - z0 + 2 * P;
const col = ['#334', '#2aa', '#a62', '#28f', '#d3a', '#2a4', '#f80'];
let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${H} ${W + 260}" width="${Math.round(H * 0.6)}"><rect width="100%" height="100%" fill="#eef4fa"/>`;
// rotate: z to the right, x (left is +) upwards
const X = (z: number): number => z - z0 + P, Y = (x: number): number => W - (x - x0 + P);
for (const r of t.routes) {
  const L: string[] = [], R: string[] = [];
  for (let i = 0; i < r.n; i++) { const l = r.hw[i], rr = r.hw[i]; L.push(`${X(r.z[i] + r.fx[i] * -l).toFixed(1)},${Y(r.x[i] - r.fz[i] * -l).toFixed(1)}`); R.push(`${X(r.z[i] + r.fx[i] * rr).toFixed(1)},${Y(r.x[i] - r.fz[i] * rr).toFixed(1)}`); }
  s += `<polygon points="${L.concat(R.reverse()).join(' ')}" fill="${col[r.index]}" fill-opacity="${r.index ? 0.55 : 0.35}"/>`;
  s += `<polyline fill="none" stroke="#e33" stroke-width="1" points="${Array.from({ length: r.n }, (_, i) => `${X(r.z[i] + r.fx[i] * r.line[i]).toFixed(1)},${Y(r.x[i] - r.fz[i] * r.line[i]).toFixed(1)}`).join(' ')}"/>`;
  for (const g of r.gaps) for (let q = g.s0; q < g.s1; q += 2) { const a = t.pointOn(r, q, g.d0 ?? -r.at(r.hw, q), 0), b = t.pointOn(r, q, g.d1 ?? r.at(r.hw, q), 0); s += `<line x1="${X(a.z)}" y1="${Y(a.x)}" x2="${X(b.z)}" y2="${Y(b.x)}" stroke="#000" stroke-width="1.5"/>`; }
  for (const g of r.ramps) { const a = t.pointOn(r, g.s1, g.d0 ?? -r.at(r.hw, g.s1), 0), b = t.pointOn(r, g.s1, g.d1 ?? r.at(r.hw, g.s1), 0); s += `<line x1="${X(a.z)}" y1="${Y(a.x)}" x2="${X(b.z)}" y2="${Y(b.x)}" stroke="#d60" stroke-width="4"/>`; }
  for (const g of r.obstacles) { const a = t.pointOn(r, g.s, g.d, 0); s += `<circle cx="${X(a.z)}" cy="${Y(a.x)}" r="${g.r}" fill="#000"/>`; }
  for (const g of r.crates) for (const d of g.ds) { const a = t.pointOn(r, g.s, d, 0); s += `<circle cx="${X(a.z)}" cy="${Y(a.x)}" r="1.5" fill="#0af" stroke="#003"/>`; }
  const q = r.index ? r.length / 2 : 0; s += `<text x="${X(r.at(r.z, q))}" y="${Y(r.at(r.x, q)) - 16}" font-size="22" fill="${col[r.index]}">${r.id}</text>`;
}
for (let q = 0; q < t.main.length; q += 100) { const a = t.pointOn(t.main, q, 16, 0); s += `<text x="${X(a.z)}" y="${Y(a.x)}" font-size="13">${q}</text>`; }
for (const q of t.sections) { const a = t.pointOn(t.main, q.s0, -40, 0); s += `<text x="${X(a.z)}" y="${Y(a.x)}" font-size="26" fill="#a00">${q.id}</text>`; }
const m = t.main, ymax = m.y[0], ymin = m.y[m.n - 1];
s += `<polyline fill="none" stroke="#06c" stroke-width="3" points="${Array.from({ length: m.n }, (_, i) => `${(i * STEP / m.length * (H - 40) + 20).toFixed(1)},${(W + 240 - (m.y[i] - ymin) / (ymax - ymin) * 220).toFixed(1)}`).join(' ')}"/></svg>`;
writeFileSync(out, s);
console.log(id, 'main', m.length, 'm, drop', (ymax - ymin).toFixed(0), 'finish', t.finish, 'minR', (1 / Math.max(...Array.from(m.k, Math.abs))).toFixed(0));
for (const q of t.sections) console.log(' ', q.id, q.s0, q.s1);
for (const r of t.routes.slice(1)) console.log(' ', r.id, 'len', r.length, 'main', (r.mergeS1 - r.forkS0).toFixed(0), 'saves', (r.mergeS1 - r.forkS0 - r.length).toFixed(0), 'fork', r.forkS0.toFixed(0), r.forkS1.toFixed(0), 'sep', r.sepS, 'merge', r.mergeS0.toFixed(0), r.mergeS1.toFixed(0), 'join', r.joinS, 'maxgrade', Math.min(...r.grade).toFixed(2), Math.max(...r.grade).toFixed(2), 'minR', (1 / Math.max(...Array.from(r.k, Math.abs))).toFixed(0));
