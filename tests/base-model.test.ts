import { describe, expect, it } from 'vitest';
import { createMockBase } from '../src/presentation/base/mock';
import {
  foundryShortageText,
  researchName,
  BASE_GRID,
  layoutCell,
  buildLaunch,
  canAfford,
  checkLaunch,
  fillSlots,
  gearAvailable,
  initialUiState,
  rankProgress,
  setSlot,
  squadLeaderId,
} from '../src/presentation/base/model';

// 기지 화면 뷰 모델의 순수 규칙 (목업 캠페인 기준). 실제 장착·진급 규칙 판정은 메타 쪽 테스트가 맡는다.
describe('기지 화면 모델', () => {
  it('출격 슬롯은 출격 가능한 대원을 계급 높은 순으로 채우고, 부상자는 제외한다', () => {
    const vm = createMockBase();
    const slots = fillSlots(vm.roster, vm.squadSize);
    expect(slots).toHaveLength(4);
    const ranks = slots.map((id) => vm.roster.find((s) => s.id === id)!.rank);
    expect([...ranks].sort((a, b) => b - a)).toEqual(ranks);
    for (const id of slots) expect(vm.roster.find((s) => s.id === id)!.status).toBe('ready');
  });

  it('이전 선택은 유지하고, 부상자·중복은 빼고 빈 칸을 채운다', () => {
    const vm = createMockBase();
    const wounded = vm.roster.find((s) => s.status === 'wounded')!.id;
    const slots = fillSlots(vm.roster, 4, ['s5', wounded, 's5', null]);
    expect(slots[0]).toBe('s5');
    expect(slots).not.toContain(wounded);
    expect(new Set(slots).size).toBe(4);
  });

  it('같은 대원을 다른 칸에 넣으면 두 칸을 맞바꾼다', () => {
    expect(setSlot(['a', 'b', 'c'], 0, 'c')).toEqual(['c', 'b', 'a']);
    expect(setSlot(['a', 'b', 'c'], 1, null)).toEqual(['a', null, 'c']);
  });

  it('작전을 고르지 않거나 대원이 없으면 출격할 수 없다', () => {
    const vm = createMockBase();
    const ui = initialUiState(vm);
    expect(checkLaunch(vm, ui).ok).toBe(false);
    expect(buildLaunch(vm, ui)).toBeNull();
    expect(checkLaunch(vm, { ...ui, missionId: vm.missions[0].id, slots: [null, null, null, null] }).ok).toBe(false);
  });

  it('출격 입력(RunLaunch)은 슬롯 순서대로 대원을 담고 위협도를 넘긴다', () => {
    const vm = createMockBase();
    const ui = { ...initialUiState(vm), missionId: vm.missions[1].id, slots: ['s4', null, 's2', 's1'] };
    const launch = buildLaunch(vm, ui)!;
    expect(launch.mission.id).toBe(vm.missions[1].id);
    expect(launch.squad.map((s) => s.id)).toEqual(['s4', 's2', 's1']);
    expect(launch.threat).toBe(vm.threat);
    // 저장 기록과 분리된 복사본
    launch.squad[0].loadout.items.push('x');
    expect(vm.roster.find((s) => s.id === 's4')!.loadout.items).not.toContain('x');
  });

  it('해금되지 않은 무기 단계를 든 대원은 출격 확인에 걸린다', () => {
    const vm = createMockBase();
    vm.roster[0].loadout.weaponTier = 'pulse';
    const ui = { ...initialUiState(vm), missionId: vm.missions[0].id, slots: [vm.roster[0].id, null, null, null] };
    expect(checkLaunch(vm, ui).problems.join()).toContain('해금되지 않은 무기 단계');
  });

  it('분대장은 출격 슬롯에서 계급이 가장 높은 장교이고, 장교가 없으면 없다', () => {
    const vm = createMockBase();
    expect(squadLeaderId(vm.roster, ['s2', 's1', 's3'])).toBe('s1'); // s1 = 소위
    expect(squadLeaderId(vm.roster, ['s2', 's3'])).toBeNull();
  });

  it('장비 여유 수량은 보유 수에서 다른 대원 장착분을 뺀다', () => {
    const vm = createMockBase();
    // 구급 키트 2개 중 s1 이 하나 장착
    expect(gearAvailable(vm, 'medkit', null)).toBe(1);
    expect(gearAvailable(vm, 'medkit', 's1')).toBe(2);
    expect(gearAvailable(vm, 'armor_basic', null)).toBe(Infinity);
  });

  it('경험치 막대 비율과 비용 판정', () => {
    const vm = createMockBase();
    const s = vm.roster.find((x) => x.id === 's5')!; // 이등병, xp 20 / 90
    expect(rankProgress(vm, s).ratio).toBeCloseTo(20 / 90);
    expect(canAfford({ sample: 10, alloy: 0, core: 0 }, { sample: 10 })).toBe(true);
    expect(canAfford({ sample: 9, alloy: 0, core: 0 }, { sample: 10 })).toBe(false);
  });

  it('기지 단면도 격자: 없는 칸은 암반, 배치가 없어도 1층 승강 통로는 있다', () => {
    expect(layoutCell(undefined, 1, BASE_GRID.shaftCol)).toMatchObject({ state: 'built', name: '승강 통로' });
    expect(layoutCell(undefined, 2, BASE_GRID.shaftCol).state).toBe('rock');
    expect(layoutCell(undefined, 1, 0).state).toBe('rock');
    const vm = createMockBase();
    expect(layoutCell(vm.layout, 1, 4)).toMatchObject({ name: '장교 훈련 시설', tab: 'training' });
    expect(layoutCell(vm.layout, 2, 1)).toMatchObject({ state: 'rock', steam: true });
  });
});


describe('개량 공방 표시', () => {
  it('막힌 사유 문구', () => {
    const name = (k: string) => (k === 'fragment' ? '무기 파편' : k);
    expect(foundryShortageText({ kind: 'engineers', need: 15, have: 13 }, name)).toBe('기술자 15명 필요 (보유 13)');
    expect(foundryShortageText({ kind: 'material', key: 'fragment', need: 6, have: 2 }, name)).toBe('무기 파편 6 필요 (보유 2)');
    expect(foundryShortageText({ kind: 'funds', need: 90, have: 10 }, name)).toBe('에너지 시료 90 필요 (보유 10)');
    expect(foundryShortageText({ kind: 'facility' }, name)).toContain('개량 공방');
    expect(foundryShortageText({ kind: 'research', unlock: 'foundry:x', prereq: 'autopsy:chaser' }, name)).toBe(
      `연구 필요: ${researchName('autopsy:chaser')}`,
    );
  });

  it('연구 표시명 (모르는 ID 는 그대로)', () => {
    expect(researchName('autopsy:chaser')).toContain('잿빛 척후체');
    expect(researchName('없는-연구')).toBe('없는-연구');
  });

  it('목업 16과제, 상태 고루', () => {
    const vm = createMockBase();
    expect(vm.foundry).toHaveLength(16);
    const count = (s: string) => vm.foundry!.filter((f) => f.status === s).length;
    expect([count('done'), count('active'), count('available'), count('blocked'), count('locked')]).toEqual([1, 1, 2, 2, 10]);
  });
});
