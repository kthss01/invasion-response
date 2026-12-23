// 뱀서 전환 계산 시간 측정 (tools/level/shiftPerf.ts 를 묶어 실행). 실행: node scripts/shift-perf.mjs
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'node_modules/.cache/shift-perf');
await build({ root, configFile: false, logLevel: 'error', build: { ssr: join(root, 'tools/level/shiftPerf.ts'), outDir: dir, minify: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'perf.mjs' } } } });
await import(pathToFileURL(join(dir, 'perf.mjs')).href);
