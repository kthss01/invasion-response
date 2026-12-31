// 던지는 장비와 방패의 측정 (19 문서 6절). 칸마다 프로세스 하나씩, 한 번에 셋까지 돌린다.
// 실행: node scripts/gear-throws.mjs --cells B2,D3,F6,G7 --seeds 4 [--gear grenade,flashbang,-,medkit] [--old both|only] [--advice]
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const dir = join(root, 'node_modules/.cache/gear-throws', String(process.pid));
await build({ root, configFile: false, logLevel: 'error', build: { ssr: join(root, 'tools/level/gearThrows.ts'), outDir: dir, emptyOutDir: false, minify: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'w.mjs' } } } });
const old = arg('old', 'no');
const jobs = arg('cells', 'B2,D3,F6,G7').split(',').flatMap((cell) => (old === 'both' ? [true, false] : [old === 'only']).map((o) => ({ cell, old: o, advice: process.argv.includes('--advice'), seeds: Number(arg('seeds', 4)), gear: arg('gear', 'grenade,grenade,flashbang,medkit,grenade,flashbang').split(',') })));
const run = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    await new Promise((done) => {
      let out = '';
      const p = spawn(process.execPath, [join(dir, 'w.mjs'), JSON.stringify(j)]);
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (out += d));
      p.on('close', () => (process.stdout.write(out), done()));
    });
  }
};
await Promise.all([run(), run(), run()]);
