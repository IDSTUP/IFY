import { describe, it, expect } from 'vitest';
import { nudge, snap } from '../src/core/edit';
import { defaultProject } from '../src/core/project';

describe('nudge', () => {
  it('moves a whole slice and its neighbours when linked', () => {
    const m = defaultProject().mapping;
    const r = nudge(m, 's1', m.slices[0].points, [10, 0], true);
    expect(r.mapping.points.p2).toEqual([778, 432]);
  });
  it('leaves neighbours alone when not linked', () => {
    const m = defaultProject().mapping;
    const r = nudge(m, 's1', m.slices[0].points, [10, 0], false);
    expect(r.mapping.points.p2).toEqual([768, 432]);
    expect(r.mapping.points[r.ids[1]]).toEqual([778, 432]);
  });
});
describe('snap', () => {
  const size = { w: 1920, h: 1080 };
  it('joins a nearby corner', () => expect(snap([102, 99], [[100, 100]], size, 8)).toEqual([100, 100]));
  it('sticks to the stage edge', () => expect(snap([1915, 4], [], size, 8)).toEqual([1920, 0]));
  it('leaves other positions alone', () => expect(snap([50, 60], [], size, 8)).toEqual([50, 60]));
});
