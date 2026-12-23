/** The one master clock. `now` values are milliseconds, clip time is seconds. */
export interface Clock { playing: boolean; base: number; at: number }
export const newClock = (): Clock => ({ playing: false, base: 0, at: 0 });
export const timeAt = (c: Clock, now: number): number => (c.playing ? c.base + (now - c.at) / 1000 : c.base);
export const play = (c: Clock, now: number): Clock => (c.playing ? c : { playing: true, base: c.base, at: now });
export const pause = (c: Clock, now: number): Clock => ({ playing: false, base: timeAt(c, now), at: now });
export const seek = (c: Clock, t: number, now: number): Clock => ({ playing: c.playing, base: Math.max(0, t), at: now });
export function formatTime(t: number, fps = 30): string {
  const total = Math.floor(t * fps + 1e-6), z = (n: number) => String(n).padStart(2, '0');
  const s = Math.floor(total / fps);
  return `${z(Math.floor(s / 3600))}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}:${z(total % fps)}`;
}
