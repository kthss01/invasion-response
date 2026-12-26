// 레벨 디자인 측정 (결정 53, docs/design/08-level-design.md). 캠페인 단계 × 작전을 여러 시드로 돌려 난이도 지표를 표로 낸다.
// 실행: node scripts/level-sim.mjs --cells A1,B2 --seeds 12 --workers 3 [--bot novice|timid|still] [--classes assault,sniper] [--threat 3]
//   --cells   단계 글자 + 챕터 번호 (tools/level/stages.ts). A~G 는 월별 가정, P~T·p~t 는 실제 캠페인 60~210일의 상한·하한. all 이면 전체. 번호 대신 임무 종류를 쓰면 일반 작전 (예: Bdestroy, Brescue), 떨어진 비행체는 crash·debris·grounded:등급 (예: Ccrash:transport)
//             칸마다 위협도를 다르게 주려면 C2@5 처럼 적는다 (--threat 보다 먼저)
//   --from    첫 시드 (기본 1). 후보 고르기와 최종 확인에 다른 시드 묶음을 쓸 때
//   --patch   수치 실험용 JSON 또는 JSON 파일: {"balance":{...},"chapters":{"1":{...}}}
//   --fatigue 60   분대 전원의 피로 (16 문서 3절). 지침 50~, 탈진 75~
//   --no-cover   낮은 엄폐물 없이 잰다 (결정 62 비교용)
//   --reload smart|spam   봇이 직접 장전(R)을 쓴다: 적이 멀 때만 / 1초마다 (결정 73 비교용)
//   --shift on|horde|levels   뱀서 전환으로 잰다 (결정 79): 모두 / 많은 적만 / 분대 레벨만. --tactic mix|none|전술ID 로 전술 고르기를 정한다
//   --curve   10초 구간별 곡선(동시 적/가까운 적/처치/받은 피해)도 출력
//   --build-only DIR / --bundle DIR   지금 코드를 묶어 보관 / 보관한 묶음으로 측정 (같은 시드 전후 비교)
//   --gear grenade,flashbang,-,medkit   대원 순서대로 소형 장비 하나씩 (- 는 빈손)
//   --items on|off   봇이 소형 장비를 쓰는가. 없으면 봇 성향대로 (초보 봇은 쓰지 않는다)
//   --json FILE   원자료를 한 판마다 한 줄씩 덧붙인다. 이미 있는 (칸, 시드)는 건너뛰므로 멈췄다가 이어서 잴 수 있다
//   --limit 55    이 시간(초)이 지나면 새 판을 시작하지 않는다. --json 과 함께 쓰면 같은 명령으로 이어서 잰다
//   --difficulty 3   미션 난이도 덮어쓰기 (스토리 챕터 5~7 은 3, content/missions.ts)
//   --rank 5   분대 계급 덮어쓰기 (0~7). 단계의 장비·위협도는 그대로 둔다
//   --lines assault=0,sniper=none   병과의 2~6계급 능력을 한 갈래(0·1)나 없음으로 고정
//   --pick assault2=0,heavy3=1      병과·계급 하나의 갈래만 고정하고 나머지는 그대로 (--mix-abilities 와 같이 쓴다)
//   --drop sniper_chain_shot,heavy_firestorm   분대 전원에서 이 능력을 뺀다 (7계급 고정 능력 비교 등)
//   --psi 1 [--psi-level 3] [--psi-picks psi_dread,psi_dominate]   뒤쪽 대원 n 명을 감응병으로 (09 6절)
//   --genes 2 [--gene-ids second_heart,marrow_legs]   앞쪽 대원 n 명에게 유전자 강화를 준다 (09 5절). 기본은 부위마다 하나씩 다섯
//   --mechs assault,heavy   이 병과 대원을 하나씩 기갑병으로 바꾼다 (슈트 단계는 무기 단계를 따른다). --mech-picks mech_flamer,mech_mines 로 능력 고정
//   --bystanders   전장의 일반인을 켠다 (결정 85). --region "구시가지 시장" 처럼 현장을 고정하면 장소가 같은 판끼리 비교된다
//   --mix-abilities  2~6계급 능력을 시드마다 독립으로 섞는다 (없음·갈래 0·갈래 1). 분석은 scripts/level-abilities.mjs
//   --hp-cells   체력 칸 규칙(설계 17)을 켠다. 부상·쓰러짐 비율은 끝의 "대원 피해" 표를 본다
//   --specialty battery|mix [--grade 4]   분대 특기와 누적 레벨(1~10) (18 문서 2·3절, content/squadSpecialties.ts). --shift 와 같이 쓴다. mix 는 시드마다 여섯 특기를 돌아가며
//   --command   장교의 지휘 명령과 승계를 켠다 (18 문서 4절). 분대 계급이 4 이상이어야 한다 (--rank 로 올릴 수 있다)
//   --launches FILE   캠페인 측정이 남긴 실제 출격(LAUNCHES=FILE npm run sim:economy)으로 잰다. 칸은 X6 처럼 X + 챕터, 시드 n = 그 챕터의 n 번째 출격 (모자라면 처음부터 다시)
//   --merge A,B   측정하지 않고 저장한 원자료를 합쳐 표만 출력
// 여러 세션이 한 컴퓨터를 쓰므로 작업자 기본값은 3이다.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, '');
  const next = process.argv[i + 1];
  args[k] = next === undefined || next.startsWith('--') ? true : process.argv[++i];
}
const dir = args.bundle ? resolve(args.bundle) : args['build-only'] ? resolve(args['build-only']) : join(root, 'node_modules/.cache/level-sim', String(process.pid));
if (!args.bundle && !args.merge) {
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    build: { ssr: join(root, 'tools/level/worker.ts'), outDir: dir, emptyOutDir: false, minify: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'worker.mjs' } } },
  });
}
if (args['build-only']) {
  console.log(`묶음 저장: ${dir}`);
  process.exit(0);
}

const seeds = Number(args.seeds ?? 12);
const from = Number(args.from ?? 1);
const bot = args.bot ?? 'standard';
const cells = !args.cells || args.cells === 'all' ? 'ABCDEFG'.split('').flatMap((s) => [1, 2, 3].map((c) => `${s}${c}`)) : args.cells.split(',');
const extra = {
  ...(args.classes ? { classes: args.classes.split(',') } : {}),
  ...(args.threat ? { threat: Number(args.threat) } : {}),
  ...(args.difficulty ? { difficulty: Number(args.difficulty) } : {}),
  ...(args.tier ? { tier: args.tier } : {}),
  ...(args.armor ? { armor: args.armor } : {}),
  ...(args.pick ? { picks: Object.fromEntries(args.pick.split(',').map((x) => x.split('=')).map(([c, v]) => [c, Number(v)])) } : {}),
  ...(args.lines ? { lines: Object.fromEntries(args.lines.split(',').map((x) => x.split('=')).map(([c, v]) => [c, v === 'none' ? v : Number(v)])) } : {}),
  ...(args.rank ? { rank: Number(args.rank) } : {}),
  ...(args['mix-abilities'] ? { mixAbilities: true } : {}),
  ...(args.psi ? { psi: { count: Number(args.psi), level: Number(args['psi-level'] ?? 3), picks: (args['psi-picks'] ?? 'psi_dread,psi_dominate').split(',') } } : {}),
  ...(args.genes ? { genes: { count: Number(args.genes), ids: (args['gene-ids'] ?? 'mind_wall,far_eye,second_heart,sensing_skin,marrow_legs').split(',') } } : {}),
  ...(args.mechs ? { mechs: args.mechs.split(',') } : {}),
  ...(args['mech-picks'] ? { mechPicks: args['mech-picks'].split(',') } : {}),
  ...(args.bystanders ? { bystanders: true } : {}),
  ...(args.region ? { region: args.region } : {}),
  ...(args.drop ? { drop: args.drop.split(',') } : {}),
  ...(args.gear ? { gear: args.gear.split(',') } : {}),
  ...(args.items ? { items: args.items === 'on' } : {}),
  ...(args.fatigue ? { fatigue: Number(args.fatigue) } : {}),
  ...(args['no-cover'] ? { cover: false } : {}),
  ...(args['hp-cells'] ? { hpCells: true } : {}),
  ...(args.specialty ? { specialty: args.specialty, grade: Number(args.grade ?? 1) } : {}),
  ...(args.command ? { command: true } : {}),
  ...(args.reload ? { reload: args.reload } : {}),
  ...(args.shift && args.shift !== 'off' ? { shift: args.shift === 'horde' ? { levels: false } : args.shift === 'levels' ? { horde: false } : {} } : {}),
  ...(args.tactic ? { tactic: args.tactic } : {}),
};
const jobs = [];
const load = (p) => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const launches = args.launches ? load(args.launches) : [];
const wanted = (r) => cells.includes(r.key) && r.seed >= from && r.seed < from + seeds;
const results = args.merge ? args.merge.split(',').flatMap(load) : args.json ? load(args.json).filter(wanted) : [];
const done0 = new Set(results.map((r) => `${r.key}:${r.seed}`));
if (!args.merge) for (let seed = from; seed < from + seeds; seed++) for (const key of cells) if (!done0.has(`${key}:${seed}`)) {
  const [cell, threat] = key.split('@');
  const sorties = cell[0] === 'X' ? launches.filter((l) => String(l.chapter) === cell.slice(1)) : [];
  if (cell[0] === 'X' && sorties.length === 0) throw new Error(`--launches 에 챕터 ${cell.slice(1)} 출격이 없다`);
  if (sorties.length > 0) extra.launch = sorties[(seed - 1) % sorties.length].launch;
  else delete extra.launch;
  jobs.push({ key, stage: cell[0], chapter: Number(cell.slice(1)) || cell.slice(1), seed, bot, ...extra, ...(threat ? { threat: Number(threat) } : {}) });
}
const patch = args.patch ? (existsSync(args.patch) ? readFileSync(args.patch, 'utf8') : args.patch) : undefined;
if (patch) JSON.parse(patch);

const started = Date.now();
const limit = Number(args.limit ?? Infinity) * 1000;
await new Promise((done, fail) => {
  if (jobs.length === 0) return done();
  let live = Math.min(Number(args.workers ?? 3), jobs.length);
  for (let w = live; w > 0; w--) {
    const child = fork(join(dir, 'worker.mjs'), [], { env: { ...process.env, ...(patch ? { LEVEL_PATCH: patch } : {}) } });
    child.on('message', (m) => {
      if (m !== 'ready') {
        results.push(m);
        if (args.json) appendFileSync(args.json, `${JSON.stringify(m)}\n`);
      }
      const job = Date.now() - started < limit ? jobs.shift() : undefined;
      if (job) child.send(job);
      else child.disconnect();
    });
    child.on('exit', (code) => (code ? fail(new Error(`작업자 종료 코드 ${code}`)) : --live === 0 && done()));
  }
});
results.sort((a, b) => a.seed - b.seed);
if (jobs.length > 0) console.log(`시간 제한으로 ${jobs.length}판이 남았다. 같은 명령으로 이어서 잰다.`);

const avg = (xs) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : NaN);
const f = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const seedSet = results.map((r) => r.seed);
console.log(`시드 ${Math.min(...seedSet)}~${Math.max(...seedSet)}, 봇 ${bot}${args.classes ? `, 분대 ${args.classes}` : ''}${args.threat ? `, 위협도 ${args.threat}` : ''}, 작업 ${results.length}개 ${((Date.now() - started) / 1000).toFixed(0)}초\n`);
console.log('| 칸 | 승률 | 시간 | 처치/분 | 군중 TTK | 갑주 TTK | 정예 TTK | 처치당 명중 | 동시 최대 | 근접 최대 | 피해/분대HP | 첫 쓰러짐(초/비율) | 쓰러짐 | 전사 | 승리 중 전사 |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const key of cells) {
  const rs = results.filter((r) => r.key === key);
  // 한 번에 죽은 적은 0초로 센다. 정예는 처치 기록에 구분이 없어 맞은 적만 평균낸다
  const ttk = (ids, elite) => {
    let sum = 0;
    let n = 0;
    let kills = 0;
    for (const r of rs) for (const id of ids) {
      const t = r.ttk[(elite ? 'elite:' : '') + id];
      if (t) [sum, n] = [sum + t[0], n + t[1]];
      kills += elite ? 0 : (r.killsBy[id] ?? 0) - (r.ttk[`elite:${id}`]?.[1] ?? 0);
    }
    return sum / (elite ? n : Math.max(n, kills));
  };
  const down = rs.filter((r) => r.firstDown >= 0);
  const wins = rs.filter((r) => r.win);
  const reasons = {};
  for (const r of rs) if (!r.win) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
  console.log(
    `| ${key} | ${f((100 * wins.length) / rs.length)}% ${Object.entries(reasons).map(([k, v]) => `${k}${v}`).join(' ')} | ${f(avg(rs.map((r) => r.time)))} | ${f(avg(rs.map((r) => (r.kills * 60) / r.time)))} | ${f(ttk(['chaser', 'runner'], false), 2)} | ${f(ttk(['brute'], false), 1)} | ${f(ttk(['chaser', 'runner', 'brute', 'spitter'], true), 1)} | ${f(avg(rs.map((r) => r.hits / Math.max(1, r.kills))), 1)} | ${f(avg(rs.map((r) => r.peak)))} | ${f(avg(rs.map((r) => r.peakNear)))} | ${f(avg(rs.map((r) => r.dmg / r.fullHp)), 2)} | ${f(avg(down.map((r) => r.firstDown)))} / ${f((100 * down.length) / rs.length)}% | ${f(avg(rs.map((r) => r.downs)), 1)} | ${f(avg(rs.map((r) => r.dead)), 1)} | ${f((100 * wins.filter((r) => r.dead > 0).length) / Math.max(1, wins.length))}% |`,
  );
}
if (results.some((r) => r.level)) {
  console.log('\n뱀서 전환: 평균 동시 적 / 도달 레벨 / 고른 횟수');
  for (const key of cells) {
    const rs = results.filter((r) => r.key === key && r.level);
    if (rs.length) console.log(`${key}: ${f(avg(rs.map((r) => avg(r.buckets.map((b) => b[0])))))} / ${f(avg(rs.map((r) => r.level)), 1)} / ${f(avg(rs.map((r) => r.picks.length)), 1)}`);
  }
}
if (results.some((r) => r.skillAt || r.orderAt)) {
  console.log('\n분대 고유 스킬 / 지휘 명령 (한 판 평균 횟수, 첫 시각)');
  for (const key of cells) {
    const rs = results.filter((r) => r.key === key);
    const line = (k) => {
      const has = rs.filter((r) => r[k]);
      return has.length ? `${f(avg(has.map((r) => r[k].length)), 1)}번, 첫 ${f(avg(has.filter((r) => r[k].length).map((r) => r[k][0])))}초` : '-';
    };
    console.log(`${key}: ${line('skillAt')} / ${line('orderAt')} / 지휘 승계 ${f(avg(rs.map((r) => r.handovers ?? 0)), 2)}번`);
    // 본부 지원이 처치에서 차지하는 몫. 보급은 장전 없이 쏘는 동안의 처치도 함께 적는다
    const sup = rs.filter((r) => r.supportKills !== undefined);
    if (sup.length) console.log(`  본부 지원의 처치 ${f(avg(sup.map((r) => r.supportKills)))} / 전체 ${f(avg(sup.map((r) => r.kills)))} = ${f((100 * sup.reduce((x, r) => x + r.supportKills, 0)) / Math.max(1, sup.reduce((x, r) => x + r.kills, 0)), 1)}%, 보급 중 처치 ${f((100 * sup.reduce((x, r) => x + r.supplyKills, 0)) / Math.max(1, sup.reduce((x, r) => x + r.kills, 0)), 1)}%`);
  }
}
if (results.some((r) => r.size)) {
  console.log('\n대원 피해 (한 판 평균)\n| 칸 | 승률 | 쓰러짐 나온 판 | 쓰러짐 | 전사 | 전사 나온 판 | 부상 대원% | 덜 다친 대원% | 전사 대원% | 그중 수송기를 놓친 대원% |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const key of cells) {
    const rs = results.filter((r) => r.key === key && r.size);
    if (!rs.length) continue;
    const men = rs.reduce((a, r) => a + r.size, 0);
    const pct = (k) => f((100 * rs.reduce((a, r) => a + r[k], 0)) / men);
    const has = (k) => f((100 * rs.filter((r) => r[k] > 0).length) / rs.length);
    console.log(`| ${key} | ${f((100 * rs.filter((r) => r.win).length) / rs.length)}% | ${has('downs')}% | ${f(avg(rs.map((r) => r.downs)), 1)} | ${f(avg(rs.map((r) => r.dead)), 2)} | ${has('dead')}% | ${pct('wounded')} | ${pct('scratched')} | ${pct('dead')} | ${rs.every((r) => r.missed !== undefined) ? pct('missed') : '-'} |`);
  }
}
if (results.some((r) => r.boss)) {
  // 중앙값을 함께 낸다: 끝내지 못한 판은 걸린 시간이 없어 평균이 짧게 보인다
  const mid = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : NaN);
  console.log('\n보스·지휘 개체 구간 (나온 뒤부터 쓰러뜨리거나 확보할 때까지)\n| 칸 | 끝낸 판 | 걸린 시간 평균 / 중앙 / 최대 | 보호막까지 | 무력화까지 | 무력화 → 확보 | 겨눈 대원% | 400 안에 있던 시간% | 가까운 적 | 피해/분대HP | 쓰러짐 |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const key of cells) {
    const rs = results.filter((r) => r.key === key && r.boss);
    if (!rs.length) continue;
    const bs = rs.map((r) => r.boss);
    const done = bs.filter((b) => b.doneAt >= 0).map((b) => b.doneAt - b.spawn);
    const from = (k, base) => f(avg(bs.filter((b) => b[k] >= 0 && b[base] >= 0).map((b) => b[k] - b[base])), 1);
    const sum = (k) => bs.reduce((a, b) => a + b[k], 0);
    console.log(`| ${key} | ${done.length}/${results.filter((r) => r.key === key).length} | ${f(avg(done), 1)} / ${f(mid(done), 1)} / ${f(Math.max(...done), 1)} | ${from('shieldAt', 'spawn')} | ${from('suppressedAt', 'spawn')} | ${f(avg(bs.filter((b) => b.suppressedAt >= 0 && b.doneAt >= 0).map((b) => b.doneAt - b.suppressedAt)), 1)} | ${f((100 * sum('aimMen')) / sum('men'))} | ${f((100 * sum('close')) / sum('sec'))} | ${f(sum('near') / sum('sec'), 1)} | ${f(avg(rs.map((r) => r.boss.dmg / r.fullHp)), 2)} | ${f(avg(bs.map((b) => b.downs)), 2)} |`);
  }
}
if (results.some((r) => r.exit)) {
  // 결정 99: 수송기가 오는 동안(호출~착륙)과 착륙~이륙을 나눠 본다. 수송기가 착륙한 판만 센다
  console.log('\n탈출 구간 (착륙한 판 평균, 피해는 분대HP%)\n| 칸 | 착륙한 판 | 오는 동안 피해 | 착륙~이륙 피해 | 착륙~이륙 시간 | 오는 동안 쓰러짐 | 착륙 뒤 쓰러짐 | 놓친 대원(한 판) | 엄호 처치 |\n|---|---|---|---|---|---|---|---|---|');
  for (const key of cells) {
    const rs = results.filter((r) => r.key === key && r.exit?.landAt >= 0);
    if (!rs.length) continue;
    const m = (g, d = 1) => f(avg(rs.map(g)), d);
    console.log(`| ${key} | ${rs.length}/${results.filter((r) => r.key === key).length} | ${m((r) => (100 * r.exit.flyDmg) / r.fullHp)} | ${m((r) => (100 * r.exit.landDmg) / r.fullHp)} | ${m((r) => (r.exit.leaveAt < 0 ? r.time : r.exit.leaveAt) - r.exit.landAt)} | ${m((r) => r.exit.flyDowns, 2)} | ${m((r) => r.exit.landDowns, 2)} | ${m((r) => r.missed, 2)} | ${m((r) => r.exit.coverKills, 0)} |`);
  }
}
console.log('\n작전당 가져온 자원 (평균)');
for (const key of cells) {
  const rs = results.filter((r) => r.key === key && r.materials);
  const names = [...new Set(rs.flatMap((r) => Object.keys(r.materials)))];
  if (rs.length) console.log(`${key}: ${names.map((n) => `${n} ${f(avg(rs.map((r) => r.materials[n] ?? 0)), 1)}`).join(', ')}`);
}
console.log('\n병과별 피해% / 처치% / 받은 피해%');
for (const key of cells) {
  const by = {};
  const tot = [0, 0, 0];
  for (const r of results) if (r.key === key) for (const [c, d, k, t] of r.contrib) {
    const o = (by[c] ??= [0, 0, 0]);
    [d, k, t].forEach((v, i) => {
      o[i] += v;
      tot[i] += v;
    });
  }
  console.log(`${key}: ${Object.entries(by).map(([c, v]) => `${c} ${v.map((x, i) => f((100 * x) / (tot[i] || 1))).join('/')}`).join(', ')}`);
}
if (args.curve) for (const key of cells) {
  const rs = results.filter((r) => r.key === key);
  console.log(`\n${key} 10초 구간 [남은 판] 동시 적 / 가까운 적 / 처치 / 받은 피해(분대HP%)`);
  for (let i = 0; i < Math.max(...rs.map((r) => r.buckets.length)); i++) {
    const bs = rs.filter((r) => r.buckets[i]);
    const hp = avg(rs.map((r) => r.fullHp));
    const dmg = (100 * avg(bs.map((r) => r.buckets[i][3]))) / hp;
    console.log(`${String(i * 10).padStart(3)}s [${bs.length}] ${f(avg(bs.map((r) => r.buckets[i][0]))).padStart(3)} / ${f(avg(bs.map((r) => r.buckets[i][1])), 1).padStart(5)} / ${f(avg(bs.map((r) => r.buckets[i][2])), 1).padStart(5)} / ${f(dmg, 1).padStart(5)} ${'█'.repeat(Math.round(dmg))}`);
  }
}
