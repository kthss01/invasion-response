// 실내 맵 측정 (결정 61). 실행: node scripts/interior-sim.mjs <same|perf|trace> [인자] [--root 작업 폴더]
//   perf [틱 수]          적 350 에서 벽 없음 / 비행체 / 가장 큰 기지의 한 틱 비용
//   same A1@1,D4@3        벽 없는 작전의 상태 지문 (단계 글자 + 챕터 번호나 임무 종류 @ 시드). --root 로 다른 폴더의 코드를 재어 비교한다
//   trace B 5 [novice]    비행체 돌입 한 판을 1초마다 적는다 (단계 글자, 시드, 봇)
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const args = process.argv.slice(2);
const at = args.indexOf('--root');
const root = at >= 0 ? resolve(args.splice(at, 2)[1]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [tool = 'perf', ...rest] = args;
if (!['same', 'perf', 'trace'].includes(tool)) throw new Error('same, perf, trace 가운데 고른다');
const dir = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'node_modules/.cache/interior-sim', String(process.pid));
await build({
  root,
  configFile: false,
  logLevel: 'error',
  build: { ssr: join(root, `tools/interior/${tool}.ts`), outDir: dir, emptyOutDir: false, minify: false, target: 'node22', rollupOptions: { output: { entryFileNames: `${tool}.mjs` } } },
});
process.exit(spawnSync(process.execPath, [join(dir, `${tool}.mjs`), ...rest], { stdio: 'inherit' }).status ?? 1);
