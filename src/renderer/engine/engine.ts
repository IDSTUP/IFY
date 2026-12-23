import earcut from 'earcut';
import type { Clip, Fx, Mapping, Output, Project, Pt } from '../../core/types';
import { orderQuad, quadWeights, slicePoints } from '../../core/mapping';
import { BLEND_FS, FX_FS, GEN_FS, OUTPUT_FS, QUAD_VS, SLICE_FS, SLICE_VS } from './shaders';

interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }
interface Media { el: HTMLVideoElement | HTMLImageElement; tex: WebGLTexture; ready: boolean; error: boolean; uploaded: boolean }

const GEN_ORDER = ['bars', 'rings', 'grid', 'gradient', 'dots', 'stripes', 'pinwheel', 'glow'];
const FX_ORDER = ['blur', 'gray', 'invert', 'contrast', 'hue', 'mirror'];
const BLEND_ORDER = ['normal', 'screen', 'add', 'multiply', 'difference'];

export const mediaUrl = (path: string) => `ify-media://file/${encodeURIComponent(path)}`;

export class Engine {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext;
  private programs: Record<string, WebGLProgram> = {};
  private quad: WebGLBuffer;
  private mesh: WebGLBuffer;
  private targets = new Map<string, Target>();
  private media = new Map<string, Media>();
  private copies: Target | null = null;
  /** clip ids that could not be loaded */
  readonly errors = new Set<string>();

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('เครื่องนี้ไม่รองรับ WebGL2');
    this.gl = gl;
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.mesh = gl.createBuffer()!;
    for (const [name, vs, fs] of [['gen', QUAD_VS, GEN_FS], ['fx', QUAD_VS, FX_FS], ['blend', QUAD_VS, BLEND_FS], ['slice', SLICE_VS, SLICE_FS], ['output', QUAD_VS, OUTPUT_FS]])
      this.programs[name] = this.compile(vs, fs);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  private compile(vs: string, fs: string): WebGLProgram {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  private texture(w = 1, h = 1): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  private target(key: string, w: number, h: number): Target {
    let t = this.targets.get(key);
    if (t && (t.w !== w || t.h !== h)) { this.gl.deleteFramebuffer(t.fb); this.gl.deleteTexture(t.tex); t = undefined; }
    if (!t) {
      const gl = this.gl, tex = this.texture(w, h), fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      t = { fb, tex, w, h };
      this.targets.set(key, t);
    }
    return t;
  }

  private bind(t: Target | null, w: number, h: number) {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, t?.fb ?? null);
    this.gl.viewport(0, 0, w, h);
  }

  private clear(t: Target, a: number) {
    this.bind(t, t.w, t.h);
    this.gl.clearColor(0, 0, 0, a);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  private pass(name: string, out: Target | null, w: number, h: number, textures: Record<string, WebGLTexture>, set: (u: (n: string) => WebGLUniformLocation | null) => void) {
    const gl = this.gl, p = this.programs[name];
    this.bind(out, w, h);
    gl.useProgram(p);
    Object.entries(textures).forEach(([n, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(p, n), i);
    });
    set((n) => gl.getUniformLocation(p, n));
    const a = gl.getAttribLocation(p, 'a');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Keeps a video element in step with the master clock. */
  private sync(v: HTMLVideoElement, time: number, speed: number, playing: boolean) {
    if (!(v.duration > 0)) return;
    const want = (time * speed) % v.duration;
    const rate = Math.min(4, Math.max(0.1, speed));
    if (playing && speed > 0) {
      if (v.playbackRate !== rate) v.playbackRate = rate;
      const drift = Math.abs(v.currentTime - want);
      if (drift > 0.2 && drift < v.duration - 0.2 && !v.seeking) v.currentTime = want;
      if (v.paused) void v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.04 && !v.seeking) v.currentTime = want;
    }
  }

  private load(clip: Clip): Media {
    let m = this.media.get(clip.id);
    if (m) return m;
    const el = clip.type === 'video' ? document.createElement('video') : new Image();
    el.crossOrigin = 'anonymous';
    m = { el, tex: this.texture(), ready: false, error: false, uploaded: false };
    const entry = m;
    const fail = () => { entry.error = true; this.errors.add(clip.id); };
    el.onerror = fail;
    if (el instanceof HTMLVideoElement) {
      el.muted = true; el.loop = true; el.preload = 'auto'; el.playsInline = true;
      el.onloadeddata = () => { entry.ready = true; };
    } else el.onload = () => { entry.ready = true; };
    el.src = mediaUrl(clip.path!);
    this.media.set(clip.id, m);
    return m;
  }

  /**
   * Loads every video and image the project lists, so that picking one during a show does not
   * start from black, and frees the ones it no longer lists.
   */
  setMedia(clips: Clip[]) {
    const keep = new Set(clips.map((c) => c.id));
    for (const [id, m] of this.media) if (!keep.has(id)) {
      if (m.el instanceof HTMLVideoElement) { m.el.pause(); m.el.removeAttribute('src'); m.el.load(); }
      this.gl.deleteTexture(m.tex);
      this.media.delete(id);
      this.errors.delete(id);
    }
    for (const clip of clips) if (clip.path) this.load(clip);
  }

  private drawClip(clip: Clip, out: Target, time: number, speed: number, playing: boolean): void {
    const gl = this.gl;
    if (clip.type === 'gen') {
      this.pass('gen', out, out.w, out.h, {}, (u) => {
        gl.uniform1i(u('kind'), GEN_ORDER.indexOf(clip.gen!));
        gl.uniform1f(u('t'), time * speed);
        gl.uniform2f(u('res'), out.w, out.h);
      });
      return;
    }
    const m = this.load(clip);
    if (m.el instanceof HTMLVideoElement) this.sync(m.el, time, speed, playing);
    if (m.ready && (m.el instanceof HTMLVideoElement ? m.el.readyState >= 2 : !m.uploaded)) {
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.el);
      m.uploaded = true;
    }
    if (!m.uploaded) return this.clear(out, 0);
    // stretched to the composition size
    this.pass('fx', out, out.w, out.h, { tex: m.tex }, (u) => { gl.uniform1i(u('kind'), 1); gl.uniform1f(u('amt'), 0); });
  }

  /** Applies a stack of effects, returning the texture holding the result. */
  private effects(input: Target, fx: Fx[], key: string): Target {
    let cur = input;
    fx.forEach((f, i) => {
      const out = this.target(`${key}-fx${i % 2}`, input.w, input.h);
      this.pass('fx', out, out.w, out.h, { tex: cur.tex }, (u) => {
        this.gl.uniform1i(u('kind'), FX_ORDER.indexOf(f.type));
        this.gl.uniform1f(u('amt'), f.amount);
        this.gl.uniform2f(u('texel'), 1 / out.w, 1 / out.h);
      });
      cur = out;
    });
    return cur;
  }

  private compose(p: Project, time: number, playing: boolean): Target {
    const { w, h } = p.size;
    let base = this.target('comp-a', w, h), next = this.target('comp-b', w, h);
    this.clear(base, 1);
    for (const layer of p.layers) {
      const clip = p.clips.find((c) => c.id === layer.clipId);
      if (!clip || layer.opacity <= 0) continue;
      const raw = this.target('layer', w, h);
      this.drawClip(clip, raw, time, layer.speed, playing);
      const done = this.effects(raw, layer.fx, 'layer');
      this.pass('blend', next, w, h, { base: base.tex, top: done.tex }, (u) => {
        this.gl.uniform1i(u('mode'), BLEND_ORDER.indexOf(layer.blend));
        this.gl.uniform1f(u('opacity'), layer.opacity);
      });
      [base, next] = [next, base];
    }
    return base;
  }

  private vertices(m: Mapping, pts: Pt[], fit: 'slice' | 'stage', w: number, h: number): Float32Array {
    const v: number[] = [];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(1, Math.max(...xs) - x0), bh = Math.max(1, Math.max(...ys) - y0);
    if (pts.length === 4 && fit === 'slice') {
      const q = orderQuad(pts), weight = quadWeights(q), st = [[0, 1], [1, 1], [1, 0], [0, 0]];
      for (const i of [0, 1, 2, 0, 2, 3]) v.push(q[i][0], q[i][1], st[i][0] * weight[i], st[i][1] * weight[i], weight[i]);
    } else {
      for (const i of earcut(pts.flat())) {
        const [x, y] = pts[i];
        const s = fit === 'stage' ? x / w : (x - x0) / bw, t = fit === 'stage' ? 1 - y / h : 1 - (y - y0) / bh;
        v.push(x, y, s, t, 1);
      }
    }
    return new Float32Array(v);
  }

  private stage(p: Project, comp: Target, time: number, playing: boolean, test: boolean): Target {
    const gl = this.gl, { w, h } = p.size;
    const stage = this.target('stage', w, h);
    this.clear(stage, 1);
    p.mapping.slices.forEach((s, index) => {
      let src = comp;
      if (test) {
        src = this.target('slice-src', w, h);
        this.drawClip({ id: 'test', name: 'test', type: 'gen', gen: 'grid' }, src, index * 0.37, 1, false);
      } else if (s.source !== 'composition') {
        const clip = p.clips.find((c) => c.id === s.source);
        if (!clip) return;
        src = this.target('slice-src', w, h);
        this.drawClip(clip, src, time, 1, playing);
      }
      if (!test) src = this.effects(src, s.fx, 'slice');
      this.bind(stage, w, h);
      const prog = this.programs.slice;
      gl.useProgram(prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(gl.getUniformLocation(prog, 'tex'), 0);
      gl.uniform2f(gl.getUniformLocation(prog, 'size'), w, h);
      gl.uniform1f(gl.getUniformLocation(prog, 'opacity'), test ? 1 : s.opacity);
      const data = this.vertices(p.mapping, slicePoints(p.mapping, s), s.fit, w, h);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
      const pos = gl.getAttribLocation(prog, 'pos'), st = gl.getAttribLocation(prog, 'st');
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(st);
      gl.vertexAttribPointer(st, 3, gl.FLOAT, false, 20, 8);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 5);
      gl.disableVertexAttribArray(st);
      gl.disable(gl.BLEND);
    });
    return stage;
  }

  private frame: { comp: Target; stage: Target } | null = null;

  render(p: Project, time: number, playing: boolean, test: boolean) {
    const comp = this.compose(p, time, playing);
    this.frame = { comp, stage: this.stage(p, comp, time, playing, test) };
  }

  private show(w: number, h: number, draw: () => void, into: HTMLCanvasElement) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    draw();
    if (into.width !== w || into.height !== h) { into.width = w; into.height = h; }
    into.getContext('2d')!.drawImage(this.canvas, 0, 0);
  }

  /** Copies the composition or the mapped stage into a 2D canvas, used for previews. */
  preview(which: 'comp' | 'stage', into: HTMLCanvasElement) {
    if (!this.frame) return;
    const t = this.frame[which], w = 960, h = Math.round((960 * t.h) / t.w);
    this.show(w, h, () => this.pass('fx', null, w, h, { tex: t.tex }, (u) => { this.gl.uniform1i(u('kind'), 1); this.gl.uniform1f(u('amt'), 0); }), into);
  }

  output(o: Output, size: { w: number; h: number }, w: number, h: number, into: HTMLCanvasElement) {
    if (!this.frame) return;
    const gl = this.gl;
    this.show(w, h, () => this.pass('output', null, w, h, { tex: this.frame!.stage.tex }, (u) => {
      gl.uniform4f(u('region'), o.region.x / size.w, o.region.y / size.h, o.region.w / size.w, o.region.h / size.h);
      gl.uniform4f(u('edge'), o.edge.left, o.edge.right, o.edge.top, o.edge.bottom);
      gl.uniform1f(u('gamma'), o.gamma);
      gl.uniform1f(u('lift'), o.blackLift);
    }), into);
  }
}
