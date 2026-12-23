import type { Clip, GenName, Layer, Project, Pt, Slice } from './types';

export const GENERATORS: { gen: GenName; name: string }[] = [
  { gen: 'bars', name: 'แถบตั้ง' }, { gen: 'rings', name: 'วงคลื่น' }, { gen: 'grid', name: 'ตาราง' }, { gen: 'gradient', name: 'ไล่สี' },
  { gen: 'dots', name: 'จุดฝน' }, { gen: 'stripes', name: 'แถบเฉียง' }, { gen: 'pinwheel', name: 'กังหัน' }, { gen: 'glow', name: 'แสงกลาง' },
];

const genClips = (): Clip[] => GENERATORS.map((g) => ({ id: `gen-${g.gen}`, name: g.name, type: 'gen', gen: g.gen }));

export const newLayer = (n: number, clipId: string | null): Layer =>
  ({ id: `l${n}-${Math.random().toString(36).slice(2, 7)}`, name: `Layer ${n}`, clipId, opacity: n === 1 ? 1 : 0.6, blend: n === 1 ? 'normal' : 'screen', speed: 1, fx: [] });

export function defaultProject(): Project {
  const points: Record<string, Pt> = {
    p1: [384, 432], p2: [768, 432], p3: [1152, 432], p4: [1536, 432],
    p5: [384, 1000], p6: [768, 1000], p7: [1152, 1000], p8: [1536, 1000],
    p9: [288, 432], p10: [960, 108], p11: [1632, 432],
  };
  const slice = (id: string, name: string, pts: string[]): Slice =>
    ({ id, name, points: pts, source: 'composition', fit: 'slice', opacity: 1, fx: [] });
  const layers = [newLayer(1, 'gen-gradient'), newLayer(2, 'gen-rings'), newLayer(3, null)];
  layers.forEach((l, i) => (l.id = `l${i + 1}`));
  return {
    format: 'ify-project', version: 1, size: { w: 1920, h: 1080 }, clips: genClips(), layers,
    mapping: {
      points, next: 20,
      slices: [slice('s1', 'ผนังซ้าย', ['p1', 'p2', 'p6', 'p5']), slice('s2', 'ประตู', ['p2', 'p3', 'p7', 'p6']),
        slice('s3', 'ผนังขวา', ['p3', 'p4', 'p8', 'p7']), slice('s4', 'หน้าจั่ว', ['p9', 'p10', 'p11'])],
    },
    outputs: [{ id: 'o1', name: 'โปรเจกเตอร์ 1', displayId: null, region: { x: 0, y: 0, w: 1920, h: 1080 }, edge: { left: 0, right: 0, top: 0, bottom: 0 }, gamma: 2.2, blackLift: 0 }],
  };
}

export const serialize = (p: Project): string => JSON.stringify(p, null, 1);

export function parseProject(text: string): Project {
  const p = JSON.parse(text) as Project;
  if (p?.format !== 'ify-project' || p.version !== 1) throw new Error('ไม่ใช่ไฟล์งานของ IFY');
  if (!Array.isArray(p.clips) || !Array.isArray(p.layers) || !Array.isArray(p.outputs) || !p.mapping?.points || !Array.isArray(p.mapping.slices) || !(p.size?.w > 0))
    throw new Error('ไฟล์งานไม่ครบ');
  for (const s of p.mapping.slices)
    if (!Array.isArray(s.points) || s.points.length < 3 || s.points.some((id) => !p.mapping.points[id])) throw new Error(`slice "${s.name}" เสียหาย`);
  return p;
}

export const mediaPaths = (p: Project): string[] => [...new Set(p.clips.flatMap((c) => (c.path ? [c.path] : [])))];
