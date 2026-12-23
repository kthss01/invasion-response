// 지휘실 첫 화면 요약 (결정 52): 할 일 순서·진행 중·위기·보일 층 수
import { describe, expect, it } from 'vitest';
import { hubAlerts, hubProgress, hubTodos, hubVisibleFloors } from '../src/presentation/base/hubSummary';
import { createMockBase } from '../src/presentation/base/mock';
import { campaignToBaseVm, strategyAlerts } from '../src/presentation/base/campaignAdapter';
import { newCampaign } from '../src/meta';

describe('지휘실 요약', () => {
  it('할 일: 작전을 고르면 출격 준비가 맨 앞, 병과·능력 대기가 그다음', () => {
    const vm = createMockBase();
    const todos = hubTodos(vm, { missionId: vm.missions[0].id }, true);
    expect(todos[0].id).toBe('launch');
    expect(todos.map((t) => t.id)).toContain('class');
    expect(todos.at(-1)?.id).toBe('command');
    // 작전을 고르지 않았으면 작전실로 가라고 한다, 지구 상황판이 없으면 그 줄은 없다
    const idle = hubTodos(vm, { missionId: null }, false);
    expect(idle.map((t) => t.id)).toContain('ops');
    expect(idle.map((t) => t.id)).not.toContain('command');
  });

  it('진행 중: 연구·위성 주문을 진행률과 남은 일수로', () => {
    const vm = createMockBase();
    const p = hubProgress(vm);
    expect(p.find((x) => x.kind === 'research')?.frac).toBeCloseTo(0.4);
    const sat = p.find((x) => x.kind === 'satellite')!;
    expect(sat.note).toBe('남은 7일');
    expect(sat.frac).toBeCloseTo(5 / 12);
  });

  it('위기: 위기(빨강)가 주의(노랑)보다 먼저, 위협도 70% 이상이면 위기', () => {
    const vm = createMockBase();
    vm.threat = vm.threatMax;
    const a = hubAlerts(vm);
    expect(a[0].tone).toBe('risk');
    expect(a.map((x) => x.id)).toContain('threat');
    const tones = a.map((x) => x.tone);
    expect(tones.indexOf('caution')).toBeGreaterThan(tones.lastIndexOf('risk'));
  });

  it('새 캠페인: 위기 없음, 지하는 B1 + 한 층만 보인다', () => {
    const c = newCampaign(7);
    expect(strategyAlerts(c)).toEqual([]);
    const vm = campaignToBaseVm(c);
    expect(hubVisibleFloors(vm, 4)).toBe(2);
    c.strategy.regions[0].panic = 5;
    expect(strategyAlerts(c)[0]).toMatchObject({ tone: 'risk', go: 'command' });
  });
});
