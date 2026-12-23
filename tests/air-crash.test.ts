// 모선 격추 → 추락 연출 (결정 48): 기울어짐·고도 하강·지면 충돌, 통제 잃은 작은 비행체, 건너뛰기, 보고 1회
import { describe, expect, it } from 'vitest';
import { airStateHash, bossCrashView, createAirRun, skipAirCrash, stepAir, type AirState } from '../src/air/air';
import { damageBoss } from '../src/air/combat';
import { CRASH } from '../src/air/crash';
import { createEscort } from '../src/air/escorts';
import { makeInterceptor } from '../src/content/aircraft';
import { AIR_RUN } from '../src/content/airWaves';
import type { AirEvent } from '../src/air/state';

function shotDown(seed = 3): { s: AirState; events: AirEvent[] } {
  const s = createAirRun({
    contact: { id: 'c1', ufoClass: 'scoutSmall', bossHpFrac: 1 },
    interceptor: makeInterceptor('i1', '까마귀 1'),
    alienStage: 0,
    seed,
  });
  const c = s.craft[0];
  c.hull = c.hullMax = 1e9;
  for (let i = 0; i < 12; i++) createEscort(s, 'rusher', c.x + 300 + i * 10, c.y - 200);
  s.enemyShots.push({ x: c.x + 50, y: c.y, vx: 0, vy: 0, radius: 6, damage: 5, travelLeft: 1e9, alive: true, boss: true });
  const kills = s.stats.escortKills;
  damageBoss(s, 1e9, 'air-missile');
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

describe('추락 연출', () => {
  it('격추 순간 적 탄이 사라지고, 기울며 작아지다가 충돌 이벤트 한 번, 추락 시간이 끝나면 보고', () => {
    const { s, events } = shotDown();
    expect(s.enemyShots.every((x) => !x.alive)).toBe(true);
    const b = s.boss!;
    const v0 = bossCrashView(b)!;
    expect(v0).toMatchObject({ t: 0, tilt: 0, scale: 1, altitude: 1, impacted: false });
    run(s, events, AIR_RUN.bossDeathTime * 0.5);
    const mid = bossCrashView(b)!;
    expect(mid.tilt).toBeGreaterThan(0);
    expect(mid.scale).toBeLessThan(1);
    expect(mid.altitude).toBeLessThan(1);
    expect(s.phase).toBe('playing');
    run(s, events, AIR_RUN.bossDeathTime);
    expect(s.phase).toBe('ended');
    expect(events.filter((e) => e.type === 'bossCrashed')).toHaveLength(1);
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
    expect(events.filter((e) => e.type === 'bossCrashed')).toHaveLength(1);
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
    const a = shotDown(9);
    const b = shotDown(9);
    run(a.s, a.events, 2);
    run(b.s, b.events, 2);
    expect(airStateHash(a.s)).toBe(airStateHash(b.s));
  });
});
