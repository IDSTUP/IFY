import type { Fx, FxType } from '../../core/types';

export function Slider(p: { label: string; value: number; min: number; max: number; step?: number; unit?: string; scale?: number; disabled?: boolean; onChange(v: number): void }) {
  const scale = p.scale ?? 1;
  return (
    <label className="field" style={{ display: 'block' }}>
      <span>{p.label}<b style={{ fontWeight: 400 }}>{Math.round(p.value * scale * 10) / 10}{p.unit}</b></span>
      <input type="range" aria-label={p.label} min={p.min} max={p.max} step={p.step ?? 1} disabled={p.disabled} value={p.value * scale} onChange={(e) => p.onChange(Number(e.target.value) / scale)} />
    </label>
  );
}

export function Select(p: { label: string; value: string; options: [string, string][]; disabled?: boolean; onChange(v: string): void }) {
  return (
    <label className="field" style={{ display: 'block' }}>
      <span>{p.label}</span>
      <select aria-label={p.label} value={p.value} disabled={p.disabled} onChange={(e) => p.onChange(e.target.value)}>
        {p.options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}

export const FX_NAMES: [FxType, string][] = [['blur', 'เบลอ'], ['gray', 'ขาวดำ'], ['invert', 'กลับสี'], ['contrast', 'เพิ่มความต่าง'], ['hue', 'หมุนสี'], ['mirror', 'สะท้อนซ้ายขวา']];

export function FxStack(p: { fx: Fx[]; disabled?: boolean; onChange(fx: Fx[], key?: string): void }) {
  const move = (i: number, d: number) => {
    const next = [...p.fx];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    p.onChange(next);
  };
  return (
    <div className="field">
      <span>Effect ซ้อนกันได้</span>
      {p.fx.map((f, i) => {
        const name = FX_NAMES.find((n) => n[0] === f.type)![1];
        return (
          <div className="fx" key={i}>
            <div className="head">
              <span style={{ flex: 1 }}>{name}</span>
              <button aria-label={`เลื่อน ${name} ขึ้น`} disabled={p.disabled || i === 0} onClick={() => move(i, -1)}>↑</button>
              <button aria-label={`เลื่อน ${name} ลง`} disabled={p.disabled || i === p.fx.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button aria-label={`เอา ${name} ออก`} disabled={p.disabled} onClick={() => p.onChange(p.fx.filter((_, j) => j !== i))}>×</button>
            </div>
            <input type="range" aria-label={`ความแรงของ ${name}`} min={0} max={100} disabled={p.disabled} value={Math.round(f.amount * 100)}
              onChange={(e) => p.onChange(p.fx.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) / 100 } : x)), `fx${i}`)} />
          </div>
        );
      })}
      <select aria-label="เพิ่ม effect" value="" disabled={p.disabled || p.fx.length >= 6} onChange={(e) => p.onChange([...p.fx, { type: e.target.value as FxType, amount: e.target.value === 'hue' ? 0.33 : 0.6 }])}>
        <option value="">เพิ่ม effect…</option>
        {FX_NAMES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </div>
  );
}
