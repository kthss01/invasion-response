// 밸런스 시뮬레이션 도구 (기획 검토용). 자동 봇으로 여러 시드를 끝까지 플레이해 결과 표를 출력한다.
// 실행: npm run sim:balance  (환경 변수: SEEDS=10, PICKUP=28, AVOID=100, CHAPTER=1|2|3|all)
// 봇은 사람보다 단순하므로 결과는 상대 비교(수치 변경 전/후)용으로만 쓴다.
// CHAPTER 를 생략하면 챕터 1만 돌려 기존 결과(balance-sim-result.md)와 비교할 수 있게 한다.
// 챕터 2·3은 목표 수행 봇(회수: 잔해→후송, 포획: 엘리트 주위 선회→제압 후 곁에 머물기)을 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, type ChapterDef } from '../src/content/chapters';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { createRunState, type RunState } from '../src/simulation/state';

const SEEDS = Number(process.env.SEEDS ?? 10);
/** 분대 인원(신병)과 위협도 */
const SQUAD = Number(process.env.SQUAD ?? 4);
const THREAT = Number(process.env.THREAT ?? 0);
const RESCUE = process.env.RESCUE !== '0';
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

/** 적·적 탄 회피 벡터 (가까울수록 강하게) */
function avoidVector(s: RunState): { x: number; y: number } {
  let ax = 0;
  let ay = 0;
  const push = (x: number, y: number, r: number, w: number) => {
    const dx = s.player.x - x;
    const dy = s.player.y - y;
    const d2 = dx * dx + dy * dy;
    const rr = AVOID + r;
    if (d2 < rr * rr && d2 > 0) {
      ax += (dx / d2) * w;
      ay += (dy / d2) * w;
    }
  };
  for (const e of s.enemies) if (e.alive && !e.suppressed && e.kind !== 'boss') push(e.x, e.y, e.radius, 1);
  for (const sh of s.enemyShots) push(sh.x, sh.y, sh.radius, 1.5);
  return { x: ax, y: ay };
}

/** 목표 수행 봇: 회피 벡터 + 목표 방향을 섞는다. 목표가 없으면 기존 봇(XP·보스)을 쓴다. */
function objectiveBot(s: RunState): void {
  const p = s.player;
  const o = s.objective;
  let goal: { x: number; y: number; stopAt: number; orbit?: number } | null = null;
  let avoidWeight = AVOID_WEIGHT;
  // 쓰러진 대원이 있으면 먼저 데리러 간다 (RESCUE=0 이면 끔: 구조 효과 비교용)
  const downed = RESCUE ? s.squad.find((m) => m.state === 'downed') : undefined;
  if (downed) {
    goal = { x: downed.x, y: downed.y, stopAt: 0 };
    avoidWeight = AVOID_WEIGHT * 0.3;
  } else if (s.extraction) {
    // 후송 지점이 열리면(목표 달성) 어떤 목표든 그리로 간다
    goal = { x: s.extraction.x, y: s.extraction.y, stopAt: 0 };
  } else if (o.kind === 'recover') {
    if (o.extractionOpen) goal = { x: o.extraction.x, y: o.extraction.y, stopAt: 0 };
    else {
      let bd = Infinity;
      for (const d of o.debris) {
        if (d.collected) continue;
        const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2;
        if (dd < bd) {
          bd = dd;
          goal = { x: d.x, y: d.y, stopAt: 0 };
        }
      }
    }
  } else if (o.kind === 'capture' && o.target?.alive) {
    const t = o.target;
    // 제압 전에는 사거리 안에서 선회(몸통 접촉 회피), 제압 후에는 확보 반경 안쪽으로
    goal = t.suppressed ? { x: t.x, y: t.y, stopAt: o.def.holdRadius * 0.5 } : { x: t.x, y: t.y, stopAt: 0, orbit: ELITE_RING };
    // 제압 후에는 피해를 감수하고 확보 반경 안에 머문다(회피를 크게 줄임).
    if (t.suppressed) avoidWeight = AVOID_WEIGHT * HOLD_AVOID;
  }
  if (!goal) {
    bot(s);
    return;
  }
  const av = avoidVector(s);
  const dx = goal.x - p.x;
  const dy = goal.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  let gx = 0;
  let gy = 0;
  if (goal.orbit) {
    const radial = (d - goal.orbit) / goal.orbit;
    gx = (dx / d) * radial * 3 - dy / d;
    gy = (dy / d) * radial * 3 + dx / d;
  } else if (d > goal.stopAt) {
    gx = dx / d;
    gy = dy / d;
  }
  const gl = Math.hypot(gx, gy) || 1;
  const ax = gx / gl + av.x * avoidWeight;
  const ay = gy / gl + av.y * avoidWeight;
  const l = Math.hypot(ax, ay);
  setMoveInput(s, l > 0 ? ax / l : 0, l > 0 ? ay / l : 0);
}

const AVOID_WEIGHT = Number(process.env.AVOID_WEIGHT ?? 60);
/** 엘리트 주위 선회 거리: 방어 드론(궤도 65)·충격파가 닿고 몸통(접촉 38)은 닿지 않는 거리 */
const ELITE_RING = Number(process.env.ELITE_RING ?? 80);
/** 제압 후 확보 중 회피 가중치 배율 */
const HOLD_AVOID = Number(process.env.HOLD_AVOID ?? 0.1);

function runChapter(chapter: ChapterDef): string {
  const objective = chapter.objective.kind !== 'survive';
  const rows: string[] = [
    `# 밸런스 시뮬레이션 결과 — 작전 ${chapter.number} ${chapter.title} (${chapter.objective.kind}) (seeds=${SEEDS}, squad=${SQUAD}, threat=${THREAT}, pickup=${makeBalance().player.pickupRadius}, avoid=${AVOID}${objective ? `, avoidWeight=${AVOID_WEIGHT}` : `, bossRing=${BOSS_RING}`})`,
    '',
    '| 시드 | 결과 | 시간 | 레벨 | 처치 | 받은 피해 | 귀환/전사 | 쓰러짐 | 목표 진행 | 무기 | 패시브 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  let wins = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = createRunState(seed, makeBalance(), storyLaunch(chapter, seed, defaultSquad(SQUAD), THREAT));
    while (s.phase !== 'ended') {
      if (s.phase === 'levelup') {
        chooseUpgrade(s, 0);
        continue;
      }
      if (objective || s.extraction || s.squad.some((m) => m.state === 'downed')) objectiveBot(s);
      else bot(s);
      step(s);
      s.events.length = 0;
    }
    if (s.outcome?.result === 'victory') wins++;
    const w = s.weaponLevels;
    const p = s.passiveLevels;
    const o = s.objective;
    const progress =
      o.kind === 'recover'
        ? `잔해 ${o.collected}/${o.debris.length}${o.extracted ? ' 후송' : ''}`
        : o.kind === 'capture'
          ? o.target
            ? `보호막 ${Math.round(o.target.elite?.shield ?? 0)} HP ${Math.round(o.target.hp)}${o.suppressed ? ` 제압 확보 ${(o.holdTicks / 60).toFixed(1)}s` : ''}`
            : '미등장'
          : s.boss
            ? `보스 HP ${Math.round(s.boss.hp)}`
            : '-';
    rows.push(
      `| ${seed} | ${s.outcome?.result}/${s.outcome?.reason} | ${s.time.toFixed(1)} | ${s.level} | ${s.kills} | ${s.stats.damageTaken} | ${s.squad.filter((m) => m.state === 'extracted').length}/${s.squad.filter((m) => m.state === 'dead').length} | ${s.squad.reduce((a, m) => a + m.downedCount, 0)} | ${progress} | ${w.projectile}/${w.orbit}/${w.pulse} | ${p.speed}/${p.maxHp}/${p.might} |`,
    );
  }
  rows.push('', `승리 ${wins}/${SEEDS}`);
  return rows.join('\n');
}

it('밸런스 시뮬레이션', () => {
  const which = process.env.CHAPTER ?? '1';
  const list = which === 'all' ? CHAPTERS : CHAPTERS.filter((c) => String(c.number) === which);
  if (list.length === 0) throw new Error(`알 수 없는 CHAPTER=${which}`);
  const outs: string[] = [];
  for (const c of list) {
    const out = runChapter(c);
    outs.push(out);
    console.log(out);
  }
  // 챕터 1만 돌린 경우 기존 파일 이름을 유지한다.
  writeFileSync(which === '1' ? 'balance-sim-result.md' : `balance-sim-result-ch${which}.md`, outs.join('\n\n'));
}, 1800000);
