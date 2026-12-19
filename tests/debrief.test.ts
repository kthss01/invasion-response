import { describe, expect, it } from 'vitest';
import { itemName } from '../src/content/content';
import { buildDebrief, formatAccuracy } from '../src/presentation/base/debrief';
import { createMockBase, createMockDebrief } from '../src/presentation/base/mock';

describe('디브리핑 보기 (작전 보고 + 명단 → 대원별 기록)', () => {
  const vm = createMockBase();
  const d = createMockDebrief(vm);
  const view = buildDebrief(d.report, d.mission, d.before, d.after, d.loot);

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
    expect(view.totals.promoted).toBe(1); // 신병은 진급하지 않고 병과 선택 대기 (결정 37)
  });

  it('진급·병과 선택 대기·경험치는 작전 전후 명단 비교로 구한다', () => {
    const heavy = view.soldiers[2];
    expect(heavy.promotedTo).toBe(d.before[2].rank + 1);
    expect(heavy.newClass).toBeNull();
    expect(heavy.classChoiceReady).toBe(false);
    // 결정 37: 신병은 일병 경험치를 채워도 진급하지 않고 병영에서 병과를 고른다
    const rookie = view.soldiers[4];
    expect(rookie.promotedTo).toBeNull();
    expect(rookie.classId).toBe('rookie');
    expect(rookie.newClass).toBeNull();
    expect(rookie.classChoiceReady).toBe(true);
    expect(view.soldiers[0].xpGained).toBe(140);
    expect(view.soldiers[1].woundMissions).toBe(2);
  });

  it('진급으로 자동 얻은 고정 능력은 여러 개라도 모두 이름으로 보인다 (결정 45)', () => {
    const after = d.after.map((s, i) => (i === 2 ? { ...s, abilities: [...s.abilities, 'support_medic_kit', 'support_field_command'] } : s));
    const v = buildDebrief(d.report, d.mission, d.before, after, d.loot);
    expect(v.soldiers[2].grantedAbilities).toEqual(['의무 장비', '야전 지휘']);
    expect(v.soldiers[0].grantedAbilities).toEqual([]);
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

  it('전리품 나눔이 없으면 보고서 재료(0보다 큰 것)를 모두 확보분으로 본다', () => {
    const v = buildDebrief(d.report, d.mission, d.before);
    expect(v.loot.secured).toEqual([
      ['sample', 84],
      ['alloy', 12],
    ]);
    expect(v.loot.recovered).toEqual([]);
  });

  it('결정 27 회수 규칙: 성공 = 확보 + 회수반, 철수 = 확보만, 전멸 = 없음', () => {
    expect(view.loot.secured).toContainEqual(['specimen:chaser', 1]);
    expect(view.loot.recovered).toContainEqual(['rare', 1]);
    const aborted = buildDebrief({ ...d.report, outcome: 'aborted' }, d.mission, d.before, d.after, d.loot);
    expect(aborted.loot.secured.length).toBeGreaterThan(0);
    expect(aborted.loot.recovered).toEqual([]);
    const failed = buildDebrief({ ...d.report, outcome: 'failed' }, d.mission, d.before, d.after, d.loot);
    expect(failed.loot.secured).toEqual([]);
    expect(failed.loot.recovered).toEqual([]);
  });

  it('재료 키 표시명', () => {
    expect(itemName('fragment')).toBe('무기 파편');
    expect(itemName('specimen:chaser')).toBe('잿빛 척후체 유해');
    expect(itemName('craft:ufo-power')).toBe('비행체 동력 장치');
    expect(itemName('unknown-key')).toBe('unknown-key');
  });
});
