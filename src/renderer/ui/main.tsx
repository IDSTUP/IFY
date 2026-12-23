import './app.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
const canDraw = !!document.createElement('canvas').getContext('webgl2');
createRoot(document.getElementById('root')!).render(canDraw ? <App /> :
  <p className="fatal" role="alert">เครื่องนี้เปิดกราฟิก 3D (WebGL2) ไม่ได้ IFY จึงแสดงภาพไม่ได้</p>);
