import { app, BrowserWindow, dialog, ipcMain, Menu, net, powerSaveBlocker, protocol, screen } from 'electron';
import { createReadStream } from 'node:fs';
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rendererDir = join(here, '..', 'renderer');
const MEDIA = ['.mp4', '.m4v', '.mov', '.webm', '.ogv', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'];
const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp' };
/** Only files the person picked, or that their project lists, can be read by the window. */
const allowed = new Set<string>();
let win: BrowserWindow | null = null;
let file: string | null = null;
/** the project as last saved or opened, to know whether there is unsaved work */
let baseline: string | null = null;
let dirty = false;

protocol.registerSchemesAsPrivileged([
  { scheme: 'ify', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'ify-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const state = () => join(app.getPath('userData'), 'state.json');
const autosaveFile = () => join(app.getPath('userData'), 'autosave.ify');
async function writeSafely(path: string, text: string) {
  await writeFile(`${path}.tmp`, text, 'utf8');
  await rename(`${path}.tmp`, path);
}
const remember = () => writeSafely(state(), JSON.stringify({ file, dirty }));
async function mayDiscard(): Promise<boolean> {
  if (!dirty) return true;
  const r = await dialog.showMessageBox(win!, { type: 'warning', message: 'งานนี้มีการแก้ไขที่ยังไม่ได้บันทึก', buttons: ['ยกเลิก', 'ทิ้งการแก้ไข'], defaultId: 0, cancelId: 0 });
  return r.response === 1;
}

async function serveMedia(request: Request): Promise<Response> {
  const path = normalize(decodeURIComponent(new URL(request.url).pathname.slice(1)));
  if (!allowed.has(path)) return new Response('not allowed', { status: 403 });
  let size: number;
  try { size = (await stat(path)).size; } catch { return new Response('missing', { status: 404 }); }
  const headers: Record<string, string> = { 'Content-Type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get('Range') ?? '');
  let start = 0, end = size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    else start = Math.max(0, size - Number(range[2]));
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status, headers });
}

function send(command: string) { win?.webContents.send('menu', command); }

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { label: 'ไฟล์', submenu: [
      { label: 'งานใหม่', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
      { label: 'เปิด…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
      { label: 'บันทึก', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
      { label: 'บันทึกเป็น…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-as') },
    ] },
    { label: 'แก้ไข', submenu: [
      { label: 'ย้อนกลับ', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') },
      { label: 'ทำซ้ำ', accelerator: 'CmdOrCtrl+Shift+Z', click: () => send('redo') },
      { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
    ] },
    { label: 'เอาต์พุต', submenu: [{ label: 'ดับทั้งหมด', accelerator: 'CmdOrCtrl+Shift+B', click: () => send('blackout') }] },
    { role: 'windowMenu' },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: '#151617', title: 'IFY',
    webPreferences: { preload: join(here, 'preload.cjs'), backgroundThrottling: false, spellcheck: false },
  });
  // projector windows are opened by the control window so they can share one renderer and stay in step
  win.webContents.setWindowOpenHandler(({ url }) => {
    const id = /^ify:\/\/app\/output\.html#(-?\d+)$/.exec(url)?.[1];
    if (id === undefined) return { action: 'deny' };
    const d = screen.getAllDisplays().find((x) => x.id === Number(id));
    const only = screen.getAllDisplays().length < 2;
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...(d ? { x: d.bounds.x, y: d.bounds.y } : {}), width: only ? 960 : d?.bounds.width ?? 960, height: only ? 540 : d?.bounds.height ?? 540,
        frame: only, backgroundColor: '#000000', title: 'IFY output', autoHideMenuBar: true, enableLargerThanScreen: true,
        webPreferences: { backgroundThrottling: false, spellcheck: false },
      },
    };
  });
  win.webContents.on('did-create-window', (child) => {
    // with a single screen the output stays a normal window, so the controls are never covered
    if (screen.getAllDisplays().length > 1) child.setSimpleFullScreen(true);
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; app.quit(); });
  void win.loadURL('ify://app/index.html');
}

app.whenReady().then(() => {
  protocol.handle('ify', (req) => {
    const path = normalize(join(rendererDir, decodeURIComponent(new URL(req.url).pathname)));
    if (!path.startsWith(rendererDir + sep)) return new Response('no', { status: 403 });
    return net.fetch(pathToFileURL(path).toString());
  });
  protocol.handle('ify-media', serveMedia);
  powerSaveBlocker.start('prevent-display-sleep');

  ipcMain.handle('displays', () => screen.getAllDisplays().map((d, i) => ({
    id: d.id, label: d.label || `จอ ${i + 1}`, width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
    primary: d.id === screen.getPrimaryDisplay().id,
  })));
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed'] as const)
    screen.on(event as 'display-added', () => win?.webContents.send('displays-changed'));

  ipcMain.handle('pick-media', async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'วิดีโอและรูป', extensions: MEDIA.map((e) => e.slice(1)) }] });
    r.filePaths.forEach((p) => allowed.add(normalize(p)));
    return r.filePaths;
  });
  // used for dropped files and for the media a project lists
  ipcMain.handle('allow-media', (_e, paths: string[]) => {
    for (const p of paths) if (typeof p === 'string' && MEDIA.includes(extname(p).toLowerCase())) allowed.add(normalize(p));
  });
  ipcMain.handle('open', async () => {
    if (!(await mayDiscard())) return null;
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'งาน IFY', extensions: ['ify'] }] });
    if (!r.filePaths[0]) return null;
    const text = await readFile(r.filePaths[0], 'utf8');
    file = r.filePaths[0];
    baseline = text; dirty = false;
    await remember();
    return { text, file };
  });
  ipcMain.handle('save', async (_e, text: string, as: boolean) => {
    if (!file || as) {
      const r = await dialog.showSaveDialog(win!, { defaultPath: file ?? 'งานใหม่.ify', filters: [{ name: 'งาน IFY', extensions: ['ify'] }] });
      if (!r.filePath) return null;
      file = r.filePath;
    }
    await writeSafely(file, text);
    baseline = text; dirty = false;
    await remember();
    return file;
  });
  ipcMain.handle('autosave', async (_e, text: string) => {
    await writeSafely(autosaveFile(), text);
    baseline ??= text;
    const now = text !== baseline;
    if (now !== dirty) { dirty = now; await remember(); }
  });
  // reopen the last work: the autosave holds the newest state, including unsaved changes
  ipcMain.handle('restore', async () => {
    try { ({ file = null, dirty = false } = JSON.parse(await readFile(state(), 'utf8'))); } catch { file = null; dirty = false; }
    baseline = dirty ? '' : null;
    for (const p of [autosaveFile(), file]) if (p) try { return { text: await readFile(p, 'utf8'), file }; } catch { /* try the next one */ }
    return null;
  });
  ipcMain.handle('new', async () => {
    if (!(await mayDiscard())) return false;
    file = null; baseline = null; dirty = false;
    await remember();
    return true;
  });

  menu();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
