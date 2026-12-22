import { useState, type DragEvent } from 'react';
import type { BlendMode, Clip, GenName, Layer } from '../../core/types';
import { newLayer } from '../../core/project';
import { mediaUrl } from '../engine/engine';
import { FxStack, Select, Slider } from './controls';
import type { AppState } from './useApp';

export const GEN_ART: Record<GenName, string> = {
  bars: 'linear-gradient(90deg,#f4f1e8 33%,#e0483e 33% 66%,#1b2a4a 66%)',
  rings: 'repeating-radial-gradient(circle,#2fb7c4 0 6px,#0a2230 6px 16px)',
  grid: 'repeating-linear-gradient(0deg,#f0c93a 0 2px,transparent 2px 18px),repeating-linear-gradient(90deg,#f0c93a 0 2px,#2a2410 2px 18px)',
  gradient: 'linear-gradient(120deg,#e0483e,#f2a35e 45%,#2f7fd0)',
  dots: 'radial-gradient(circle,#fff 0 2px,transparent 3px) 0 0/16px 16px,#23415f',
  stripes: 'repeating-linear-gradient(45deg,#3c9d74 0 12px,#e9eee2 12px 17px,#14352a 17px 28px)',
  pinwheel: 'repeating-conic-gradient(#f4f1e8 0 15deg,#d9553f 15deg 30deg)',
  glow: 'radial-gradient(circle,#fff,#f2b35e 22%,#7a2c2c 55%,#120a0c 85%)',
};

export function clipArt(c: Clip | undefined): string {
  if (!c) return '#2b2d30';
  if (c.type === 'gen') return GEN_ART[c.gen!];
  return c.type === 'image' ? `url("${mediaUrl(c.path!)}") center/cover` : 'linear-gradient(135deg,#444,#222)';
}

const VIDEO = /\.(mp4|m4v|mov|webm|ogv)$/i, IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;

export function Visual({ app }: { app: AppState }) {
  const { project: p, edit, locked } = app;
  const [layerId, setLayerId] = useState('l1');
  const layer = p.layers.find((l) => l.id === layerId) ?? p.layers[0];
  const setLayer = (id: string, change: Partial<Layer>, key?: string, perform?: boolean) =>
    edit((q) => ({ ...q, layers: q.layers.map((l) => (l.id === id ? { ...l, ...change } : l)) }), key && `${id}-${key}`, perform);

  const addFiles = async (paths: string[]) => {
    const usable = paths.filter((f) => VIDEO.test(f) || IMAGE.test(f));
    if (!usable.length) return paths.length && app.setMessage('ใช้ได้เฉพาะไฟล์วิดีโอและรูปภาพ');
    await window.ify.allowMedia(usable);
    edit((q) => ({ ...q, clips: [...q.clips, ...usable.map((path, i): Clip => ({
      id: `m${Date.now().toString(36)}${i}`, name: path.split(/[\\/]/).pop()!, type: VIDEO.test(path) ? 'video' : 'image', path }))] }));
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    void addFiles([...e.dataTransfer.files].map((f) => window.ify.pathOf(f)));
  };

  const order = [...p.layers].reverse();
  return (
    <div className="cols" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <aside>
        <h1>Layer</h1>
        {order.map((l) => {
          const c = p.clips.find((x) => x.id === l.clipId);
          return (
            <button key={l.id} className={`row${l.id === layer.id ? ' on' : ''}`} aria-pressed={l.id === layer.id} onClick={() => setLayerId(l.id)}>
              <span className="swatch" style={{ background: clipArt(c) }} />
              <span>{l.name}<br /><small>{c ? c.name : 'ว่าง'}, {Math.round(l.opacity * 100)}%</small></span>
            </button>
          );
        })}
        <div className="pair">
          <button disabled={locked || p.layers.length >= 8} onClick={() => edit((q) => ({ ...q, layers: [...q.layers, newLayer(q.layers.length + 1, null)] }))}>เพิ่ม layer</button>
          <button disabled={locked || p.layers.length < 2} onClick={() => edit((q) => ({ ...q, layers: q.layers.filter((l) => l.id !== layer.id) }))}>ลบ layer</button>
        </div>
        <p className="muted">layer บนสุดอยู่หน้าสุด</p>
      </aside>
      <main>
        <div className="tools">
          <button disabled={locked} onClick={async () => addFiles(await window.ify.pickMedia())}>เพิ่มวิดีโอหรือรูป…</button>
          <span className="hint" role="status">{locked ? 'โหมดโชว์: กดเปลี่ยน clip ได้ การตั้งค่าอื่นล็อกไว้' : app.message || 'กด clip เพื่อเล่นใน layer นั้น ลากไฟล์มาวางได้'}</span>
        </div>
        <div className="view">
          <div className="frame" style={{ aspectRatio: `${p.size.w}/${p.size.h}`, height: '100%' }}>
            <canvas aria-label="ภาพรวมทุก layer" ref={(el) => { app.previews.current.comp = el; }} />
          </div>
        </div>
        <div className="deck">
          {order.map((l) => (
            <div className="track" key={l.id}>
              <label>{l.name}
                <input type="range" aria-label={`ความทึบ ${l.name}`} min={0} max={100} value={Math.round(l.opacity * 100)} disabled={locked}
                  onChange={(e) => setLayer(l.id, { opacity: Number(e.target.value) / 100 }, 'opacity')} />
              </label>
              <div className="clips">
                <button className={`clip${l.clipId === null ? ' on' : ''}`} onClick={() => setLayer(l.id, { clipId: null }, undefined, true)}>
                  <span className="art" /><span className="name">ว่าง</span>
                </button>
                {p.clips.map((c) => (
                  <button key={c.id} className={`clip${l.clipId === c.id ? ' on' : ''}`} aria-pressed={l.clipId === c.id} title={c.path ?? c.name}
                    onClick={() => { setLayerId(l.id); setLayer(l.id, { clipId: c.id }, undefined, true); }}>
                    <span className="art" style={{ background: clipArt(c) }} />
                    <span className="name">{app.engine.errors.has(c.id) ? <span className="warn">เปิดไม่ได้: </span> : null}{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </main>
      <aside className="props">
        <h2>{layer.name}</h2>
        <Slider label="ความทึบ" value={layer.opacity} scale={100} min={0} max={100} unit="%" disabled={locked} onChange={(v) => setLayer(layer.id, { opacity: v }, 'opacity')} />
        <Slider label="ความเร็ว" value={layer.speed} scale={100} min={0} max={300} unit="%" disabled={locked} onChange={(v) => setLayer(layer.id, { speed: v }, 'speed')} />
        <Select label="การผสมภาพ" value={layer.blend} disabled={locked} options={[['normal', 'ปกติ'], ['screen', 'Screen'], ['add', 'Add'], ['multiply', 'Multiply'], ['difference', 'Difference']]}
          onChange={(v) => setLayer(layer.id, { blend: v as BlendMode })} />
        <FxStack fx={layer.fx} disabled={locked} onChange={(fx, key) => setLayer(layer.id, { fx }, key)} />
        {layer.clipId && p.clips.find((c) => c.id === layer.clipId)?.path && (
          <div className="group">
            <button disabled={locked} onClick={() => edit((q) => ({
              ...q, clips: q.clips.filter((c) => c.id !== layer.clipId),
              layers: q.layers.map((l) => (l.clipId === layer.clipId ? { ...l, clipId: null } : l)),
              mapping: { ...q.mapping, slices: q.mapping.slices.map((s) => (s.source === layer.clipId ? { ...s, source: 'composition' } : s)) },
            }))}>เอา clip นี้ออกจากงาน</button>
          </div>
        )}
      </aside>
    </div>
  );
}
