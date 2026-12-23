// 캠페인 시계 (04 0.5: 게임 시간 1시간 단위). 날짜(day)와 그날의 시각(hour)을 메타가 들고 저장한다.
import type { CampaignState } from './types';

/** 캠페인 시작부터 센 지금 시각(시간 단위). 미션 시한(expiresAtHour)과 같은 눈금이다 */
export function nowHour(c: Pick<CampaignState, 'day' | 'hour'>): number {
  return c.day * 24 + c.hour;
}
