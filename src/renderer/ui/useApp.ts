import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../../core/types';
import { History } from '../../core/history';
import { newClock, pause, play, seek, timeAt, type Clock } from '../../core/clock';
import { defaultProject, mediaPaths, parseProject, serialize } from '../../core/project';
import { Engine } from '../engine/engine';
import type { Display } from './env';

export type Edit = (change: (p: Project) => Project, key?: string, perform?: boolean) => void;

/** Project, clock, outputs and the render loop. */
export function useApp() {
  const history = useRef(new History<Project>(defaultProject()));
  const [project, setProject] = useState(history.current.value);
  const [engine] = useState(() => new Engine());
  const clock = useRef<Clock>(newClock());
  const [playing, setPlaying] = useState(false);
  const [black, setBlack] = useState(false);
  const [locked, setLocked] = useState(false);
  const [test, setTest] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [displays, setDisplays] = useState<Display[]>([]);
  const [open, setOpen] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const windows = useRef(new Map<string, Window>());
  const previews = useRef<{ comp: HTMLCanvasElement | null; stage: HTMLCanvasElement | null }>({ comp: null, stage: null });
  const timeLabel = useRef<HTMLDivElement>(null);
  const live = useRef({ project, black, test, locked });
  live.current = { project, black, test, locked };

  // perform: something done during a show (changing a clip), which show mode still allows
  const edit: Edit = useCallback((change, key, perform) => {
    if (live.current.locked && !perform) return;
    const next = change(history.current.value);
    if (next === history.current.value) return;
    live.current.project = history.current.set(next, key);
    setProject(next);
  }, []);

  const load = useCallback(async (p: Project) => {
    await window.ify.allowMedia(mediaPaths(p));
    engine.setMedia([]);
    live.current.project = history.current.reset(p);
    setProject(p);
  }, [engine]);

  const togglePlay = useCallback(() => {
    const now = performance.now();
    clock.current = clock.current.playing ? pause(clock.current, now) : play(clock.current, now);
    setPlaying(clock.current.playing);
  }, []);
  const rewind = useCallback(() => { clock.current = seek(clock.current, 0, performance.now()); }, []);

  // reopen the last work
  useEffect(() => {
    void (async () => {
      try {
        const saved = await window.ify.restore();
        if (saved) { await load(parseProject(saved.text)); setFileName(saved.file); }
      } catch (e) { setMessage(`เปิดงานล่าสุดไม่ได้: ${(e as Error).message}`); }
      setReady(true);
    })();
  }, [load]);

  useEffect(() => {
    if (!ready) return;
    engine.setMedia(project.clips);
    const t = setTimeout(() => void window.ify.autosave(serialize(project)), 500);
    return () => clearTimeout(t);
  }, [project, ready, engine]);

  // a change made just before quitting still reaches the autosave
  useEffect(() => {
    const flush = () => { if (ready) void window.ify.autosave(serialize(live.current.project)); };
    addEventListener('beforeunload', flush);
    return () => removeEventListener('beforeunload', flush);
  }, [ready]);

  useEffect(() => {
    const refresh = () => void window.ify.displays().then(setDisplays);
    refresh();
    window.ify.onDisplays(refresh);
  }, []);

  useEffect(() => {
    let frame = 0, last = '';
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const { project: p, black: dark, test: pattern } = live.current;
      const t = timeAt(clock.current, performance.now());
      engine.render(p, t, clock.current.playing, pattern);
      if (previews.current.comp) engine.preview('comp', previews.current.comp);
      if (previews.current.stage) engine.preview('stage', previews.current.stage);
      for (const [id, win] of windows.current) {
        if (win.closed) { windows.current.delete(id); setOpen([...windows.current.keys()]); continue; }
        const canvas = win.document.getElementById('out') as HTMLCanvasElement | null;
        const o = p.outputs.find((x) => x.id === id);
        if (!canvas || !o) continue;
        const w = Math.max(1, Math.round(canvas.clientWidth * win.devicePixelRatio)), h = Math.max(1, Math.round(canvas.clientHeight * win.devicePixelRatio));
        if (dark) { canvas.width = w; canvas.height = h; } // a resized canvas is cleared: the body behind it is black
        else engine.output(o, p.size, w, h, canvas);
      }
      const label = timeLabel.current;
      if (label) {
        const s = Math.floor(t * 30 + 1e-6), z = (n: number) => String(n).padStart(2, '0');
        const text = `${z(Math.floor(s / 108000))}:${z(Math.floor(s / 1800) % 60)}:${z(Math.floor(s / 30) % 60)}:${z(s % 30)}`;
        if (text !== last) label.textContent = last = text;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [engine]);

  const closeOutput = useCallback((id: string) => {
    windows.current.get(id)?.close();
    windows.current.delete(id);
    setOpen([...windows.current.keys()]);
  }, []);

  const openOutput = useCallback((id: string) => {
    const o = live.current.project.outputs.find((x) => x.id === id);
    if (!o) return;
    closeOutput(id);
    const display = displays.find((d) => d.id === o.displayId) ?? displays.find((d) => !d.primary) ?? displays[0];
    const win = window.open(`output.html#${display?.id ?? 0}`, `out-${id}`);
    if (!win) return setMessage('เปิดหน้าต่างเอาต์พุตไม่ได้');
    win.addEventListener('load', () => win.addEventListener('keydown', (e) => { if (e.key === 'Escape') win.close(); }));
    windows.current.set(id, win);
    setOpen([...windows.current.keys()]);
  }, [displays, closeOutput]);

  const file = useCallback(async (command: string) => {
    try {
      if (command === 'save' || command === 'save-as') {
        const path = await window.ify.save(serialize(history.current.value), command === 'save-as');
        if (path) { setFileName(path); setMessage('บันทึกแล้ว'); }
      }
      if (live.current.locked) return;
      if (command === 'open') {
        const r = await window.ify.open();
        if (r) { await load(parseProject(r.text)); setFileName(r.file); setMessage('เปิดงานแล้ว'); }
      }
      if (command === 'new' && (await window.ify.newFile())) { await load(defaultProject()); setFileName(null); setMessage('เริ่มงานใหม่'); }
    } catch (e) { setMessage((e as Error).message); }
  }, [load]);

  const undo = useCallback((redo: boolean) => {
    if (live.current.locked) return;
    const v = redo ? history.current.redo() : history.current.undo();
    live.current.project = v;
    setProject(v);
  }, []);

  useEffect(() => {
    window.ify.onMenu((c) => {
      if (c === 'blackout') setBlack((b) => !b);
      else if (c === 'undo' || c === 'redo') undo(c === 'redo');
      else void file(c);
    });
  }, [file, undo]);

  return { project, edit, engine, previews, timeLabel, playing, togglePlay, rewind, black, setBlack, locked, setLocked, test, setTest,
    fileName, message, setMessage, displays, open, openOutput, closeOutput, undo, canUndo: history.current.canUndo, canRedo: history.current.canRedo };
}
export type AppState = ReturnType<typeof useApp>;
