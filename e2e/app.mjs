// Drives the real app: build, then `node e2e/app.mjs` (on Linux CI: xvfb-run -a npm run e2e)
import { _electron } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = 'e2e/shots';
mkdirSync(shots, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'ify-e2e-'));
const video = join(home, 'green.mp4'), image = join(home, 'blue.png');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00ff00:s=320x180:d=3:r=30', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', video]);
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x0000ff:s=320x180', '-frames:v', '1', image]);

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); if (!ok) failed++; };
const args = ['.', `--user-data-dir=${join(home, 'data')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const errors = [];
const start = async () => {
  const app = await _electron.launch({ args });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.setDefaultTimeout(8000);
  await page.getByRole('button', { name: 'Visual' }).waitFor();
  return { app, page };
};

/** colour of a canvas at a position given as fractions */
const pixel = (page, selector, fx, fy) => page.evaluate(([s, x, y]) => {
  const c = document.querySelector(s), t = document.createElement('canvas');
  t.width = t.height = 1;
  t.getContext('2d').drawImage(c, x * c.width, y * c.height, 1, 1, 0, 0, 1, 1);
  return [...t.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3);
}, [selector, fx, fy]);
const is = (c, rgb) => c.every((v, i) => Math.abs(v - rgb[i]) < 40);

try {
  let { app, page } = await start();
  const comp = 'main canvas';
  await page.waitForTimeout(800);
  check('visual renders', (await pixel(page, comp, 0.2, 0.5)).some((v) => v > 30));
  await page.screenshot({ path: `${shots}/visual.png` });

  // media: stub the file dialog
  await app.evaluate(({ dialog }, files) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files }); }, [video, image]);
  await page.getByRole('button', { name: 'เพิ่มวิดีโอหรือรูป…' }).click();
  // leave one layer visible so colours are exact
  for (const name of ['ความทึบ Layer 2', 'ความทึบ Layer 3']) await page.getByLabel(name, { exact: true }).fill('0');
  const layer1 = page.locator('.track').last();
  await layer1.getByRole('button', { name: 'green.mp4' }).click();
  await page.waitForTimeout(1200);
  check('video plays into the composition', is(await pixel(page, comp, 0.5, 0.5), [0, 255, 0]), await pixel(page, comp, 0.5, 0.5));
  await layer1.getByRole('button', { name: 'blue.png' }).click();
  await page.waitForTimeout(600);
  check('image shows', is(await pixel(page, comp, 0.5, 0.5), [0, 0, 255]), await pixel(page, comp, 0.5, 0.5));
  await page.getByLabel('เพิ่ม effect').selectOption('invert');
  await page.getByLabel('ความแรงของ กลับสี').fill('100');
  await page.waitForTimeout(300);
  check('effect applies', is(await pixel(page, comp, 0.5, 0.5), [255, 255, 0]), await pixel(page, comp, 0.5, 0.5));

  // mapping
  await page.getByRole('button', { name: 'Mapping' }).click();
  await page.waitForTimeout(400);
  const stage = '.view canvas';
  const at = (x, y) => pixel(page, stage, x / 1920, y / 1080);
  check('slice shows the composition', is(await at(576, 700), [255, 255, 0]), await at(576, 700));
  check('outside the slices is black', is(await at(100, 1040), [0, 0, 0]));
  const box = await page.locator('.view svg').boundingBox();
  const P = (x, y) => [box.x + (x / 1920) * box.width, box.y + (y / 1080) * box.height];
  const drag = async (a, b) => { await page.mouse.move(...P(...a)); await page.mouse.down(); await page.mouse.move(...P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)); await page.mouse.move(...P(...b)); await page.mouse.up(); await page.waitForTimeout(250); };
  const count = () => page.locator('.view polygon').count();
  await page.getByRole('button', { name: 'ตัดแบ่ง' }).click();
  await drag([320, 720], [840, 720]);
  check('cut makes a new slice', (await count()) === 5);
  await page.getByRole('button', { name: 'เลือกและขยับ' }).click();
  const points = () => page.locator('.view polygon').evaluateAll((z) => z.map((e) => e.getAttribute('points')));
  await page.mouse.click(...P(576, 500)); // select the upper half
  const before = await points();
  await drag([384, 432], [300, 350]);
  const after = await points();
  check('dragging a corner moves only that corner', before.filter((v, i) => v !== after[i]).length === 1, `${before.filter((v, i) => v !== after[i]).length} slices changed`);
  check('warped corner is painted', is(await at(360, 410), [255, 255, 0]), await at(360, 410));
  await page.getByRole('button', { name: 'ย้อนกลับ' }).click();
  check('one undo reverts the whole drag', (await points()).join() === before.join());
  await page.getByRole('button', { name: 'ทำซ้ำ' }).click();
  await page.getByRole('button', { name: 'วาดรูปใหม่' }).click();
  for (const q of [[80, 60], [400, 60], [240, 300]]) await page.mouse.click(...P(...q));
  await page.keyboard.press('Enter');
  check('drawing adds a slice', (await count()) === 6);
  await page.screenshot({ path: `${shots}/mapping.png` });

  // outputs
  await page.getByRole('button', { name: 'โปรเจกเตอร์', exact: true }).click();
  const [out] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'เปิดเอาต์พุต' }).click()]);
  await out.waitForTimeout(1200);
  check('output window shows the stage', is(await pixel(out, '#out', 576 / 1920, 700 / 1080), [255, 255, 0]), await pixel(out, '#out', 576 / 1920, 700 / 1080));
  await page.getByLabel('ซ้าย', { exact: true }).last().fill('40');
  await out.waitForTimeout(400);
  const soft = await pixel(out, '#out', 0.2, 700 / 1080);
  check('soft edge dims the left side', soft[0] < 225, soft);
  await page.getByLabel('ชดเชยระดับสีดำ').fill('10');
  await out.waitForTimeout(400);
  const lifted = await pixel(out, '#out', 0.95, 0.97);
  check('black level lift raises black outside the soft edge', lifted[0] >= 18 && lifted[0] <= 32, lifted);
  await out.screenshot({ path: `${shots}/output.png` });
  await page.getByRole('button', { name: 'ดับทั้งหมด' }).click();
  await out.waitForTimeout(300);
  check('blackout clears the output', is(await pixel(out, '#out', 576 / 1920, 700 / 1080), [0, 0, 0]));
  await page.getByRole('button', { name: 'ดับทั้งหมด' }).click();
  await page.getByRole('button', { name: 'โหมดโชว์' }).click();
  check('show mode locks editing', await page.getByRole('button', { name: 'ย้อนกลับ' }).isDisabled());
  // show mode is still on: clips can be changed from Visual
  await page.getByRole('button', { name: 'Visual' }).click();
  const clips = page.locator('.track').last();
  await clips.getByRole('button', { name: 'ตาราง' }).click();
  check('show mode still lets clips be changed', (await clips.getByRole('button', { name: 'ตาราง' }).getAttribute('aria-pressed')) === 'true');
  await clips.getByRole('button', { name: 'blue.png' }).click();
  await page.getByRole('button', { name: 'ปลดล็อก' }).click();
  await page.getByRole('button', { name: 'Mapping' }).click();

  // clock
  await page.getByRole('button', { name: 'เล่น', exact: true }).click();
  await page.waitForTimeout(1500);
  const clock = await page.locator('.clock').innerText();
  check('clock runs', clock !== '00:00:00:00', clock);
  await page.getByRole('button', { name: 'หยุด' }).click();

  // unsaved work: "new" asks first, and cancel keeps everything
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
  const menu = (command) => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html')).webContents.send('menu', c), command);
  await menu('new');
  await page.waitForTimeout(500);
  check('new project asks before dropping unsaved work', (await page.locator('.view polygon').count()) === 6);

  // save, then reopen the app: the work comes back
  const file = join(home, 'show.ify');
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, file);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html')).webContents.send('menu', 'save'));
  await page.waitForTimeout(900);
  check('project file written', JSON.parse(readFileSync(file, 'utf8')).mapping.slices.length === 6);
  await app.close();
  ({ app, page } = await start());
  await page.getByRole('button', { name: 'Mapping' }).click();
  await page.waitForTimeout(900);
  check('reopens the last work', (await page.locator('.view polygon').count()) === 6);
  check('media still readable after reopening', is(await pixel(page, '.view canvas', 576 / 1920, 900 / 1080), [255, 255, 0]), await pixel(page, '.view canvas', 576 / 1920, 900 / 1080));
  await app.close();
} catch (e) {
  check('run', false, e.message.slice(0, 600));
}
check('no errors in the window', errors.length === 0, errors.slice(0, 4).join(' | '));
process.exit(failed ? 1 : 0);
