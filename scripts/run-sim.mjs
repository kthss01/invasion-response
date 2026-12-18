// 플랫폼 공통으로 SIM=1 환경에서 vitest 를 실행해 tools/*.sim.ts 를 돌린다.
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['vitest', 'run'], { stdio: 'inherit', shell: true, env: { ...process.env, SIM: '1' } });
process.exit(r.status ?? 1);
