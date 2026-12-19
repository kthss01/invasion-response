// 분대 사격 연출 (결정 44, 12.8·12.9): 예광탄 탄 연결, "치명!" 애니메이션 곡선, 예열 눈금 색 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { CRIT_LIFE, critPop, linkTracer, noteSquadFireEvents, squadFireFxStats } from '../src/presentation/squadFireFx';
import { spinColor } from '../src/presentation/squadView';
import type { Projectile } from '../src/simulation/state';

function proj(owner: number, o: Partial<Projectile> = {}): Projectile {
  return {
    x: 0,
    y: 0,
    vx: 1,
    vy: 0,
    radius: 3,
    damage: 5,
    travelLeft: 400,
    alive: true,
    kind: 'mg',
    tier: 'conventional',
    owner,
    pierceLeft: 1,
    hitIds: [],
    explode: null,
    eliteMul: 1,
    counted: false,
    ...o,
  };
}

describe('예광탄 탄 연결', () => {
  it('그 대원이 가장 최근에 쏜 살아 있는 총탄', () => {
    const a = proj(0);
    const b = proj(1);
    const c = proj(0);
    expect(linkTracer([a, b, c], 0, () => false)).toBe(c);
    expect(linkTracer([a, b, c], 1, () => false)).toBe(b);
    expect(linkTracer([a, b, c], 2, () => false)).toBeNull();
  });

  it('죽은 탄·로켓·수류탄은 건너뛰고, 이미 잡힌 탄이면 연결하지 않는다', () => {
    const a = proj(0);
    const dead = proj(0, { alive: false });
    const rocket = proj(0, { kind: 'rocket' });
    expect(linkTracer([a, dead, rocket], 0, () => false)).toBe(a);
    expect(linkTracer([a], 0, (p) => p === a)).toBeNull();
  });

  it('이벤트를 받으면 예광탄·치명타를 센다 (tracer 없는 발사는 무시)', () => {
    const before = { ...squadFireFxStats };
    noteSquadFireEvents([
      { type: 'soldierFired', index: 0, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'mg' },
      { type: 'soldierFired', index: 0, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'mg', tracer: true },
      { type: 'critHit', index: 1, x: 5, y: 5, damage: 140 },
    ]);
    expect(squadFireFxStats.tracers - before.tracers).toBe(1);
    expect(squadFireFxStats.crits - before.crits).toBe(1);
  });
});

describe('"치명!" 표시 곡선', () => {
  it('처음에 커지며 튀어 오르고, 끝에서 사라진다', () => {
    expect(critPop(0).scale).toBeLessThan(critPop(0.12).scale);
    expect(critPop(0.12).scale).toBeCloseTo(1.4);
    expect(critPop(0.5).scale).toBeCloseTo(1);
    expect(critPop(0).alpha).toBe(1);
    expect(critPop(CRIT_LIFE).alpha).toBe(0);
    expect(critPop(CRIT_LIFE * 0.5).rise).toBeGreaterThan(critPop(0).rise);
  });
});

describe('기관총 예열 눈금 색', () => {
  it('주황 → 붉은 주황 → 백열', () => {
    expect(spinColor(0.3)).toBe('#ffb547');
    expect(spinColor(0.7)).toBe('#ff6a3a');
    expect(spinColor(1)).toBe('#fff3b0');
  });
});
