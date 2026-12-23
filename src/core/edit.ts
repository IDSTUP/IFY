import type { Mapping, Pt } from './types';
import { detachPoint } from './mapping';

/** Moves several corners by the same amount. With linked off, shared corners are copied for this slice first. */
export function nudge(m: Mapping, sliceId: string, ids: string[], by: Pt, linked: boolean): { mapping: Mapping; ids: string[] } {
  let mapping = m;
  const own = ids.map((id) => {
    if (linked) return id;
    const r = detachPoint(mapping, sliceId, id);
    mapping = r.mapping;
    return r.pointId;
  });
  const points = { ...mapping.points };
  for (const id of new Set(own)) points[id] = [points[id][0] + by[0], points[id][1] + by[1]];
  return { mapping: { ...mapping, points }, ids: own };
}

/** Pulls a position onto the stage edges or another corner when it is close. */
export function snap(p: Pt, others: Pt[], size: { w: number; h: number }, reach: number): Pt {
  const near = others.find((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) <= reach);
  if (near) return [near[0], near[1]];
  const axis = (v: number, max: number) => (Math.abs(v) <= reach ? 0 : Math.abs(v - max) <= reach ? max : v);
  return [axis(p[0], size.w), axis(p[1], size.h)];
}
