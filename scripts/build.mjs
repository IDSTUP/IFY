import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/renderer', { recursive: true });
const node = { bundle: true, platform: 'node', external: ['electron'], target: 'node22' };
await build({ ...node, entryPoints: ['src/main/main.ts'], format: 'esm', outfile: 'dist/main/main.js' });
await build({ ...node, entryPoints: ['src/main/preload.ts'], format: 'cjs', outfile: 'dist/main/preload.cjs' });
await build({
  entryPoints: { app: 'src/renderer/ui/main.tsx' }, bundle: true, outdir: 'dist/renderer', format: 'esm', target: 'chrome140',
  jsx: 'automatic', loader: { '.woff2': 'file', '.woff': 'file' }, minify: true, define: { 'process.env.NODE_ENV': '"production"' },
});
for (const f of ['index.html', 'output.html']) await cp(`src/renderer/${f}`, `dist/renderer/${f}`);
