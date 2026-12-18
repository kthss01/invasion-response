// 권역 보너스 효과 (04 3.2): 본부 권역 또는 전체 위성 커버 권역의 할인·보정이 각 규칙에 들어간다.
import { describe, expect, it } from 'vitest';
import { findFacility } from '../src/content/facilities';
import { findTraining } from '../src/content/research';
import { newCampaign, purchaseTraining, quoteBuildFacility, startResearch } from '../src/meta';
import { airCostMul, facilityFundsMul, instantResearch, newStrategyState, scaleCost, trainingCost } from '../src/meta/strategy';
import type { CampaignState } from '../src/meta/types';
import { ok, withFacilities } from './meta-helpers';

function withHq(hq: string, seed = 1): CampaignState {
  const c = newCampaign(seed);
  c.strategy = newStrategyState(hq);
  return c;
}

describe('권역 보너스 효과', () => {
  it('공동 연구망(북미): 연구동·공작동 건설비 50%, 다른 시설은 그대로', () => {
    const base = withHq('asia-east');
    const na = withHq('na-east');
    expect(facilityFundsMul(base)).toEqual({});
    expect(facilityFundsMul(na)).toEqual({ lab: 0.5, workshop: 0.5 });
    const lab = findFacility('lab')!.funds;
    expect(quoteBuildFacility(base, 1, 0, 'lab').funds).toBe(lab);
    expect(quoteBuildFacility(na, 1, 0, 'lab').funds).toBe(Math.ceil(lab * 0.5));
    expect(quoteBuildFacility(na, 1, 0, 'power').funds).toBe(findFacility('power')!.funds);
  });

  it('위성으로 권역 3곳을 다 덮으면 보너스가 켜진다 (가동 중만)', () => {
    const c = withHq('asia-east');
    for (const id of ['eu-west', 'eu-north']) c.strategy.regions.find((r) => r.id === id)!.satellite = 'active';
    c.strategy.regions.find((r) => r.id === 'eu-east')!.satellite = 'launching';
    expect(facilityFundsMul(c)).toEqual({});
    c.strategy.regions.find((r) => r.id === 'eu-east')!.satellite = 'active';
    expect(facilityFundsMul(c)).toEqual({ 'officer-school': 0.5, foundry: 0.5 });
  });

  it('장교 교류 협정(유럽): 장교 훈련 과제 비용 50% (올림)', () => {
    const def = findTraining('training_field_rehab')!;
    const eu = withHq('eu-west');
    expect(trainingCost(withHq('asia-east'), def.cost)).toEqual(def.cost);
    expect(trainingCost(eu, def.cost)).toEqual({ sample: 30, alloy: 5 });
    expect(scaleCost({ sample: 7, core: 1, alloy: 0 }, 0.5)).toEqual({ sample: 4, core: 1, alloy: 0 });
    // 이수 시 할인한 비용만 낸다
    const school = withFacilities(eu, 'officer-school');
    school.roster[0].rank = 4;
    school.materials = { sample: 30, alloy: 5, core: 0 };
    expect(ok(purchaseTraining(school, def.id)).campaign.materials).toMatchObject({ sample: 0, alloy: 0 });
  });

  it('생체 해석 공조(남미): 해부는 시작하면 즉시 끝난다, 분석 연구는 그대로', () => {
    const sa = withHq('sa-east');
    expect(instantResearch(sa, 'autopsy')).toBe(true);
    expect(instantResearch(sa, 'interrogation')).toBe(true);
    expect(instantResearch(sa, 'analysis')).toBe(false);
    expect(instantResearch(withHq('asia-east'), 'autopsy')).toBe(false);
    sa.stores['specimen:chaser'] = 1;
    sa.materials.alloy = 50;
    sa.research.queue = ['analysis:alloy'];
    const c = ok(startResearch(sa, 'autopsy:chaser')).campaign;
    expect(c.research.done).toContain('autopsy:chaser');
    expect(c.research.active).toBe('analysis:alloy'); // 대기열 다음 연구가 이어서 시작
  });

  it('항공 지원 협정(아프리카·중동): 요격기 제작비 배수 0.5', () => {
    expect(airCostMul(withHq('mideast'))).toBe(0.5);
    expect(airCostMul(withHq('asia-east'))).toBe(1);
  });
});
