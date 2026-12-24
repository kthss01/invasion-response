// 브라우저 검사를 골라 병렬로 돌리는 실행기. 로컬과 CI 가 같은 목록을 쓴다.
// 배포 빌드(dist)와 E2E 빌드(dist-e2e)를 각각 서빙하고, 끝나면 자기가 띄운 서버만 끈다.
// 실패를 덮는 재시도는 없다. 한 번이라도 실패하면 종료 코드 1.
//
// 사용법: node scripts/run-checks.mjs [검사 이름 또는 group:묶음 ...] [옵션]
//   이름을 주지 않으면 전부 돌린다. 목록은 --list 로 본다.
//   --jobs N     동시에 띄울 브라우저 수 (기본 2)
//   --repeat N   각 검사를 N 번씩 (간헐 실패 확인용, 기본 1)
//   --port P     서버 포트 (P: 배포 빌드, P+1: E2E 빌드, 기본 4173)
//   --logs 폴더  검사별 전체 출력을 파일로 남긴다
//   --perf       시간 기준 성능 검사도 함께 한다 (부하에 흔들리므로 다른 작업이 없을 때, 기본 꺼짐)
//   --cpu N      검사 페이지의 CPU 를 N 배 느리게 한다 (느린 실행기 흉내)
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 검사 목록. group 은 CI 작업 단위로, 걸리는 시간이 비슷하도록 묶었다. */
export const CHECKS = {
  smoke: { file: 'smoke.mjs', build: 'dist', group: 'core' },
  core: { file: 'e2e.mjs', build: 'e2e', group: 'core' },
  chapters: { file: 'e2e-chapters.mjs', build: 'e2e', group: 'core' },
  base: { file: 'e2e-base.mjs', build: 'e2e', group: 'screens' },
  basebuild: { file: 'e2e-basebuild.mjs', build: 'e2e', group: 'screens' },
  'research-art': { file: 'e2e-research-art.mjs', build: 'e2e', group: 'screens' },
  command: { file: 'e2e-command.mjs', build: 'e2e', group: 'screens' },
  prologue: { file: 'e2e-prologue.mjs', build: 'e2e', group: 'screens' },
  portraits: { file: 'e2e-portraits.mjs', build: 'e2e', group: 'screens' },
  skilltree: { file: 'e2e-skilltree.mjs', build: 'e2e', group: 'screens' },
  loadout: { file: 'e2e-loadout.mjs', build: 'e2e', group: 'screens' },
  cells: { file: 'e2e-cells.mjs', build: 'e2e', group: 'screens' },
  mech: { file: 'e2e-mech.mjs', build: 'e2e', group: 'screens' },
  enhance: { file: 'e2e-enhance.mjs', build: 'e2e', group: 'screens' },
  psi: { file: 'e2e-psi.mjs', build: 'e2e', group: 'screens' },
  'soldier-art': { file: 'e2e-soldier-art.mjs', build: 'e2e', group: 'screens' },
  'squad-hud': { file: 'e2e-squad-hud.mjs', build: 'e2e', group: 'combat' },
  tactical: { file: 'e2e-tactical.mjs', build: 'e2e', group: 'combat' },
  'fire-fx': { file: 'e2e-fire-fx.mjs', build: 'e2e', group: 'combat' },
  gear: { file: 'e2e-gear.mjs', build: 'e2e', group: 'combat' },
  minimap: { file: 'e2e-minimap.mjs', build: 'e2e', group: 'combat' },
  shift: { file: 'e2e-shift.mjs', build: 'e2e', group: 'combat' },
  fx: { file: 'e2e-fx.mjs', build: 'e2e', group: 'core' },
  air: { file: 'e2e-air.mjs', build: 'e2e', group: 'air' },
  sandbox: { file: 'e2e-sandbox.mjs', build: 'e2e', group: 'air' },
  campaign: { file: 'e2e-campaign.mjs', build: 'e2e', group: 'campaign' },
  'campaign-flow': { file: 'e2e-campaign-flow.mjs', build: 'e2e', group: 'campaign' },
  rescue: { file: 'e2e-rescue.mjs', build: 'e2e', group: 'campaign' },
  squads: { file: 'e2e-squads.mjs', build: 'e2e', group: 'campaign' },
  raid: { file: 'e2e-raid.mjs', build: 'e2e', group: 'combat' },
  'full-campaign': { file: 'e2e-full-campaign.mjs', build: 'e2e', group: 'campaign' },
  'map-click': { file: 'e2e-map-click.mjs', build: 'e2e', group: 'combat' },
};

// 새로 만든 검사가 목록에서 빠지면 CI 에서도 조용히 빠진다. 배포를 막지는 않고 경고로 알린다
const listed = new Set(Object.values(CHECKS).map((c) => c.file));
for (const f of readdirSync(import.meta.dirname).filter((n) => /^e2e.*\.mjs$/.test(n) && !listed.has(n))) {
  console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : '경고  '}scripts/${f} 가 run-checks.mjs 목록에 없어 CI 에서 돌지 않는다`);
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const jobs = Number(option('--jobs', 2));
const repeat = Number(option('--repeat', 1));
const port = Number(option('--port', 4173));
const logDir = option('--logs', null);
const cpu = option('--cpu', null);
const perf = args.includes('--perf') && args.splice(args.indexOf('--perf'), 1).length > 0;
if (args.includes('--list')) {
  for (const [name, c] of Object.entries(CHECKS)) console.log(`${name.padEnd(12)} group:${c.group.padEnd(10)} ${c.file}`);
  process.exit(0);
}

const names = args.length
  ? args.flatMap((a) => (a.startsWith('group:') ? Object.keys(CHECKS).filter((n) => CHECKS[n].group === a.slice(6)) : [a]))
  : Object.keys(CHECKS);
const unknown = names.filter((n) => !CHECKS[n]);
if (unknown.length || names.length === 0) {
  console.error(`모르는 검사 또는 빈 묶음: ${unknown.join(', ') || args.join(' ')} (--list 로 목록 확인)`);
  process.exit(2);
}
for (const dir of new Set(names.map((n) => (CHECKS[n].build === 'dist' ? 'dist' : 'dist-e2e')))) {
  if (!existsSync(join(dir, 'index.html'))) {
    console.error(`${dir} 가 없다. 먼저 npm run ${dir === 'dist' ? 'build' : 'build:e2e'} 를 실행한다.`);
    process.exit(2);
  }
}
if (logDir) mkdirSync(logDir, { recursive: true });

const servers = [];
const stopServers = () => servers.forEach((s) => s.kill());
process.on('exit', stopServers);
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

/** 서버가 스스로 "serving" 을 찍을 때까지 기다린다. 포트를 다른 프로그램이 쓰면 바로 실패한다. */
function serve(dir, p) {
  return new Promise((resolve, reject) => {
    const s = spawn(process.execPath, ['scripts/serve.mjs', dir, String(p)], { stdio: ['ignore', 'pipe', 'pipe'] });
    servers.push(s);
    let err = '';
    s.stderr.on('data', (d) => (err += d));
    s.stdout.once('data', () => resolve());
    s.once('exit', (code) => reject(new Error(`서버 시작 실패 (${dir}, 포트 ${p}, 코드 ${code})\n${err}`)));
  });
}
const url = { dist: `http://localhost:${port}/invasion-response/`, e2e: `http://localhost:${port + 1}/invasion-response/` };
await Promise.all([existsSync('dist/index.html') && serve('dist', port), existsSync('dist-e2e/index.html') && serve('dist-e2e', port + 1)]);

function runOne(name, round) {
  return new Promise((resolve) => {
    const c = CHECKS[name];
    const t0 = Date.now();
    const env = { ...process.env, ...(cpu ? { SL_CPU_THROTTLE: cpu } : {}), ...(perf ? { SL_PERF: '1' } : {}) };
    const p = spawn(process.execPath, [...(cpu ? ['--import', './scripts/lib/throttle.mjs'] : []), join('scripts', c.file), url[c.build]], { stdio: ['ignore', 'pipe', 'pipe'], env });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.once('exit', (code) => {
      const label = repeat > 1 ? `${name}#${round}` : name;
      const seconds = (Date.now() - t0) / 1000;
      if (logDir) writeFileSync(join(logDir, `${name}-${round}.txt`), out);
      const fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
      console.log(`${code === 0 ? '통과' : '실패'}  ${label.padEnd(14)} ${seconds.toFixed(1)}초  검사 ${(out.match(/^PASS/gm) ?? []).length + fails.length}개`);
      // 실패하면 전체 출력을 그대로 보여 준다 (성공은 요약만)
      if (code !== 0) console.log(out.split('\n').map((l) => `    ${l}`).join('\n'));
      resolve({ name, label, code, seconds, fails });
    });
  });
}

const queue = [];
for (let r = 1; r <= repeat; r++) for (const n of names) queue.push([n, r]);
const results = [];
const t0 = Date.now();
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results.push(await runOne(...next));
  }),
);
const failed = results.filter((r) => r.code !== 0);
console.log(`\n${results.length}회 중 ${failed.length}회 실패, 전체 ${((Date.now() - t0) / 1000).toFixed(1)}초 (동시 ${jobs}개)`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = results.map((r) => `| ${r.label} | ${r.code === 0 ? '통과' : '**실패**'} | ${r.seconds.toFixed(1)}초 | ${r.fails.map((f) => f.replaceAll('|', '\\|')).join('<br>')} |`);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `| 검사 | 결과 | 시간 | 실패 항목 |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`);
}
process.exit(failed.length ? 1 : 0);
