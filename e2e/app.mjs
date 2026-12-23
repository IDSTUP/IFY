// Drives the real app: build, then `node e2e/app.mjs` (on Linux CI: xvfb-run -a npm run e2e)
import { _electron } from 'playwright-core';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shots = 'e2e/shots';
mkdirSync(shots, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'ify-e2e-'));
// green for 1.5 s then red for 1.5 s, and a plain blue picture
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const video = fixture('green-red.mp4'), image = fixture('blue.png');

// The x64 app on an Apple Silicon runner is translated by Rosetta as it runs, and each step takes far
// longer than native. The checks are the same everywhere; only how long they wait differs.
const translated = process.platform === 'darwin' && process.arch === 'arm64' && process.env.IFY_EXPECT_ARCH === 'x64';
const stepTimeout = translated ? 90_000 : 8_000;
const colourTimeout = translated ? 90_000 : 15_000;

let failed = 0, last = Date.now();
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail} (${((Date.now() - last) / 1000).toFixed(1)} s)`);
  last = Date.now();
  if (!ok) failed++;
};
/** Waits until a condition holds, for effects that reach the screen or the disk after the action returns. */
const until = async (condition) => {
  for (const end = Date.now() + stepTimeout; !(await condition()) && Date.now() < end; ) await new Promise((r) => setTimeout(r, 100));
  return condition();
};
const args = ['.', `--user-data-dir=${join(home, 'data')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const errors = [];
const start = async () => {
  // the first launch of the x64 app under Rosetta translates all of Chromium, which takes well over a minute
  const began = Date.now();
  const app = await _electron.launch({ args, timeout: 180_000 });
  const page = await app.firstWindow({ timeout: 180_000 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.setDefaultTimeout(stepTimeout);
  try {
    await page.getByRole('button', { name: 'Visual' }).waitFor({ timeout: 120_000 });
    console.log(`window ready after ${Math.round((Date.now() - began) / 1000)} s`);
  } catch (e) {
    console.log('window says:', await page.locator('body').innerText());
    console.log('graphics:', JSON.stringify(await app.evaluate(({ app }) => app.getGPUFeatureStatus())));
    await page.screenshot({ path: `${shots}/start.png` });
    throw e;
  }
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

/** Waits for a canvas position to satisfy a test, and reports the colour it saw last. */
const shows = async (name, page, selector, fx, fy, ok) => {
  let seen;
  for (const end = Date.now() + colourTimeout; ; await page.waitForTimeout(100)) {
    seen = await pixel(page, selector, fx, fy);
    if (ok(seen) || Date.now() > end) break;
  }
  check(name, ok(seen), seen);
};

try {
  let { app, page } = await start();
  // CI says which chip the app under test is built for, so an Intel run cannot quietly test the other one
  const arch = await app.evaluate(() => process.arch);
  check('app runs for the expected chip', !process.env.IFY_EXPECT_ARCH || arch === process.env.IFY_EXPECT_ARCH, arch);
  const comp = 'main canvas';
  await shows('visual renders', page, comp, 0.2, 0.5, (c) => c.some((v) => v > 30));
  await page.screenshot({ path: `${shots}/visual.png` });

  // media: stub the file dialog
  await app.evaluate(({ dialog }, files) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files }); }, [video, image]);
  await page.getByRole('button', { name: 'เพิ่มวิดีโอหรือรูป…' }).click();
  // leave one layer visible so colours are exact
  for (const name of ['ความทึบ Layer 2', 'ความทึบ Layer 3']) await page.getByLabel(name, { exact: true }).fill('0');
  const layer1 = page.locator('.track').last();
  await layer1.getByRole('button', { name: 'green-red.mp4' }).click();
  await shows('video shows its first frame', page, comp, 0.5, 0.5, (c) => is(c, [0, 255, 0]));
  await page.getByRole('button', { name: 'เล่น', exact: true }).click();
  await shows('video follows the clock', page, comp, 0.5, 0.5, (c) => is(c, [255, 0, 0]));
  await page.getByRole('button', { name: 'หยุด' }).click();
  await page.getByRole('button', { name: 'กลับต้น' }).click();
  await shows('rewind returns the video to the start', page, comp, 0.5, 0.5, (c) => is(c, [0, 255, 0]));
  await layer1.getByRole('button', { name: 'blue.png' }).click();
  await shows('image shows', page, comp, 0.5, 0.5, (c) => is(c, [0, 0, 255]));
  await page.getByLabel('เพิ่ม effect').selectOption('invert');
  await page.getByLabel('ความแรงของ กลับสี').fill('100');
  await shows('effect applies', page, comp, 0.5, 0.5, (c) => is(c, [255, 255, 0]));

  // mapping
  await page.getByRole('button', { name: 'Mapping' }).click();
  await page.waitForTimeout(400);
  const stage = '.view canvas';
  const at = (name, x, y, ok) => shows(name, page, stage, x / 1920, y / 1080, ok);
  await at('slice shows the composition', 576, 700, (c) => is(c, [255, 255, 0]));
  await at('outside the slices is black', 100, 1040, (c) => is(c, [0, 0, 0]));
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
  await at('warped corner is painted', 360, 410, (c) => is(c, [255, 255, 0]));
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
  const [out] = await Promise.all([app.waitForEvent('window', { timeout: stepTimeout }), page.getByRole('button', { name: 'เปิดเอาต์พุต' }).click()]);
  await shows('output window shows the stage', out, '#out', 576 / 1920, 700 / 1080, (c) => is(c, [255, 255, 0]));
  await page.getByLabel('ซ้าย', { exact: true }).last().fill('40');
  await shows('soft edge dims the left side', out, '#out', 0.2, 700 / 1080, (c) => c[0] > 0 && c[0] < 225);
  await page.getByLabel('ชดเชยระดับสีดำ').fill('10');
  await shows('black level lift raises black outside the soft edge', out, '#out', 0.95, 0.97, (c) => c[0] >= 18 && c[0] <= 32);
  await out.screenshot({ path: `${shots}/output.png` });
  await page.getByRole('button', { name: 'ดับทั้งหมด' }).click();
  await shows('blackout clears the output', out, '#out', 576 / 1920, 700 / 1080, (c) => is(c, [0, 0, 0]));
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
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => { globalThis.asked = true; return { response: 0 }; }; });
  const menu = (command) => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html')).webContents.send('menu', c), command);
  await menu('new');
  const asked = await until(() => app.evaluate(() => globalThis.asked === true));
  await page.waitForTimeout(500);
  check('new project asks before dropping unsaved work', asked && (await page.locator('.view polygon').count()) === 6);

  // save, then reopen the app: the work comes back
  const file = join(home, 'show.ify');
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, file);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html')).webContents.send('menu', 'save'));
  const saved = () => { try { return JSON.parse(readFileSync(file, 'utf8')).mapping.slices.length === 6; } catch { return false; } };
  check('project file written', await until(saved));
  await app.close();
  ({ app, page } = await start());
  await page.getByRole('button', { name: 'Mapping' }).click();
  await page.locator('.view polygon').nth(5).waitFor({ state: 'attached' });
  check('reopens the last work', (await page.locator('.view polygon').count()) === 6);
  await shows('media still readable after reopening', page, '.view canvas', 576 / 1920, 900 / 1080, (c) => is(c, [255, 255, 0]));
  await app.close();
} catch (e) {
  check('run', false, e.message.slice(0, 600));
}
check('no errors in the window', errors.length === 0, errors.slice(0, 4).join(' | '));
process.exit(failed ? 1 : 0);
