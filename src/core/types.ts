export type Pt = [number, number];
export type BlendMode = 'normal' | 'screen' | 'add' | 'multiply' | 'difference';
export type FxType = 'blur' | 'gray' | 'invert' | 'contrast' | 'hue' | 'mirror';
export interface Fx { type: FxType; amount: number }
export type GenName = 'bars' | 'rings' | 'grid' | 'gradient' | 'dots' | 'stripes' | 'pinwheel' | 'glow';
export interface Clip { id: string; name: string; type: 'gen' | 'image' | 'video'; gen?: GenName; path?: string }
export interface Layer { id: string; name: string; clipId: string | null; opacity: number; blend: BlendMode; speed: number; fx: Fx[] }
export interface Slice {
  id: string; name: string; points: string[];
  /** 'composition' is the mixed output of all layers, otherwise a clip id */
  source: string;
  /** 'slice' stretches the source onto the slice, 'stage' shows the part of the source behind it */
  fit: 'slice' | 'stage';
  opacity: number; fx: Fx[];
}
export interface Mapping { points: Record<string, Pt>; slices: Slice[]; next: number }
export interface Output {
  id: string; name: string; displayId: number | null;
  /** part of the stage shown by this projector, in stage pixels */
  region: { x: number; y: number; w: number; h: number };
  /** soft edge widths as a fraction of the region */
  edge: { left: number; right: number; top: number; bottom: number };
  gamma: number; blackLift: number;
}
export interface Project {
  format: 'ify-project'; version: 1;
  size: { w: number; h: number };
  clips: Clip[]; layers: Layer[]; mapping: Mapping; outputs: Output[];
}
