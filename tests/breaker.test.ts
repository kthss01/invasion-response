// 돌파체 (03 5.3): 맞힌 대원에게 표적 고정(연막·쓰러짐이면 풀림), 예고 뒤 직선 돌진·넉백, 받는 피해 감소, 두 기 엇갈림, 테스트 모드 생성, 챕터 5 등장.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { attachSandbox, sandboxSpawn } from '../src/sandbox/tools';
import { createBreaker } from '../src/simulation/breakers';
import { damageEnemy } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import type { Enemy, RunState } from '../src/simulation/state';
import { noFire, quietBalance, run, soldier, squadRun } from './helpers';

const B = BALANCE.breaker;
const dt = BALANCE.run.fixedDt;

/** 자동 생성·연결체·보스 없는 챕터 5, 대원 셋 (쏘지 않는다) */
function brRun(mutate?: (c: ChapterDef) => void): RunState {
  const c: ChapterDef = structuredClone(findChapter('ch5-backtrace')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  delete c.repairDrones;
  delete c.troopers;
  delete c.breakers;
  c.boss = { enabled: false };
  mutate?.(c);
  const s = squadRun(quietBalance((b) => {
    noFire(b);
    b.structure.spawnInterval = 1e6;
  }), [soldier({ id: 'a' }), soldier({ id: 'b' }), soldier({ id: 'c' })], 1, c);
  for (const m of s.squad) m.hp = m.maxHp = 1e9;
  run(s, 0.05);
  return s;
}

/** 대원을 (x, y) 에서 세로로 gap 간격으로 세운다 (대형 이동을 멈춘다) */
function standAt(s: RunState, x: number, y: number, gap: number): void {
  s.player.x = x;
  s.player.y = y;
  s.squad.forEach((m, i) => {
    m.x = x;
    m.y = y + (i - 1) * gap;
  });
  s.moveX = 0;
  s.moveY = 0;
}

function until(s: RunState, e: Enemy, phase: 'walk' | 'aim' | 'dash', limit = 10): void {
  for (let t = 0; t < limit && e.breach!.phase !== phase; t += dt) run(s, dt);
}

describe('돌파체 (03 5.3)', () => {
  it('기본 수치가 검증을 통과하고, 챕터 5 에만 나온다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
    expect(CHAPTERS.filter((c) => c.breakers).map((c) => c.number)).toEqual([5]);
    expect(validateChapter(findChapter('ch5-backtrace')!, BALANCE)).toEqual([]);
    const c = structuredClone(findChapter('ch5-backtrace')!);
    c.breakers = { from: 60, interval: 40, count: 1, replaces: 4 };
    expect(validateChapter(c, BALANCE)).toEqual([]);
  });

  it('맞힌 대원으로 표적을 고정하고, 그 대원이 연막에 들어가거나 쓰러지면 풀린다', () => {
    const s = brRun();
    const e = createBreaker(s, 300, 0);
    e.speed = 0;
    damageEnemy(s, e, 10, 2);
    expect(e.breach!.target).toBe(2);
    expect(s.events.some((v) => v.type === 'breakerLock' && v.target === 2)).toBe(true);
    damageEnemy(s, e, 10, -1); // 분대 장치 피해는 고정을 바꾸지 않는다
    expect(e.breach!.target).toBe(2);
    s.squadFx.smokes.push({ x: s.squad[2].x, y: s.squad[2].y, radius: 80, left: 5 } as never);
    run(s, dt * 2);
    expect(e.breach!.target).toBe(-1);
    s.squadFx.smokes.length = 0;
    damageEnemy(s, e, 10, 1);
    expect(e.breach!.target).toBe(1);
    s.squad[1].state = 'downed';
    run(s, dt * 2);
    expect(e.breach!.target).toBe(-1);
  });

  it('받는 피해가 damageMul 배로 줄어든다', () => {
    const s = brRun();
    const e = createBreaker(s, 300, 0);
    damageEnemy(s, e, 100, 0);
    expect(e.maxHp - e.hp).toBe(Math.round(100 * B.damageMul));
  });

  it('사거리 안이면 aimTime 예고(방향 잠금) 뒤 직선으로 돌진하고, 고정한 대원을 노린다', () => {
    const s = brRun();
    standAt(s, 0, 0, 120);
    const e = createBreaker(s, 300, 0);
    damageEnemy(s, e, 1, 2); // 아래쪽 대원(0, 120)에 고정
    e.breach!.timer = 0.01;
    until(s, e, 'aim');
    const aim = s.events.find((v) => v.type === 'breakerAim');
    expect(aim && aim.type === 'breakerAim' && aim.length).toBe(B.dashDistance);
    const { dirX, dirY } = e.breach!;
    expect(Math.atan2(dirY, dirX)).toBeCloseTo(Math.atan2(120 - e.y, 0 - e.x), 1);
    const x0 = e.x;
    const y0 = e.y;
    let aimed = 0;
    for (let t = 0; t < 2 && e.breach!.phase === 'aim'; t += dt) {
      run(s, dt);
      aimed += dt;
    }
    expect(aimed).toBeCloseTo(B.aimTime, 1);
    expect(Math.hypot(e.x - x0, e.y - y0)).toBeLessThan(1); // 예고 중엔 서 있다
    until(s, e, 'walk', 3);
    const moved = Math.hypot(e.x - x0, e.y - y0);
    expect(moved).toBeGreaterThan(B.dashDistance * 0.9);
    expect(((e.x - x0) * dirX + (e.y - y0) * dirY) / moved).toBeGreaterThan(0.99); // 잠근 방향 그대로
  });

  it('돌진에 닿은 대원은 한 번만 피해를 받고 밀려난다', () => {
    const s = brRun();
    standAt(s, 0, 0, 200);
    const e = createBreaker(s, 150, 0);
    e.breach!.timer = 0.01;
    const hp0 = s.squad[1].hp;
    until(s, e, 'dash');
    until(s, e, 'walk', 3);
    // 이벤트는 틱마다 비워지므로 피해로 확인한다
    expect(s.squad[1].hp).toBeLessThan(hp0);
    expect(hp0 - s.squad[1].hp).toBeLessThanOrEqual(Math.round(B.dashDamage * s.balance.spawn.threatDamageMul) + B.contactDamage * 3);
    expect(e.breach!.hit & 2).toBe(2);
    expect(e.breach!.hit & 1).toBe(0); // 멀리 선 대원은 맞지 않는다
  });

  it('돌진 길의 다른 적을 옆으로 밀친다', () => {
    const s = brRun();
    standAt(s, -400, 0, 200);
    const e = createBreaker(s, 0, 0);
    const o = createEnemy(s, 'chaser', -120, 2);
    o.speed = 0;
    e.breach!.phase = 'dash';
    e.breach!.dirX = -1;
    e.breach!.dirY = 0;
    e.breach!.left = 200;
    run(s, 0.4);
    expect(Math.abs(o.y)).toBeGreaterThanOrEqual(e.radius + o.radius - 1);
  });

  it('두 기가 같은 때 준비돼도 예고 시작이 stagger 이상 엇갈린다', () => {
    const s = brRun();
    standAt(s, 0, 0, 40);
    const a = createBreaker(s, 250, -60);
    const b = createBreaker(s, 250, 60);
    a.speed = b.speed = 0;
    a.breach!.timer = b.breach!.timer = 0.01;
    const started: number[] = [];
    for (let t = 0; t < 3 && started.length < 2; t += dt) {
      const seen = s.events.length;
      run(s, dt);
      for (const v of s.events.slice(seen)) if (v.type === 'breakerAim') started.push(s.time);
    }
    expect(started).toHaveLength(2);
    expect(started[1] - started[0]).toBeGreaterThanOrEqual(B.stagger - dt * 1.5);
  });

  it('작전 데이터로 넣으면 interval 마다 나오고 일반 생성 replaces 기를 건너뛴다', () => {
    const s = brRun((c) => (c.breakers = { from: 1, interval: 5, count: 1, replaces: 4 }));
    const budget = s.spawnBudget;
    run(s, 1);
    expect(s.enemies.filter((e) => e.role === 'breaker')).toHaveLength(1);
    expect(s.spawnBudget).toBeCloseTo(budget - 4, 5);
    run(s, 5);
    expect(s.enemies.filter((e) => e.role === 'breaker')).toHaveLength(2);
  });

  it('테스트 모드에서 바로 불러올 수 있다', () => {
    const s = brRun();
    attachSandbox(s, { invincible: true } as never);
    expect(sandboxSpawn(s, 'breaker', 2)).toBe(2);
    expect(s.enemies.filter((e) => e.role === 'breaker' && e.breach)).toHaveLength(2);
  });

  it('같은 시드면 같다 (결정성)', () => {
    const go = () => {
      const s = brRun((c) => (c.breakers = { from: 1, interval: 5, count: 2, replaces: 4 }));
      run(s, 30);
      return s.enemies.map((e) => `${e.id}:${e.role}:${e.x.toFixed(2)},${e.y.toFixed(2)}:${e.breach?.phase}`).join('|');
    };
    expect(go()).toBe(go());
  });
});
