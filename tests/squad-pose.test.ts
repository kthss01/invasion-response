// 사주경계 애니메이션(squadPose.ts) 단위 테스트: 구역 배정, 훑기 각도, 자세 전이, 접촉·수신호.
import { describe, expect, it } from 'vitest';
import {
  POSE,
  SquadPoseTracker,
  ZONE_CENTER,
  angleDiff,
  approachAngle,
  assignGuardZones,
  initialSquadMemory,
  isLookingBack,
  scanOffset,
  stepSoldier,
  stepSquad,
  wrapAngle,
  type PoseInput,
} from '../src/presentation/squadPose';

const UP = -Math.PI / 2;
const RIGHT = 0;
const DEG = Math.PI / 180;

function input(id: string, slot: number, slotCount: number, over: Partial<PoseInput> = {}): PoseInput {
  return { id, slot, slotCount, carrying: false, leader: false, aimAngle: null, threatAngle: null, threatDist: Infinity, ...over };
}

describe('각도 도우미', () => {
  it('wrapAngle 은 (-π, π] 로 접는다', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(0.5 + Math.PI * 4)).toBeCloseTo(0.5);
  });
  it('approachAngle 은 최단 방향으로 최대 각만큼 돈다', () => {
    expect(approachAngle(170 * DEG, -170 * DEG, 5 * DEG)).toBeCloseTo(175 * DEG);
    expect(approachAngle(0, 0.05, 1)).toBeCloseTo(0.05);
  });
});

describe('경계 구역 배정', () => {
  it('6명 육각, 위로 진행: 전방·전방 우·우·후미·좌·전방 좌', () => {
    expect(assignGuardZones(6, UP)).toEqual(['front', 'frontRight', 'right', 'rear', 'left', 'frontLeft']);
  });
  it('4명 마름모, 위로 진행: 전방·우·후미·좌', () => {
    expect(assignGuardZones(4, UP)).toEqual(['front', 'right', 'rear', 'left']);
  });
  it('4명, 오른쪽으로 진행하면 구역이 진행 방향을 따라 돈다', () => {
    // 칸 순서: 위(0), 오른쪽(1), 아래(2), 왼쪽(3)
    expect(assignGuardZones(4, RIGHT)).toEqual(['left', 'front', 'right', 'rear']);
  });
  it('3명 이상이면 후미가 반드시 하나 있고, 모든 구역이 서로 다른 방향을 덮는다', () => {
    for (const n of [3, 4, 5, 6]) {
      for (let h = -180; h < 180; h += 15) {
        const zones = assignGuardZones(n, h * DEG);
        expect(zones).toHaveLength(n);
        expect(zones.filter((z) => z === 'rear').length).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it('1명은 전방', () => {
    expect(assignGuardZones(1, UP)).toEqual(['front']);
  });
});

describe('훑기', () => {
  it('훑기는 ±25° 안이고 대원마다 위상이 다르다', () => {
    let min = Infinity;
    let max = -Infinity;
    for (let t = 0; t < POSE.scanPeriod; t += 0.01) {
      const v = scanOffset(t, 0);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(max).toBeCloseTo(25 * DEG, 2);
    expect(min).toBeCloseTo(-25 * DEG, 2);
    expect(scanOffset(1, 0)).not.toBeCloseTo(scanOffset(1, 1.3));
  });
  it('후미 뒤돌아보기는 주기마다 정해진 시간만큼', () => {
    let on = 0;
    const dt = 0.01;
    for (let t = 0; t < POSE.lookBackPeriod * 10; t += dt) if (isLookingBack(t, 0.7)) on += dt;
    expect(on).toBeCloseTo(POSE.lookBackDuration * 10, 0);
  });
});

describe('자세 전이', () => {
  const sq = initialSquadMemory();

  it('이동 중: 경계 걸음 + 총 낮춤, 시선은 진행 방향이 아니라 자기 구역(게걸음)', () => {
    const squad = { ...sq, heading: UP, moving: true };
    // 오른쪽 칸(1/4) 대원: 구역 = 우측
    let mem;
    let pose;
    for (let i = 0; i < 60; i++) {
      const r = stepSoldier(mem, input('a', 1, 4), { time: i / 60, dt: 1 / 60, moveAngle: UP }, squad, false);
      mem = r.mem;
      pose = r.pose;
    }
    expect(pose!.stance).toBe('walk');
    expect(pose!.hold).toBe('low');
    expect(pose!.zone).toBe('right');
    expect(pose!.walkRate).toBeGreaterThan(0);
    // 구역 중심(진행 방향 +90°) ± 훑기 폭 안
    expect(Math.abs(angleDiff(UP + ZONE_CENTER.right, pose!.lookAngle))).toBeLessThanOrEqual(POSE.scanAmplitude + 0.01);
    expect(Math.abs(angleDiff(UP, pose!.lookAngle))).toBeGreaterThan(45 * DEG);
  });

  it('정지 0.4초 뒤 무릎 쏴, 그 전에는 서 있음', () => {
    const squad = { ...sq, moving: false };
    let mem = stepSoldier(undefined, input('a', 0, 4), { time: 0, dt: 0, moveAngle: UP }, squad, false).mem;
    expect(mem.stillTime).toBe(0);
    let t = 0;
    let pose;
    for (let i = 0; i < 20; i++) {
      t += 0.01;
      const r = stepSoldier(mem, input('a', 0, 4), { time: t, dt: 0.01, moveAngle: null }, squad, false);
      mem = r.mem;
      pose = r.pose;
    }
    expect(pose!.stance).toBe('stand');
    expect(pose!.hold).toBe('ready');
    for (let i = 0; i < 25; i++) {
      t += 0.01;
      const r = stepSoldier(mem, input('a', 0, 4), { time: t, dt: 0.01, moveAngle: null }, squad, false);
      mem = r.mem;
      pose = r.pose;
    }
    expect(pose!.stance).toBe('kneel');
  });

  it('시뮬레이션 조준 방향이 있으면 견착하고 그 방향으로 스냅', () => {
    const r = stepSoldier({ lookAngle: 0, stillTime: 0, contactLeft: 0 }, input('a', 0, 4, { aimAngle: 2.5 }), { time: 1, dt: 0.016, moveAngle: UP }, sq, false);
    expect(r.pose.hold).toBe('aim');
    expect(r.pose.lookAngle).toBeCloseTo(2.5);
  });

  it('사거리 안 적이 있으면 즉시 견착 (스냅)', () => {
    const r = stepSoldier({ lookAngle: 0, stillTime: 0, contactLeft: 0 }, input('a', 0, 4, { threatAngle: -2, threatDist: 100 }), { time: 1, dt: 0.016, moveAngle: null }, sq, false);
    expect(r.pose.hold).toBe('aim');
    expect(r.pose.lookAngle).toBeCloseTo(-2);
  });

  it('경계 시선은 한 프레임에 turnRate·dt 이상 돌지 않는다', () => {
    const squad = { ...sq, heading: UP, moving: true };
    const r = stepSoldier({ lookAngle: UP, stillTime: 0, contactLeft: 0 }, input('a', 2, 4), { time: 0, dt: 0.016, moveAngle: UP }, squad, false);
    expect(Math.abs(angleDiff(UP, r.pose.lookAngle))).toBeLessThanOrEqual(POSE.turnRate * 0.016 + 1e-9);
  });

  it('업은 대원은 총을 들지 않고 무릎 꿇지 않는다', () => {
    const r = stepSoldier({ lookAngle: 0, stillTime: 5, contactLeft: 0 }, input('a', 0, 4, { carrying: true, aimAngle: 1 }), { time: 1, dt: 0.016, moveAngle: null }, sq, false);
    expect(r.pose.hold).not.toBe('aim');
    expect(r.pose.stance).toBe('stand');
  });
});

describe('접촉·수신호', () => {
  it('조용하던 분대에 적이 들어오면 가장 가까운 대원 1명이 "접촉!"', () => {
    const inputs = [input('a', 0, 3, { threatAngle: 0, threatDist: 300 }), input('b', 1, 3, { threatAngle: 0, threatDist: 120 }), input('c', 2, 3)];
    const r = stepSquad(initialSquadMemory(), { time: 0, dt: 0.016, moveAngle: UP }, inputs);
    expect(r.contactBy).toBe('b');
    // 교전이 이어지는 동안은 다시 외치지 않는다
    const r2 = stepSquad(r.mem, { time: 0.1, dt: 0.016, moveAngle: UP }, inputs);
    expect(r2.contactBy).toBeNull();
  });
  it('조용한 시간이 contactRearm 을 넘으면 다시 접촉을 외친다', () => {
    let mem = stepSquad(initialSquadMemory(), { time: 0, dt: 0.1, moveAngle: UP }, [input('a', 0, 1, { threatAngle: 0, threatDist: 10 })]).mem;
    for (let i = 0; i < 31; i++) mem = stepSquad(mem, { time: i * 0.1, dt: 0.1, moveAngle: UP }, [input('a', 0, 1)]).mem;
    expect(stepSquad(mem, { time: 4, dt: 0.1, moveAngle: UP }, [input('a', 0, 1, { threatAngle: 0, threatDist: 10 })]).contactBy).toBe('a');
  });
  it('분대가 멈추거나 크게 방향을 바꾸면 분대장이 수신호', () => {
    const moving = { ...initialSquadMemory(), moving: true, heading: UP };
    expect(stepSquad(moving, { time: 0, dt: 0.016, moveAngle: null }, []).mem.signalLeft).toBeGreaterThan(0);
    expect(stepSquad(moving, { time: 0, dt: 0.016, moveAngle: RIGHT }, []).mem.signalLeft).toBeGreaterThan(0);
    expect(stepSquad(moving, { time: 0, dt: 0.016, moveAngle: UP + 45 * DEG }, []).mem.signalLeft).toBe(0);
  });
  it('추적기: 분대장만 수신호, 새 런(시간 되감김)이면 기억을 지운다', () => {
    const tr = new SquadPoseTracker();
    const ins = [input('lead', 0, 2, { leader: true }), input('b', 1, 2)];
    tr.update(ins, 0, UP);
    tr.update(ins, 0.016, null);
    expect(tr.get('lead')!.handSignal).toBe(true);
    expect(tr.get('b')!.handSignal).toBe(false);
    tr.update(ins, 0, UP);
    expect(tr.get('lead')!.handSignal).toBe(false);
  });
});
