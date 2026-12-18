// 권역 보너스 효과 (04 3.2). 켜진 권역(본부 권역 또는 전체 위성 커버)의 할인·보정을 다른 규칙이 읽어 간다.
// 재정 분담(+30%)은 월간 보고(report.ts)가 직접 적용한다.
import type { FacilityId } from '../../content/facilities';
import type { Cost } from '../../content/items';
import { AREA_BONUS } from '../../content/strategy';
import type { ResearchKind } from '../../squad/contract';
import type { CampaignState } from '../types';
import { areaBonusActive } from './state';

/** 시설 건설비(자금) 배수: 켜진 권역 보너스의 대상 시설만 (예: { lab: 0.5, workshop: 0.5 }) */
export function facilityFundsMul(c: Pick<CampaignState, 'strategy'>): Partial<Record<FacilityId, number>> {
  const out: Partial<Record<FacilityId, number>> = {};
  for (const [area, rule] of Object.entries(AREA_BONUS.facilityFunds)) {
    if (!areaBonusActive(c.strategy, area as keyof typeof AREA_BONUS.facilityFunds)) continue;
    for (const f of rule.facilities) out[f as FacilityId] = Math.min(out[f as FacilityId] ?? 1, rule.mul);
  }
  return out;
}

/** 이 종류의 연구가 즉시 끝나는가 (생체 해석 공조: 해부·심문) */
export function instantResearch(c: Pick<CampaignState, 'strategy'>, kind: ResearchKind): boolean {
  return (AREA_BONUS.instantResearchKinds as readonly string[]).includes(kind) && areaBonusActive(c.strategy, AREA_BONUS.instantResearchArea);
}

/** 장교 훈련 과제 비용 배수 (장교 교류 협정) */
export function trainingCostMul(c: Pick<CampaignState, 'strategy'>): number {
  return areaBonusActive(c.strategy, AREA_BONUS.trainingArea) ? AREA_BONUS.trainingMul : 1;
}

/** 요격기·요격기 부품 제작비(자금) 배수 (항공 지원 협정). 위성에는 적용하지 않는다(06 5.3) */
export function airCostMul(c: Pick<CampaignState, 'strategy'>): number {
  return areaBonusActive(c.strategy, AREA_BONUS.airArea) ? AREA_BONUS.airMul : 1;
}

/** 비용에 배수를 곱한다 (항목마다 올림, 0 은 그대로) */
export function scaleCost(cost: Cost, mul: number): Cost {
  if (mul === 1) return { ...cost };
  const out: Cost = {};
  for (const [k, n] of Object.entries(cost) as [keyof Cost, number | undefined][]) {
    if (n !== undefined) out[k] = n > 0 ? Math.ceil(n * mul) : n;
  }
  return out;
}

/** 장교 훈련 과제의 실제 비용 (화면 표시도 이 값을 쓴다) */
export function trainingCost(c: Pick<CampaignState, 'strategy'>, cost: Cost): Cost {
  return scaleCost(cost, trainingCostMul(c));
}
