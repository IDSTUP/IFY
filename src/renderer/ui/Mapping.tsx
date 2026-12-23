import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Mapping as M, Output, Pt, Slice } from '../../core/types';
import { addSlice, cutSlice, deleteSlice, sharedPointIds, slicePoints } from '../../core/mapping';
import { nudge, snap } from '../../core/edit';
import { FxStack, Select, Slider } from './controls';
import { clipArt } from './Visual';
import type { AppState } from './useApp';

type Tool = 'pick' | 'cut' | 'draw';
type Drag = { key: string; from: Pt; base: M; sliceId: string; ids: string[]; snapping: boolean } | { cut: Pt };

let gesture = 0;

export function Mapping({ app }: { app: AppState }) {
  const { project: p, edit, locked } = app;
  const m = p.mapping;
  const [panel, setPanel] = useState<'slice' | 'output'>('slice');
  const [sliceId, setSliceId] = useState('s1');
  const [pointId, setPointId] = useState<string | null>(null);
  const [outputId, setOutputId] = useState('o1');
  const [tool, setTool] = useState<Tool>('pick');
  const [draft, setDraft] = useState<Pt[]>([]);
  const [linked, setLinked] = useState(true);
  const [hint, setHint] = useState('');
  const drag = useRef<Drag | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const slice = m.slices.find((s) => s.id === sliceId) ?? m.slices[0];
  const output = p.outputs.find((o) => o.id === outputId) ?? p.outputs[0];
  const shared = sharedPointIds(m);
  const reach = p.size.w / 120;

  const mapping = (next: M, key?: string) => edit((q) => ({ ...q, mapping: next }), key);
  const setSlice = (change: Partial<Slice>, key?: string) => slice && mapping({ ...m, slices: m.slices.map((s) => (s.id === slice.id ? { ...s, ...change } : s)) }, key && `${slice.id}-${key}`);
  const setOutput = (change: Partial<Output>, key?: string) => edit((q) => ({ ...q, outputs: q.outputs.map((o) => (o.id === output.id ? { ...o, ...change } : o)) }), key && `${output.id}-${key}`);

  const at = (e: ReactPointerEvent | PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * p.size.w, ((e.clientY - r.top) / r.height) * p.size.h];
  };
  const choose = (t: Tool) => { setTool(t); setDraft([]); setHint(''); };

  const grab = (e: ReactPointerEvent, s: Slice, ids: string[]) => {
    if (tool !== 'pick') return;
    e.stopPropagation();
    setSliceId(s.id);
    setPointId(ids.length === 1 ? ids[0] : null);
    setHint('');
    if (locked || e.button !== 0) return;
    svg.current!.setPointerCapture(e.pointerId);
    drag.current = { key: `drag-${++gesture}`, from: at(e), base: m, sliceId: s.id, ids, snapping: !e.altKey };
  };
  const down = (e: ReactPointerEvent) => {
    if (locked || e.button !== 0) return;
    if (tool === 'cut') { svg.current!.setPointerCapture(e.pointerId); const a = at(e); drag.current = { cut: a }; setDraft([a, a]); }
    if (tool === 'draw') setDraft([...draft, snap(at(e), Object.values(m.points), p.size, reach)]);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if ('cut' in d) return setDraft([d.cut, at(e)]);
    const to = at(e);
    let by: Pt = [to[0] - d.from[0], to[1] - d.from[1]];
    if (Math.hypot(by[0], by[1]) < 2) return;
    if (d.ids.length === 1 && d.snapping) {
      const start = d.base.points[d.ids[0]];
      const others = Object.entries(d.base.points).filter(([id]) => id !== d.ids[0]).map(([, v]) => v);
      const s = snap([start[0] + by[0], start[1] + by[1]], others, p.size, reach);
      by = [s[0] - start[0], s[1] - start[1]];
    }
    // always worked out from where the drag began, so a detached corner is only copied once
    mapping(nudge(d.base, d.sliceId, d.ids, by, linked).mapping, d.key);
  };
  const up = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if ('cut' in d) {
      setDraft([]);
      const r = slice && cutSlice(m, slice.id, d.cut, at(e));
      if (r) { mapping(r.mapping); setHint('ตัดเป็น 2 ชิ้นแล้ว เปลี่ยนภาพของแต่ละชิ้นได้ทางขวา'); }
      else setHint('ลากเส้นให้ผ่าน slice ที่เลือกจากขอบหนึ่งไปอีกขอบ');
    } else if (!linked) {
      // the copy got a new id: forget the selected corner
      setPointId(null);
    }
  };
  const finishDraw = () => {
    const r = addSlice(m, draft);
    if (!r) return setHint('คลิกอย่างน้อย 3 จุดก่อนปิดรูป');
    mapping(r.mapping); setSliceId(r.newId); choose('pick');
  };
  const remove = () => {
    if (!slice) return;
    mapping(deleteSlice(m, slice.id));
    setPointId(null);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || panel !== 'slice') return;
      if (e.key === 'Escape') { choose('pick'); setPointId(null); }
      if (e.key === 'Enter' && tool === 'draw') { e.preventDefault(); finishDraw(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && tool === 'pick') remove();
      const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Pt>)[e.key];
      if (step && slice && !locked) {
        e.preventDefault();
        const k = e.shiftKey ? 10 : 1;
        const one = pointId && slice.points.includes(pointId);
        const r = nudge(m, slice.id, one ? [pointId] : slice.points, [step[0] * k, step[1] * k], linked);
        mapping(r.mapping, `nudge-${slice.id}-${pointId}`);
        if (one) setPointId(r.ids[0]);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const points = (pts: Pt[]) => pts.map((q) => q.join(',')).join(' ');
  const r = p.size.w / 140;
  const text = hint || (locked ? 'โหมดโชว์: ล็อกการแก้ไขไว้' : panel === 'output' ? 'กรอบคือส่วนของภาพที่โปรเจกเตอร์แต่ละตัวฉาย' :
    { pick: 'ลากมุมหรือทั้งชิ้น ลูกศรขยับทีละ 1 (Shift = 10) กด Alt ค้างเพื่อไม่ snap', cut: `ลากเส้นผ่าน “${slice?.name ?? ''}” เพื่อตัดเป็น 2 ชิ้น`, draw: 'คลิกวางมุมทีละจุด แล้วกด Enter หรือปิดรูป' }[tool]);

  return (
    <div className="cols">
      <aside>
        <div className="pair" style={{ marginBottom: 12 }}>
          <button className={panel === 'slice' ? 'on' : ''} onClick={() => setPanel('slice')}>Slice</button>
          <button className={panel === 'output' ? 'on' : ''} onClick={() => { setPanel('output'); choose('pick'); }}>โปรเจกเตอร์</button>
        </div>
        {panel === 'slice' ? <>
          {m.slices.map((s) => (
            <button key={s.id} className={`row${s.id === slice?.id ? ' on' : ''}`} aria-pressed={s.id === slice?.id} onClick={() => { setSliceId(s.id); setPointId(null); }}>
              <span className="swatch" style={{ background: s.source === 'composition' ? 'linear-gradient(120deg,#e0483e,#2f7fd0)' : clipArt(p.clips.find((c) => c.id === s.source)) }} />
              <span>{s.name}<br /><small>{s.points.length} มุม</small></span>
            </button>
          ))}
          {!m.slices.length && <p className="muted">ยังไม่มี slice กด “วาดรูปใหม่”</p>}
          <p className="muted">มุมสีฟ้าใช้ร่วมกันหลาย slice</p>
        </> : <>
          {p.outputs.map((o) => (
            <button key={o.id} className={`row${o.id === output.id ? ' on' : ''}`} onClick={() => setOutputId(o.id)}>
              <span className="swatch" style={{ background: app.open.includes(o.id) ? '#8fe0ad' : '#3b3d41' }} />
              <span>{o.name}<br /><small>{app.open.includes(o.id) ? 'กำลังส่งภาพ' : 'ปิดอยู่'}</small></span>
            </button>
          ))}
          <div className="pair">
            <button disabled={locked || p.outputs.length >= 8} onClick={() => edit((q) => {
              const n = q.outputs.length + 1;
              return { ...q, outputs: [...q.outputs, { ...structuredClone(q.outputs[0]), id: `o${Date.now().toString(36)}`, name: `โปรเจกเตอร์ ${n}`, displayId: null }] };
            })}>เพิ่ม</button>
            <button disabled={locked || p.outputs.length < 2} onClick={() => { app.closeOutput(output.id); edit((q) => ({ ...q, outputs: q.outputs.filter((o) => o.id !== output.id) })); }}>ลบ</button>
          </div>
        </>}
      </aside>
      <main>
        <div className="tools">
          {panel === 'slice' && <>
            <button className={tool === 'pick' ? 'on' : ''} onClick={() => choose('pick')}>เลือกและขยับ</button>
            <button className={tool === 'cut' ? 'on' : ''} disabled={locked || !slice} onClick={() => choose('cut')}>ตัดแบ่ง</button>
            <button className={tool === 'draw' ? 'on' : ''} disabled={locked} onClick={() => choose('draw')}>วาดรูปใหม่</button>
            {tool === 'draw' && <button onClick={finishDraw}>ปิดรูป</button>}
            <button disabled={locked || !slice} onClick={remove}>ลบ slice</button>
          </>}
          <button disabled={locked || !app.canUndo} onClick={() => app.undo(false)}>ย้อนกลับ</button>
          <button disabled={locked || !app.canRedo} onClick={() => app.undo(true)}>ทำซ้ำ</button>
          <button className={app.test ? 'on' : ''} aria-pressed={app.test} onClick={() => app.setTest(!app.test)}>ภาพทดสอบ</button>
          <span className="hint" role="status">{text}</span>
        </div>
        <div className="view">
          <div className="frame" style={{ aspectRatio: `${p.size.w}/${p.size.h}`, width: '100%' }}>
            <canvas ref={(el) => { app.previews.current.stage = el; }} />
            <svg ref={svg} role="img" aria-label="พื้นที่วาดและตัด slice" viewBox={`0 0 ${p.size.w} ${p.size.h}`} onPointerDown={down} onPointerMove={move} onPointerUp={up}
              style={{ touchAction: 'none', overflow: 'visible', cursor: tool === 'pick' ? 'default' : 'crosshair' }}>
              {m.slices.map((s) => (
                <polygon key={s.id} data-slice={s.id} points={points(slicePoints(m, s))} fill="transparent" stroke={s.id === slice?.id ? '#fff' : '#a9abae'} strokeWidth={s.id === slice?.id ? 3 : 1.5}
                  vectorEffect="non-scaling-stroke" onPointerDown={(e) => panel === 'slice' && grab(e, s, s.points)} />
              ))}
              {panel === 'output' && p.outputs.map((o) => (
                <rect key={o.id} x={o.region.x} y={o.region.y} width={o.region.w} height={o.region.h} fill={o.id === output.id ? '#9ad1ff22' : 'none'} stroke="#9ad1ff" strokeDasharray="14 10" strokeWidth={o.id === output.id ? 6 : 2} pointerEvents="none" />
              ))}
              {draft.length > 0 && <polyline points={points(draft)} fill="none" stroke="#fff" strokeWidth={3} strokeDasharray="12 9" />}
              {tool === 'draw' && draft.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={r / 2} fill="#fff" />)}
              {panel === 'slice' && tool === 'pick' && !locked && slice?.points.map((id) => (
                <circle key={id} data-point={id} cx={m.points[id][0]} cy={m.points[id][1]} r={id === pointId ? r * 1.4 : r} fill={shared.has(id) && linked ? '#9ad1ff' : '#fff'}
                  stroke="#101112" strokeWidth={3} style={{ cursor: 'grab' }} onPointerDown={(e) => grab(e, slice, [id])} />
              ))}
            </svg>
          </div>
        </div>
      </main>
      <aside className="props">
        {panel === 'slice' && slice && <>
          <label className="field" style={{ display: 'block' }}><span>ชื่อ</span>
            <input type="text" aria-label="ชื่อ slice" value={slice.name} disabled={locked} onChange={(e) => setSlice({ name: e.target.value }, 'name')} />
          </label>
          <Select label="ภาพใน slice" value={slice.source} disabled={locked} options={[['composition', 'ภาพรวมจาก Visual'], ...p.clips.map((c): [string, string] => [c.id, c.name])]} onChange={(v) => setSlice({ source: v })} />
          <Select label="การวางภาพ" value={slice.fit} disabled={locked} options={[['slice', 'ยืดให้เต็ม slice'], ['stage', 'ตามตำแหน่งบนเวที']]} onChange={(v) => setSlice({ fit: v as Slice['fit'] })} />
          <Slider label="ความทึบ" value={slice.opacity} scale={100} min={0} max={100} unit="%" disabled={locked} onChange={(v) => setSlice({ opacity: v }, 'opacity')} />
          <FxStack fx={slice.fx} disabled={locked} onChange={(fx, key) => setSlice({ fx }, key)} />
          <label className="field inline">มุมที่ติดกันขยับด้วยกัน<input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /></label>
        </>}
        {panel === 'output' && <>
          <h2>{output.name}</h2>
          <Select label="จอที่ส่งภาพออก" value={String(output.displayId ?? '')} disabled={locked}
            options={[['', 'อัตโนมัติ (จอที่สอง)'], ...app.displays.map((d): [string, string] => [String(d.id), `${d.label} ${d.width}x${d.height}${d.primary ? ' (จอหลัก)' : ''}`])]}
            onChange={(v) => { app.closeOutput(output.id); setOutput({ displayId: v ? Number(v) : null }); }} />
          <button style={{ width: '100%', marginBottom: 14 }} onClick={() => (app.open.includes(output.id) ? app.closeOutput(output.id) : app.openOutput(output.id))}>
            {app.open.includes(output.id) ? 'ปิดเอาต์พุต' : 'เปิดเอาต์พุต'}
          </button>
          {app.displays.length < 2 && <p className="muted">พบจอเดียว เอาต์พุตจะเปิดเป็นหน้าต่างธรรมดา เมื่อต่อโปรเจกเตอร์จะเต็มจอให้เอง กด Esc ในหน้าต่างนั้นเพื่อปิด</p>}
          <div className="group"><p className="muted">ส่วนของภาพที่ฉาย (pixel)</p></div>
          <div className="pair">
            {(['x', 'y', 'w', 'h'] as const).map((k) => (
              <label className="field" key={k}><span>{{ x: 'ซ้าย', y: 'บน', w: 'กว้าง', h: 'สูง' }[k]}</span>
                <input type="number" aria-label={k} value={output.region[k]} disabled={locked}
                  onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setOutput({ region: { ...output.region, [k]: k === 'w' || k === 'h' ? Math.max(16, v) : v } }, k); }} />
              </label>
            ))}
          </div>
          <div className="group"><p className="muted">ขอบจางสำหรับต่อภาพหลายตัว</p></div>
          {(['left', 'right', 'top', 'bottom'] as const).map((k) => (
            <Slider key={k} label={{ left: 'ซ้าย', right: 'ขวา', top: 'บน', bottom: 'ล่าง' }[k]} value={output.edge[k]} scale={100} min={0} max={50} unit="%" disabled={locked}
              onChange={(v) => setOutput({ edge: { ...output.edge, [k]: v } }, k)} />
          ))}
          <Slider label="Gamma ของขอบจาง" value={output.gamma} scale={10} min={10} max={35} disabled={locked} onChange={(v) => setOutput({ gamma: v }, 'gamma')} />
          <Slider label="ชดเชยระดับสีดำ" value={output.blackLift} scale={100} min={0} max={20} step={0.5} unit="%" disabled={locked} onChange={(v) => setOutput({ blackLift: v }, 'lift')} />
        </>}
      </aside>
    </div>
  );
}
