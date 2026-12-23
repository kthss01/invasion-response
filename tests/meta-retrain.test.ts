// 능력 재훈련 (결정 54, 07 11절 4): 전술 재훈련 과정 이수 뒤 대원마다 비용을 내고 2~6계급 선택을 비운다
import { describe, expect, it } from 'vitest';
import { RETRAIN_COST_PER_CHOICE, findTraining } from '../src/content/research';
import {
  chooseAbility,
  newCampaign,
  pendingAbilityRanks,
  purchaseTraining,
  retrainAbilities,
  retrainInfo,
  retrainableAbilities,
  type CampaignState,
} from '../src/meta';
import { err, ok, rich, withFacilities } from './meta-helpers';

/** 소령 돌격병 한 명과 대위 한 명이 있는 캠페인 (훈련 과제 조건: 소위 이상 장교) */
function setup(): CampaignState {
  const c = withFacilities(rich(newCampaign(11)), 'officer-school');
  const [a, b] = c.roster;
  Object.assign(a, {
    classId: 'assault',
    rank: 7,
    abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_grit', 'assault_buckshot', 'assault_counter', 'assault_frenzy', 'assault_spearhead'],
  });
  Object.assign(b, { classId: 'sniper', rank: 1, abilities: ['sniper_marksman'] });
  return c;
}

describe('능력 재훈련', () => {
  it('과정 정의: 장교 조건, 재훈련 효과', () => {
    const t = findTraining('training_retrain')!;
    expect(t.minRank).toBeGreaterThanOrEqual(4);
    expect(t.effect.abilityRetrain).toBe(true);
  });

  it('과정을 이수하지 않으면 막힌다', () => {
    const c = setup();
    expect(retrainInfo(c, c.roster[0].id)!.block).toBe('retrain_locked');
    expect(err(retrainAbilities(c, c.roster[0].id))).toBe('retrain_locked');
  });

  it('이수 뒤: 2~6계급 선택만 비우고 고정 능력·계급·경험치는 그대로, 선택 수만큼 비용', () => {
    let c = ok(purchaseTraining(setup(), 'training_retrain')).campaign;
    const s = c.roster[0];
    const before = { rank: s.rank, xp: s.xp, sample: c.materials.sample };
    const info = retrainInfo(c, s.id)!;
    expect(info.block).toBeNull();
    expect(info.cleared).toEqual(['assault_breach_fire', 'assault_grit', 'assault_buckshot', 'assault_counter', 'assault_frenzy']);
    expect(info.cost.sample ?? 0).toBe(RETRAIN_COST_PER_CHOICE.sample * 5);

    const r = ok(retrainAbilities(c, s.id));
    c = r.campaign;
    const after = c.roster[0];
    expect(after.abilities).toEqual(['assault_close_quarters', 'assault_spearhead']);
    expect(after.rank).toBe(before.rank);
    expect(after.xp).toBe(before.xp);
    expect(c.materials.sample).toBe(before.sample - (info.cost.sample ?? 0));
    // 비운 계급은 진급 대기와 같다: 가장 낮은 계급부터 다시 고른다
    expect(pendingAbilityRanks(after)).toEqual([2, 3, 4, 5, 6]);
    c = ok(chooseAbility(c, after.id, 'assault_quick_recover')).campaign;
    expect(pendingAbilityRanks(c.roster[0])).toEqual([3, 4, 5, 6]);
    expect(retrainableAbilities(c.roster[0])).toEqual(['assault_quick_recover']);
  });

  it('비울 선택이 없거나 자원이 모자라거나 출격 중이면 막힌다', () => {
    let c = ok(purchaseTraining(setup(), 'training_retrain')).campaign;
    expect(err(retrainAbilities(c, c.roster[1].id))).toBe('nothing_to_retrain');
    const poor = structuredClone(c);
    poor.materials.sample = 0;
    expect(err(retrainAbilities(poor, poor.roster[0].id))).toBe('not_enough_materials');
    c = structuredClone(c);
    c.activeMission = { offer: c.missions[0], squadIds: [c.roster[0].id] };
    expect(err(retrainAbilities(c, c.roster[0].id))).toBe('soldier_unavailable');
    expect(err(retrainAbilities(c, 'nobody'))).toBe('unknown_soldier');
    expect(retrainInfo(c, 'nobody')).toBeNull();
  });

  it('원본 캠페인은 바뀌지 않는다', () => {
    const c = ok(purchaseTraining(setup(), 'training_retrain')).campaign;
    const snap = JSON.stringify(c);
    ok(retrainAbilities(c, c.roster[0].id));
    expect(JSON.stringify(c)).toBe(snap);
  });
});
