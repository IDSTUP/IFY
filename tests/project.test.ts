import { describe, it, expect } from 'vitest';
import { defaultProject, serialize, parseProject, mediaPaths } from '../src/core/project';
import { History } from '../src/core/history';
import { newClock, play, pause, seek, timeAt, formatTime } from '../src/core/clock';

describe('project file', () => {
  it('survives save and load', () => {
    const p = defaultProject();
    expect(parseProject(serialize(p))).toEqual(p);
  });
  it('rejects files that are not projects', () => {
    expect(() => parseProject('{"hello":1}')).toThrow();
    expect(() => parseProject('not json')).toThrow();
  });
  it('rejects a slice that names a missing corner', () => {
    const p = defaultProject();
    p.mapping.slices[0].points[0] = 'nope';
    expect(() => parseProject(serialize(p))).toThrow();
  });
  it('lists media paths once', () => {
    const p = defaultProject();
    p.clips.push({ id: 'v1', name: 'a', type: 'video', path: '/m/a.mp4' }, { id: 'v2', name: 'b', type: 'image', path: '/m/a.mp4' });
    expect(mediaPaths(p)).toEqual(['/m/a.mp4']);
  });
});

describe('history', () => {
  it('undoes and redoes, and merges steps with the same key', () => {
    const h = new History(1);
    h.set(2, 'drag'); h.set(3, 'drag'); h.set(4);
    expect(h.undo()).toBe(3);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(1);
    expect(h.redo()).toBe(3);
  });
});

describe('clock', () => {
  it('only advances while playing', () => {
    let c = newClock();
    expect(timeAt(c, 1000)).toBe(0);
    c = play(c, 1000);
    expect(timeAt(c, 3500)).toBeCloseTo(2.5);
    c = pause(c, 3500);
    expect(timeAt(c, 9000)).toBeCloseTo(2.5);
    c = seek(c, 10, 9000);
    expect(timeAt(c, 9000)).toBe(10);
  });
  it('formats as hours, minutes, seconds, frames at 30 fps', () => {
    expect(formatTime(3661.5)).toBe('01:01:01:15');
  });
});
