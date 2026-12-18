import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { checkOutcome } from '../src/simulation/boss';
import { requestAbort } from '../src/simulation/objectives';
import { damageEnemy } from '../src/simulation/combat';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { noFire, placeSquad, quietBalance, quietRun, run, soldier, squadRun, wipe } from './helpers';

const HZ = 60;

/** 레벨업이 뜨면 첫 선택지를 고르며 n 틱 진행 */
function runTicks(s: RunState, n: number): void {
  for (let i = 0; i < n && s.phase !== 'ended'; i++) {
    if (s.phase === 'levelup') chooseUpgrade(s, 0);
    step(s);
  }
}

describe('보스 등장 (QA-06)', () => {
  it('300초가 되는 틱에 정확히 1회 등장하고 일반 적 상한과 별도다', () => {
    const s = quietRun((b) => (b.spawn.maxActive = 0));
    s.player.hp = 1e9;
    s.player.maxHp = 1e9;
    runTicks(s, 300 * HZ - 1);
    expect(s.bossSpawned).toBe(false);
    runTicks(s, 1);
    expect(s.bossSpawned).toBe(true);
    expect(s.time).toBe(300);
    runTicks(s, 30 * HZ);
    expect(s.enemies.filter((e) => e.kind === 'boss').length).toBeLessThanOrEqual(1);
    expect(s.events.filter((e) => e.type === 'bossSpawned').length).toBe(1);
  });

  it('예고 시작 시 방향을 고정하고, 0.8초 예고 후 돌진한다', () => {
    const s = quietRun();
    s.player.hp = 1e9;
    s.weaponLevels.projectile = 0;
    s.tick = 300 * HZ - 1;
    step(s);
    const boss = s.boss!;
    boss.x = 500;
    boss.y = 0;
    // 추적 4초 후 예고 진입
    while (boss.brain!.mode === 'chase') step(s);
    expect(boss.brain!.mode).toBe('telegraph');
    expect(boss.brain!.dirX).toBeCloseTo(-1, 6);
    // 예고 중 플레이어가 움직여도 방향은 그대로, 보스는 정지
    const bx = boss.x;
    setMoveInput(s, 0, 1);
    run(s, 0.5);
    expect(boss.brain!.dirX).toBeCloseTo(-1, 6);
    expect(boss.brain!.dirY).toBeCloseTo(0, 6);
    expect(boss.x).toBe(bx);
    run(s, 0.4);
    expect(boss.brain!.mode).toBe('dash');
    // 돌진 거리만큼 직선 이동 후 추적 복귀
    while (boss.brain!.mode === 'dash') step(s);
    expect(bx - boss.x).toBeCloseTo(BALANCE.boss.dashDistance, 3);
    expect(boss.y).toBeCloseTo(0, 6);
  });
});

describe('승패 (QA-07)', () => {
  it('보스 처치 → 후송 지점이 열리고, 분대가 들어가면 승리 (목표 → 탈출)', () => {
    const s = quietRun();
    s.tick = 300 * HZ - 1;
    step(s);
    damageEnemy(s, s.boss!, 1e9);
    step(s);
    expect(s.outcome).toBeNull();
    const ex = s.extraction!;
    expect(ex.cause).toBe('objective');
    const d = Math.hypot(ex.x - s.player.x, ex.y - s.player.y);
    expect(d).toBeGreaterThanOrEqual(BALANCE.extraction.distMin - 1e-6);
    expect(d).toBeLessThanOrEqual(BALANCE.extraction.distMax + 1e-6);
    placeSquad(s, ex.x + ex.radius, ex.y); // 경계 포함
    step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'boss' });
    expect(s.phase).toBe('ended');
    expect(s.squad[0].state).toBe('extracted');
  });

  it('철수 요청: 목표 전에 후송 지점이 열리고, 들어가면 철수 패배(대원은 귀환)', () => {
    const s = quietRun();
    run(s, 1);
    requestAbort(s);
    const ex = s.extraction!;
    expect(ex.cause).toBe('abort');
    placeSquad(s, ex.x, ex.y);
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'aborted' });
    expect(s.squad[0].state).toBe('extracted');
  });

  it('탈출하면 업힌 대원은 귀환하고 남겨진 쓰러진 대원은 전사한다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' }), soldier({ id: 'c' })]);
    const [a, b, c] = s.squad;
    b.state = 'carried';
    b.hp = 0;
    b.carriedBy = 0;
    a.carrying = 1;
    c.state = 'downed';
    c.hp = 0;
    requestAbort(s);
    const ex = s.extraction!;
    placeSquad(s, ex.x, ex.y);
    c.x = ex.x + 2000; // 쓰러진 대원은 멀리 남는다
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'aborted' });
    expect([a.state, b.state, c.state]).toEqual(['extracted', 'extracted', 'dead']);
    expect(s.events.some((e) => e.type === 'squadExtracted' && e.survivors === 2 && e.left === 1)).toBe(true);
  });

  it('전멸하면 쓰러진 대원은 모두 전사한다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
    s.squad[1].state = 'downed';
    s.squad[1].hp = 0;
    wipe(s);
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
    expect(s.squad.map((m) => m.state)).toEqual(['dead', 'dead']);
  });

  it('활동 중인 대원이 없으면(전멸) 패배', () => {
    const s = quietRun();
    wipe(s);
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });

  it('360초까지 보스를 처치하지 못하면 패배', () => {
    const s = quietRun(noFire);
    s.squad[0].hp = s.squad[0].maxHp = 1e9;
    runTicks(s, 360 * HZ - 1);
    expect(s.outcome).toBeNull();
    runTicks(s, 1);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'timeout' });
    expect(s.time).toBe(360);
  });

  it('같은 틱에 사망과 보스 격파가 함께 일어나면 패배가 우선', () => {
    const s = quietRun();
    s.tick = 300 * HZ - 1;
    step(s);
    damageEnemy(s, s.boss!, 1e9);
    wipe(s);
    checkOutcome(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });

  it('제한 시간 마지막 틱에 보스를 격파하면, 시간 제한 없이 탈출을 기다린다', () => {
    const s = quietRun();
    s.tick = 360 * HZ - 1;
    s.time = 360 - 1 / HZ;
    s.bossSpawned = true;
    s.bossDefeated = true; // 이번 틱에 격파된 상황
    step(s);
    expect(s.outcome).toBeNull();
    run(s, 30);
    expect(s.outcome).toBeNull();
    placeSquad(s, s.extraction!.x, s.extraction!.y);
    step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'boss' });
  });

  it('종료 후에는 진행·레벨업이 일어나지 않고 종료 이벤트는 1회', () => {
    const s = quietRun();
    wipe(s);
    step(s);
    s.pendingLevelUps = 2;
    const t = s.tick;
    run(s, 2);
    expect(s.tick).toBe(t);
    expect(s.phase).toBe('ended');
    expect(s.events.filter((e) => e.type === 'runEnded').length).toBe(1);
  });
});

describe('전체 런 통합 (QA-05, QA-08)', () => {
  /** 단순 회피 봇: 가장 가까운 적 반대 방향 + 근처 XP 쪽으로 이동 */
  function bot(s: RunState): void {
    let ax = 0;
    let ay = 0;
    for (const e of s.enemies) {
      const dx = s.player.x - e.x;
      const dy = s.player.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 200 * 200 && d2 > 0) {
        ax += dx / d2;
        ay += dy / d2;
      }
    }
    if (ax === 0 && ay === 0) {
      ax = Math.cos(s.time * 0.3);
      ay = Math.sin(s.time * 0.3);
    }
    setMoveInput(s, ax, ay);
  }

  function fullRun(seed: number): RunState {
    const s = createRunState(seed);
    let guard = 0;
    while (s.phase !== 'ended' && guard++ < 400 * HZ) {
      if (s.phase === 'levelup') {
        chooseUpgrade(s, 0);
        continue;
      }
      bot(s);
      step(s);
      s.events.length = 0;
    }
    return s;
  }

  it('기본 밸런스로 끝까지 진행되고 결론이 난다 (상한·보스 1회 유지)', () => {
    const s = fullRun(12345);
    expect(s.phase).toBe('ended');
    expect(s.outcome).not.toBeNull();
    expect(s.time).toBeLessThanOrEqual(360);
    expect(s.stats.peakEnemies).toBeLessThanOrEqual(BALANCE.spawn.maxActive);
    if (s.time >= 300) expect(s.bossSpawned).toBe(true);
  });

  it('같은 시드는 같은 결과를 낸다', () => {
    const a = fullRun(777);
    const b = fullRun(777);
    expect([a.tick, a.kills, a.level, a.outcome]).toEqual([b.tick, b.kills, b.level, b.outcome]);
  });

  it('재도전(새 런)은 모든 상태가 초기값이다', () => {
    fullRun(1);
    const fresh = createRunState(2);
    expect(fresh.tick).toBe(0);
    expect(fresh.level).toBe(1);
    expect(fresh.xp).toBe(0);
    expect(fresh.kills).toBe(0);
    expect(fresh.enemies.length).toBe(0);
    expect(fresh.gems.length).toBe(0);
    expect(fresh.player.hp).toBe(4 * BALANCE.squad.defaultHp);
    expect(fresh.squad.every((m) => m.state === 'active' && m.hp === m.maxHp && m.kills === 0)).toBe(true);
    expect(fresh.weaponLevels).toEqual({ projectile: 1, orbit: 0, pulse: 0 });
    expect(fresh.passiveLevels).toEqual({ speed: 0, maxHp: 0, might: 0 });
    expect(fresh.bossSpawned).toBe(false);
    expect(fresh.outcome).toBeNull();
  });
});
