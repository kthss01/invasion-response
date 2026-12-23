// 플랫폼 공통으로 SIM=1 환경에서 vitest 를 실행해 tools/*.sim.ts 를 돌린다. 인자로 파일을 주면 그 시뮬레이션만 돌린다.
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['vitest', 'run', ...process.argv.slice(2)], { stdio: 'inherit', shell: true, env: { ...process.env, SIM: '1' } });
process.exit(r.status ?? 1);
