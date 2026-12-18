import { describe, expect, it } from 'vitest';
import { buildDebrief, formatAccuracy } from '../src/presentation/base/debrief';
import { createMockBase, createMockDebrief } from '../src/presentation/base/mock';

describe('디브리핑 보기 (작전 보고 + 명단 → 대원별 기록)', () => {
  const vm = createMockBase();
  const d = createMockDebrief(vm);
  const view = buildDebrief(d.report, d.mission, d.before, d.after);

  it('출격 대원마다 처치·명중률·쓰러짐·피해를 담는다', () => {
    expect(view.soldiers).toHaveLength(5);
    const first = view.soldiers[0];
    expect(first.kills).toBe(61);
    expect(first.accuracy).toBeCloseTo(301 / 420);
    expect(formatAccuracy(first.accuracy)).toBe('72%');
    // 사격이 없으면 명중률은 비어 있다 (0% 와 구분)
    const carrier = view.soldiers[4];
    expect(carrier.accuracy).toBeNull();
    expect(formatAccuracy(carrier.accuracy)).toBe('—');
  });

  it('분대 합계: 처치 합, 사격 가중 명중률, 부상·전사·진급 수', () => {
    expect(view.totals.kills).toBe(61 + 34 + 48 + 9 + 0);
    expect(view.totals.accuracy).toBeCloseTo((301 + 97 + 352 + 51) / (420 + 118 + 640 + 96));
    expect(view.totals.kia).toBe(1);
    expect(view.totals.wounded).toBe(1);
    expect(view.totals.promoted).toBe(2);
  });

  it('진급·첫 병과 배정·경험치는 작전 전후 명단 비교로 구한다', () => {
    const heavy = view.soldiers[2];
    expect(heavy.promotedTo).toBe(d.before[2].rank + 1);
    expect(heavy.newClass).toBeNull();
    const rookie = view.soldiers[4];
    expect(rookie.promotedTo).toBe(1);
    expect(rookie.classId).toBe('rookie'); // 표시는 출격 당시 병과
    expect(rookie.newClass).toBe('support');
    expect(view.soldiers[0].xpGained).toBe(140);
    expect(view.soldiers[1].woundMissions).toBe(2);
  });

  it('전사자는 작전 후 명단에 없어도 기록되고, 진급·경험치는 비운다', () => {
    const kia = view.soldiers[3];
    expect(kia.outcome).toBe('kia');
    expect(kia.promotedTo).toBeNull();
    expect(kia.xpGained).toBeNull();
  });

  it('작전 후 명단 없이도 만들 수 있다 (진급 정보만 빠짐)', () => {
    const v = buildDebrief(d.report, d.mission, d.before);
    expect(v.soldiers.every((s) => s.promotedTo === null && s.xpGained === null)).toBe(true);
    expect(v.totals.kills).toBe(view.totals.kills);
  });

  it('회수 자원은 0보다 큰 것만', () => {
    expect(view.materials).toEqual([
      ['sample', 84],
      ['alloy', 12],
    ]);
  });
});
