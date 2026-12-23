// 원거리 사격 개체: 접근·유지 거리, 조준 예고(정지·방향 고정), 발사, 적 탄 피해·무적·상한, 생성 연결.
import { chooseUpgrade } from '../src/simulation/progression';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { createRangedEnemy } from '../src/simulation/enemies';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import { noFire, quietRun } from './helpers';

const CFG = BALANCE.ranged.spitter;
const HZ = 60;

function setup(x: number, y = 0): { s: RunState; e: Enemy } {
  const s = quietRun(noFire); // 자동 공격이 개체를 처치하지 않도록
  s.cover = null; // 엄폐물은 tests/cover.test.ts 에서 따로 본다
  s.squad[0].hp = s.squad[0].maxHp = 1e9;
  const e = createRangedEnemy(s, 'spitter', x, y);
  e.ranged!.timer = 0;
  return { s, e };
}

describe('원거리 사격 개체', () => {
  it('외형은 baseKind 를 빌리고 수치는 ranged 표를 따른다', () => {
    const { e } = setup(500);
    expect(e.kind).toBe(CFG.baseKind);
    expect(e.maxHp).toBe(CFG.hp);
    expect(e.radius).toBe(CFG.radius);
    expect(e.xp).toBe(CFG.xp);
    expect(e.ranged?.mode).toBe('move');
  });

  it('유지 거리까지 다가온 뒤 더 접근하지 않는다', () => {
    const { s, e } = setup(400);
    e.ranged!.timer = -1e9; // 이 테스트에서는 쏘지 않는다
    for (let i = 0; i < 5 * HZ; i++) step(s);
    expect(e.x).toBeCloseTo(CFG.holdDistance, 6);
    expect(e.y).toBe(0);
  });

  it('사거리 밖에서는 조준하지 않고, 들어오면 바로 조준한다', () => {
    const { s, e } = setup(CFG.fireRange + 200);
    e.speed = 0;
    for (let i = 0; i < (CFG.fireInterval + 1) * HZ; i++) step(s);
    expect(e.ranged!.mode).toBe('move');
    e.x = CFG.fireRange - 1;
    step(s);
    expect(e.ranged!.mode).toBe('aim');
    expect(s.events.some((ev) => ev.type === 'enemyAim')).toBe(true);
  });

  it('조준 예고 중에는 정지하고 방향이 고정되며, 예고 시간이 지나면 고정 방향으로 쏜다', () => {
    const { s, e } = setup(300);
    e.ranged!.timer = CFG.fireInterval; // 다음 틱에 조준 시작
    step(s);
    const r = e.ranged!;
    expect(r.mode).toBe('aim');
    expect(r.dirX).toBeCloseTo(-1, 6);
    const ex = e.x;
    setMoveInput(s, 0, 1); // 플레이어가 움직여도
    const aimTicks = Math.round(CFG.telegraphTime * HZ);
    for (let i = 0; i < aimTicks - 1; i++) step(s);
    expect(r.mode).toBe('aim');
    expect(e.x).toBe(ex);
    expect(r.dirX).toBeCloseTo(-1, 6);
    expect(s.enemyShots.length).toBe(0);
    step(s);
    expect(r.mode).toBe('move');
    expect(s.enemyShots.length).toBe(1);
    const shot = s.enemyShots[0];
    expect(shot.vx).toBeCloseTo(-CFG.shotSpeed, 6);
    expect(shot.vy).toBeCloseTo(0, 6);
  });

  it('탄은 대원에 닿으면 피해를 주고 사라진다', () => {
    const { s } = setup(5000);
    const m = s.squad[0];
    m.hp = m.maxHp = 100;
    s.enemyShots.push({ x: 100, y: 0, vx: -CFG.shotSpeed, vy: 0, radius: CFG.shotRadius, damage: CFG.shotDamage, travelLeft: 500, alive: true });
    for (let i = 0; i < HZ && s.enemyShots.length > 0; i++) step(s);
    expect(s.enemyShots.length).toBe(0);
    expect(m.hp).toBe(100 - CFG.shotDamage);
    expect(m.invuln).toBeGreaterThan(0);
  });

  it('무적 중에는 피해 없이 탄만 사라진다', () => {
    const { s } = setup(5000);
    const m = s.squad[0];
    m.hp = m.maxHp = 100;
    m.invuln = 10;
    s.enemyShots.push({ x: 30, y: 0, vx: -CFG.shotSpeed, vy: 0, radius: CFG.shotRadius, damage: CFG.shotDamage, travelLeft: 500, alive: true });
    for (let i = 0; i < 10; i++) step(s);
    expect(s.enemyShots.length).toBe(0);
    expect(m.hp).toBe(100);
  });

  it('빠른 탄도 대원을 건너뛰지 않는다', () => {
    const { s } = setup(5000);
    const m = s.squad[0];
    m.hp = m.maxHp = 100;
    s.enemyShots.push({ x: 60, y: 0, vx: -6000, vy: 0, radius: 2, damage: 5, travelLeft: 500, alive: true });
    step(s);
    expect(m.hp).toBe(95);
  });

  it('최대 이동 거리를 넘으면 사라진다', () => {
    const { s } = setup(5000);
    s.enemyShots.push({ x: 0, y: 200, vx: CFG.shotSpeed, vy: 0, radius: 6, damage: 7, travelLeft: 100, alive: true });
    for (let i = 0; i < HZ; i++) step(s);
    expect(s.enemyShots.length).toBe(0);
  });

  it('적 탄 상한에 도달하면 발사를 건너뛴다', () => {
    const { s, e } = setup(300);
    for (let i = 0; i < s.balance.enemyShots.maxActive; i++) {
      s.enemyShots.push({ x: 0, y: 5000, vx: 0, vy: 0, radius: 1, damage: 0, travelLeft: 1e9, alive: true });
    }
    e.ranged!.timer = CFG.fireInterval;
    for (let i = 0; i < Math.round(CFG.telegraphTime * HZ) + 1; i++) step(s);
    expect(s.enemyShots.length).toBe(s.balance.enemyShots.maxActive);
    expect(s.stats.enemyShotsSkipped).toBe(1);
  });

  it('생성 표의 spitter 가중치로 원거리 개체가 생성된다', () => {
    const s = createRunState(3, BALANCE, CHAPTERS[1]);
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    s.weaponLevels.projectile = 0;
    for (let i = 0; i < 150 * HZ; i++) {
      if (s.phase === 'levelup') chooseUpgrade(s, 0);
      step(s);
    }
    expect(s.enemies.some((e) => e.ranged)).toBe(true);
  });

  it('검증기는 없는 baseKind 를 잡아낸다', () => {
    const b = structuredClone(BALANCE);
    (b.ranged.spitter as { baseKind: string }).baseKind = 'ghost';
    expect(validateBalance(b).some((e) => e.includes('baseKind'))).toBe(true);
    expect(validateBalance(BALANCE)).toEqual([]);
  });
});
