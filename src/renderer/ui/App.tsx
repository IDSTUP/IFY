import { useEffect, useState } from 'react';
import { useApp } from './useApp';
import { Visual } from './Visual';
import { Mapping } from './Mapping';

export function App() {
  const app = useApp();
  const [chapter, setChapter] = useState<'visual' | 'mapping'>('visual');
  const { togglePlay, locked } = app;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'BUTTON') { e.preventDefault(); togglePlay(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [togglePlay]);

  return (
    <div className="app">
      <header>
        <nav aria-label="Chapter">
          {([['visual', 'Visual'], ['mapping', 'Mapping']] as const).map(([k, n]) => (
            <button key={k} className={chapter === k ? 'on' : ''} aria-pressed={chapter === k} onClick={() => setChapter(k)}>{n}</button>
          ))}
        </nav>
        <span className="muted">{app.fileName ? app.fileName.split(/[\\/]/).pop() : 'ยังไม่ได้ตั้งชื่องาน'}</span>
        <button onClick={app.rewind}>กลับต้น</button>
        <button onClick={app.togglePlay} style={{ minWidth: 64 }}>{app.playing ? 'หยุด' : 'เล่น'}</button>
        <div className="clock" ref={app.timeLabel}>00:00:00:00</div>
        <button className={locked ? 'on' : ''} aria-pressed={locked} onClick={() => app.setLocked(!locked)}>{locked ? 'ปลดล็อก' : 'โหมดโชว์'}</button>
        <button className={`black${app.black ? ' on' : ''}`} aria-pressed={app.black} onClick={() => app.setBlack(!app.black)}>ดับทั้งหมด</button>
      </header>
      {chapter === 'visual' ? <Visual app={app} /> : <Mapping app={app} />}
      {app.black && <div className="banner" role="status">ดับทุกเอาต์พุตอยู่ กด “ดับทั้งหมด” อีกครั้งเพื่อกลับมา</div>}
    </div>
  );
}
