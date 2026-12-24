// 수송기 엄호 사격 (결정 99, 분대 설계 12.1): 쏘는 때, 노리는 순서, 맞지 않는 것, 보상, 결정성, 총구 자리.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { COVER_FIRE } from '../src/content/coverFire';
import { damageEnemy } from '../src/simulation/combat';
import { coverTargetable, pickCoverTarget } from '../src/simulation/coverFire';
import { callDropship } from '../src/simulation/dropship';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { gunMount, shipPose } from '../src/presentation/tactical/dropshipView';
import { CoverFireView, COVER_VIEW_MAX } from '../src/presentation/tactical/coverFireView';
import { addEnemy, noFire, placeSquad, quietBalance, soldier, squadRun, untilLanded } from './helpers';

const HZ = Math.round(1 / BALANCE.run.fixedDt);

/** 분대 총은 피해가 없고 적이 저절로 나오지 않는 런. 수송기를 부른 상태 */
function called(seed = 1): RunState {
  const s = squadRun(quietBalance(noFire), [soldier(), soldier({ id: 'test-2' })], seed);
  callDropship(s, 'abort');
  return s;
}
/** 엄호 사격이 시작되기 직전까지 */
function untilCover(s: RunState): void {
  while (!s.dropship!.cover) step(s);
}

describe('엄호 사격: 쏘는 때', () => {
  it('착륙 lead 초 전에 무전과 함께 시작하고, 이륙하면 멈춘다', () => {
    const s = called();
    const ship = s.dropship!;
    let started = -1;
    let radio = false;
    let afterTakeoff = 0;
    while (ship.phase !== 'gone' && !s.outcome) {
      // 착륙 지점 곁에 적을 계속 둔다. 분대는 멀리 있어 대기 시간을 다 쓴다
      if (s.enemies.length < 4) addEnemy(s, 'chaser', ship.x + 40, ship.y);
      s.events.length = 0;
      step(s);
      for (const e of s.events) {
        if (e.type === 'coverFireStarted') started = s.tick;
        if (e.type === 'radio' && e.text.includes('엄호 사격 개시')) radio = true;
        if (e.type === 'coverShot' && ship.phase === 'departing' && s.tick > ship.departTick) afterTakeoff++;
      }
    }
    expect(started).toBe(ship.arriveTick - COVER_FIRE.lead * HZ);
    expect(radio).toBe(true);
    expect(ship.cover!.shots).toBeGreaterThan(100);
    expect(afterTakeoff).toBe(0);
  });

  it('범위 안에 적이 없으면 쏘지 않는다', () => {
    const s = called();
    untilLanded(s);
    expect(s.dropship!.cover!.shots).toBe(0);
    addEnemy(s, 'chaser', s.dropship!.x + COVER_FIRE.range + 60, s.dropship!.y);
    expect(pickCoverTarget(s, s.dropship!)).toBeNull();
  });
});

describe('엄호 사격: 노리는 순서', () => {
  it('길 위의 적을 길에서 벗어난 적보다, 길 위에서는 분대에 가까운 적을 먼저 노린다', () => {
    const s = called();
    const ship = s.dropship!;
    placeSquad(s, ship.x - 400, ship.y);
    const off = addEnemy(s, 'chaser', ship.x - 380, ship.y + 330);
    const farOnLane = addEnemy(s, 'chaser', ship.x - 100, ship.y);
    const nearOnLane = addEnemy(s, 'chaser', ship.x - 300, ship.y + 20);
    expect(pickCoverTarget(s, ship)).toBe(nearOnLane);
    nearOnLane.alive = false;
    expect(pickCoverTarget(s, ship)).toBe(farOnLane);
    farOnLane.alive = false;
    expect(pickCoverTarget(s, ship)).toBe(off);
  });

  it('분대가 멀리 있어도 돌아오는 길을 따라 쏘고, 길에서 먼 적은 두고 온다', () => {
    const s = called();
    const ship = s.dropship!;
    placeSquad(s, ship.x - 1500, ship.y);
    const away = addEnemy(s, 'chaser', ship.x - 1500, ship.y + COVER_FIRE.laneReach + 40);
    expect(pickCoverTarget(s, ship)).toBeNull();
    const back = addEnemy(s, 'chaser', ship.x - 1400, ship.y + 60);
    expect(pickCoverTarget(s, ship)).toBe(back);
    expect(away.alive).toBe(true);
  });

  it('무리로 막힌 길이 착륙 전에 열린다', () => {
    const s = called();
    const ship = s.dropship!;
    s.sandbox = { invincible: true, spawnPaused: true };
    untilCover(s);
    placeSquad(s, ship.x - 360, ship.y);
    const wall = Array.from({ length: 40 }, (_, i) => addEnemy(s, 'chaser', ship.x - 280 + (i % 10) * 28, ship.y - 45 + Math.floor(i / 10) * 30));
    for (let i = 0; i < 4 * HZ; i++) step(s);
    expect(wall.filter((e) => e.alive).length).toBeLessThan(5);
  });
});

describe('엄호 사격: 맞지 않는 것', () => {
  it('보스, 포획 대상, 구조물, 제압된 적은 노리지도 스치지도 않는다', () => {
    const s = called();
    const ship = s.dropship!;
    s.sandbox = { invincible: true, spawnPaused: true };
    const boss = addEnemy(s, 'brute', ship.x + 10, ship.y);
    boss.kind = 'boss';
    const captive = addEnemy(s, 'brute', ship.x - 10, ship.y);
    captive.captureHp = 5;
    const spire = addEnemy(s, 'brute', ship.x, ship.y + 10);
    spire.fixed = true;
    const held = addEnemy(s, 'brute', ship.x, ship.y - 10);
    held.suppressed = true;
    const safe = [boss, captive, spire, held];
    for (const e of safe) {
      e.speed = 0;
      expect(coverTargetable(s, e)).toBe(false);
    }
    const hp = safe.map((e) => e.hp);
    untilCover(s);
    for (let i = 0; i < 5 * HZ; i++) {
      if (i % 20 === 0) addEnemy(s, 'chaser', ship.x, ship.y).speed = 0; // 바로 곁의 무리에게 쏜다
      step(s);
    }
    expect(s.dropship!.cover!.kills).toBeGreaterThan(5);
    expect(safe.map((e) => e.hp)).toEqual(hp);
  });

  it('포화 한가운데 서 있어도 대원은 다치지 않는다', () => {
    const s = called();
    const ship = s.dropship!;
    placeSquad(s, ship.x, ship.y);
    const hp = s.squad.map((m) => m.hp);
    untilCover(s);
    while (ship.phase === 'inbound') {
      const e = addEnemy(s, 'chaser', ship.x + 20, ship.y);
      e.contactDamage = 0;
      step(s);
    }
    expect(ship.cover!.kills).toBeGreaterThan(20);
    expect(s.squad.map((m) => m.hp)).toEqual(hp);
    expect(s.stats.damageTaken).toBe(0);
  });
});

describe('엄호 사격: 보상과 결정성', () => {
  it('처치 수에는 들어가지만 대원 처치·전리품·분대 레벨 조각은 없다', () => {
    const base = squadRun(quietBalance(noFire));
    const s = createRunState(1, quietBalance(noFire), { ...base.launch, survivorShift: {} }, base.chapter);
    callDropship(s, 'abort');
    s.sandbox = { invincible: true, spawnPaused: true };
    untilCover(s);
    s.enemies.length = 0;
    s.loot.drops.length = 0;
    s.shift!.shards.length = 0;
    const kills = s.kills;
    for (let i = 0; i < 60; i++) addEnemy(s, 'brute', s.dropship!.x + (i % 10) * 12, s.dropship!.y + 60).hp = 1;
    for (let i = 0; i < 4 * HZ; i++) step(s);
    expect(s.kills - kills).toBeGreaterThan(30);
    expect(s.dropship!.cover!.kills).toBe(s.kills - kills);
    expect(s.squad.reduce((n, m) => n + m.kills, 0)).toBe(0);
    expect(s.loot.drops).toHaveLength(0);
    expect(s.shift!.shards).toHaveLength(0);
    // 같은 적을 대원이 잡으면 조각이 떨어진다 (비교)
    const e = addEnemy(s, 'chaser', 5000, 5000);
    damageEnemy(s, e, 1e6, 0);
    expect(s.shift!.shards.length).toBeGreaterThan(0);
  });

  it('같은 시드와 입력이면 결과가 같고, 다른 난수열을 건드리지 않는다', () => {
    const play = (): RunState => {
      const s = called(7);
      s.sandbox = { invincible: true, spawnPaused: true };
      for (let i = 0; i < 32 * HZ; i++) {
        if (i % 15 === 0) addEnemy(s, 'chaser', s.dropship!.x + (i % 90), s.dropship!.y - 80);
        step(s);
      }
      return s;
    };
    const a = play();
    const b = play();
    expect(a.dropship!.cover!.shots).toBeGreaterThan(50);
    expect(JSON.stringify([a.enemies.map((e) => [e.id, e.x, e.y, e.hp]), a.dropship])).toBe(JSON.stringify([b.enemies.map((e) => [e.id, e.x, e.y, e.hp]), b.dropship]));
    // 쏘기 전과 후로 조준·전리품·목표 난수의 상태가 같다
    const s = called(7);
    untilCover(s);
    const sig = (): string => JSON.stringify([s.rng, s.lootRng, s.objectiveRng]);
    s.sandbox = { invincible: true, spawnPaused: true };
    const before = sig();
    for (let i = 0; i < HZ; i++) {
      addEnemy(s, 'chaser', s.dropship!.x, s.dropship!.y);
      step(s);
    }
    expect(s.dropship!.cover!.shots).toBeGreaterThan(5);
    expect(sig()).toBe(before);
  });
});

describe('엄호 사격 그림', () => {
  it('쏘는 동안 수송기가 떠 있고, 하강으로 끊김 없이 이어지며 총구가 동체 양옆에 있다', () => {
    const s = called();
    expect(shipPose(s)).toBeNull();
    untilCover(s);
    let prev = shipPose(s)!;
    let biggest = 0;
    while (s.dropship!.phase === 'inbound') {
      step(s);
      const p = shipPose(s)!;
      expect(p).not.toBeNull();
      biggest = Math.max(biggest, Math.hypot(p.x - prev.x, p.y - prev.y - (p.alt - prev.alt) * 0.55));
      prev = p;
    }
    expect(biggest).toBeLessThan(25); // 한 틱에 순간 이동하지 않는다
    expect(gunMount(prev, 0).x).toBeLessThan(prev.x);
    expect(gunMount(prev, 1).x).toBeGreaterThan(prev.x);
  });

  it('효과 수에 상한이 있고 시간이 지나면 모두 사라진다', () => {
    const v = new CoverFireView();
    for (let i = 0; i < 500; i++) v.note({ gun: (i % 2) as 0 | 1, x: i, y: 0 }, { x: 0, y: -200 }, { x: 0, y: 0 }, 1);
    expect(v.counts().shots).toBeLessThanOrEqual(COVER_VIEW_MAX.shots);
    expect(v.counts().casings).toBeLessThanOrEqual(COVER_VIEW_MAX.casings);
    v.prune(4);
    expect(v.counts()).toEqual({ shots: 0, casings: 0 });
  });
});
