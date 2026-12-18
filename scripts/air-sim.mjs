// 공중전 밸런스 측정만 실행한다 (SIM=1 vitest, tools/air.sim.ts). 시드 수: AIR_SEEDS 환경 변수(기본 12).
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['vitest', 'run', 'tools/air.sim.ts'], { stdio: 'inherit', shell: true, env: { ...process.env, SIM: '1' } });
process.exit(r.status ?? 1);
