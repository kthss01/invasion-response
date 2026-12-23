// 보수 드론 (03 3.6.4 E, 챕터 5): 보충, 수리, 집 잃으면 돌진·자폭.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { damageEnemy, enemyStableId } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import { createRepairDrone } from '../src/simulation/machineSupport';
import type { Enemy, RunState } from '../src/simulation/state';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

const D = BALANCE.repairDrone;

/** 자동 생성·연결체 없는 챕터 5, 보스는 늦게 (쏘지 않는 분대) */
function droneRun(mutate?: (c: ChapterDef) => void): RunState {
  const c: ChapterDef = structuredClone(findChapter('ch5-backtrace')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  c.boss = { enabled: false };
  mutate?.(c);
  const s = squadRun(quietBalance((b) => {
    noFire(b);
    b.structure.spawnInterval = 1e6;
  }), [soldier()], 1, c);
  s.squad[0].hp = s.squad[0].maxHp = 1e9;
  return s;
}

/** 시험용 기계 (구조물처럼 고정) */
function machine(s: RunState, x: number, y: number): Enemy {
  const m = createEnemy(s, 'brute', x, y);
  m.role = 'outpost_spire';
  m.fixed = true;
  m.speed = 0;
  m.contactDamage = 0;
  m.hp = m.maxHp = 1000;
  return m;
}

/** 작전 목표 구조물을 치워 시험용 기계만 남긴다 */
function clearStructures(s: RunState): void {
  run(s, 0.05);
  for (const e of s.enemies) if (e.role === 'outpost_spire') e.alive = false;
}

const drones = (s: RunState) => s.enemies.filter((e) => e.alive && e.role === 'repair_drone');

describe('보수 드론 (03 3.6.4 E)', () => {
  it('기본 수치와 챕터 5 데이터가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
    expect(validateChapter(findChapter('ch5-backtrace')!, BALANCE)).toEqual([]);
    expect(findChapter('ch5-backtrace')!.repairDrones).toBeDefined();
  });

  it('챕터 5 구조물마다 interval 초마다 하나씩, perMachine 기까지 붙는다', () => {
    const s = droneRun();
    const plan = s.chapter.repairDrones!;
    run(s, plan.interval * (plan.perMachine + 2) + 0.5);
    const o = s.objective;
    if (o.kind !== 'destroy') throw new Error('파괴 목표가 아님');
    const ds = drones(s);
    expect(ds.length).toBe(o.structures.length * plan.perMachine);
    for (const st of o.structures) expect(ds.filter((d) => d.drone!.homeId === st.id)).toHaveLength(plan.perMachine);
    expect(enemyStableId(ds[0])).toBe('repair_drone');
  });

  it('반경 안에서 가장 많이 다친 기계를 초당 최대 HP × repairFrac 만큼 고친다 (최대 HP 를 넘지 않음)', () => {
    const s = droneRun((c) => delete c.repairDrones);
    clearStructures(s);
    placeSquad(s, 0, 0);
    const a = machine(s, 600, 0);
    const b = machine(s, 700, 0);
    a.hp = 500;
    b.hp = 800;
    createRepairDrone(s, a);
    run(s, 1);
    expect(a.hp).toBeGreaterThan(500 + a.maxHp * D.repairFrac * 0.9);
    expect(b.hp).toBe(800);
    a.hp = a.maxHp - 1;
    run(s, 1);
    expect(a.hp).toBeLessThanOrEqual(a.maxHp);
  });

  it('고칠 기계가 없으면 대원에게 날아가 armTime 예고 뒤 자폭한다 (처치로 세지 않는다)', () => {
    const s = droneRun((c) => delete c.repairDrones);
    clearStructures(s);
    placeSquad(s, 0, 0);
    s.squad[0].hp = s.squad[0].maxHp = 1000;
    s.squad[0].invuln = 0;
    const m = machine(s, 400, 0);
    const d = createRepairDrone(s, m);
    damageEnemy(s, m, 1e9);
    run(s, 0.1);
    expect(d.drone!.mode).toBe('hunt');
    run(s, 6);
    expect(s.events.some((e) => e.type === 'hazardArmed' && e.kind === 'selfDestruct') || !d.alive).toBe(true);
    expect(d.alive).toBe(false);
    expect(s.killLog.killsByEnemy.repair_drone ?? 0).toBe(0);
    expect(s.squad[0].hp).toBeLessThan(1000);
  });

  it('집 기계가 부서지면 남은 기계로 옮겨 간다', () => {
    const s = droneRun((c) => delete c.repairDrones);
    clearStructures(s);
    placeSquad(s, 0, 0);
    const a = machine(s, 400, 0);
    const b = machine(s, 400, 300);
    const d = createRepairDrone(s, a);
    damageEnemy(s, a, 1e9);
    run(s, 0.1);
    expect(d.drone!.homeId).toBe(b.id);
    expect(d.drone!.mode).toBe('repair');
  });

  it('드론을 먼저 잡으면 수리가 멈춘다', () => {
    const s = droneRun((c) => delete c.repairDrones);
    clearStructures(s);
    placeSquad(s, 0, 0);
    const m = machine(s, 600, 0);
    m.hp = 500;
    const d = createRepairDrone(s, m);
    damageEnemy(s, d, 1e6, 0);
    run(s, 2);
    expect(m.hp).toBe(500);
  });

  it('작전 데이터에 없으면 드론이 생기지 않는다', () => {
    const s = droneRun((c) => delete c.repairDrones);
    run(s, 40);
    expect(drones(s)).toHaveLength(0);
  });

  it('같은 시드면 같다 (결정성)', () => {
    const go = () => {
      const s = droneRun();
      run(s, 50);
      return s.enemies.map((e) => `${e.id}:${e.role}:${e.x.toFixed(2)},${e.y.toFixed(2)}:${e.hp.toFixed(2)}`).join('|');
    };
    expect(go()).toBe(go());
  });
});
