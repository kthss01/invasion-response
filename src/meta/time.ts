// 공개 시간 진행 (지구 상황판 감시 진행·기지 시간 진행). 진행 뒤 작전 목록을 갱신해, 연구·건설·제작이 끝나
// 스토리 관문이 열리면 바로 작전실에 스토리 작전이 나오게 한다(qa-ci 버그 보고 2). base ↔ missions 순환 import 를 피하려고 따로 둔다.
import { passHours as advanceHours } from './base';
import { refreshMissions } from './missions';
import type { CampaignState } from './types';

/** 시간을 시간 단위로 흘린다: 자정마다 하루 진행, 그 시각의 미션 시한 판정, 끝나면 작전 목록 갱신 */
export function passHours(campaign: CampaignState, hours: number): ReturnType<typeof advanceHours> {
  const r = advanceHours(campaign, hours);
  if (r.ok) refreshMissions(r.campaign, false);
  return r;
}

/** 시간을 일 단위로 흘린다 (= passHours(24 × days): 시각은 그대로, 하루 진행 days 번) */
export function passDays(campaign: CampaignState, days: number): ReturnType<typeof advanceHours> {
  const n = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  return passHours(campaign, n * 24);
}
