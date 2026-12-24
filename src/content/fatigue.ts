// 대원 피로도 수치 (docs/design/16-squads-and-fatigue.md 3절). 모든 수치는 [잠정]이다.
// 피로는 출격을 막지 않는다. 지친 대원도 불이익을 안고 나갈 수 있다.

import { CAMPAIGN_RULES } from './campaignRules';

export type FatigueStage = 'fresh' | 'tired' | 'exhausted';

export const FATIGUE = {
  max: 100,
  /** 출격 한 번에 쌓이는 피로 */
  perSortie: 20,
  /** 작전 중 한 번이라도 쓰러졌으면 더 쌓이는 피로 */
  downed: 10,
  /** 출격하지 않은 하루에 풀리는 피로 */
  recoverPerDay: 8,
} as const;

export interface FatigueStageDef {
  id: FatigueStage;
  name: string;
  /** 이 피로부터 */
  from: number;
  /** 조준 가감 */
  aim: number;
  /** 기동·최대 체력 배율 */
  mobilityMul: number;
  maxHpMul: number;
  /** 부상당했을 때 늘어나는 회복 작전 수 */
  woundExtra: number;
  /** 화면용 불이익 설명 */
  text: string;
}

export const FATIGUE_STAGES: readonly FatigueStageDef[] = [
  { id: 'fresh', name: '정상', from: 0, aim: 0, mobilityMul: 1, maxHpMul: 1, woundExtra: 0, text: '불이익 없음' },
  { id: 'tired', name: '지침', from: 50, aim: -5, mobilityMul: 0.95, maxHpMul: 1, woundExtra: 0, text: '조준 -5, 기동 -5%' },
  { id: 'exhausted', name: '탈진', from: 75, aim: -10, mobilityMul: 0.9, maxHpMul: 0.9, woundExtra: 1, text: '조준 -10, 기동 -10%, 체력 -10%, 부상 회복 1작전 더' },
];

/** 화면에 보일 불이익. 체력 칸 규칙에서는 최대 체력이 줄지 않으므로 그 말을 뺀다 (applyFatigue 와 같은 기준) */
export function fatigueText(stage: FatigueStageDef, cells: boolean = CAMPAIGN_RULES.hpCells): string {
  return cells ? stage.text.replace(', 체력 -10%', '') : stage.text;
}

export function fatigueStage(fatigue: number | undefined): FatigueStageDef {
  const f = fatigue ?? 0;
  return FATIGUE_STAGES.reduce((best, s) => (f >= s.from ? s : best));
}
