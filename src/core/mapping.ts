import type { Mapping, Pt, Slice } from './types';

export const slicePoints = (m: Mapping, s: Slice): Pt[] => s.points.map((id) => m.points[id]);

/** "Wall" becomes "Wall 2", then "Wall 3". */
function freeName(m: Mapping, base: string, from: number): string {
  const taken = new Set(m.slices.map((s) => s.name));
  let n = from;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

const clone = (m: Mapping): Mapping => structuredClone(m);

/** Splits one slice with the segment a-b. Returns null unless the segment crosses exactly two edges. */
export function cutSlice(m: Mapping, sliceId: string, a: Pt, b: Pt): { mapping: Mapping; newId: string } | null {
  const target = m.slices.find((s) => s.id === sliceId);
  if (!target) return null;
  const P = slicePoints(m, target);
  const d: Pt = [b[0] - a[0], b[1] - a[1]];
  if (Math.hypot(d[0], d[1]) < 1) return null;
  const side = P.map(([x, y]) => d[0] * (y - a[1]) - d[1] * (x - a[0]) || 1e-9);
  const hits: { edge: number; at: Pt }[] = [];
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    if (side[i] * side[j] >= 0) continue;
    const u = side[i] / (side[i] - side[j]);
    const at: Pt = [P[i][0] + (P[j][0] - P[i][0]) * u, P[i][1] + (P[j][1] - P[i][1]) * u];
    // position of the hit along the drawn segment: it must lie on it
    const t = ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
    if (t >= 0 && t <= 1) hits.push({ edge: i, at });
  }
  if (hits.length !== 2) return null;

  const next = clone(m);
  const k1 = `p${next.next++}`, k2 = `p${next.next++}`, newId = `s${next.next++}`;
  next.points[k1] = hits[0].at;
  next.points[k2] = hits[1].at;
  const pts = target.points, i = hits[0].edge, j = hits[1].edge;
  const one = [k1, ...pts.slice(i + 1, j + 1), k2];
  const two = [k2, ...pts.slice(j + 1), ...pts.slice(0, i + 1), k1];

  // neighbours that share a cut edge get the new corner too, so the surfaces stay joined
  for (const [edge, key] of [[i, k1], [j, k2]] as const) {
    const u = pts[edge], v = pts[(edge + 1) % pts.length];
    for (const s of next.slices) {
      if (s.id === sliceId) continue;
      const at = s.points.findIndex((p, q) => {
        const r = s.points[(q + 1) % s.points.length];
        return (p === u && r === v) || (p === v && r === u);
      });
      if (at >= 0) s.points.splice(at + 1, 0, key);
    }
  }
  const index = next.slices.findIndex((s) => s.id === sliceId);
  const original = next.slices[index];
  next.slices.splice(index, 1,
    { ...original, points: one },
    { ...structuredClone(original), id: newId, name: freeName(next, original.name.replace(/ \d+$/, ''), 2), points: two });
  return { mapping: next, newId };
}

export function movePoint(m: Mapping, id: string, to: Pt): Mapping {
  return { ...m, points: { ...m.points, [id]: to } };
}

export function sharedPointIds(m: Mapping): Set<string> {
  const seen = new Set<string>(), shared = new Set<string>();
  for (const s of m.slices) for (const p of new Set(s.points)) (seen.has(p) ? shared : seen).add(p);
  return shared;
}

export function detachPoint(m: Mapping, sliceId: string, pointId: string): { mapping: Mapping; pointId: string } {
  if (!sharedPointIds(m).has(pointId)) return { mapping: m, pointId };
  const next = clone(m);
  const copy = `p${next.next++}`;
  next.points[copy] = [...next.points[pointId]];
  const s = next.slices.find((x) => x.id === sliceId)!;
  s.points = s.points.map((p) => (p === pointId ? copy : p));
  return { mapping: next, pointId: copy };
}

function prune(m: Mapping): Mapping {
  const used = new Set(m.slices.flatMap((s) => s.points));
  for (const id of Object.keys(m.points)) if (!used.has(id)) delete m.points[id];
  return m;
}

export function deleteSlice(m: Mapping, sliceId: string): Mapping {
  const next = clone(m);
  next.slices = next.slices.filter((s) => s.id !== sliceId);
  return prune(next);
}

export function addSlice(m: Mapping, corners: Pt[]): { mapping: Mapping; newId: string } | null {
  if (corners.length < 3) return null;
  const next = clone(m);
  const points = corners.map((c) => {
    const id = `p${next.next++}`;
    next.points[id] = [...c];
    return id;
  });
  const newId = `s${next.next++}`;
  next.slices.push({ id: newId, name: freeName(next, 'Slice', 1), points, source: 'composition', fit: 'slice', opacity: 1, fx: [] });
  return { mapping: next, newId };
}

/** Corners of a quad in the order top-left, top-right, bottom-right, bottom-left. */
export function orderQuad(q: Pt[]): Pt[] {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  // clockwise on screen (y down)
  const ring = [...q].sort((u, v) => Math.atan2(u[1] - cy, u[0] - cx) - Math.atan2(v[1] - cy, v[0] - cx));
  let start = 0;
  ring.forEach((p, i) => { if (p[0] + p[1] < ring[start][0] + ring[start][1]) start = i; });
  return [0, 1, 2, 3].map((i) => ring[(start + i) % 4]);
}

/** Per-corner weights that make texture mapping onto a quad perspective-correct. */
export function quadWeights(q: Pt[]): number[] {
  const [a, b, c, d] = q;
  const rx = c[0] - a[0], ry = c[1] - a[1], sx = d[0] - b[0], sy = d[1] - b[1];
  const cross = rx * sy - ry * sx;
  if (Math.abs(cross) < 1e-9) return [1, 1, 1, 1];
  const t = ((b[0] - a[0]) * sy - (b[1] - a[1]) * sx) / cross;
  const u = ((b[0] - a[0]) * ry - (b[1] - a[1]) * rx) / cross;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return [1, 1, 1, 1]; // not convex
  const w = [1 / (1 - t), 1 / (1 - u), 1 / t, 1 / u];
  const min = Math.min(...w);
  return w.map((v) => v / min);
}
