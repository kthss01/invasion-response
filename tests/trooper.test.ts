// 강습체 (03 3.6.4): 뭉친 대원에게 투척탄, 동료가 죽으면 포효, 테스트 모드 생성, 아직 캠페인에는 없음.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { attachSandbox, sandboxSpawn } from '../src/sandbox/tools';
import { damageEnemy } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import { assaultSpeedMul, createTrooper } from '../src/simulation/troopers';
import type { RunState } from '../src/simulation/state';
import { noFire, quietBalance, run, soldier, squadRun } from './helpers';

const T = BALANCE.trooper;
const dt = BALANCE.run.fixedDt;

/** 자동 생성·연결체·보스 없는 챕터 5, 대원 셋 (쏘지 않는다) */
function trRun(mutate?: (c: ChapterDef) => void): RunState {
  const c: ChapterDef = structuredClone(findChapter('ch5-backtrace')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  delete c.repairDrones;
  delete c.troopers;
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

/** 대원을 (x, y) 둘레에 gap 간격으로 세운다 (대형 이동을 멈춘다) */
function standAt(s: RunState, x: number, y: number, gap: number): void {
  s.player.x = x;
  s.player.y = y;
  s.squad.forEach((m, i) => {
    m.x = x + (i - 1) * gap;
    m.y = y;
  });
  s.moveX = 0;
  s.moveY = 0;
}

describe('강습체 (03 3.6.4)', () => {
  it('기본 수치가 검증을 통과하고, 챕터 5·6 에만 나온다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
    expect(CHAPTERS.filter((c) => c.troopers).map((c) => c.number)).toEqual([5, 6]);
    for (const n of [5, 6]) expect(validateChapter(CHAPTERS.find((c) => c.number === n)!, BALANCE)).toEqual([]);
    const c = structuredClone(findChapter('ch5-backtrace')!);
    c.troopers = { from: 60, interval: 40, count: 1, replaces: 4 };
    expect(validateChapter(c, BALANCE)).toEqual([]);
  });

  it('대원 셋이 뭉쳐 있으면 그 중심에 투척탄 예고 원을 던진다', () => {
    const s = trRun();
    const e = createTrooper(s, 300, 0);
    e.assault!.throwCd = 0.01;
    e.speed = 0;
    for (let t = 0; t < 0.5 && !s.hazards.some((h) => h.kind === 'grenade'); t += dt) {
      standAt(s, 0, 0, 20);
      run(s, dt);
    }
    const h = s.hazards.find((z) => z.kind === 'grenade');
    expect(h).toBeDefined();
    expect(Math.hypot(h!.x, h!.y)).toBeLessThan(25);
    expect(h!.radius).toBe(T.blastRadius);
    expect(h!.delayLeft).toBeCloseTo(T.fuse, 1);
    expect(e.assault!.poseLeft).toBeGreaterThan(0);
    expect(e.assault!.throwCd).toBeGreaterThan(T.throwInterval - 0.5);
  });

  it('흩어져 있으면 던지지 않는다', () => {
    const s = trRun();
    const e = createTrooper(s, 300, 0);
    e.assault!.throwCd = 0.01;
    e.speed = 0;
    for (let t = 0; t < 2; t += dt) {
      standAt(s, 0, 0, T.clumpRadius + 30);
      run(s, dt);
    }
    expect(s.hazards.some((z) => z.kind === 'grenade')).toBe(false);
  });

  it('착탄 원 안의 대원은 피해를 받는다', () => {
    const s = trRun();
    for (const m of s.squad) {
      m.hp = m.maxHp = 1000;
      m.invuln = 0;
    }
    const e = createTrooper(s, 300, 0);
    e.assault!.throwCd = 0.01;
    e.speed = 0;
    for (let t = 0; t < T.fuse + 0.5; t += dt) {
      standAt(s, 0, 0, 20);
      run(s, dt);
    }
    expect(s.squad.some((m) => m.hp < 1000)).toBe(true);
  });

  it('반경 안 동료가 죽으면 포효해 roarTime 동안 빨라지고, 끝난 뒤 roarCooldown 동안 다시 하지 않는다', () => {
    const s = trRun();
    const e = createTrooper(s, 300, 0);
    const ally = createEnemy(s, 'chaser', 350, 0);
    damageEnemy(s, ally, 1e6, 0);
    expect(e.assault!.roarLeft).toBe(T.roarTime);
    expect(assaultSpeedMul(s, e)).toBe(T.roarMul);
    expect(s.events.some((v) => v.type === 'trooperRoar')).toBe(true);
    run(s, T.roarTime + 0.1);
    expect(assaultSpeedMul(s, e)).toBe(1);
    const again = createEnemy(s, 'chaser', e.x + 20, e.y);
    damageEnemy(s, again, 1e6, 0);
    expect(e.assault!.roarLeft).toBe(0);
    // 반경 밖 죽음은 포효를 부르지 않는다
    const s2 = trRun();
    const e2 = createTrooper(s2, 300, 0);
    const far = createEnemy(s2, 'chaser', 300 + T.roarRadius + 50, 0);
    damageEnemy(s2, far, 1e6, 0);
    expect(e2.assault!.roarLeft).toBe(0);
  });

  it('작전 데이터로 넣으면 interval 마다 나오고 일반 생성 replaces 기를 건너뛴다', () => {
    const s = trRun((c) => (c.troopers = { from: 2, interval: 10, count: 1, replaces: 4 }));
    run(s, 1.8);
    const b = s.spawnBudget;
    run(s, 0.3);
    expect(s.enemies.filter((e) => e.role === 'trooper')).toHaveLength(1);
    expect(s.spawnBudget).toBeCloseTo(b - 4, 5);
  });

  it('테스트 모드에서 바로 불러올 수 있다', () => {
    const s = trRun();
    attachSandbox(s, { invincible: true } as never);
    expect(sandboxSpawn(s, 'trooper', 2)).toBe(2);
    expect(s.enemies.filter((e) => e.role === 'trooper' && e.assault)).toHaveLength(2);
  });

  it('같은 시드면 같다 (결정성)', () => {
    const go = () => {
      const s = trRun((c) => (c.troopers = { from: 1, interval: 5, count: 2, replaces: 4 }));
      run(s, 30);
      return s.enemies.map((e) => `${e.id}:${e.role}:${e.x.toFixed(2)},${e.y.toFixed(2)}:${e.assault?.throwCd.toFixed(2)}`).join('|');
    };
    expect(go()).toBe(go());
  });
});
