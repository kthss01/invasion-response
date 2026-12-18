// 밸런스 시뮬레이션 도구 (기획 검토용). 자동 봇으로 여러 시드를 끝까지 플레이해 결과 표를 출력한다.
// 실행: npm run sim:balance  (환경 변수: SEEDS=10, PICKUP=28, AVOID=100)
// 봇은 사람보다 단순하므로 결과는 상대 비교(수치 변경 전/후)용으로만 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';

const SEEDS = Number(process.env.SEEDS ?? 10);
const AVOID = Number(process.env.AVOID ?? 100);
const BOSS_RING = Number(process.env.BOSS_RING ?? 95);

function makeBalance() {
  const b = structuredClone(BALANCE);
  if (process.env.PICKUP) b.player.pickupRadius = Number(process.env.PICKUP);
  return b;
}

/** 회피 봇: 가까운 적을 피하고, 안전하면 가장 가까운 XP, 보스가 있으면 보스 쪽으로 */
function bot(s: RunState): void {
  let ax = 0;
  let ay = 0;
  for (const e of s.enemies) {
    if (e.kind === 'boss') continue; // 보스는 아래 거리 유지 로직으로 처리
    const dx = s.player.x - e.x;
    const dy = s.player.y - e.y;
    const d2 = dx * dx + dy * dy;
    const rr = AVOID + e.radius;
    if (d2 < rr * rr && d2 > 0) {
      ax += dx / d2;
      ay += dy / d2;
    }
  }
  if (ax === 0 && ay === 0) {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const g of s.gems) {
      const d = (g.x - s.player.x) ** 2 + (g.y - s.player.y) ** 2;
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    const boss = s.boss && s.boss.alive ? s.boss : null;
    if (boss) {
      // 보스와 일정 거리(칼날은 닿고 몸통은 닿지 않는 거리)를 유지하며 원을 그린다.
      const dx = s.player.x - boss.x;
      const dy = s.player.y - boss.y;
      const d = Math.hypot(dx, dy) || 1;
      const want = BOSS_RING;
      const radial = (want - d) / want; // 멀면 접근, 가까우면 이탈
      ax = (dx / d) * radial * 3 + -dy / d;
      ay = (dy / d) * radial * 3 + dx / d;
    } else if (best) {
      ax = best.x - s.player.x;
      ay = best.y - s.player.y;
    }
  }
  const l = Math.hypot(ax, ay);
  setMoveInput(s, l > 0 ? ax / l : 0, l > 0 ? ay / l : 0);
}

it('밸런스 시뮬레이션', () => {
  const rows: string[] = [
    `# 밸런스 시뮬레이션 결과 (seeds=${SEEDS}, pickup=${makeBalance().player.pickupRadius}, avoid=${AVOID}, bossRing=${BOSS_RING})`,
    '',
    '| 시드 | 결과 | 시간 | 레벨 | 처치 | 받은 피해 | 보스 남은 HP | 무기 | 패시브 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  let wins = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = createRunState(seed, makeBalance());
    while (s.phase !== 'ended') {
      if (s.phase === 'levelup') {
        chooseUpgrade(s, 0);
        continue;
      }
      bot(s);
      step(s);
      s.events.length = 0;
    }
    if (s.outcome?.result === 'victory') wins++;
    const w = s.weaponLevels;
    const p = s.passiveLevels;
    rows.push(
      `| ${seed} | ${s.outcome?.result}/${s.outcome?.reason} | ${s.time.toFixed(1)} | ${s.level} | ${s.kills} | ${s.stats.damageTaken} | ${s.boss ? Math.round(s.boss.hp) : '-'} | ${w.projectile}/${w.orbit}/${w.pulse} | ${p.speed}/${p.maxHp}/${p.might} |`,
    );
  }
  rows.push('', `승리 ${wins}/${SEEDS}`);
  const out = rows.join('\n');
  writeFileSync('balance-sim-result.md', out);
  console.log(out);
}, 600000);
