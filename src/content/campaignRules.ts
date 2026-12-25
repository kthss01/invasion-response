// 캠페인 출격에 켜는 전투 규칙 (결정 91). meta/missions.ts 의 chooseMission 이 RunLaunch 에 옮겨 담는다.
// 저장 형식에는 넣지 않는다. 진행 중이던 캠페인도 다음 출격부터 이 값을 따른다.
import type { RunLaunch } from '../squad/contract';

export interface CampaignRules {
  /** 뱀서 전환 (결정 79): 많은 적, 분대 레벨, 전술. 기지 방어·비밀 작전에는 켜도 적용되지 않는다 (shift.ts shiftEnabled) */
  survivorShift: boolean;
  /** 체력 칸 (결정 86) */
  hpCells: boolean;
  /** 장교의 지휘 명령과 지휘 승계 (18 문서 4절) */
  commandOrders: boolean;
}

/**
 * 사용자가 둘 다 넣기로 해 켰다 (결정 91). 난이도는 둘을 함께 켠 상태로 맞췄으므로 하나만 끄면 다시 재야 한다.
 * 화면은 이 값을 보고 칸과 수치 중 무엇을 보여 줄지 정한다.
 */
export const CAMPAIGN_RULES: CampaignRules = { survivorShift: true, hpCells: true, commandOrders: true };

/** 규칙을 출격 데이터에 옮긴다. 꺼진 규칙은 필드를 만들지 않아 전과 똑같은 데이터가 된다 */
export function campaignRuleFields(rules: CampaignRules = CAMPAIGN_RULES): Pick<RunLaunch, 'survivorShift' | 'hpCells' | 'commandOrders'> {
  return {
    ...(rules.survivorShift ? { survivorShift: {} } : {}),
    ...(rules.hpCells ? { hpCells: true as const } : {}),
    ...(rules.commandOrders ? { commandOrders: true as const } : {}),
  };
}
