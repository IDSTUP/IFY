import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/core/project';
import { cutSlice, deleteSlice, movePoint, detachPoint, sharedPointIds, orderQuad, quadWeights, addSlice, slicePoints } from '../src/core/mapping';

const house = () => defaultProject().mapping;

describe('cutSlice', () => {
  it('cuts a quad into two quads that share the new edge', () => {
    const m = house();
    const wall = m.slices[0];
    const before = m.slices.length;
    const [[x0, y0], , [x1, y1]] = orderQuad(slicePoints(m, wall));
    const mid = (y0 + y1) / 2;
    const r = cutSlice(m, wall.id, [x0 - 50, mid], [x1 + 50, mid]);
    expect(r).not.toBeNull();
    expect(r!.mapping.slices.length).toBe(before + 1);
    const a = r!.mapping.slices.find((s) => s.id === wall.id)!;
    const b = r!.mapping.slices.find((s) => s.id === r!.newId)!;
    expect(a.points.filter((p) => b.points.includes(p))).toHaveLength(2);
    expect(a.points).toHaveLength(4);
    expect(b.points).toHaveLength(4);
  });

  it('inserts the new corner into a neighbour that shares the cut edge', () => {
    const m = house();
    const [left, door] = m.slices;
    const [[x0, y0], , [x1]] = orderQuad(slicePoints(m, left));
    // slanted cut through the right edge of the left wall, which the door also uses
    const r = cutSlice(m, left.id, [x0 - 40, y0 + 100], [x1 + 40, y0 + 200])!;
    const d = r.mapping.slices.find((s) => s.id === door.id)!;
    expect(d.points).toHaveLength(5);
  });

  it('refuses a line that does not cross the slice', () => {
    const m = house();
    expect(cutSlice(m, m.slices[0].id, [0, 0], [10, 10])).toBeNull();
  });

  it('does not change the input', () => {
    const m = house();
    const copy = JSON.stringify(m);
    cutSlice(m, m.slices[0].id, [0, 700], [1900, 700]);
    expect(JSON.stringify(m)).toBe(copy);
  });
});

describe('points', () => {
  it('moving a shared corner moves it for every slice', () => {
    const m = house();
    const id = [...sharedPointIds(m)][0];
    const n = movePoint(m, id, [11, 22]);
    expect(n.points[id]).toEqual([11, 22]);
  });
  it('detach gives one slice its own copy', () => {
    const m = house();
    const id = [...sharedPointIds(m)][0];
    const s = m.slices.find((x) => x.points.includes(id))!;
    const r = detachPoint(m, s.id, id);
    expect(r.pointId).not.toBe(id);
    expect(r.mapping.points[r.pointId]).toEqual(m.points[id]);
    expect(r.mapping.slices.find((x) => x.id === s.id)!.points).not.toContain(id);
  });
  it('deleting a slice removes corners nobody else uses', () => {
    const m = house();
    const n = deleteSlice(m, m.slices[0].id);
    const used = new Set(n.slices.flatMap((s) => s.points));
    expect(Object.keys(n.points).sort()).toEqual([...used].sort());
  });
  it('addSlice needs at least three corners', () => {
    const m = house();
    expect(addSlice(m, [[0, 0], [1, 1]])).toBeNull();
    expect(addSlice(m, [[0, 0], [100, 0], [50, 80]])!.mapping.slices.length).toBe(m.slices.length + 1);
  });
});

describe('warp', () => {
  it('orders quad corners TL, TR, BR, BL from any start and winding', () => {
    const q: [number, number][] = [[10, 90], [90, 92], [92, 8], [8, 10]];
    expect(orderQuad(q)).toEqual([[8, 10], [92, 8], [90, 92], [10, 90]]);
  });
  it('gives equal weights to a rectangle and unequal to a trapezoid', () => {
    expect(quadWeights([[0, 0], [10, 0], [10, 10], [0, 10]])).toEqual([1, 1, 1, 1]);
    const w = quadWeights([[3, 0], [7, 0], [10, 10], [0, 10]]);
    expect(w[0]).toBeCloseTo(w[1]);
    expect(w[2]).toBeCloseTo(w[3]);
    expect(w[2]).toBeGreaterThan(w[0]);
  });
});

describe('names', () => {
  it('numbers new slices from 2, not from internal ids', () => {
    const m = house();
    const a = cutSlice(m, 's1', [0, 700], [800, 700])!;
    expect(a.mapping.slices.find((s) => s.id === a.newId)!.name).toBe('ผนังซ้าย 2');
    const b = cutSlice(a.mapping, a.newId, [0, 800], [800, 800]) ?? cutSlice(a.mapping, 's1', [0, 800], [800, 800])!;
    expect(b.mapping.slices.find((s) => s.id === b.newId)!.name).toBe('ผนังซ้าย 3');
    expect(addSlice(m, [[0, 0], [9, 0], [0, 9]])!.mapping.slices.at(-1)!.name).toBe('Slice 1');
  });
});
