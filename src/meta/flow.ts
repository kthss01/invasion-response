// 공개 진행 경로: 시간 진행(지구 상황판 감시·기지)과 요격 공중전 귀환. 진행 뒤 작전 목록을 갱신해, 연구·건설 완료나
// 첫 격추로 스토리 관문이 채워지는 순간 작전실에 스토리 작전이 나오게 한다(qa-ci 버그 보고 2, 작업 일지 qa-ci 5절).
// base·air ↔ missions 순환 import 를 피하려고 감싸는 함수를 따로 둔다. 제작(equipment)·저장 불러오기(save)는 직접 갱신한다.
import { applyAirReport as applyAirReportRaw } from './air';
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

/** 요격 공중전 결과 반영. 첫 격추로 2장 관문(G1)이 채워지면 바로 스토리 작전이 생긴다 */
export function applyAirReport(...args: Parameters<typeof applyAirReportRaw>): ReturnType<typeof applyAirReportRaw> {
  const r = applyAirReportRaw(...args);
  if (r.ok) refreshMissions(r.campaign, false);
  return r;
}
