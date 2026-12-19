// 공중전 조종감 측정 (결정 42): 가감속·반전·정지·선회 응답 시간과, 봇 플레이 중 조준·화면 밖 위협 비율을 잰다.
// 실행: SIM=1 npx vitest run tools/air-feel.sim.ts  (변경 전후 비교용, 결과는 작업 일지에 옮긴다)
import { test } from 'vitest';
import { AIR_RUN } from '../src/content/airWaves';
import { makeInterceptor } from '../src/content/aircraft';
import { createAirRun, setAirInput, stepAir, chooseAirCard, useModule, type AirState } from '../src/air/air';
import { airBotInput } from '../src/air/bot';
import { pickCard } from '../src/air/botRun';
import { craftMaxSpeed } from '../src/air/craft';
import type { UfoClass } from '../src/squad/contract';

const DT = AIR_RUN.fixedDt;

function fresh(hullType = 'interceptor', weaponPart = 'air-missile'): AirState {
  const s = createAirRun({
    contact: { id: 'feel', ufoClass: 'scoutSmall', bossHpFrac: 1 },
    interceptor: makeInterceptor('f', '시험기', hullType, weaponPart, []),
    alienStage: 0,
    seed: 1,
  });
  return s;
}

/** 적·탄이 끼어들지 않게 요격기만 움직인다 */
function stepCraftOnly(s: AirState): void {
  s.escorts.length = 0;
  s.enemyShots.length = 0;
  stepAir(s);
  s.events.length = 0;
}

function speed(s: AirState): number {
  return Math.hypot(s.craft[0].vx, s.craft[0].vy);
}

function feel(hullType: string): string[] {
  const out: string[] = [];
  // 1) 정지 상태 → 오른쪽 최고 속도 90%
  let s = fresh(hullType);
  const c = s.craft[0];
  c.vx = 0;
  c.vy = 0;
  const max = craftMaxSpeed(s, c);
  let t = 0;
  setAirInput(s, 1, 0);
  while (speed(s) < max * 0.9 && t < 5) {
    stepCraftOnly(s);
    t += DT;
  }
  out.push(`가속 0→90%: ${t.toFixed(2)}초`);
  // 2) 오른쪽 최고 속도 → 왼쪽 90% (반전)
  for (let i = 0; i < 60; i++) stepCraftOnly(s);
  setAirInput(s, -1, 0);
  t = 0;
  while (s.craft[0].vx > -max * 0.9 && t < 5) {
    stepCraftOnly(s);
    t += DT;
  }
  out.push(`반전 +100%→−90%: ${t.toFixed(2)}초`);
  // 3) 최고 속도에서 손을 뗐을 때 진행 방향 속도가 30% 아래로 떨어지기까지 시간·거리
  setAirInput(s, 1, 0);
  for (let i = 0; i < 90; i++) stepCraftOnly(s);
  setAirInput(s, 0, 0);
  t = 0;
  const x0 = s.craft[0].x;
  while (s.craft[0].vx > max * 0.3 && t < 5) {
    stepCraftOnly(s);
    t += DT;
  }
  for (let i = 0; i < 30; i++) stepCraftOnly(s);
  out.push(`손 뗀 뒤 감속(→30%): ${t.toFixed(2)}초, 밀림 ${Math.round(s.craft[0].x - x0)}wu, 0.5초 뒤 표류 ${Math.round(speed(s))}wu/s`);
  // 4) 기수 180° 선회
  s = fresh(hullType);
  setAirInput(s, 0, -1);
  for (let i = 0; i < 60; i++) stepCraftOnly(s);
  setAirInput(s, 0, 1);
  t = 0;
  while (Math.abs(Math.atan2(Math.sin(s.craft[0].heading - Math.PI / 2), Math.cos(s.craft[0].heading - Math.PI / 2))) > 0.1 && t < 5) {
    stepCraftOnly(s);
    t += DT;
  }
  out.push(`기수 180° 선회: ${t.toFixed(2)}초`);
  return out;
}

/** 봇으로 한 판 돌리며 조준·화면 밖 위협 지표를 센다 */
function playStats(ufoClass: UfoClass, weaponPart: string, seed: number) {
  const s = createAirRun({
    contact: { id: 'feel', ufoClass, bossHpFrac: 1 },
    interceptor: makeInterceptor('f', '시험기', 'interceptor', weaponPart, []),
    alienStage: 0,
    seed,
  });
  const halfW = AIR_RUN.viewWidth / 2;
  const halfH = AIR_RUN.viewHeight / 2;
  let ticks = 0;
  let inRangeOutsideArc = 0;
  let inRangeTicks = 0;
  let bossTicks = 0;
  let bossOffscreen = 0;
  let enemyShotsSeen = 0;
  let enemyShotsOffscreen = 0;
  let hitsTaken = 0;
  let hitsFromUnseen = 0;
  const seen = new WeakSet<object>();
  const offOrigin = new WeakSet<object>();
  const weapon = s.weapon;
  for (let i = 0; i < 400 * 60 && s.phase !== 'ended'; i++) {
    if (s.phase === 'levelup') {
      chooseAirCard(s, pickCard(s));
      continue;
    }
    const inp = airBotInput(s);
    setAirInput(s, inp.x, inp.y);
    if (inp.module !== null) useModule(s, inp.module);
    const before = s.enemyShots.slice();
    stepAir(s);
    ticks++;
    const c = s.craft[0];
    // 화면 중심: CAMERA=craft 면 요격기 중심(변경 전 근사), 기본은 렌더러처럼 모선 쪽으로 당긴다(변경 후)
    let vx = c.x;
    let vy = c.y;
    if (process.env.CAMERA !== 'craft' && s.boss && s.boss.alive) {
      const dx = s.boss.x - c.x;
      const dy = s.boss.y - c.y;
      if (Math.hypot(dx, dy) < 1100) {
        vx += Math.max(-230, Math.min(230, dx * 0.38));
        vy += Math.max(-220, Math.min(200, dy * 0.42));
      }
    }
    const off = (x: number, y: number) => Math.abs(x - vx) > halfW || Math.abs(y - vy) > halfH;
    for (const sh of s.enemyShots) {
      if (seen.has(sh)) continue;
      seen.add(sh);
      enemyShotsSeen++;
      if (off(sh.x, sh.y)) {
        enemyShotsOffscreen++;
        offOrigin.add(sh);
      }
    }
    for (const ev of s.events) {
      if (ev.type !== 'craftHit') continue;
      hitsTaken++;
      // 이번 틱에 사라진 탄 중 화면 밖에서 시작된 탄이면 "안 보이던 곳에서 맞음"
      const gone = before.filter((sh) => !sh.alive || !s.enemyShots.includes(sh));
      if (gone.some((sh) => offOrigin.has(sh))) hitsFromUnseen++;
    }
    s.events.length = 0;
    if (s.boss && s.boss.alive) {
      bossTicks++;
      if (off(s.boss.x, s.boss.y)) bossOffscreen++;
    }
    // 사거리 안 적이 모두 기수 ±frontDeg 밖에 있던 비율 (변경 전 규칙이면 기관포가 못 쏘던 비율)
    if (weapon.mode === 'cone') {
      let any = false;
      let inArc = false;
      const front = ((weapon.frontDeg ?? 50) * Math.PI) / 180;
      for (const e of s.escorts) {
        if (!e.alive || Math.hypot(e.x - c.x, e.y - c.y) - e.radius > weapon.range) continue;
        any = true;
        const a = Math.atan2(e.y - c.y, e.x - c.x);
        if (Math.abs(Math.atan2(Math.sin(a - c.heading), Math.cos(a - c.heading))) <= front) inArc = true;
      }
      if (any) {
        inRangeTicks++;
        if (!inArc) inRangeOutsideArc++;
      }
    }
  }
  return {
    outcome: s.outcome,
    time: s.time,
    arcBlocked: inRangeTicks ? inRangeOutsideArc / inRangeTicks : 0,
    bossOff: bossTicks ? bossOffscreen / bossTicks : 0,
    shotsOff: enemyShotsSeen ? enemyShotsOffscreen / enemyShotsSeen : 0,
    unseenHits: hitsTaken ? hitsFromUnseen / hitsTaken : 0,
    hitsTaken,
    ticks,
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

test('공중전 조종감 측정', () => {
  if (!process.env.SIM) return;
  const lines: string[] = ['## 응답 시간 (적 없음)'];
  for (const h of ['interceptor', 'interceptor-adv']) lines.push(`- ${h}: ${feel(h).join(' · ')}`);
  lines.push('', '## 봇 플레이 지표 (시드 6개 평균)', '| 비행체 | 무장 | 적이 모두 기수 ±70° 밖 | 모선 화면 밖 비율 | 화면 밖에서 쏜 적 탄 | 안 보이던 탄에 맞은 비율 |', '|---|---|---|---|---|---|');
  const cases: [UfoClass, string][] = [
    ['scoutSmall', 'air-cannon'],
    ['scoutLarge', 'air-cannon'],
    ['warship', 'air-missile'],
    ['command', 'air-pulse'],
  ];
  for (const [u, w] of cases) {
    const rs = [1, 2, 3, 4, 5, 6].map((seed) => playStats(u, w, seed));
    const avg = (k: 'arcBlocked' | 'bossOff' | 'shotsOff' | 'unseenHits') => rs.reduce((a, r) => a + r[k], 0) / rs.length;
    lines.push(`| ${u} | ${w} | ${w === 'air-cannon' ? pct(avg('arcBlocked')) : '-'} | ${pct(avg('bossOff'))} | ${pct(avg('shotsOff'))} | ${pct(avg('unseenHits'))} |`);
  }
  process.stdout.write('\n' + lines.join('\n') + '\n');
});
