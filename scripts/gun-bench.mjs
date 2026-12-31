// 총 9종을 상황마다 견준 표 (19 문서 3절, tools/gunBench.ts). 칸(총 × 상황)을 나눠 동시에 돌린다.
// 실행: node scripts/gun-bench.mjs [--only swarm,walk] [--workers 6]
import { fork } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : undefined);
const dir = join(root, 'node_modules/.cache/gun-bench', String(process.pid));
await build({
  root,
  configFile: false,
  logLevel: 'error',
  build: { ssr: join(root, 'tools/gunBenchWorker.ts'), outDir: dir, minify: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'worker.mjs' } } },
});
const results = [];
let guns;
let sits;
let jobs;
await Promise.all(
  Array.from(
    { length: Number(arg('workers') ?? 6) },
    () =>
      new Promise((done, fail) => {
        const child = fork(join(dir, 'worker.mjs'));
        child.on('message', (m) => {
          if (m.guns) {
            guns = m.guns;
            sits = arg('only')?.split(',') ?? m.sits;
            jobs ??= sits.flatMap((sit) => guns.map(([gun]) => ({ gun, sit })));
          } else results.push(m);
          const job = jobs.shift();
          if (job) child.send(job);
          else child.disconnect();
        });
        child.on('exit', (code) => (code ? fail(new Error(`작업자 종료 코드 ${code}`)) : done()));
      }),
  ),
);
rmSync(dir, { recursive: true, force: true });
const NAMES = { swarm: '많은 약한 무리 (초당 처치)', armor: '단단한 적 여럿 (초당 처치)', big: '큰 적 하나 (초당 피해)', line: '한 줄로 오는 적 (초당 처치)', walk: '무리 속을 걸으며 (초당 처치)', close: '빠르게 붙는 무리 (초당 처치)' };
console.log(`| 상황 | ${guns.map(([, n]) => n).join(' | ')} |\n|---|${guns.map(() => '---|').join('')}`);
const row = (name, sit, key, d) => console.log(`| ${name} | ${guns.map(([g]) => results.find((r) => r.gun === g && r.sit === sit)[key].toFixed(d)).join(' | ')} |`);
for (const sit of sits) {
  row(NAMES[sit], sit, 'score', sit === 'big' ? 0 : 2);
  if (sit === 'walk') row('걸을 때 분대 속도', sit, 'speed', 0);
  if (sit === 'close') row('그때 붙어 있는 적', sit, 'near', 1);
}
