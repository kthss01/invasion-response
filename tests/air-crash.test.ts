// 모선 격추 뒤 (결정 48): 마지막 일격의 무기로 추락과 공중 폭파가 갈린다. 두 연출의 진행, 통제 잃은 작은 비행체, 건너뛰기, 보고 1회, 미사일 보류
import { describe, expect, it } from 'vitest';
import { airStateHash, bossBreakupView, bossCrashView, createAirRun, fireMissile, skipAirCrash, stepAir, toggleMissileHold, type AirState } from '../src/air/air';
import { damageBoss } from '../src/air/combat';
import { BREAKUP, CRASH } from '../src/air/crash';
import { createEscort } from '../src/air/escorts';
import { AIR_MISSILES, AIR_WEAPONS, makeInterceptor } from '../src/content/aircraft';
import { AIR_RUN } from '../src/content/airWaves';
import type { AirEvent } from '../src/air/state';

/** weapon: 마지막 일격. 추락 연출은 포로 끝낸 격추에서만 나온다 (미사일로 끝내면 공중 폭파) */
function shotDown(o: { seed?: number; weapon?: string; firstKill?: true } = {}): { s: AirState; events: AirEvent[] } {
  const s = createAirRun({
    contact: { id: 'c1', ufoClass: 'scoutSmall', bossHpFrac: 1 },
    interceptor: makeInterceptor('i1', '까마귀 1'),
    alienStage: 0,
    seed: o.seed ?? 3,
    ...(o.firstKill ? { firstKill: o.firstKill } : {}),
  });
  const c = s.craft[0];
  c.hull = c.hullMax = 1e9;
  for (let i = 0; i < 12; i++) createEscort(s, 'rusher', c.x + 300 + i * 10, c.y - 200);
  s.enemyShots.push({ x: c.x + 50, y: c.y, vx: 0, vy: 0, radius: 6, damage: 5, travelLeft: 1e9, alive: true, boss: true });
  const kills = s.stats.escortKills;
  damageBoss(s, 1e9, o.weapon ?? 'air-cannon');
  expect(s.outcome).toBe('shotDown');
  expect(s.stats.escortKills).toBe(kills);
  const events: AirEvent[] = [];
  return { s, events };
}

function run(s: AirState, events: AirEvent[], seconds: number, each?: () => void): void {
  const n = Math.round(seconds / AIR_RUN.fixedDt);
  for (let i = 0; i < n && s.phase !== 'ended'; i++) {
    each?.();
    stepAir(s);
    events.push(...s.events);
    s.events.length = 0;
  }
}

const count = (events: AirEvent[], type: AirEvent['type']): number => events.filter((e) => e.type === type).length;

describe('떨어지는 방식', () => {
  const fallOf = (o: Parameters<typeof shotDown>[0]) => {
    const { s } = shotDown(o);
    const ev = s.events.find((e) => e.type === 'bossDestroyed');
    expect(ev).toMatchObject({ fall: s.boss!.fall });
    return s.boss!.fall;
  };

  it('미사일로 끝내면 공중 폭파, 포로 끝내면 추락', () => {
    for (const weapon of Object.keys(AIR_MISSILES)) expect(fallOf({ weapon }), weapon).toBe('breakup');
    for (const weapon of Object.keys(AIR_WEAPONS)) expect(fallOf({ weapon }), weapon).toBe('crash');
  });

  it('캠페인의 첫 격추는 미사일로 끝내도 추락한다 (챕터 2의 현장)', () => {
    expect(fallOf({ weapon: 'air-missile', firstKill: true })).toBe('crash');
  });

  it('보고: 공중 폭파면 잔해 회수 72시간·부품 0, 추락이면 추락지 48시간. 교란포는 추락이고 부품을 모두 지킨다', () => {
    const report = (o: Parameters<typeof shotDown>[0]) => {
      const { s, events } = shotDown(o);
      run(s, events, 10);
      return s.report!;
    };
    const debris = report({ weapon: 'air-missile' });
    expect(debris.crashSite).toEqual({ ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 72, salvageFrac: 0, breakup: true });
    expect(debris.disruptorKill).toBe(false);
    const crash = { ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 48 };
    expect(report({ weapon: 'air-laser' }).crashSite).toEqual({ ...crash, salvageFrac: 0.5 });
    expect(report({ weapon: 'air-missile', firstKill: true }).crashSite).toEqual({ ...crash, salvageFrac: 0.5 });
    const kept = report({ weapon: 'air-disruptor' });
    expect(kept.crashSite).toEqual({ ...crash, salvageFrac: 1 });
    expect(kept.disruptorKill).toBe(true);
  });
});

describe('추락 연출', () => {
  it('격추 순간 적 탄이 사라지고, 기울며 작아지다가 충돌 이벤트 한 번, 추락 시간이 끝나면 보고', () => {
    const { s, events } = shotDown();
    expect(s.enemyShots.every((x) => !x.alive)).toBe(true);
    const b = s.boss!;
    const v0 = bossCrashView(b)!;
    expect(v0).toMatchObject({ t: 0, tilt: 0, scale: 1, altitude: 1, impacted: false });
    expect(bossBreakupView(b)).toBeNull();
    run(s, events, AIR_RUN.bossDeathTime * 0.5);
    const mid = bossCrashView(b)!;
    expect(mid.tilt).toBeGreaterThan(0);
    expect(mid.scale).toBeLessThan(1);
    expect(mid.altitude).toBeLessThan(1);
    expect(s.phase).toBe('playing');
    run(s, events, AIR_RUN.bossDeathTime);
    expect(s.phase).toBe('ended');
    // 끝난 뒤에도 땅에 닿은 채다: 결과 화면 뒤에 멀쩡한 선체를 다시 그리지 않는다
    expect(bossCrashView(b)).toMatchObject({ t: 1, impacted: true });
    expect(count(events, 'bossCrashed')).toBe(1);
    expect(count(events, 'bossBrokeUp')).toBe(0);
    expect(s.report!.outcome).toBe('shotDown');
    expect(s.report!.crashSite).not.toBeNull();
    expect(s.time).toBeGreaterThanOrEqual(AIR_RUN.bossDeathTime - 0.05);
  });

  it('통제를 잃은 작은 비행체는 충돌 전에 모두 떨어지고, 처치 수(파일럿 전공)에 들어가지 않는다', () => {
    const { s, events } = shotDown();
    const kills = s.stats.escortKills;
    expect(s.escorts.some((e) => e.alive)).toBe(true);
    run(s, events, AIR_RUN.bossDeathTime * CRASH.escortsGoneAt + 0.05);
    expect(s.escorts.filter((e) => e.alive)).toHaveLength(0);
    expect(events.some((e) => e.type === 'escortKilled')).toBe(true);
    expect(s.stats.escortKills).toBe(kills);
  });

  it('건너뛰기: 바로 충돌로 넘어가 짧게 끝나고, 결과는 같다. 두 번째·추락 중이 아닐 때는 false', () => {
    const { s, events } = shotDown();
    const full = shotDown();
    run(full.s, full.events, 10);
    run(s, events, 0.3);
    expect(skipAirCrash(s)).toBe(true);
    expect(skipAirCrash(s)).toBe(false);
    expect(s.escorts.filter((e) => e.alive)).toHaveLength(0);
    const t0 = s.time;
    run(s, events, 5);
    expect(s.phase).toBe('ended');
    expect(s.time - t0).toBeLessThan(AIR_RUN.bossDeathTime * (1 - CRASH.impactAt) + 0.1);
    expect(count(events, 'bossCrashed')).toBe(1);
    expect(events.some((e) => e.type === 'crashSkipped')).toBe(true);
    // 걸린 시간만 다르고 결과는 같다
    expect({ ...s.report!, timeSec: 0 }).toEqual({ ...full.s.report!, timeSec: 0 });
    // 추락 중이 아니면 건너뛸 것이 없다
    const fresh = createAirRun({ contact: { id: 'c2', ufoClass: 'scoutSmall', bossHpFrac: 1 }, interceptor: makeInterceptor('i1', '까마귀 1'), alienStage: 0, seed: 1 });
    expect(skipAirCrash(fresh)).toBe(false);
  });

  it('추락이 시작되면 조준 고정이 풀리고 미사일을 더 쏘지 않는다', () => {
    const { s, events } = shotDown();
    const c = s.craft[0];
    c.missileCooldown = 0;
    c.seek = { targets: [{ escort: null, boss: true, part: -1 }], left: 0.1, total: 0.6 };
    c.lock = { x: s.boss!.x, y: s.boss!.y, boss: true, age: 0 };
    run(s, events, 1);
    expect(c.seek).toBeNull();
    expect(c.lock).toBeNull();
    expect(events.some((e) => e.type === 'missileFired' || e.type === 'missileLocked')).toBe(false);
  });

  it('결정적: 같은 시드·같은 입력이면 추락 중 상태가 같다', () => {
    for (const weapon of ['air-cannon', 'air-missile']) {
      const a = shotDown({ seed: 9, weapon });
      const b = shotDown({ seed: 9, weapon });
      run(a.s, a.events, 2);
      run(b.s, b.events, 2);
      expect(airStateHash(a.s), weapon).toBe(airStateHash(b.s));
      expect(a.events, weapon).toEqual(b.events);
    }
  });
});

describe('공중 폭파 연출', () => {
  const breakup = () => shotDown({ weapon: 'air-missile' });

  it('잠시 유폭하다 한 번 부서지고, 지면 충돌은 없다. 걸리는 시간은 추락과 같다', () => {
    const { s, events } = breakup();
    const full = shotDown();
    run(full.s, full.events, 10);
    const b = s.boss!;
    expect(bossCrashView(b)).toBeNull();
    expect(bossBreakupView(b)).toEqual({ t: 0, burst: false, spread: 0, fade: 1 });
    run(s, events, AIR_RUN.bossDeathTime * BREAKUP.burstAt - 0.05);
    expect(bossBreakupView(b)).toMatchObject({ burst: false, spread: 0, fade: 1 });
    expect(count(events, 'bossBrokeUp')).toBe(0);
    run(s, events, 0.1);
    expect(bossBreakupView(b)!.burst).toBe(true);
    expect(count(events, 'bossBrokeUp')).toBe(1);
    expect(events.some((e) => e.type === 'explosion' && e.source === 'boss')).toBe(true);
    run(s, events, 1);
    const mid = bossBreakupView(b)!;
    expect(mid.spread).toBeGreaterThan(0);
    expect(mid.fade).toBeLessThan(1);
    run(s, events, 10);
    expect(s.phase).toBe('ended');
    expect(bossBreakupView(b)).toMatchObject({ t: 1, spread: 1, fade: 0 });
    expect(count(events, 'bossBrokeUp')).toBe(1);
    expect(count(events, 'bossCrashed')).toBe(0);
    expect(s.time).toBeCloseTo(full.s.time, 5);
  });

  it('통제를 잃은 작은 비행체는 추락과 같은 때에 떨어진다', () => {
    const left = (weapon: string, sec: number) => {
      const { s, events } = shotDown({ weapon });
      run(s, events, sec);
      return s.escorts.filter((e) => e.alive).length;
    };
    for (const sec of [0.5, 1.5, AIR_RUN.bossDeathTime * CRASH.escortsGoneAt + 0.05]) expect(left('air-missile', sec), `${sec}초`).toBe(left('air-cannon', sec));
  });

  it('건너뛰기: 부서지기 전이든 뒤든 부서지는 이벤트는 꼭 한 번이고, 결과는 같다', () => {
    const full = breakup();
    run(full.s, full.events, 10);
    for (const at of [0.1, 0.3, 2]) {
      const { s, events } = breakup();
      run(s, events, at);
      expect(skipAirCrash(s), `${at}초`).toBe(true);
      expect(skipAirCrash(s)).toBe(false);
      const t0 = s.time;
      run(s, events, 5);
      expect(s.phase).toBe('ended');
      expect(s.time - t0).toBeLessThan(AIR_RUN.bossDeathTime * (1 - CRASH.impactAt) + 0.1);
      expect(count(events, 'bossBrokeUp'), `${at}초`).toBe(1);
      expect(count(events, 'bossCrashed')).toBe(0);
      expect({ ...s.report!, timeSec: 0 }).toEqual({ ...full.s.report!, timeSec: 0 });
    }
  });
});

describe('미사일 보류', () => {
  /** 모선 둘레에 멈춰 있는 편대. 모선은 쏘지도 내보내지도 않는다 */
  function wing(missile: string, hullType = 'interceptor'): AirState {
    const craft = (id: string) => makeInterceptor(id, id, hullType, 'air-cannon', [], missile);
    const s = createAirRun({
      contact: { id: 'c1', ufoClass: 'scoutSmall', bossHpFrac: 1 },
      interceptor: craft('i1'),
      wing: [{ interceptor: craft('i2') }],
      alienStage: 0,
      seed: 5,
    });
    const u = structuredClone(s.ufo);
    u.launch.interval = 1e9;
    u.turrets = { ...u.turrets, count: 0 };
    s.ufo = u;
    s.boss!.launchTimer = s.boss!.missileTimer = s.boss!.gap = 1e9;
    s.pendingSwarms = [];
    s.pendingFormations = [];
    s.pendingMines = [];
    for (const c of s.craft) c.hull = c.hullMax = 1e9;
    return s;
  }
  const fired = (events: AirEvent[], byWing: boolean) => events.filter((e) => e.type === 'missileFired' && (e.wing === true) === byWing).length;

  it('기본은 꺼져 있다. 켜고 끌 때마다 이벤트가 나오고, 결과가 정해지면 바뀌지 않는다', () => {
    const s = wing('air-missile');
    expect(s.missileHold).toBe(false);
    expect(toggleMissileHold(s)).toBe(true);
    expect(s.missileHold).toBe(true);
    expect(toggleMissileHold(s)).toBe(true);
    expect(s.missileHold).toBe(false);
    expect(s.events.filter((e) => e.type === 'missileHold')).toEqual([{ type: 'missileHold', on: true }, { type: 'missileHold', on: false }]);
    s.outcome = 'aborted';
    expect(toggleMissileHold(s)).toBe(false);
    expect(s.missileHold).toBe(false);
  });

  it('보류 중에는 편대의 자동 미사일이 고정도 발사도 하지 않고, 풀면 다시 쏜다', () => {
    const s = wing('air-missile');
    s.boss!.hp = s.boss!.maxHp = 1e9;
    const events: AirEvent[] = [];
    run(s, events, 0.7);
    expect(s.craft.some((c) => c.seek)).toBe(true);
    toggleMissileHold(s);
    run(s, events, 8);
    expect(s.craft.every((c) => c.seek === null)).toBe(true);
    expect(fired(events, false) + fired(events, true)).toBe(0);
    toggleMissileHold(s);
    run(s, events, 3);
    expect(fired(events, false)).toBeGreaterThan(0);
    expect(fired(events, true)).toBeGreaterThan(0);
  });

  it('편대장이 직접 쏘는 대형은 보류 중에도 쏠 수 있다. 동료의 대형은 보류된다', () => {
    const s = wing('air-missile-heavy');
    s.boss!.hp = s.boss!.maxHp = 1e9;
    toggleMissileHold(s);
    const events: AirEvent[] = [];
    run(s, events, 3);
    expect(fireMissile(s)).toBe(true);
    run(s, events, 6);
    expect(fired(events, false)).toBe(1);
    expect(fired(events, true)).toBe(0);
  });

  it('보류한 채 포로 끝내면 추락한다', () => {
    const s = wing('air-missile');
    toggleMissileHold(s);
    s.boss!.hp = 30;
    run(s, [], 20);
    expect(s.outcome).toBe('shotDown');
    expect(s.boss!.fall).toBe('crash');
    expect(s.report!.crashSite!.breakup).toBeUndefined();
  });
});
