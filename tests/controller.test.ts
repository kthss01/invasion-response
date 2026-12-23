// 통제체 (03 3.6.4, 챕터 6): 보충(기존 적 대신), 정신 교란 예고·판정·취소, 대원 효과, 테스트 모드 생성.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { attachSandbox, sandboxSpawn } from '../src/sandbox/tools';
import { damageEnemy } from '../src/simulation/combat';
import { createController, mindMoveMul } from '../src/simulation/controllers';
import type { Enemy, RunState } from '../src/simulation/state';
import { effectiveAim } from '../src/simulation/weapons';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

const C = BALANCE.controller;
const dt = BALANCE.run.fixedDt;

/** 자동 생성·연결체·보스 없는 챕터 6, 의지가 다른 대원 둘 (쏘지 않는다) */
function ctrlRun(mutate?: (c: ChapterDef) => void, wills = [70, 30]): RunState {
  const c: ChapterDef = structuredClone(findChapter('ch6-nest')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  delete c.controllers;
  c.boss = { enabled: false };
  mutate?.(c);
  const s = squadRun(quietBalance((b) => noFire(b)), wills.map((will, i) => soldier({ id: `t${i}`, will })), 1, c);
  for (const m of s.squad) m.hp = m.maxHp = 1e9;
  return s;
}

function until(s: RunState, e: Enemy, phase: 'idle' | 'aim', limit = 20): void {
  for (let t = 0; t < limit && e.mind!.phase !== phase; t += dt) run(s, dt);
}

describe('통제체 (03 3.6.4)', () => {
  it('기본 수치와 챕터 6 데이터가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
    expect(validateChapter(findChapter('ch6-nest')!, BALANCE)).toEqual([]);
    expect(findChapter('ch6-nest')!.controllers).toBeDefined();
  });

  it('from 초부터 interval 초마다 나오고, 한 기마다 일반 생성 replaces 기를 건너뛴다', () => {
    const s = ctrlRun((c) => (c.controllers = { from: 5, interval: 10, count: 1, replaces: 6 }));
    run(s, 4.9);
    expect(s.enemies.filter((e) => e.role === 'controller')).toHaveLength(0);
    const budget = s.spawnBudget;
    run(s, 0.2);
    expect(s.enemies.filter((e) => e.role === 'controller')).toHaveLength(1);
    expect(s.spawnBudget).toBeCloseTo(budget - 6, 5);
    run(s, 10);
    expect(s.enemies.filter((e) => e.role === 'controller')).toHaveLength(2);
  });

  it('의지가 가장 낮은 대원을 aimTime 동안 예고하고, 판정에 따라 failTime / resistTime 교란한다', () => {
    const s = ctrlRun();
    placeSquad(s, 0, 0);
    const e = createController(s, 300, 0);
    until(s, e, 'aim');
    expect(e.mind!.target).toBe(1); // 의지 30
    expect(s.events.some((v) => v.type === 'mindAim')).toBe(true);
    let struck: { duration: number; resisted: boolean } | null = null;
    for (let t = 0; t < C.aimTime + 0.2 && !struck; t += dt) {
      run(s, dt);
      const ev = s.events.find((v) => v.type === 'mindStruck');
      if (ev && ev.type === 'mindStruck') struck = ev;
    }
    expect(struck).not.toBeNull();
    expect(struck!.duration).toBe(struck!.resisted ? C.resistTime : C.failTime);
    const sol = s.squad[1];
    expect(sol.mindLeft).toBeGreaterThan(0);
    expect(effectiveAim(s, sol)).toBe(0);
    expect(mindMoveMul(s, sol)).toBe(C.moveMul);
    expect(effectiveAim(s, s.squad[0])).toBeGreaterThan(0);
    run(s, struck!.duration + 0.1);
    expect(sol.mindLeft).toBe(0);
    expect(mindMoveMul(s, sol)).toBe(1);
  });

  it('의지가 높을수록 저항(짧은 교란)이 잦다 — 시드 여러 개', () => {
    const resisted = (will: number) => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const s = ctrlRun(undefined, [will]);
        s.rng = new (s.rng.constructor as new (n: number) => typeof s.rng)(seed);
        placeSquad(s, 0, 0);
        const e = createController(s, 300, 0);
        until(s, e, 'aim');
        until(s, e, 'idle');
        if (s.squad[0].mindLeft! <= C.resistTime) n++;
      }
      return n;
    };
    expect(resisted(95)).toBeGreaterThan(resisted(10));
  });

  it('예고 중 통제체가 최대 HP × cancelDamage 피해를 받으면 취소된다', () => {
    const s = ctrlRun();
    placeSquad(s, 0, 0);
    const e = createController(s, 300, 0);
    until(s, e, 'aim');
    damageEnemy(s, e, e.maxHp * C.cancelDamage + 1, 0);
    run(s, dt);
    expect(e.mind!.phase).toBe('idle');
    expect(s.events.some((v) => v.type === 'mindCancelled' && v.reason === 'damage')).toBe(true);
    run(s, C.aimTime);
    expect(s.squad.every((m) => !(m.mindLeft! > 0))).toBe(true);
  });

  it('예고 중 대상이 연막 안이면 취소되고, 연막 안 대원은 노리지 않는다', () => {
    const s = ctrlRun(undefined, [30]);
    placeSquad(s, 0, 0);
    const e = createController(s, 300, 0);
    until(s, e, 'aim');
    const t = s.squad[0];
    s.squadFx.smokes.push({ x: t.x, y: t.y, radius: 200, left: 30, reduction: 0.5 });
    run(s, dt);
    expect(e.mind!.phase).toBe('idle');
    expect(s.events.some((v) => v.type === 'mindCancelled' && v.reason === 'smoke')).toBe(true);
    run(s, C.interval + 1);
    expect(e.mind!.phase).toBe('idle'); // 연막 안 대원뿐이라 노릴 대상이 없다
  });

  it('한 번에 한 명: 교란이 걸려 있거나 다른 통제체가 예고 중이면 기다린다 (oneAtATime)', () => {
    const s = ctrlRun();
    placeSquad(s, 0, 0);
    const a = createController(s, 300, 0);
    const b = createController(s, -300, 0);
    a.mind!.timer = 0.1;
    b.mind!.timer = 0.2;
    let maxAim = 0;
    let overlap = 0;
    for (let t = 0; t < 30; t += dt) {
      run(s, dt);
      maxAim = Math.max(maxAim, [a, b].filter((e) => e.mind!.phase === 'aim').length);
      const struckNow = s.squad.filter((m) => (m.mindLeft ?? 0) > 0).length;
      if (struckNow > 0 && [a, b].some((e) => e.mind!.phase === 'aim')) overlap++;
    }
    expect(maxAim).toBe(1);
    expect(overlap).toBe(0);
    expect(a.mind!.phase === 'idle' || b.mind!.phase === 'idle').toBe(true);
    // 끄면 두 기가 함께 예고할 수 있다
    const s2 = ctrlRun();
    s2.balance.controller.oneAtATime = false;
    placeSquad(s2, 0, 0);
    const a2 = createController(s2, 300, 0);
    const b2 = createController(s2, -300, 0);
    a2.mind!.timer = 0.1;
    b2.mind!.timer = 0.2;
    run(s2, 0.3);
    expect([a2, b2].filter((e) => e.mind!.phase === 'aim')).toHaveLength(2);
  });

  it('세 기가 함께 있어도 분대가 내리 느린 시간은 failTime 을 넘지 않고, 교란이 풀린 뒤 squadRest 동안 새 예고가 없다', () => {
    const s = ctrlRun(undefined, [10, 10]); // 의지가 낮아 거의 늘 failTime
    placeSquad(s, 0, 0);
    const cs = [createController(s, 300, 0), createController(s, -300, 0), createController(s, 0, 300)];
    cs.forEach((e, i) => (e.mind!.timer = 0.1 + i * dt)); // 같은 틱 근처에 몰아 둔다
    let run1 = 0;
    let longest = 0;
    let freeSince = -1;
    let minGap = Infinity;
    let wasSlow = false;
    for (let t = 0; t < 60; t += dt) {
      const seen = s.events.length;
      run(s, dt);
      const aimed = s.events.slice(seen).some((v) => v.type === 'mindAim'); // 테스트에서는 이벤트가 쌓이므로 이번 틱 것만
      const slow = s.squad.some((m) => (m.mindLeft ?? 0) > 0);
      run1 = slow ? run1 + dt : 0;
      longest = Math.max(longest, run1);
      if (wasSlow && !slow) freeSince = s.time;
      if (freeSince >= 0 && aimed) {
        minGap = Math.min(minGap, s.time - freeSince);
        freeSince = -1;
      }
      wasSlow = slow;
    }
    expect(longest).toBeLessThanOrEqual(C.failTime + dt * 1.5);
    expect(minGap).toBeGreaterThanOrEqual(C.squadRest - dt * 1.5);
    expect(minGap).toBeLessThan(Infinity);
  });

  it('테스트 모드에서 통제체·강하체를 바로 불러올 수 있다', () => {
    const s = ctrlRun();
    attachSandbox(s, { invincible: true } as never);
    expect(sandboxSpawn(s, 'controller', 2)).toBe(2);
    expect(sandboxSpawn(s, 'glider', 1)).toBe(1);
    expect(s.enemies.filter((e) => e.role === 'controller' && e.mind)).toHaveLength(2);
    expect(s.enemies.filter((e) => e.role === 'glider' && e.glide)).toHaveLength(1);
  });

  it('같은 시드면 같다 (결정성)', () => {
    const go = () => {
      const s = ctrlRun((c) => (c.controllers = { from: 2, interval: 8, count: 1, replaces: 6 }));
      run(s, 40);
      return `${s.enemies.map((e) => `${e.id}:${e.role}:${e.x.toFixed(2)},${e.y.toFixed(2)}:${e.mind?.phase}`).join('|')}#${s.squad.map((m) => m.mindLeft ?? 0).join(',')}`;
    };
    expect(go()).toBe(go());
  });
});
